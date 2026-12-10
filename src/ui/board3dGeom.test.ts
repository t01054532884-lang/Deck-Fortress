import { describe, expect, it } from 'vitest';
import { boardToScreen, cameraFor, makeCamera, pickCell } from './board3dGeom';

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

// ⑤ 세로 카메라(3D-0 판정 3장): yaw 90°·내려보기 60°·FOV 30. 판 영역은 앱 실측(아이폰처럼 단축키 안내 없음)
describe('board3dGeom 세로(판 90° 돌림)', () => {
  const portrait: [string, number, number][] = [['390x844', 378, 566], ['375x667', 363, 389]]; // 다음 웨이브 줄을 HUD로 올린 뒤 실측
  const GATE_X = 0, CORE_X = 11;
  for (const [name, w, h] of portrait) {
    const opts = cameraFor(w, h, GATE_X, CORE_X);
    const cam = makeCamera(w, h, COLS, ROWS, opts);
    describe(name, () => {
      it('세로 판 영역이면 yaw 90°·내려보기 60°·FOV 20', () => {
        expect(opts.yaw).toBe(90);
        expect(opts.tilt).toBe(60);
        expect(cam.fov).toBe(20); // 세로 FOV 20(3D-1단계 세로카메라 판정)
      });
      it('입구 쪽(왼쪽 열)이 화면 위, 기지 쪽(오른쪽 열)이 화면 아래', () => {
        for (let y = 0; y < ROWS; y++) {
          const [, gy] = boardToScreen(cam, w, h, GATE_X + 0.5, y + 0.5);
          const [, cy] = boardToScreen(cam, w, h, CORE_X + 0.5, y + 0.5);
          expect(gy).toBeLessThan(cy);
        }
      });
      it('칸 가운데와 안쪽 네 귀를 누르면 같은 칸(배치 모드 바닥 피킹)', () => {
        for (let y = 0; y < ROWS; y++)
          for (let x = 0; x < COLS; x++)
            for (const [dx, dy] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]] as const) {
              const [sx, sy] = boardToScreen(cam, w, h, x + dx, y + dy);
              expect(pickCell(cam, w, h, sx, sy, COLS, ROWS)).toEqual([x, y]);
            }
      });
      it('판 전체가 화면 안, 좌우 여백 ≥ 6px', () => {
        for (const [bx, by] of [[0, 0], [COLS, 0], [0, ROWS], [COLS, ROWS]] as const) {
          const [sx, sy] = boardToScreen(cam, w, h, bx, by);
          expect(sx).toBeGreaterThanOrEqual(6); expect(sx).toBeLessThanOrEqual(w - 6);
          expect(sy).toBeGreaterThanOrEqual(0); expect(sy).toBeLessThanOrEqual(h);
        }
      });
    });
  }
  // 판정 기준(3D-1단계 세로카메라 판정 4번): 칸 폭 = 칸 가운데를 지나는 가로선의 화면 길이, 줄(입구→기지)마다 8칸 평균
  const widthAt = (cam: ReturnType<typeof makeCamera>, w: number, h: number, x: number): number => {
    const a = boardToScreen(cam, w, h, x + 0.5, 0), b = boardToScreen(cam, w, h, x + 0.5, ROWS);
    return Math.hypot(a[0] - b[0], a[1] - b[1]) / ROWS;
  };
  for (const [name, w, h, gateMin, midMin] of [['390x844', 378, 566, 36, 40], ['375x667', 363, 389, 30, 33]] as const) {
    it(`${name}: 입구 쪽 ≥ ${gateMin}px, 가운데 ≥ ${midMin}px`, () => {
      const cam = makeCamera(w, h, COLS, ROWS, cameraFor(w, h, GATE_X, CORE_X));
      expect(widthAt(cam, w, h, 0)).toBeGreaterThanOrEqual(gateMin);
      expect((widthAt(cam, w, h, 5) + widthAt(cam, w, h, 6)) / 2).toBeGreaterThanOrEqual(midMin);
      expect(widthAt(cam, w, h, 11)).toBeGreaterThan(widthAt(cam, w, h, 0)); // 기지 쪽이 가장 큼
      expect(widthAt(cam, w, h, 11) / widthAt(cam, w, h, 0)).toBeLessThan(1.2); // FOV 20: 앞뒤 차이 작음
    });
  }
  it('세로 배치면 판 영역이 납작해져도(카드 고름 → 선택 칸이 커짐) 가로로 뒤집지 않는다', () => {
    expect(cameraFor(363, 300, GATE_X, CORE_X, true).yaw).toBe(90);
    expect(cameraFor(363, 300, GATE_X, CORE_X, false)).toEqual({});
  });
  it('기지가 입구보다 왼쪽이면 yaw -90°(그래도 입구가 위)', () => {
    const [w, h] = [378, 559];
    const opts = cameraFor(w, h, 11, 0);
    expect(opts.yaw).toBe(-90);
    const cam = makeCamera(w, h, COLS, ROWS, opts);
    expect(boardToScreen(cam, w, h, 11.5, 4)[1]).toBeLessThan(boardToScreen(cam, w, h, 0.5, 4)[1]);
  });
  it('가로 판 영역(844×390의 549×374)은 돌리지 않는다', () => {
    expect(cameraFor(549, 374, GATE_X, CORE_X)).toEqual({});
  });
});
