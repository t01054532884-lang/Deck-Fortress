// 출발 덱 규칙. 덱 "저장" 가능과 "출발" 가능을 분리한다.
// - prototype(기획서 6장, QA-001~003): 12~18장, 같은 카드 3장 — G1 테스트 메뉴용
// - story(M1-착수-준비 §2): 덱 칸 수와 정확히 같은 장수, 같은 카드 2장, 전설 1장, 가진 장수까지만
import type { Content, DeckEntry } from './types';

export type DeckIssueCode =
  | 'unknown_card' | 'card_not_unlocked' | 'too_many_copies' | 'deck_too_small' | 'deck_too_large'
  | 'too_few_attack' | 'too_few_construction' | 'too_many_tactics'
  | 'deck_size_mismatch' | 'not_owned' | 'too_many_legendary';

export interface DeckIssue { code: DeckIssueCode; message: string; cardId?: string }

export interface DeckSummary {
  total: number;
  byKind: { tower: number; construction: number; tactic: number; support: number; trap: number };
  averageCost: number;
}

export interface DeckCheck {
  summary: DeckSummary;
  /** 저장은 알 수 없는 카드·잠긴 카드만 막는다(편집 중 미완성 덱은 저장 가능). */
  canSave: boolean;
  canDepart: boolean;
  issues: DeckIssue[];
}

export type DeckRule = 'prototype' | 'story';

export interface DeckCheckOptions {
  rule?: DeckRule;
  /** story: 덱 칸 수(정확히 이 장수여야 함). 생략하면 storyDeck.slotsStart */
  slots?: number;
  /** story: 가진 장수(cardId → 복사본 수). 생략하면 소유 검사 안 함 */
  owned?: Readonly<Record<string, number>>;
  /** 쓸 수 있는 카드(기본 content.usableCardIds) */
  unlocked?: Iterable<string>;
}

export function checkDeck(content: Content, deck: readonly DeckEntry[], opts: DeckCheckOptions | Iterable<string> = {}): DeckCheck {
  // 예전 호출 checkDeck(content, deck, unlockedIds)도 받는다
  const o: DeckCheckOptions = Array.isArray(opts) || opts instanceof Set ? { unlocked: opts as Iterable<string> } : (opts as DeckCheckOptions);
  const rule: DeckRule = o.rule ?? 'prototype';
  const unlockedSet = new Set(o.unlocked ?? content.usableCardIds);
  const proto = content.balance.deck;
  const story = content.balance.storyDeck;
  const maxCopies = rule === 'story' ? story.maxCopies : proto.maxCopies;
  const comp = rule === 'story' ? story : proto;
  const issues: DeckIssue[] = [];
  const counts = new Map<string, number>();
  for (const e of deck) counts.set(e.cardId, (counts.get(e.cardId) ?? 0) + e.count);

  const summary: DeckSummary = { total: 0, byKind: { tower: 0, construction: 0, tactic: 0, support: 0, trap: 0 }, averageCost: 0 };
  let costSum = 0;
  let saveBlocked = false;
  let legendary = 0;
  for (const [cardId, n] of counts) {
    const def = content.cards.get(cardId);
    if (!def) { issues.push({ code: 'unknown_card', cardId, message: `알 수 없는 카드 ${cardId}` }); saveBlocked = true; continue; }
    if (!unlockedSet.has(cardId)) { issues.push({ code: 'card_not_unlocked', cardId, message: `${def.name}: 해금되지 않은 카드` }); saveBlocked = true; }
    if (n > maxCopies) issues.push({ code: 'too_many_copies', cardId, message: `${def.name}: 같은 카드는 최대 ${maxCopies}장 (${n}장)` });
    if (rule === 'story' && o.owned) {
      const have = o.owned[cardId] ?? 0;
      if (n > have) issues.push({ code: 'not_owned', cardId, message: `${def.name}: 가진 장수보다 많이 넣었어요 (가짐 ${have}장)` });
    }
    if (def.rarity === story.legendaryRarity) legendary += n;
    summary.total += n;
    summary.byKind[def.kind] += n;
    costSum += def.cost * n;
  }
  summary.averageCost = summary.total ? costSum / summary.total : 0;

  if (rule === 'story') {
    const slots = o.slots ?? story.slotsStart;
    if (summary.total !== slots) issues.push({ code: 'deck_size_mismatch', message: `덱은 정확히 ${slots}장이어야 해요 (지금 ${summary.total}장)` });
    if (legendary > story.maxLegendary) issues.push({ code: 'too_many_legendary', message: `전설 카드는 덱에 ${story.maxLegendary}장까지 (${legendary}장)` });
  } else {
    if (summary.total < proto.min) issues.push({ code: 'deck_too_small', message: `덱은 최소 ${proto.min}장 (${summary.total}장)` });
    if (summary.total > proto.max) issues.push({ code: 'deck_too_large', message: `덱은 최대 ${proto.max}장 (${summary.total}장)` });
  }
  if (summary.byKind.tower < comp.minAttackCards) issues.push({ code: 'too_few_attack', message: `공격 타워 카드 최소 ${comp.minAttackCards}장 (${summary.byKind.tower}장)` });
  if (summary.byKind.construction < comp.minConstructionCards) issues.push({ code: 'too_few_construction', message: `건설 카드 최소 ${comp.minConstructionCards}장 (${summary.byKind.construction}장)` });
  if (summary.byKind.tactic > comp.maxTactics) issues.push({ code: 'too_many_tactics', message: `전술 카드 최대 ${comp.maxTactics}장 (${summary.byKind.tactic}장)` });

  return { summary, canSave: !saveBlocked, canDepart: issues.length === 0, issues };
}
