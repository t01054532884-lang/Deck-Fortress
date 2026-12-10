// 2-E1 상점 화면(가로 844×390 기준). 탭 = 카드팩 · 오늘의 낱장 · 조각 (결제·보석 탭 없음, 명세 §8).
// 광고 버튼은 §6.4대로 광고 래퍼(platform/ads)가 available일 때만 그린다(아니면 자리째 없음).
// 수치는 모두 economy.json(shopConfig)·프로필에서 읽는다. 사기·만들기는 1팀 1-E3~E5가 오면 앱이 연결한다.
import type { AdRewardKind, AdRewardStatus, DailySingle, PackOdds, ProfileData } from '../../core/api';
import type { ShopConfig } from '../../content/types';
import { cardArtUrl } from '../art';
import { applyCardFrame, cardPlaceholder } from '../cardFrame';
import { cardInfo } from '../cardInfo';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

export type ShopTab = 'pack' | 'singles' | 'shards';
export const SHOP_TABS: { id: ShopTab; name: string }[] = [
  { id: 'pack', name: '카드팩' }, { id: 'singles', name: '오늘의 낱장' }, { id: 'shards', name: '조각' },
];

export interface ShopActions {
  onBack(): void;
  onTab(tab: ShopTab): void;
  onBuyPack(): void;
  onBuySingle(slot: number): void;
  onCraft(cardId: string): void;
  /** 보상형 광고 보기(골드·팩). 보상은 앱이 광고 끝(earned) 뒤에만 준다 */
  onAd?(kind: AdRewardKind): void;
}

/** 화면 숫자(골드는 99,999까지 보임, §1) */
export const num = (n: number): string => (n > 99999 ? '99,999+' : n.toLocaleString('ko-KR'));

/** 천장까지 남은 팩 수. pityHero·pityLegend = 영웅(또는 전설)·전설 없이 이어서 연 팩 수 */
export function pityLeft(p: ProfileData, cfg: ShopConfig): { hero: number; legend: number } {
  const pk = p.pack ?? { opened: 0, pityHero: 0, pityLegend: 0, rng: 0 };
  return {
    hero: Math.max(1, cfg.pack.pity.heroPacks - pk.pityHero),
    legend: Math.max(1, cfg.pack.pity.legendPacks - pk.pityLegend),
  };
}

export function pityText(p: ProfileData, cfg: ShopConfig): string {
  const l = pityLeft(p, cfg);
  return `영웅 보장까지 ${l.hero}팩 · 전설 보장까지 ${l.legend}팩`;
}

/** 칸 확률표의 등급 이름(한 등급이면 그 이름, 여럿이면 "영웅 또는 전설") */
const slotRarity = (t: Readonly<Record<string, number>>, order: readonly string[]): string[] => order.filter((r) => (t[r] ?? 0) > 0);

/** odds = 코어 packOdds(). 있으면 카드팩 탭에 "확률 보기"(사기 전에 열 수 있음, §2.4) */
export interface ShopOptions {
  /** 코어 packOdds(). 있으면 카드팩 탭에 "확률 보기" */
  odds?: PackOdds;
  /** 더 만들 수 없는 카드(강화 3단계 + 덱 제한까지 가짐, 코어 cardMaxed) */
  isMaxed?(cardId: string): boolean;
  /** 오늘의 낱장 3칸(코어 dailySingles). 없으면 "준비 중" */
  singles?: DailySingle[];
  /** 조각 탭에서 처음 골라 둘 카드 */
  pick?: string;
  /** 광고 보상(코어 adRewardStatus). 광고를 못 보여 주는 빌드면 아예 없음 → 버튼 자리째 없음(§6.4) */
  ad?: { status: AdRewardStatus; fake: boolean };
}

