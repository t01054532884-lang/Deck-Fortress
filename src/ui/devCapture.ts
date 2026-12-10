// VIS 비교 캡처 전용(개발 메뉴에서만). docs/plan/전장개선/대표스테이지.md 2장 고정값.
// 배치 덮어쓰기: 보급·손패를 무시하고 고정 배치를 놓는다(관리자 승인 2026-12-09). 전투 결과 비교에는 쓰지 않는다.
// 엔진 규칙(설치 가능 판정·경로)은 그대로 거친다: 칸마다 그 카드를 손패로 바꿔 넣고 보급을 채운 저장으로 복원한 뒤 playCard.
import { contentForStage, createGameFactory, defaultContent, type DeckFortressGame } from '../core';
import { makeSave } from '../core/save';
import type { DomainState } from '../core/state';
import type { Cell, Rotation } from '../core/api';

export const VIS_STAGE = '1-3';
export const VIS_SEED = 7;
const VIS_DECK = { C01: 2, C02: 1, C03: 2, C04: 2, C06: 2, C05: 1 } as const;
/** 순서대로 놓는 고정 배치 7장 */
export const VIS_PLACEMENTS: { cardId: string; cell: Cell; rotation?: Rotation }[] = [
  { cardId: 'C01', cell: [6, 2] },
  { cardId: 'C01', cell: [6, 3] },
  { cardId: 'C02', cell: [9, 2], rotation: 0 as Rotation },
  { cardId: 'C03', cell: [3, 2] },
  { cardId: 'C04', cell: [7, 3] },
  { cardId: 'C05', cell: [5, 6] },
  { cardId: 'C06', cell: [8, 5] },
];
/** 후보 화면: 2번째 화염탑을 이 칸에 미리보기(엔진이 막으면 다음 칸) */
export const VIS_CANDIDATE: { cardId: string; cells: Cell[] } = { cardId: 'C04', cells: [[8, 4], [9, 4]] };

// 개발 메뉴에서 누를 때만 만든다(제출 빌드 시작 비용 없음)
let content!: ReturnType<typeof defaultContent>;
let factory!: ReturnType<typeof createGameFactory>;
let seq = 0;

/** 그 카드를 손패에 넣고(손패 한 장과 자리 바꿈) 보급을 채운 새 게임으로 복원 */
function withInHand(g: DeckFortressGame, cardId: string, supply?: number): { game: DeckFortressGame; inst: string } {
  const s = JSON.parse(JSON.stringify(g.debugState())) as DomainState;
  const ids = new Set(s.cards.filter((c) => c.cardId === cardId).map((c) => c.instanceId));
  let inst = s.zones.hand.find((i) => ids.has(i));
  if (!inst) {
    for (const z of ['draw', 'discard', 'pending'] as const) {
      const k = s.zones[z].findIndex((i) => ids.has(i));
      if (k < 0) continue;
      inst = s.zones[z][k]!;
      const out = s.zones.hand.findIndex((i) => !ids.has(i));
      if (out >= 0) { s.zones[z][k] = s.zones.hand[out]!; s.zones.hand[out] = inst; } else { s.zones[z].splice(k, 1); s.zones.hand.push(inst); }
      break;
    }
  }
  if (!inst) throw new Error(`덱에 남은 ${cardId} 없음`);
  s.supply = supply ?? content.balance.economy.totalCap;
  return { game: factory.restore(makeSave(content, 'PrepCheckpoint', s, [], [])), inst };
}

/** 1-3 · seed 7 · 기준 덱 · 고정 배치 7장까지 놓은 준비 화면(W1 전) */
export function visScene(): DeckFortressGame {
  content ??= contentForStage(defaultContent(), VIS_STAGE);
  factory ??= createGameFactory(content, { skipDeckRules: true });
  let g = factory.newGameWithDeck(VIS_SEED, Object.entries(VIS_DECK).map(([cardId, count]) => ({ cardId, count })));
  const supply0 = g.view().supply;
  for (const p of VIS_PLACEMENTS) {
    const r = withInHand(g, p.cardId);
    g = r.game;
    const res = g.execute({ kind: 'playCard', commandId: `vis-${++seq}`, cardInstanceId: r.inst, cell: p.cell, ...(p.rotation !== undefined ? { rotation: p.rotation } : {}) });
    if (!res.ok) throw new Error(`배치 실패 ${p.cardId} (${p.cell.join(',')}): ${JSON.stringify(res)}`);
  }
  // 남은 덱(화살·화염·서리 각 1장)을 모두 손패로 — 후보용 화염탑 2번째 장 포함. 보급은 처음 값으로(화면 숫자가 실제 W1과 같게)
  const s = JSON.parse(JSON.stringify(g.debugState())) as DomainState;
  s.zones.hand.push(...s.zones.draw);
  s.zones.draw = [];
  s.supply = Math.max(supply0, 3);
  return factory.restore(makeSave(content, 'PrepCheckpoint', s, [], []));
}

/** VIS-02 A4: 카드 프레임 5종 비교용 — 1-3 빈 판, 손패 = 종류별 1장 + 영웅 1장, 보급 2(영웅은 '보급 −2'로 보이게) */
export const VIS_FRAME_HAND = ['C03', 'C01', 'R04', 'C12', 'C09', 'H01'];
export function visFrameScene(): DeckFortressGame {
  content ??= contentForStage(defaultContent(), VIS_STAGE);
  factory ??= createGameFactory(content, { skipDeckRules: true });
  const g = factory.newGameWithDeck(VIS_SEED, VIS_FRAME_HAND.map((cardId) => ({ cardId, count: 1 })));
  const s = JSON.parse(JSON.stringify(g.debugState())) as DomainState;
  const order = (i: string) => VIS_FRAME_HAND.indexOf(s.cards.find((c) => c.instanceId === i)!.cardId);
  s.zones.hand = [...s.zones.hand, ...s.zones.draw, ...s.zones.discard].sort((a, b) => order(a) - order(b));
  s.zones.draw = []; s.zones.discard = [];
  s.supply = 2;
  return factory.restore(makeSave(content, 'PrepCheckpoint', s, [], []));
}

/** VIS-05 B1: 입구 2개 맵(2-3) 빈 판 + 기준 덱 전부 손패(입구별 +n 캡처용). 저장 안 함 */
export function visStageScene(stageId: string): DeckFortressGame {
  const ct = contentForStage(defaultContent(), stageId);
  const f = createGameFactory(ct, { skipDeckRules: true });
  const g = f.newGameWithDeck(VIS_SEED, Object.entries(VIS_DECK).map(([cardId, count]) => ({ cardId, count })));
  const s = JSON.parse(JSON.stringify(g.debugState())) as DomainState;
  s.zones.hand.push(...s.zones.draw, ...s.zones.discard);
  s.zones.draw = []; s.zones.discard = [];
  s.supply = ct.balance.economy.totalCap;
  return f.restore(makeSave(ct, 'PrepCheckpoint', s, [], []));
}
