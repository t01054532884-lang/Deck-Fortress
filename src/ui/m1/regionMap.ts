// 2-B 지역 지도 화면(가로 844×390 기준). 데이터 = 코어 storyService.listRegions(profile)의 RegionInfo/StageInfo.
// 그림 없이 도형·글자로: 점 9개(보스는 크게), 길 선, 잠김/열림/클리어/별. 점을 탭하면 오른쪽 정보 패널이 바뀐다.
import { enemyName, isBossEnemy } from '../cardInfo';
import type { RegionInfo, StageInfo } from '../../core/api';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}
const svg = (tag: string, attrs: Record<string, string | number>): SVGElement => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};

/** 지도 위 점 위치(지도 영역 비율 0~1). 왼쪽 아래 → 오른쪽 성문으로 지그재그. 그림(M1-05)이 오면 그 길에 맞춰 바꾼다. */
const NODE_POS: [number, number][] = [
  [0.07, 0.74], [0.18, 0.36], [0.3, 0.7], [0.41, 0.3], [0.52, 0.66], [0.62, 0.28], [0.72, 0.64], [0.81, 0.3], [0.92, 0.6],
];

export interface RegionMapActions {
  onStart(stage: StageInfo): void;
  onDeck(): void;
  onCollection(): void;
  /** M2 상점(상점 데이터가 없으면 넘기지 않음 → 버튼 없음) */
  onShop?(): void;
  onBack(): void;
  /** 고르기 보상을 아직 안 고른 스테이지(pickPending)에서 "보상 고르기" */
  onPick?(stage: StageInfo): void;
  /** 개발용 버튼(목업 진행 채우기 등). 일반 흐름에서는 넘기지 않는다. */
  dev?: { label: string; run: () => void }[];
  /** 개발 목록 위 한 줄(VIS-01 앱 버전·빌드·SHA) */
  devInfo?: HTMLElement;
}

export function stars(n: number, max = 3): string {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, max - n));
}

/** 지도 화면 요소를 만든다. selected: 처음 고를 스테이지 인덱스(없으면 열린 것 중 마지막). */
type NodeState = 'locked' | 'open' | 'cleared';
const stateOf = (s: StageInfo): NodeState => (s.cleared ? 'cleared' : s.unlocked ? 'open' : 'locked');

/** 지역 탭(지역 1 ↔ 2). locked면 자물쇠, 누르면 앱이 안내 */
export interface RegionTabs { regions: { id: string; name: string; locked: boolean }[]; current: number; onSwitch(i: number): void }