export function renderShop(p: ProfileData, cfg: ShopConfig, today: string, tab: ShopTab, act: ShopActions, opt: ShopOptions = {}): HTMLElement {
  const odds = opt.odds;
  const gold = p.wallet?.gold ?? 0;
  const shards = p.shards ?? 0;
  const root = h('div', { cls: 'm1screen shop' });

  const tabs = h('div', { cls: 'rtabs' }, ...SHOP_TABS.map((t) => {
    const b = h('button', { cls: t.id === tab ? 'on' : '', textContent: t.name, onclick: () => { if (t.id !== tab) act.onTab(t.id); } });
    b.setAttribute('aria-pressed', String(t.id === tab));
    return b;
  }));
  const wallet = h('div', { cls: 'swallet' },
    h('span', { cls: 'sgold', title: '골드' }, h('i', { cls: 'scoin' }), num(gold)),
    h('span', { cls: 'sshard', title: '조각' }, h('i', { cls: 'sgem' }), num(shards)));
  root.append(h('header', { cls: 'm1top' },
    h('button', { cls: 'm1back', textContent: '‹ 지도', onclick: () => act.onBack() }),
    h('b', { cls: 'm1title', textContent: '상점' }), tabs, h('span', { cls: 'm1grow' }), wallet));

  const body = h('div', { cls: 'sbody' });
  const openOdds = odds ? (): void => { root.append(renderOddsSheet(odds, pityLeft(p, cfg))); } : undefined;
  if (tab === 'pack') {
    const col = h('div', { cls: 'scol' }, packTab(p, cfg, gold, act, openOdds));
    if (opt.ad && act.onAd) col.append(adRow(opt.ad.status, opt.ad.fake, act));
    body.append(col);
  }
  else if (tab === 'singles') body.append(singlesTab(p, cfg, gold, act, opt));
  else body.append(shardsTab(p, cfg, shards, act, opt));
  root.append(body);
  return root;
}

function packTab(p: ProfileData, cfg: ShopConfig, gold: number, act: ShopActions, openOdds?: () => void): HTMLElement {
  const price = cfg.pack.price;
  const n = cfg.pack.slots.length;
  const last = cfg.pack.slots[n - 1] ?? {};
  const guard = slotRarity(last, cfg.rarities)[0] ?? '';
  const can = gold >= price;
  const backs = h('div', { cls: 'spackart' }, ...Array.from({ length: n }, (_, i) => h('span', { cls: `sback${i === n - 1 ? ' guard' : ''}` })));
  const buy = h('button', { cls: 'primary sbuy', disabled: !can, onclick: () => act.onBuyPack() },
    h('i', { cls: 'scoin' }), can ? `골드 ${num(price)}으로 열기` : `골드가 모자라요 (${num(gold)}/${num(price)})`);
  const box = h('section', { cls: 'spack' },
    backs,
    h('div', { cls: 'spackinfo' },
      h('b', { cls: 'sname', textContent: '골드 카드팩' }),
      h('span', { textContent: `카드 ${n}장 · ${n}번째 칸은 ${guard} 이상` }),
      h('span', { cls: 'spity', textContent: pityText(p, cfg) }),
      h('div', { cls: 'srow' },
        ...(openOdds ? [h('button', { cls: 'sodds', textContent: '확률 보기', onclick: openOdds })] : []),
        buy)));
  return box;
}

/** 광고 보상 줄(AD-1 골드 · AD-2 무료 팩). 오늘 다 받으면 "내일 다시" 회색 */
function adRow(st: AdRewardStatus, fake: boolean, act: ShopActions): HTMLElement {
  const btn = (kind: AdRewardKind, label: string, slot: { used: number; limit: number; ok: boolean }) => {
    const b = h('button', { cls: 'sad', disabled: !slot.ok, onclick: () => act.onAd?.(kind) },
      h('i', { cls: 'sadicon', textContent: '▶' }),
      h('span', { textContent: slot.ok ? label : '내일 다시' }),
      h('small', { textContent: `오늘 ${slot.used}/${slot.limit}` }));
    b.dataset.ad = kind;
    return b;
  };
  return h('section', { cls: 'sadrow' },
    btn('gold', `광고 보고 골드 +${num(st.gold.amount)}`, st.gold),
    btn('pack', '광고 보고 카드팩 1개', st.pack),
    ...(fake ? [h('span', { cls: 'sadfake', textContent: '개발용 가짜 광고' })] : []));
}

