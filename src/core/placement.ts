// 설치 검증(기획서 5장 R07, 8장). 후보 사본에서 거리장을 계산하고 실제 상태는 건드리지 않는다.
import type { Cell, Rotation } from './api';
import type { CardDef, Content } from '../content/types';
import type { DomainState, StructureState } from './state';
import { cellIndex, distanceField, distAt, footprintCells, inBoard, isRotation, makeBlocked, pathFrom, sameCell, UNREACHABLE } from './grid';
import type { ReasonCode } from './reasons';

/** 건물이 차지한 칸(덫 포함 — 덫 칸에도 다른 건물은 못 짓는다). */
export const occupiedCells = (structures: readonly StructureState[]): Cell[] => structures.flatMap((st) => st.cells);

/** 통행을 막는 칸. 덫(kind 'trap')은 "모든 건물 통행 불가"의 예외라 빠진다. */
export const blockingCells = (content: Content, structures: readonly StructureState[]): Cell[] =>
  structures.filter((st) => content.cards.get(st.cardId)?.kind !== 'trap').flatMap((st) => st.cells);

export function currentDistance(content: Content, s: DomainState): Int16Array {
  return distanceField(content.board, makeBlocked(content.board, blockingCells(content, s.structures)));
}

export function currentPath(content: Content, s: DomainState): Cell[] {
  return pathFrom(content.board, currentDistance(content, s), content.board.spawn);
}

/** 입구별 경로(입구 1개 맵이면 [path]) */
export function currentPaths(content: Content, s: DomainState): Cell[][] {
  const d = currentDistance(content, s);
  return content.board.spawns.map((sp) => pathFrom(content.board, d, sp));
}

export type PlacementCheck =
  | { ok: true; cells: Cell[]; rotation: Rotation; path: Cell[] }
  | { ok: false; reason: ReasonCode; cells: Cell[]; path: Cell[]; blockedSpawn?: number[] };

/** 면적·점유·경로만 본다(보급·손패·상한은 commands에서). */
export function checkPlacement(content: Content, s: DomainState, card: CardDef, anchor: Cell, rotation: Rotation = 0): PlacementCheck {
  const b = content.board;
  if (!isRotation(rotation)) return { ok: false, reason: 'INVALID_TARGET', cells: [], path: [] };
  // ㄴ자 방벽은 면적 회전, 관통탑은 공격 방향으로 회전 값을 쓴다
  const rot: Rotation = card.rotatable || card.directional ? rotation : 0;
  const cells = footprintCells(anchor, card.footprint, rot);
  const occupied = makeBlocked({ ...b, obstacles: [] }, occupiedCells(s.structures));
  const obstacle = makeBlocked({ ...b }, []);
  for (const c of cells) {
    let reason: ReasonCode | undefined;
    if (!inBoard(b, c[0], c[1])) reason = 'OUT_OF_BOUNDS';
    else if (b.spawns.some((sp) => sameCell(c, sp))) reason = 'ON_SPAWN';
    else if (sameCell(c, b.core)) reason = 'ON_CORE';
    else if (obstacle[cellIndex(b, c[0], c[1])]) reason = 'OCCUPIED';
    else if (occupied[cellIndex(b, c[0], c[1])]) reason = 'OCCUPIED';
    if (reason) return { ok: false, reason, cells, path: [] };
  }
  if (card.trap?.forbidAdjacentToSpawnCore) {
    const near = (a: Cell, t: Cell) => Math.abs(a[0] - t[0]) + Math.abs(a[1] - t[1]) === 1;
    if (cells.some((c) => b.spawns.some((sp) => near(c, sp)) || near(c, b.core))) return { ok: false, reason: 'TRAP_NEAR_SPAWN_CORE', cells, path: [] };
  }
  const newBlocking = card.kind === 'trap' ? [] : cells;
  const dist = distanceField(b, makeBlocked(b, [...blockingCells(content, s.structures), ...newBlocking]));
  // 입구 2개 맵은 두 입구 모두 기지까지 길이 있어야 한다(M2 §9.2)
  const cut = b.spawns.map((sp, i) => (distAt(b, dist, sp) === UNREACHABLE ? i : -1)).filter((i) => i >= 0);
  // blockedSpawn은 paths처럼 입구 2개 맵에서만 붙인다
  if (cut.length) return b.spawns.length > 1 ? { ok: false, reason: 'BLOCKS_PATH', cells, path: [], blockedSpawn: cut } : { ok: false, reason: 'BLOCKS_PATH', cells, path: [] };
  return { ok: true, cells, rotation: rot, path: pathFrom(b, dist, b.spawn) };
}
