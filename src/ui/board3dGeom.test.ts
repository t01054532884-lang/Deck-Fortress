import { describe, expect, it } from 'vitest';
import { boardToScreen, makeCamera, pickCell } from './board3dGeom';

// 3D 시험: "그리기 위치 = 탭 칸"(boardGeom.test와 같은 4크기). 3D 캔버스는 판 영역 전체(w×h)를 쓴다.
const COLS = 12, ROWS = 8;
const sizes: [string, number, number][] = [
  ['844x390', 540, 360],
  ['390x844', 372, 248],
  ['800x360', 516, 344],
  ['375x667', 360, 240],
];

describe('board3dGeom', () => {
  for (const [name, w, h] of sizes) {
    const cam = makeCamera(w, h, COLS, ROWS);
    describe(name, () => {
      it('칸 가운데(타일 윗면)를 그린 화면 위치를 탭하면 같은 칸', () => {
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++) {
            const [sx, sy] = boardToScreen(cam, w, h, x + 0.5, y + 0.5);
            expect(pickCell(cam, w, h, sx, sy, COLS, ROWS)).toEqual([x, y]);
          }
      });
      it('칸 안쪽 네 귀(0.1칸 안)도 같은 칸 — 칸 경계가 원근에서도 어긋나지 않음', () => {
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++)
            for (const [dx, dy] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]] as const) {
              const [sx, sy] = boardToScreen(cam, w, h, x + dx, y + dy);
              expect(pickCell(cam, w, h, sx, sy, COLS, ROWS)).toEqual([x, y]);
            }
      });
      it('판 네 모서리가 화면 안(가장자리 여백 안)에 있고, 판 밖 탭은 null', () => {
        for (const [bx, by] of [[0, 0], [COLS, 0], [0, ROWS], [COLS, ROWS]] as const) {
          const [sx, sy] = boardToScreen(cam, w, h, bx, by);
          expect(sx).toBeGreaterThanOrEqual(0); expect(sx).toBeLessThanOrEqual(w);
          expect(sy).toBeGreaterThanOrEqual(0); expect(sy).toBeLessThanOrEqual(h);
        }
        const [ox, oy] = boardToScreen(cam, w, h, -0.3, ROWS / 2);
        expect(pickCell(cam, w, h, ox, oy, COLS, ROWS)).toBeNull();
        expect(pickCell(cam, w, h, 2, 2, COLS, ROWS)).toBeNull(); // 화면 왼쪽 위 구석 = 판 밖 하늘
      });
      it('가장 작은 칸(뒤쪽 줄)도 손가락 크기 확인용 값: 화면 너비 px', () => {
        const [a] = boardToScreen(cam, w, h, 0, 0), [b] = boardToScreen(cam, w, h, 1, 0);
        const [c] = boardToScreen(cam, w, h, 0, ROWS), [d] = boardToScreen(cam, w, h, 1, ROWS);
        // 뒤쪽 칸은 앞쪽보다 작지만 앞쪽의 75% 이상(시야각 30°라 원근이 약함)
        expect((b - a) / (d - c)).toBeGreaterThan(0.75);
      });
    });
  }
});