function singlesTab(p: ProfileData, cfg: ShopConfig, gold: number, act: ShopActions, opt: ShopOptions): HTMLElement {
  const ds = cfg.dailySingles;
  const daily = opt.singles ?? [];
  const wrap = h('section', { cls: 'ssingles' });
  ds.slots.forEach((t, i) => {
    const rs = slotRarity(t, cfg.rarities);
    const s = daily.find((x) => x.slot === i);
    const r = s?.rarity;
    const price = s?.price ?? 0;
    const art = s ? cardArtUrl(s.cardId) : undefined;
    const ci = s ? cardInfo(s.cardId) : null;
    const owned = s ? p.collection[s.cardId] ?? 0 : 0;
    const short = !!s && !s.bought && gold < price;
    const tile = h('div', { cls: `ssingle${s ? '' : ' empty'}${r === '전설' ? ' legend' : ''}${s?.bought ? ' bought' : ''}` },
      h('span', { cls: 'srar', textContent: r ?? rs.join(' 또는 ') }),
      ...(s?.bought ? [h('span', { cls: 'sbought', textContent: '구매함' })] : []),
      ...(s && !art ? [h('span', { cls: 'sglyph', textContent: s.name.slice(0, 1) })] : []),
      h('span', { cls: 'scard' }, s
        ? h('b', { textContent: s.name })
        : h('span', { cls: 'smuted', textContent: '오늘의 카드 준비 중' })),
      ...(s && ci ? [h('span', { cls: 'smeta', textContent: `${ci.type} · 가진 장수 ${owned}` })] : []),
      h('button', {
        cls: s?.bought ? '' : 'primary', disabled: !s || s.bought || short,
        onclick: () => act.onBuySingle(i),
      }, ...(s?.bought ? ['구매함'] : [h('i', { cls: 'scoin' }),
        s ? (short ? `골드가 모자라요 (${num(gold)}/${num(price)})` : `골드 ${num(price)}`) : `골드 ${rs.map((x) => num(ds.price[x] ?? 0)).join(' / ')}`])));
    if (art) tile.style.setProperty('--art', `url("${art}")`);
    wrap.append(tile);
  });
  return h('div', { cls: 'scol' }, wrap,
    h('p', { cls: 'snote', textContent: '칸마다 하루 1장만 살 수 있어요. 자정에 바뀌어요.' }));
}

function shardsTab(p: ProfileData, cfg: ShopConfig, shards: number, act: ShopActions, opt: ShopOptions): HTMLElement {
  const craft = cfg.shards.craft;
  const ids = cfg.rarities.flatMap((r) => (cfg.pack.pool[r] ?? []).map((id) => ({ id, r })));
  let sel = opt.pick ?? '';
  const maxed = (id: string): boolean => opt.isMaxed?.(id) ?? false;
  const bar = h('div', { cls: 'scraft' });
  const grid = h('div', { cls: 'cgrid sgrid' });
  const tiles = ids.map(({ id, r }) => {
    const ci = cardInfo(id);
    const owned = p.collection[id] ?? 0;
    const art = cardArtUrl(id);
    const b = h('button', { cls: `ctile ${owned > 0 ? 'owned' : 'missing'}${r === '전설' ? ' legend' : ''}${maxed(id) ? ' maxed' : ''}`, onclick: () => { sel = id; paint(); } },
      h('span', { cls: 'dcost', textContent: String(ci.cost) }),
      h('span', { cls: 'cname', textContent: ci.name }),
      h('span', { cls: 'cfoot', textContent: maxed(id) ? `${r} · 최대` : `${r} · 조각 ${num(craft[r] ?? 0)}` }));
    applyCardFrame(b, id);
    if (!art) b.prepend(cardPlaceholder(id));
    if (art) b.style.setProperty('--art', `url("${art}")`);
    b.dataset.card = id;
    return b;
  });
  grid.append(...tiles);
  const paint = (): void => {
    for (const t of tiles) t.classList.toggle('picked', t.dataset.card === sel);
    const hit = ids.find((x) => x.id === sel);
    bar.replaceChildren();
    if (!hit) {
      bar.append(h('span', { cls: 'smuted', textContent: `만들 카드를 골라 주세요 · ${cfg.rarities.map((r) => `${r} ${num(craft[r] ?? 0)}`).join(' · ')}` }));
      return;
    }
    const cost = craft[hit.r] ?? 0;
    bar.append(
      h('b', { textContent: cardInfo(hit.id).name }),
      h('span', { cls: 'smuted', textContent: `가진 장수 ${p.collection[hit.id] ?? 0}` }),
      h('span', { cls: 'm1grow' }),
      maxed(hit.id)
        ? h('button', { disabled: true, title: '강화 3단계에 덱 제한까지 가져서 더 만들 수 없어요' }, '더 만들 수 없어요 (최대)')
        : h('button', { cls: 'primary', disabled: shards < cost, onclick: () => act.onCraft(hit.id) },
          h('i', { cls: 'sgem' }), shards < cost ? `조각이 모자라요 (${num(shards)}/${num(cost)})` : `조각 ${num(cost)}으로 만들기`));
  };
  paint();
  if (sel) queueMicrotask(() => tiles.find((t) => t.dataset.card === sel)?.scrollIntoView({ block: 'nearest' }));
  return h('div', { cls: 'scol' }, bar, grid);
}

