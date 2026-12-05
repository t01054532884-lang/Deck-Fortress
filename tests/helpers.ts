import { defaultContent } from '../src/content';
import { DeckFortressGame } from '../src/core/game';
import { makeSave } from '../src/core/save';
import type { DomainState } from '../src/core/state';
import type { Cell, Command } from '../src/core/api';

export const content = defaultContent();
let seq = 0;
export const cid = () => `cmd-${++seq}`;

export const newGame = (seed = 1) => DeckFortressGame.create(content, seed);

/** 임의 준비 상태에서 시작하는 게임(저장 경로를 그대로 통과). */
export function gameFromState(mut: (s: DomainState) => void, seed = 1): DeckFortressGame {
  const s = newGame(seed).debugState();
  mut(s);
  return DeckFortressGame.restore(content, makeSave(content, 'PrepCheckpoint', s, [], []));
}

export const handOf = (g: DeckFortressGame) => g.debugState().zones.hand;
export const cardOf = (g: DeckFortressGame, instanceId: string) => g.debugState().cards.find((c) => c.instanceId === instanceId)!.cardId;
/** 손패에서 cardId 카드 인스턴스 하나. */
export const findInHand = (g: DeckFortressGame, cardId: string) => handOf(g).find((id) => cardOf(g, id) === cardId);

export const play = (g: DeckFortressGame, instanceId: string, cell?: Cell, extra: Partial<Extract<Command, { kind: 'playCard' }>> = {}) =>
  g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: instanceId, ...(cell ? { cell } : {}), ...extra });

/** 모든 카드를 원하는 손패로 재배치(나머지는 뽑기 더미, 순서 유지). */
export function arrange(s: DomainState, z: { hand: string[]; discard?: string[]; pending?: string[]; draw?: string[] }) {
  const used = new Set([...z.hand, ...(z.discard ?? []), ...(z.pending ?? []), ...(z.draw ?? [])]);
  s.zones = {
    hand: z.hand,
    discard: z.discard ?? [],
    pending: z.pending ?? [],
    draw: z.draw ?? s.cards.map((c) => c.instanceId).filter((id) => !used.has(id)),
  };
}
/** cardId → 그 카드의 인스턴스 ID들 */
export const instancesOf = (s: DomainState, cardId: string) => s.cards.filter((c) => c.cardId === cardId).map((c) => c.instanceId);
