import { describe, expect, it } from 'vitest';
import type { Cell, PlacementPreview } from '../core/api';
import { ribbon } from './board3dPath';
import { PILL_COLOR, PREVIEW_BAND_COLORS, pathPreview } from './pathPreview';

const line = (y: number, x0: number, x1: number): Cell[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y] as Cell);
const cur = line(3, 0, 11); // 입구 (0,3) → 기지 (11,3), 12칸
// 고른 칸 (8,3)에 방벽: 한 줄 위로 돌아감 → 14칸(+2)
const detour: Cell[] = [...line(3, 0, 7), [7, 2], [8, 2], [9, 2], [9, 3], [10, 3], [11, 3]];
const ghost = (p: Partial<PlacementPreview>): PlacementPreview => ({ valid: true, cells: [[8, 3]], path: cur, ...p });

describe('길 미리보기(B1, 2D·3D 같은 규칙)', () => {
  it('경로가 같으면 띠도 글자도 없다', () => {
    expect(pathPreview([cur], ghost({}))).toEqual({ bands: [], pills: [] });
    expect(pathPreview([cur], null)).toEqual({ bands: [], pills: [] });
  });
  it('길어지면 하늘색 띠 + "+n칸"(기지 3칸 앞)', () => {
    const r = pathPreview([cur], ghost({ path: detour }));
    expect(r.bands).toEqual([{ path: detour, color: PREVIEW_BAND_COLORS[0], spawn: 0 }]);
    expect(r.pills).toEqual([{ cell: detour[detour.length - 3], text: '+2칸', color: PILL_COLOR.longer, stack: 0 }]);
  });
  it('짧아지면 주황 "−n칸"', () => {
    const r = pathPreview([detour], ghost({ path: cur }));
    expect(r.pills[0]).toMatchObject({ text: '−2칸', color: PILL_COLOR.shorter });
  });
  it('입구 2개: 입구마다 글자(0도 표시), 입구 2 띠는 입구 1 길과 만나는 칸까지', () => {
    const cur2: Cell[] = [[5, 7], [5, 6], [5, 5], [5, 4], [5, 3], [6, 3]];
    const pv2: Cell[] = [[5, 7], [4, 7], [4, 6], [4, 5], [4, 4], [4, 3], [5, 3]];
    const r = pathPreview([cur, cur2], ghost({ path: cur, paths: [cur, pv2] }));
    expect(r.bands).toHaveLength(1);
    expect(r.bands[0]!.spawn).toBe(1);
    expect(r.bands[0]!.path.at(-1)).toEqual([4, 3]); // 입구 1 길(줄 3)에 처음 닿는 칸에서 끊김
    expect(r.pills.map((p) => p.text)).toEqual(['입구1 +0', '입구2 +1칸']);
    expect(r.pills.map((p) => p.stack)).toEqual([0, 1]);
  });
  it('길을 막으면 빨강 "길 막힘"(막히는 입구 번호)', () => {
    const r = pathPreview([cur], ghost({ valid: false, reason: 'BLOCKS_PATH', blockedSpawn: [0] }));
    expect(r.bands).toEqual([]);
    expect(r.pills).toEqual([{ cell: [8, 3], text: '길 막힘 · 입구 1', color: PILL_COLOR.blocked, stack: 0 }]);
  });
});

describe('3D 띠 모양', () => {
  it('칸마다 점 2개(양쪽), 바닥 위 0.02, 꺾이는 칸은 1.41배(마이터)', () => {
    const g = ribbon(detour);
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(detour.length * 2);
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(0.02);
    const half = (i: number): number => Math.hypot(pos.getX(i * 2) - pos.getX(i * 2 + 1), pos.getZ(i * 2) - pos.getZ(i * 2 + 1)) / 2;
    expect(half(2)).toBeCloseTo(0.23); // 곧은 칸
    expect(half(7)).toBeCloseTo(0.23 * Math.SQRT2, 2); // (7,3)→(7,2) 꺾임
    expect(g.getIndex()!.count).toBe((detour.length - 1) * 6);
    const along = g.getAttribute('along');
    expect(along.getX(pos.count - 1)).toBeCloseTo(detour.length - 1); // 길 끝까지 칸 거리
  });
});
