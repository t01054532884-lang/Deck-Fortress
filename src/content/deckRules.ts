// 출발 덱 규칙(기획서 6장, QA-001~003). 덱 "저장" 가능과 "출발" 가능을 분리한다.
import type { Content, DeckEntry } from './types';

export type DeckIssueCode =
  | 'unknown_card' | 'card_not_unlocked' | 'too_many_copies' | 'deck_too_small' | 'deck_too_large'
  | 'too_few_attack' | 'too_few_construction' | 'too_many_tactics';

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

export function checkDeck(content: Content, deck: readonly DeckEntry[], unlocked: Iterable<string> = content.usableCardIds): DeckCheck {
  const unlockedSet = new Set(unlocked);
  const rules = content.balance.deck;
  const issues: DeckIssue[] = [];
  const counts = new Map<string, number>();
  for (const e of deck) counts.set(e.cardId, (counts.get(e.cardId) ?? 0) + e.count);

  const summary: DeckSummary = { total: 0, byKind: { tower: 0, construction: 0, tactic: 0, support: 0, trap: 0 }, averageCost: 0 };
  let costSum = 0;
  let saveBlocked = false;
  for (const [cardId, n] of counts) {
    const def = content.cards.get(cardId);
    if (!def) { issues.push({ code: 'unknown_card', cardId, message: `알 수 없는 카드 ${cardId}` }); saveBlocked = true; continue; }
    if (!unlockedSet.has(cardId)) { issues.push({ code: 'card_not_unlocked', cardId, message: `${def.name}: 해금되지 않은 카드` }); saveBlocked = true; }
    if (n > rules.maxCopies) issues.push({ code: 'too_many_copies', cardId, message: `${def.name}: 같은 카드는 최대 ${rules.maxCopies}장 (${n}장)` });
    summary.total += n;
    summary.byKind[def.kind] += n;
    costSum += def.cost * n;
  }
  summary.averageCost = summary.total ? costSum / summary.total : 0;

  if (summary.total < rules.min) issues.push({ code: 'deck_too_small', message: `덱은 최소 ${rules.min}장 (${summary.total}장)` });
  if (summary.total > rules.max) issues.push({ code: 'deck_too_large', message: `덱은 최대 ${rules.max}장 (${summary.total}장)` });
  if (summary.byKind.tower < rules.minAttackCards) issues.push({ code: 'too_few_attack', message: `공격 타워 카드 최소 ${rules.minAttackCards}장 (${summary.byKind.tower}장)` });
  if (summary.byKind.construction < rules.minConstructionCards) issues.push({ code: 'too_few_construction', message: `건설 카드 최소 ${rules.minConstructionCards}장 (${summary.byKind.construction}장)` });
  if (summary.byKind.tactic > rules.maxTactics) issues.push({ code: 'too_many_tactics', message: `전술 카드 최대 ${rules.maxTactics}장 (${summary.byKind.tactic}장)` });

  return { summary, canSave: !saveBlocked, canDepart: issues.length === 0, issues };
}
