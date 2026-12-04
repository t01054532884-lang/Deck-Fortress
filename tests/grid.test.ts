import { describe, expect, it } from 'vitest';
import { defaultContent } from '../src/content';
import { distanceField, makeBlocked, nextStep, pathFrom, rotateFootprint, UNREACHABLE, distAt } from '../src/core/grid';
import type { Cell } from '../src/core/api';

const c = defaultContent();
const b = c.board;

describe('거리장·경로', () => {
  it('빈 보드: 입구→기지 직선 11칸, 대각선 없음', () => {
    const dist = distanceField(b, makeBlocked(b, []));
    const path = pathFrom(b, dist, b.spawn);
    expect(path).toHaveLength(12);
    expect(path[0]).toEqual([0, 3]);
    expect(path.at(-1)).toEqual([11, 3]);
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!;
      const [bx, by] = path[i]!;
      expect(Math.abs(ax - bx) + Math.abs(ay - by)).toBe(1);
    }
  });

  it('QA-020 같은 상태에서 반복 계산하면 같은 다음 칸·경로', () => {
    const walls: Cell[] = [[3, 3], [3, 2], [3, 4], [6, 1], [6, 2], [6, 3], [8, 5], [8, 4], [8, 3]];
    const runs = Array.from({ length: 5 }, () => {
      const dist = distanceField(b, makeBlocked(b, walls));
      return { path: pathFrom(b, dist, b.spawn), next: nextStep(b, dist, [2, 3]) };
    });
    for (const r of runs) expect(r).toEqual(runs[0]);
    const path = runs[0]!.path;
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1]!;
      const [bx, by] = path[i]!;
      expect(Math.abs(ax - bx) + Math.abs(ay - by)).toBe(1);
    }
  });

  it('동률 갈림길은 +x, −y, +y, −x 순서로 고른다', () => {
    // (2,3) 오른쪽을 막으면 위(−y)와 아래(+y)가 같은 거리 → −y 우선
    const dist = distanceField(b, makeBlocked(b, [[3, 3]]));
    expect(nextStep(b, dist, [2, 3])).toEqual([2, 2]);
  });

  it('완전 차단이면 입구 거리가 도달 불가', () => {
    const wall: Cell[] = Array.from({ length: 8 }, (_, y) => [5, y] as Cell);
    const dist = distanceField(b, makeBlocked(b, wall));
    expect(distAt(b, dist, b.spawn)).toBe(UNREACHABLE);
    expect(pathFrom(b, dist, b.spawn)).toEqual([]);
  });
});

describe('ㄴ자 회전 정규화', () => {
  const base = c.cards.get('C02')!.footprint;
  it('QA-013 90°씩 4회 회전하면 원래 면적, 항상 minX/minY=0', () => {
    const r0 = rotateFootprint(base, 0);
    expect(r0).toEqual([[0, 0], [0, 1], [1, 1]]);
    expect(rotateFootprint(base, 90)).toEqual([[0, 0], [1, 0], [0, 1]]);
    expect(rotateFootprint(base, 180)).toEqual([[0, 0], [1, 0], [1, 1]]);
    expect(rotateFootprint(base, 270)).toEqual([[1, 0], [0, 1], [1, 1]]);
    let cur = base;
    for (let i = 0; i < 4; i++) cur = rotateFootprint(cur, 90);
    expect(cur).toEqual(r0);
    for (const r of [0, 90, 180, 270] as const) {
      const fp = rotateFootprint(base, r);
      expect(Math.min(...fp.map((p) => p[0]))).toBe(0);
      expect(Math.min(...fp.map((p) => p[1]))).toBe(0);
    }
  });
});
