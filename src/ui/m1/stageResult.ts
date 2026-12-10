// 2-E 스테이지 결과·보상 화면(가로 844×390 기준). 데이터 = 코어 storyService.completeStage 결과(StageCompletion).
// 왼쪽: 별 3개(도형) — 조건(클리어 / 기지 50% 이상 / 누출 0)과 함께 하나씩 켜진다.
// 오른쪽: 첫 클리어 보상 카드 — 뒷면으로 나왔다가 차례로 앞면이 된다(탭하면 바로). 덱 칸 늘어남·새로 열린 스테이지 안내.
// 보상을 받았으면 "덱에 넣기" 바로가기(덱 편집에서 새 카드 표시).
import type { StageCompletion } from '../../core/api';
import { cardArtUrl } from '../art';
import { applyCardFrame } from '../cardFrame';
import { cardInfo } from '../cardInfo';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

const OUTCOME_NAME: Record<string, string> = { new: '새 카드', copy: '+1장', material: '강화 재료', shards: '조각' };
/** 보상 카드 꼬리표: 같은 결과는 ×n으로 묶음(예: "새 카드 · +1장", "강화 재료 ×2") */
export function outcomeTag(outcomes?: readonly string[]): { kind: string; text: string } | null {
  if (!outcomes?.length) return null;
  const n = new Map<string, number>();
  for (const o of outcomes) n.set(o, (n.get(o) ?? 0) + 1);
  const text = [...n].map(([o, k]) => `${OUTCOME_NAME[o] ?? o}${k > 1 ? ` ×${k}` : ''}`).join(' · ');
  return { kind: outcomes.includes('new') ? 'new' : outcomes[0]!, text };
}

/** 뒷면 → 탭하면 앞면으로 뒤집히는 카드(결과 화면·팩 열기 공용). onOpen은 처음 뒤집힐 때 1번 */
export function flipCard(cardId: string, title: string, ariaBack: string, onOpen?: () => void): { el: HTMLButtonElement; flip: () => void } {
  const ci = cardInfo(cardId);
  const art = cardArtUrl(cardId);
  const front = h('div', { cls: 'srcard-front' },
    h('span', { cls: 'dcost', textContent: String(ci.cost) }),
    h('div', { cls: 'srcard-art' }, ...(art ? [h('img', { src: art, alt: '' })] : [h('span', { textContent: ci.name.slice(0, 1) })])),
    h('b', { textContent: title }),
    h('span', { cls: 'srcard-type', textContent: ci.type }),
    h('span', { cls: 'srcard-eff', textContent: ci.effect }));
  applyCardFrame(front, cardId);
  const card = h('button', { cls: 'srcard', title: '탭해서 뒤집기' }, h('div', { cls: 'srcard-in' }, h('div', { cls: 'srcard-back' }, h('span', { textContent: '?' })), front));
  card.setAttribute('aria-label', ariaBack);
  const flip = (): void => { if (card.classList.contains('open')) return; card.classList.add('open'); card.setAttribute('aria-label', ci.name); onOpen?.(); };
  card.onclick = flip;
  return { el: card, flip };
}

export interface StageResultInfo {
  stageId: string;
  stageName: string;
  /** 한 줄 요약(도달 웨이브·기지·누출 등) */
  line: string;
  /** 기존 전투 기록 표(카드별 유효 피해 등) — 접어서 보여 준다 */
  detail: HTMLElement | null;
}

export interface StageResultActions {
  onMap(): void;
  onRetry(): void;
  onDeck(): void;
  /** 받은 카드를 덱에 넣으러(덱 편집, 새 카드 표시) */
  onAddToDeck(cardIds: string[]): void;
  onExportLog(): void;
}

