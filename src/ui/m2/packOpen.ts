// 2-E3 팩 여는 화면(가로 844×390 기준). 명세 §2.5: 결과는 이미 저장된 뒤 연출만 한다(뒷면 3장 → 하나씩 뒤집기).
// 뒤집힌 카드 아래에 "새 카드 / +1장 / 강화 재료 / 조각 +n"(§3). 카드 부품은 2-E 결과 화면(flipCard)을 같이 쓴다.
// 1팀 1-E3 openPack 전에는 앱이 가짜 결과(fakePackResult)로 연출만 보여 준다(저장·골드 변화 없음).
import type { PackOdds, ProfileData } from '../../core/api';
import { cardInfo } from '../cardInfo';
import { flipCard } from '../m1/stageResult';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

/** 새 카드가 들어올 때 결과(§3) */
export type PackOutcome = { kind: 'new' } | { kind: 'copy' } | { kind: 'material' } | { kind: 'shards'; amount: number };
export interface PackCardResult { cardId: string; rarity: string; outcome: PackOutcome }

export function outcomeText(o: PackOutcome): string {
  switch (o.kind) {
    case 'new': return '새 카드';
    case 'copy': return '+1장';
    case 'material': return '강화 재료';
    case 'shards': return `조각 +${o.amount}`;
  }
}

export interface PackOpenInfo {
  cards: PackCardResult[];
  /** "영웅 보장까지 n팩 · 전설 보장까지 m팩"(연 뒤 값) */
  pityLine: string;
  /** 가짜 결과(연출 확인용) — 화면 위에 표시 */
  preview?: boolean;
  /** 꺼졌다 켜서 다시 보여 주는 "열린 팩 결과" */
  replay?: boolean;
  /** 한 팩 더 버튼 문구(없으면 버튼 없음, 예: 골드 부족) */
  againLabel?: string;
}

export interface PackOpenActions {
  onDone(): void;
  onAgain?(): void;
}

export function renderPackOpen(info: PackOpenInfo, act: PackOpenActions): HTMLElement {
  const root = h('div', { cls: 'm1screen packopen' });
  const title = info.replay ? '열린 팩 결과' : '골드 카드팩';
  root.append(h('header', { cls: 'm1top' }, h('b', { cls: 'm1title', textContent: title }),
    ...(info.preview ? [h('span', { cls: 'badge pkprev', textContent: '연출 미리보기 · 가짜 결과 · 저장 안 됨' })] : []),
    h('span', { cls: 'm1grow' }), h('span', { cls: 'spity', textContent: info.pityLine })));

  let opened = 0;
  const foot = h('div', { cls: 'pofoot' });
  const all = h('button', { cls: 'primary', textContent: '모두 뒤집기' });
  const flips: (() => void)[] = [];
  const row = h('div', { cls: 'porow' }, ...info.cards.map((c, i) => {
    const tag = h('span', { cls: `potag ${c.outcome.kind}`, textContent: outcomeText(c.outcome) });
    const fc = flipCard(c.cardId, cardInfo(c.cardId).name, `팩 카드 ${i + 1}`, () => { opened++; slot.classList.add('open'); if (opened >= info.cards.length) done(); });
    flips.push(fc.flip);
    const slot = h('div', { cls: `poslot r-${c.rarity}` }, fc.el, h('span', { cls: 'porar', textContent: c.rarity }), tag);
    return slot;
  }));
  all.onclick = () => flips.forEach((f, i) => window.setTimeout(f, i * 220));
  foot.append(h('span', { cls: 'smuted', textContent: '카드를 탭해서 뒤집어요' }), h('span', { cls: 'm1grow' }), all);
  const done = (): void => {
    foot.replaceChildren(h('span', { cls: 'm1grow' }),
      ...(act.onAgain && info.againLabel ? [h('button', { textContent: info.againLabel, onclick: () => act.onAgain!() })] : []),
      h('button', { cls: 'primary', textContent: '확인', onclick: () => act.onDone() }));
  };
  root.append(row, foot);
  return root;
}

/** 1-E3 전 연출 확인용 가짜 결과: packOdds 칸 확률로 뽑고, 가진 장수로 새 카드/+1장/강화 재료를 정한다(저장 안 함) */
export function fakePackResult(odds: PackOdds, p: ProfileData, rnd: () => number = Math.random): PackCardResult[] {
  return odds.slots.map((slot, i) => {
    let x = rnd() * 100;
    const pick = slot.find((s) => (x -= s.p) < 0) ?? slot[slot.length - 1]!;
    const pool = odds.cards.filter((c) => c.rarity === pick.rarity && (i < odds.slots.length - 1 ? c.pSlot12 : c.pSlot3) > 0);
    const card = pool[Math.floor(rnd() * pool.length)] ?? odds.cards[0]!;
    const have = p.collection[card.cardId] ?? 0;
    const limit = card.rarity === '전설' ? 1 : 2;
    const outcome: PackOutcome = have === 0 ? { kind: 'new' } : have < limit ? { kind: 'copy' } : { kind: 'material' };
    return { cardId: card.cardId, rarity: card.rarity, outcome };
  });
}
