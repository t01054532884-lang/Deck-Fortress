// 설치 검증(기획서 5장 R07, 8장). 후보 사본에서 거리장을 계산하고 실제 상태는 건드리지 않는다.
import type { Cell, Rotation } from './api';
import type { CardDef, Content } from '../content/types';
import type { DomainState, StructureState } from './state';
import { cellIndex, distanceField, distAt, footprintCells, inBoard, isRotation, makeBlocked, pathFrom, sameCell, UNREACHABLE } from './grid';
import type { ReasonCode } from './reasons';

export const occupiedCells = (structures: readonly StructureState[]): Cell[] => structures.flatMap((st) => st.cells);

export function currentDistance(content: Content, s: DomainState): Int16Array {
  return distanceField(content.board, makeBlocked(content.board, occupiedCells(s.structures)));
}

export function currentPath(content: Content, s: DomainState): Cell[] {
  return pathFrom(content.board, currentDistance(content, s), content.board.spawn);
}

export type PlacementCheck =
  | { ok: true; cells: Cell[]; rotation: Rotation; path: Cell[] }
  | { ok: false; reason: ReasonCode; cells: Cell[]; path: Cell[] };

/** 면적·점유·경로만 본다(보급·손패·상한은 commands에서). */
export function checkPlacement(content: Content, s: DomainState, card: CardDef, anchor: Cell, rotation: Rotation = 0): PlacementCheck {
  const b = content.board;
  if (!isRotation(rotation)) return { ok: false, reason: 'INVALID_TARGET', cells: [], path: [] };
  const rot: Rotation = card.rotatable ? rotation : 0;
  const cells = footprintCells(anchor, card.footprint, rot);
  const occupied = makeBlocked({ ...b, obstacles: [] }, occupiedCells(s.structures));
  const obstacle = makeBlocked({ ...b }, []);
  for (const c of cells) {
    let reason: ReasonCode | undefined;
    if (!inBoard(b, c[0], c[1])) reason = 'OUT_OF_BOUNDS';
    else if (sameCell(c, b.spawn)) reason = 'ON_SPAWN';
    else if (sameCell(c, b.core)) reason = 'ON_CORE';
    else if (obstacle[cellIndex(b, c[0], c[1])]) reason = 'OCCUPIED';
    else if (occupied[cellIndex(b, c[0], c[1])]) reason = 'OCCUPIED';
    if (reason) return { ok: false, reason, cells, path: [] };
  }
  const dist = distanceField(b, makeBlocked(b, [...occupiedCells(s.structures), ...cells]));
  if (distAt(b, dist, b.spawn) === UNREACHABLE) return { ok: false, reason: 'BLOCKS_PATH', cells, path: [] };
  return { ok: true, cells, rotation: rot, path: pathFrom(b, dist, b.spawn) };
}
