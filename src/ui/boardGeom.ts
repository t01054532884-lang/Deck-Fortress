// VIS-09 출하 조건: 판(칸) ↔ 화면(px) 변환을 DOM 없는 순수 함수로. 그리기·입력(cellAt)·확대경·고스트·사거리가 모두 이것을 쓴다.
// 판 옆면·그림자(VIS-06 C1)는 캔버스 밖 box-shadow라 판 사각형에 들어가지 않는다 → 옆면을 누르면 null.
import type { Cell } from '../core/api';

export interface BoardGeom { cell: number; cols: number; rows: number }

/** 주어진 영역(CSS px)에 12:8 판을 정수 칸 크기로 맞춘다 */
export function fitBoard(w: number, h: number, cols: number, rows: number): BoardGeom & { width: number; height: number } {
  const cell = Math.max(1, Math.floor(Math.min(w / cols, h / rows)));
  return { cell, cols, rows, width: cell * cols, height: cell * rows };
}

/** 화면 좌표 → 칸. left/top = 판(캔버스) 사각형의 화면 위치. 판 밖이면 null */
export function screenToCell(g: BoardGeom, left: number, top: number, clientX: number, clientY: number): Cell | null {
  const x = Math.floor((clientX - left) / g.cell);
  const y = Math.floor((clientY - top) / g.cell);
  return x >= 0 && y >= 0 && x < g.cols && y < g.rows ? [x, y] : null;
}

/** 칸 → 판 안 px(왼쪽 위). inset만큼 안쪽으로 */
export function cellRect(g: BoardGeom, c: Cell, inset = 0): [number, number, number, number] {
  return [c[0] * g.cell + inset, c[1] * g.cell + inset, g.cell - 2 * inset, g.cell - 2 * inset];
}

/** 칸 가운데(판 안 px) */
export function cellCenter(g: BoardGeom, c: Cell): [number, number] {
  return [(c[0] + 0.5) * g.cell, (c[1] + 0.5) * g.cell];
}

export const inBoard = (g: BoardGeom, c: Cell): boolean => c[0] >= 0 && c[1] >= 0 && c[0] < g.cols && c[1] < g.rows;

/** 판 안 px 사각형(x, y, 한 변 size)이 칸과 겹치는지(확대경 자리 고르기) */
export function boxHitsCell(g: BoardGeom, x: number, y: number, size: number, c: Cell): boolean {
  const s = g.cell;
  return x < (c[0] + 1) * s && x + size > c[0] * s && y < (c[1] + 1) * s && y + size > c[1] * s;
}

/** 판 좌표(칸 단위, 소수 가능: 칸 가운데 = x + 0.5) → 판 안 px. 건물·적·흙길·효과 그리기가 모두 이것을 쓴다 */
export function boardPt(g: BoardGeom, x: number, y: number): [number, number] {
  return [x * g.cell, y * g.cell];
}

/** 칸 단위 길이(반지름·사거리·두께) → px */
export const boardLen = (g: BoardGeom, v: number): number => v * g.cell;