/** 확률 % 표시(소수 둘째 자리). 값은 packOdds 그대로 — 화면에 숫자를 따로 적지 않는다(§2.4) */
export const pct = (p: number): string => `${p.toFixed(2)}%`;

/** 2-E2 확률 보기 시트: 칸별 등급 확률 · 카드별 확률(칸 1·2 / 칸 3) · 천장 규칙과 내 천장 수 · 골드 안내 */
export function renderOddsSheet(odds: PackOdds, left: { hero: number; legend: number }, onClose?: () => void): HTMLElement {
  const ov = h('div', { cls: 'overlay soddsov' });
  const close = (): void => { ov.remove(); onClose?.(); };
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  const rar = [...new Set(odds.slots.flat().map((x) => x.rarity))];
  const order = [...new Set(odds.cards.map((c) => c.rarity))];
  const allRar = [...order, ...rar.filter((r) => !order.includes(r))];
  const cell = (slot: number, r: string): string => { const x = odds.slots[slot]?.find((y) => y.rarity === r); return x ? pct(x.p) : '—'; };
  const slotTable = h('table', { cls: 'sotab' },
    h('thead', {}, h('tr', {}, h('th', { textContent: '등급' }), ...odds.slots.map((_, i) => h('th', { textContent: `${i + 1}번째 칸` })))),
    h('tbody', {}, ...allRar.map((r) => h('tr', { cls: r === '전설' ? 'legend' : '' }, h('td', { textContent: r }), ...odds.slots.map((_, i) => h('td', { textContent: cell(i, r) }))))));
  const n = odds.slots.length;
  const early = n > 1 ? `1~${n - 1}번째 칸` : '1번째 칸';
  const cardTable = h('table', { cls: 'sotab socards' },
    h('thead', {}, h('tr', {}, h('th', { textContent: '카드' }), h('th', { textContent: '등급' }), h('th', { textContent: early }), h('th', { textContent: `${n}번째 칸` }))),
    h('tbody', {}, ...odds.cards.map((c) => h('tr', { cls: c.rarity === '전설' ? 'legend' : '' },
      h('td', { textContent: c.name }), h('td', { textContent: c.rarity }), h('td', { textContent: pct(c.pSlot12) }), h('td', { textContent: pct(c.pSlot3) })))));
  const pity = h('ul', { cls: 'sopity' },
    h('li', { textContent: `영웅·전설 없이 ${odds.pity.hero - 1}팩을 연 뒤 ${odds.pity.hero}번째 팩은 ${n}번째 칸이 영웅이 돼요. 영웅이나 전설이 나오면 다시 셉니다.` }),
    h('li', { textContent: `전설 없이 ${odds.pity.legend - 1}팩을 연 뒤 ${odds.pity.legend}번째 팩은 ${n}번째 칸이 전설이 돼요(영웅 보장보다 먼저). 전설이 나오면 다시 셉니다.` }),
    h('li', { cls: 'spity', textContent: `지금: 영웅 보장까지 ${left.hero}팩 · 전설 보장까지 ${left.legend}팩` }));
  const sheet = h('div', { cls: 'soddssheet', role: 'dialog' },
    h('header', { cls: 'sohead' }, h('b', { textContent: '골드 카드팩 확률' }), h('span', { cls: 'm1grow' }),
      h('button', { cls: 'soclose', textContent: '닫기', onclick: close })),
    h('div', { cls: 'sobody' },
      h('p', { cls: 'sogold', textContent: '이 팩은 플레이로 얻은 골드로만 열 수 있어요.' }),
      h('h4', { textContent: '칸별 등급 확률' }), slotTable,
      h('h4', { textContent: '보장(천장)' }), pity,
      h('h4', { textContent: `카드별 확률 (${odds.cards.length}장)` }), cardTable));
  ov.append(sheet);
  return ov;
}