export function renderRegionMap(region: RegionInfo, deckSlots: number, act: RegionMapActions, selected?: number, tabs?: RegionTabs): HTMLElement {
  const stages = region.stages;
  const states = stages.map(stateOf);
  let sel = selected ?? Math.max(0, states.lastIndexOf('open') >= 0 ? states.lastIndexOf('open') : states.lastIndexOf('cleared'));
  const total = stages.reduce((a, s) => a + s.bestStars, 0);

  const top = h('header', { cls: 'm1top' },
    h('button', { cls: 'm1back', textContent: '‹ 타이틀', onclick: () => act.onBack() }),
    ...(tabs && tabs.regions.length > 1
      ? [h('div', { cls: 'rtabs' }, ...tabs.regions.map((r, i) => {
        const b = h('button', { cls: (i === tabs.current ? 'on' : '') + (r.locked ? ' locked' : ''), textContent: r.name, onclick: () => tabs.onSwitch(i) });
        if (r.locked) b.prepend(lockIcon());
        b.setAttribute('aria-pressed', String(i === tabs.current));
        return b;
      }))]
      : [h('b', { cls: 'm1title', textContent: region.name })]),
    h('span', { cls: 'm1stat', textContent: `★ ${total}/${stages.length * 3}` }),
    h('span', { cls: 'm1stat', textContent: `덱 칸 ${deckSlots}` }),
    h('span', { cls: 'm1grow' }),
    h('button', { textContent: '덱 편집', onclick: () => act.onDeck() }),
    h('button', { textContent: '컬렉션', onclick: () => act.onCollection() }),
    ...(act.onShop ? [h('button', { cls: 'rshop', textContent: '상점', onclick: () => act.onShop!() })] : []));

  // 지도: 길 선(SVG, 영역에 맞춰 늘림) + 점 버튼(절대 위치 %)
  const map = h('div', { cls: 'rmap' });
  const line = svg('svg', { class: 'rpath', viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
  for (let i = 1; i < stages.length; i++) {
    const [x0, y0] = NODE_POS[i - 1] ?? [0.5, 0.5]; const [x1, y1] = NODE_POS[i] ?? [0.5, 0.5];
    line.append(svg('line', { x1: x0 * 100, y1: y0 * 100, x2: x1 * 100, y2: y1 * 100, class: states[i] === 'locked' ? 'seg locked' : 'seg', 'vector-effect': 'non-scaling-stroke' }));
  }
  map.append(line);
  const nodes = stages.map((s, i) => {
    const st = states[i]!;
    const [x, y] = NODE_POS[i] ?? [0.1 + 0.8 * (i / Math.max(1, stages.length - 1)), 0.5];
    const b = h('button', {
      cls: `rnode ${st}${s.boss ? ' boss' : ''}`,
      title: `${s.id} ${s.name}`,
      onclick: () => { sel = i; paint(); },
    },
    h('span', { cls: 'rnum', textContent: s.boss ? '보스' : s.id }),
    ...(st === 'locked' ? [lockIcon()] : []));
    b.dataset.stage = s.id;
    b.style.left = `${x * 100}%`;
    b.style.top = `${y * 100}%`;
    const label = h('span', { cls: `rstar ${st}`, textContent: st === 'locked' ? '' : stars(s.bestStars) });
    label.style.left = `${x * 100}%`;
    label.style.top = `${y * 100}%`;
    map.append(b, label);
    return b;
  });

  const info = h('aside', { cls: 'rinfo' });
  const root = h('div', { cls: 'm1screen region' }, top, h('div', { cls: 'rbody' }, map, info));

  function paint(): void {
    nodes.forEach((n, i) => n.classList.toggle('picked', i === sel));
    const s = stages[sel]!;
    const st = states[sel]!;
    const fresh = new Set(s.order > 0 ? s.newEnemies : []); // 첫 스테이지는 전부 처음이라 표시 안 함
    const best = s.bestStars;
    const pick = s.reward.pick;
    const reward = [
      ...s.reward.cards.map((c) => c.name + (c.count > 1 ? ` ×${c.count}` : '')),
      ...(pick ? [`${pick.cards.map((c) => c.name).join('·')} 중 ${pick.count}장 고르기`] : []),
    ].join(' + ') + (s.reward.deckSlots ? ` · 덱 칸 ${s.reward.deckSlots}` : '');
    info.replaceChildren(
      h('div', { cls: 'rhead' },
        h('b', { textContent: `${s.id} ${s.name}` }),
        ...(s.boss ? [h('span', { cls: 'badge boss', textContent: '보스' })] : [])),
      h('div', { cls: 'rrow' },
        h('span', { textContent: `웨이브 ${s.waves}` + (s.tutorial ? ' · 안내' : '') }),
        h('span', { cls: 'rbest', textContent: st === 'locked' ? '잠김' : `최고 ${stars(best)}` })),
      h('div', { cls: 'renemies' }, ...s.enemies.map((e) => {
        const isNew = fresh.has(e);
        return h('span', { cls: 'chip' + (isNew ? ' new' : '') + (isBossEnemy(e) ? ' boss' : ''), textContent: enemyName(e) + (isNew ? ' · 새 적' : '') });
      })),
      miniBoard(s),
      h('div', { cls: 'rreward' }, h('span', { textContent: best > 0 ? '첫 클리어 보상(받음)' : '첫 클리어 보상' }), h('b', { cls: best > 0 ? 'got' : '', textContent: reward })),
      ...(s.pickPending && act.onPick ? [h('button', { cls: 'primary rgo rpick', textContent: '보스 보상 고르기', onclick: () => act.onPick!(s) })] : []),
      h('button', {
        cls: (s.pickPending ? '' : 'primary ') + 'rgo', disabled: st === 'locked',
        textContent: st === 'locked' ? `잠김 — ${stages[sel - 1]?.id ?? ''} 먼저` : st === 'cleared' ? '다시 출전' : '출전',
        onclick: () => act.onStart(s),
      }),
      ...(act.dev?.length ? [h('div', { cls: 'rdev' }, ...(act.devInfo ? [act.devInfo] : []), ...act.dev.map((d) => h('button', { textContent: d.label, onclick: d.run })))] : []),
    );
  }
  paint();
  return root;
}

function lockIcon(): SVGElement {
  const s = svg('svg', { class: 'rlock', viewBox: '0 0 16 16', 'aria-label': '잠김' });
  s.append(svg('rect', { x: 3, y: 7, width: 10, height: 8, rx: 1.5 }), svg('path', { d: 'M5 7V5a3 3 0 0 1 6 0v2', fill: 'none', 'stroke-width': 1.8 }));
  return s;
}

/** 맵 축소판: 입구(보라)·기지(금색)·장애물(회색 바위). */
function miniBoard(s: StageInfo): HTMLCanvasElement {
  const W = s.board.width, H = s.board.height, c = 12;
  const cv = h('canvas', { cls: 'rmini', width: W * c * 2, height: H * c * 2 });
  const g = cv.getContext('2d');
  if (!g) return cv;
  g.scale(2, 2);
  g.fillStyle = '#2d4a2a'; g.fillRect(0, 0, W * c, H * c);
  g.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let x = 0; x <= W; x++) { g.beginPath(); g.moveTo(x * c, 0); g.lineTo(x * c, H * c); g.stroke(); }
  for (let y = 0; y <= H; y++) { g.beginPath(); g.moveTo(0, y * c); g.lineTo(W * c, y * c); g.stroke(); }
  g.fillStyle = '#7d828a';
  for (const [x, y] of s.board.obstacles) { g.beginPath(); g.roundRect(x * c + 1.5, y * c + 1.5, c - 3, c - 3, 3); g.fill(); }
  const dot = (p: readonly [number, number] | readonly number[], col: string) => { g.fillStyle = col; g.fillRect(p[0] * c + 1, p[1] * c + 1, c - 2, c - 2); };
  const spawns = s.board.spawns?.length ? s.board.spawns : [s.board.spawn];
  spawns.forEach((sp, i) => {
    dot(sp, '#9a6cff');
    if (spawns.length > 1) { g.fillStyle = '#fff'; g.font = 'bold 9px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), (sp[0] + 0.5) * c, (sp[1] + 0.55) * c); }
  });
  dot(s.board.core, '#f2c14e');
  return cv;
}
