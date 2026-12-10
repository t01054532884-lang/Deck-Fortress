import { describe, expect, it } from 'vitest';
import { boardLen, boardPt, boxHitsCell, cellCenter, cellRect, fitBoard, inBoard, screenToCell } from './boardGeom';

// VIS-09: 판↔화면 변환 경계. 캔버스 사각형 = (left, top, width, height)
const COLS = 12, ROWS = 8;
const sizes: [string, number, number, number, number][] = [
  // 이름, 판 영역 w·h, 캔버스 화면 left·top(대표 장면 캡처 값)
  ['844x390', 540, 360, 12, 15],
  ['390x844', 372, 248, 9, 74],
  ['800x360', 516, 344, 10, 8],
  ['375x667', 360, 240, 8, 73],
];

describe('boardGeom', () => {
  for (const [name, w, h, left, top] of sizes) {
    const g = fitBoard(w, h, COLS, ROWS);
    const right = left + g.width, bottom = top + g.height;
    describe(name, () => {
      it('판 밖 4방향 1px은 null', () => {
        expect(screenToCell(g, left, top, left + g.width / 2, top - 1)).toBeNull();
        expect(screenToCell(g, left, top, left + g.width / 2, bottom + 1)).toBeNull();
        expect(screenToCell(g, left, top, left - 1, top + g.height / 2)).toBeNull();
        expect(screenToCell(g, left, top, right + 1, top + g.height / 2)).toBeNull();
        // 오른쪽·아래 경계선 자체(= 다음 칸 시작)도 판 밖
        expect(screenToCell(g, left, top, right, top + 1)).toBeNull();
        expect(screenToCell(g, left, top, left + 1, bottom)).toBeNull();
      });
      it('판 아래 옆면(캔버스 밖 box-shadow 2~7px)은 null', () => {
        for (const dy of [2, 4, 7]) expect(screenToCell(g, left, top, left + g.width / 2, bottom + dy)).toBeNull();
      });
      it('네 모서리 칸(1px 안쪽)', () => {
        expect(screenToCell(g, left, top, left, top)).toEqual([0, 0]);
        expect(screenToCell(g, left, top, right - 1, top)).toEqual([COLS - 1, 0]);
        expect(screenToCell(g, left, top, left, bottom - 1)).toEqual([0, ROWS - 1]);
        expect(screenToCell(g, left, top, right - 1, bottom - 1)).toEqual([COLS - 1, ROWS - 1]);
      });
      it('칸 가운데 → 같은 칸, 칸 사각형·inBoard 일치', () => {
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++) {
            const [cx, cy] = cellCenter(g, [x, y]);
            expect(screenToCell(g, left, top, left + cx, top + cy)).toEqual([x, y]);
            const [rx, ry, rw] = cellRect(g, [x, y], 2);
            expect(screenToCell(g, left, top, left + rx, top + ry)).toEqual([x, y]);
            expect(rw).toBe(g.cell - 4);
            expect(inBoard(g, [x, y])).toBe(true);
          }
        expect(inBoard(g, [-1, 0])).toBe(false);
        expect(inBoard(g, [COLS, 0])).toBe(false);
      });
    });
  }

  it('화면 회전 뒤에도 같은 칸(가로 844 ↔ 세로 390)', () => {
    const a = fitBoard(540, 360, COLS, ROWS), b = fitBoard(372, 248, COLS, ROWS);
    for (let y = 0; y < ROWS; y++)
      for (let x = 0; x < COLS; x++) {
        // 같은 칸 안 상대 위치(가운데·안쪽 25%·75%)가 회전 전후 같은 칸으로 간다
        for (const f of [0.25, 0.5, 0.75]) {
          const pa = screenToCell(a, 12, 15, 12 + (x + f) * a.cell, 15 + (y + f) * a.cell);
          const pb = screenToCell(b, 9, 74, 9 + (x + f) * b.cell, 74 + (y + f) * b.cell);
          expect(pa).toEqual([x, y]);
          expect(pb).toEqual(pa);
        }
      }
  });

  it('확대경 상자 겹침', () => {
    const g = fitBoard(540, 360, COLS, ROWS);
    expect(boxHitsCell(g, 0, 0, g.cell, [0, 0])).toBe(true);
    expect(boxHitsCell(g, 0, 0, g.cell, [1, 0])).toBe(false); // 맞닿기만 하면 안 겹침
    expect(boxHitsCell(g, g.cell * 0.5, 0, g.cell, [1, 0])).toBe(true);
  });

  it('그리기 좌표(boardPt)와 입력(screenToCell)이 같은 칸을 가리킨다', () => {
    for (const [, w, h, left, top] of sizes) {
      const g = fitBoard(w, h, COLS, ROWS);
      for (const [x, y] of [[0, 0], [COLS - 1, 0], [0, ROWS - 1], [COLS - 1, ROWS - 1], [5, 3]] as [number, number][]) {
        const [px, py] = boardPt(g, x + 0.5, y + 0.92); // 건물 발 위치
        expect(screenToCell(g, left, top, left + px, top + py)).toEqual([x, y]);
        expect(boardPt(g, x + 0.5, y + 0.5)).toEqual(cellCenter(g, [x, y]));
      }
      expect(boardLen(g, 1.5)).toBe(g.cell * 1.5);
    }
  });
});