const STAR_RULES = ['클리어', '기지 체력 50% 이상', '누출 0'];
/** 별이 켜지는 간격(ms). 움직임 줄이기 설정이면 0 */
const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function renderStageResult(c: StageCompletion, info: StageResultInfo, act: StageResultActions): HTMLElement {
  const step = reduced() ? 0 : 380;
  const won = c.won;

  // 왼쪽: 별
  const stars = STAR_RULES.map((rule, i) => {
    const lit = i < c.stars;
    const st = h('div', { cls: 'srstar' + (lit ? ' lit' : '') }, h('span', { cls: 'srstar-shape' }), h('span', { cls: 'srstar-rule', textContent: rule }));
    if (lit) st.style.setProperty('--d', `${150 + i * step}ms`);
    return st;
  });
  const best = c.bestStars > c.stars ? h('div', { cls: 'srbest', textContent: `최고 기록 ★${c.bestStars}` }) : null;
  const left = h('section', { cls: 'srleft' },
    h('div', { cls: 'srhead' + (won ? ' won' : ' lost'), textContent: won ? '승리' : '패배' }),
    h('div', { cls: 'srstars' }, ...stars),
    ...(best ? [best] : []),
    h('div', { cls: 'srline', textContent: info.line }),
    ...(info.detail ? [h('details', { cls: 'srdetail' }, h('summary', { textContent: '전투 기록 보기' }), info.detail)] : []));

  // 오른쪽: 보상·안내
  const right = h('section', { cls: 'srright' });
  const reward = c.rewardCards;
  if (reward.length) {
    right.append(h('div', { cls: 'srtitle', textContent: '첫 클리어 보상' }));
    const row = h('div', { cls: 'srcards' });
    const flips: (() => void)[] = [];
    for (const [i, r] of reward.entries()) {
      const fc = flipCard(r.cardId, r.count > 1 ? `${r.name} ×${r.count}` : r.name, `보상 카드 ${i + 1}`);
      flips.push(fc.flip);
      // M2: 장마다 들어간 결과(§3) — 덱 제한이 차 있으면 강화 재료로 들어감
      const tag = outcomeTag(r.outcomes);
      row.append(tag ? h('div', { cls: 'srslot' }, fc.el, h('span', { cls: `potag ${tag.kind}`, textContent: tag.text })) : fc.el);
    }
    right.append(row);
    // 별이 다 켜진 뒤 차례로 앞면(탭하면 바로)
    const start = 300 + Math.max(1, c.stars) * step;
    flips.forEach((f, i) => window.setTimeout(f, step ? start + i * 450 : 0));
  } else if (won) {
    right.append(h('div', { cls: 'srtitle', textContent: '보상' }),
      h('div', { cls: 'srnote', textContent: c.firstClear ? '이 스테이지는 카드 보상이 없어요.' : '첫 클리어 보상은 이미 받았어요. 별 기록만 갱신돼요.' }));
  } else {
    right.append(h('div', { cls: 'srtitle', textContent: '다시 도전' }),
      h('div', { cls: 'srnote', textContent: '별과 보상은 클리어해야 얻어요. 덱을 바꾸거나 배치를 바꿔 다시 도전해 보세요.' }));
  }
  // 골드(M2): 첫 클리어·별·재도전. 이미 지갑에 더해져 있다
  if (c.gold && c.gold.total > 0) {
    const parts = [c.gold.firstClear ? `첫 클리어 ${c.gold.firstClear}` : '', c.gold.stars ? `별 ${c.gold.stars}` : '', c.gold.retry ? `재도전 ${c.gold.retry}` : ''].filter(Boolean).join(' · ');
    right.append(h('div', { cls: 'srgold' }, h('span', { cls: 'srcoin', textContent: '●' }), h('b', { textContent: `골드 +${c.gold.total}` }), h('span', { textContent: parts })));
  }
  if (c.deckSlots.after !== c.deckSlots.before)
    right.append(h('div', { cls: 'srslots' }, h('b', { textContent: `덱 칸 ${c.deckSlots.before} → ${c.deckSlots.after}` }),
      h('span', { textContent: `이제 덱은 정확히 ${c.deckSlots.after}장이어야 출전할 수 있어요. 덱 편집에서 카드를 채워 주세요.` })));
  if (c.unlocked.length) right.append(h('div', { cls: 'srunlock', textContent: `새로 열림: ${c.unlocked.join(', ')}` }));

  // 버튼: 보상을 받았으면 "덱에 넣기"가 먼저, 아니면 승리 = 지도, 패배 = 다시 하기
  const btn = (label: string, fn: () => void, primary = false) => h('button', { cls: primary ? 'primary' : '', textContent: label, onclick: fn });
  // 덱에 넣을 수 있는 보상 = 장수가 늘어난 카드(새 카드·+1장). 강화 재료·조각으로만 들어갔으면 덱 편집 안내 안 함
  const addable = reward.filter((r) => !r.outcomes || r.outcomes.some((o) => o === 'new' || o === 'copy'));
  const ids = addable.map((r) => r.cardId);
  const needDeck = addable.length > 0 || c.deckSlots.after !== c.deckSlots.before;
  const buttons = won
    ? [btn(needDeck ? '덱에 넣기' : '덱 편집', () => (needDeck ? act.onAddToDeck(ids) : act.onDeck()), needDeck), btn('지도', act.onMap, !needDeck), btn('다시 하기', act.onRetry)]
    : [btn('다시 하기', act.onRetry, true), btn('덱 편집', act.onDeck), btn('지도', act.onMap)];
  right.append(h('div', { cls: 'srbtns' }, ...buttons, h('button', { cls: 'srlog', textContent: '로그', title: '로그 내보내기', onclick: () => act.onExportLog() })));

  const top = h('header', { cls: 'm1top' },
    h('b', { cls: 'm1title', textContent: `${info.stageId} ${info.stageName}` }),
    h('span', { cls: 'm1grow' }));
  return h('div', { cls: 'm1screen stageresult' + (won ? ' won' : ' lost') }, top, h('div', { cls: 'srbody' }, left, right));
}
