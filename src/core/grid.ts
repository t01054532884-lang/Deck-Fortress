// 격자·역방향 BFS 거리장·경로·설치 면적(기획서 8·9장). 순수 함수만.
import type { Cell, Rotation } from './api';
import type { BoardDef } from '../content/types';

export const UNREACHABLE = -1;

export const inBoard = (b: BoardDef, x: number, y: number): boolean => x >= 0 && y >= 0 && x < b.width && y < b.height;
export const cellIndex = (b: BoardDef, x: number, y: number): number => y * b.width + x;
export const sameCell = (a: Cell, c: Cell): boolean => a[0] === c[0] && a[1] === c[1];

/** 통행 불가 칸 표시(장애물 + 건물이 차지한 칸). */
export function makeBlocked(b: BoardDef, occupied: Iterable<Cell>): Uint8Array {
  const blocked = new Uint8Array(b.width * b.height);
  for (const [x, y] of b.obstacles) blocked[cellIndex(b, x, y)] = 1;
  for (const [x, y] of occupied) if (inBoard(b, x, y)) blocked[cellIndex(b, x, y)] = 1;
  return blocked;
}

/** 기지에서 모든 통행 칸까지 역방향 BFS. 이웃 순서는 board.neighborOrder(+x,−y,+y,−x) 고정. */
export function distanceField(b: BoardDef, blocked: Uint8Array): Int16Array {
  const dist = new Int16Array(b.width * b.height).fill(UNREACHABLE);
  const [cx, cy] = b.core;
  const queue = new Int32Array(b.width * b.height);
  let head = 0;
  let tail = 0;
  dist[cellIndex(b, cx, cy)] = 0;
  queue[tail++] = cellIndex(b, cx, cy);
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % b.width;
    const y = (i - x) / b.width;
    const d = dist[i]!;
    for (const [dx, dy] of b.neighborOrder) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBoard(b, nx, ny)) continue;
      const ni = cellIndex(b, nx, ny);
      if (blocked[ni] || dist[ni] !== UNREACHABLE) continue;
      dist[ni] = d + 1;
      queue[tail++] = ni;
    }
  }
  return dist;
}

export const distAt = (b: BoardDef, dist: Int16Array, c: Cell): number =>
  inBoard(b, c[0], c[1]) ? dist[cellIndex(b, c[0], c[1])]! : UNREACHABLE;

/** 다음 칸: neighborOrder 순서로 검사해 거리가 더 작은 첫 칸. 기지 또는 도달 불가면 null. */
export function nextStep(b: BoardDef, dist: Int16Array, c: Cell): Cell | null {
  const d = distAt(b, dist, c);
  if (d <= 0) return null;
  for (const [dx, dy] of b.neighborOrder) {
    const n: Cell = [c[0] + dx, c[1] + dy];
    const nd = distAt(b, dist, n);
    if (nd !== UNREACHABLE && nd < d) return n;
  }
  return null;
}

/** start→기지 경로(양 끝 포함). 도달 불가면 빈 배열. */
export function pathFrom(b: BoardDef, dist: Int16Array, start: Cell): Cell[] {
  if (distAt(b, dist, start) === UNREACHABLE) return [];
  const path: Cell[] = [start];
  let cur: Cell | null = start;
  while ((cur = nextStep(b, dist, cur))) path.push(cur);
  return path;
}

/**
 * 회전 정규화: 화면 좌표(y 아래)에서 시계 방향 90°씩 (x,y)→(−y,x) 후 minX/minY가 0이 되게 이동.
 * 결과는 x→y 순 정렬해 비교·저장이 안정적이게 한다.
 */
export function rotateFootprint(offsets: readonly Cell[], rotation: Rotation): Cell[] {
  let pts = offsets.map(([x, y]) => [x, y] as [number, number]);
  for (let r = 0; r < rotation / 90; r++) pts = pts.map(([x, y]) => [-y, x]);
  const minX = Math.min(...pts.map((p) => p[0]));
  const minY = Math.min(...pts.map((p) => p[1]));
  return pts
    .map(([x, y]) => [x - minX, y - minY] as Cell)
    .sort((a, c) => a[1] - c[1] || a[0] - c[0]);
}

export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];
export const isRotation = (r: unknown): r is Rotation => ROTATIONS.includes(r as Rotation);

export function footprintCells(anchor: Cell, offsets: readonly Cell[], rotation: Rotation): Cell[] {
  return rotateFootprint(offsets, rotation).map(([dx, dy]) => [anchor[0] + dx, anchor[1] + dy] as Cell);
}
