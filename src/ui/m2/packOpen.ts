// 2-E3 팩 여는 화면(가로 844×390 기준). 명세 §2.5: 결과는 이미 저장된 뒤 연출만 한다(뒷면 3장 → 하나씩 뒤집기).
// 뒤집힌 카드 아래에 "새 카드 / +1장 / 강화 재료 / 조각 +n"(§3). 카드 부품은 2-E 결과 화면(flipCard)을 같이 쓴다.
// 데이터 = 코어 storyService.openPack 결과(이미 저장됨) 또는 다시 켰을 때 profile.pack.pending.
import type { PackCardResult } from '../../core/api';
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

/** 새 카드가 들어올 때 결과(§3) 문구 */
export function outcomeText(c: PackCardResult): string {
  switch (c.outcome) {
    case 'new': return '새 카드';
    case 'copy': return '+1장';
    case 'material': return '강화 재료';
    case 'shards': return `조각 +${c.shards ?? 0}`;
  }
}

export interface PackOpenInfo {
  cards: PackCardResult[];
  /** "영웅 보장까지 n팩 · 전설 보장까지 m팩"(연 뒤 값) */
  pityLine: string;
  /** 천장 때문에 3번째 칸이 바뀜 */
  pityHit?: 'hero' | 'legend';
  /** 꺼졌다 켜서 다시 보여 주는 "열린 팩 결과" */
  replay?: boolean;
  /** 머리 제목(기본 '골드 카드팩' / 다시 켬 '열린 팩 결과') */
  title?: string;
  /** 한 팩 더 버튼 문구(없으면 버튼 없음, 예: 골드 부족) */
  againLabel?: string;
}

export interface PackOpenActions {
  onDone(): void;
  onAgain?(): void;
  /** 새 카드가 있을 때 "덱 편집"(새 카드 NEW 표시) */
  onDeck?(): void;
}

export function renderPackOpen(info: PackOpenInfo, act: PackOpenActions): HTMLElement {
  const root = h('div', { cls: 'm1screen packopen' });
  const title = info.title ?? (info.replay ? '열린 팩 결과' : '골드 카드팩');
  root.append(h('header', { cls: 'm1top' }, h('b', { cls: 'm1title', textContent: title }),
    ...(info.pityHit ? [h('span', { cls: 'badge pkpity', textContent: info.pityHit === 'legend' ? '전설 보장!' : '영웅 보장!' })] : []),
    h('span', { cls: 'm1grow' }), h('span', { cls: 'spity', textContent: info.pityLine })));

  let opened = 0;
  const foot = h('div', { cls: 'pofoot' });
  const all = h('button', { cls: 'primary', textContent: '모두 뒤집기' });
  const flips: (() => void)[] = [];
  const row = h('div', { cls: 'porow' }, ...info.cards.map((c, i) => {
    const tag = h('span', { cls: `potag ${c.outcome}`, textContent: outcomeText(c) });
    const fc = flipCard(c.cardId, cardInfo(c.cardId).name, `팩 카드 ${i + 1}`, () => { opened++; slot.classList.add('open'); if (opened >= info.cards.length) done(); });
    flips.push(fc.flip);
    const slot = h('div', { cls: `poslot r-${c.rarity}` }, fc.el, h('span', { cls: 'porar', textContent: c.rarity }), tag);
    return slot;
  }));
  all.onclick = () => flips.forEach((f, i) => window.setTimeout(f, i * 220));
  foot.append(h('span', { cls: 'smuted', textContent: '카드를 탭해서 뒤집어요' }), h('span', { cls: 'm1grow' }), all);
  const done = (): void => {
    foot.replaceChildren(h('span', { cls: 'm1grow' }),
      ...(act.onDeck && info.cards.some((c) => c.outcome === 'new') ? [h('button', { textContent: '덱 편집', onclick: () => act.onDeck!() })] : []),
      ...(act.onAgain && info.againLabel ? [h('button', { textContent: info.againLabel, onclick: () => act.onAgain!() })] : []),
      h('button', { cls: 'primary', textContent: '확인', onclick: () => act.onDone() }));
  };
  root.append(row, foot);
  return root;
}

