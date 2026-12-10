import { describe, expect, it } from 'vitest';
import { BoxGeometry, MeshBasicMaterial, Object3D, Raycaster, Scene, Vector2 } from 'three';
import type { Cell } from '../core/api';
import { Batch, pickBatches } from './board3dBatch';
import { boardToScreen, makeCamera, occluders, pickCell } from './board3dGeom';

// 3D-0 판정 2장: 탭 → 칸은 모드별로. 보기 모드 = 보이는 물체 먼저, 배치 모드 = 바닥 칸 + 앞 물체 반투명(40%).
const COLS = 12, ROWS = 8;
const sizes: [string, number, number][] = [
  ['844x390', 540, 360],
  ['390x844', 372, 248],
  ['800x360', 516, 344],
  ['375x667', 360, 240],
];
const TOWERS: Cell[] = [[5, 5], [2, 6], [9, 3]];
const H = 1.3; // 기획 키 상한

/** 탑 3개를 InstancedMesh 배치 하나로(앱과 같은 Batch) */
function towers(): Batch {
  const b = new Batch(new Scene(), new BoxGeometry(0.6, H, 0.6).translate(0, H / 2, 0), new MeshBasicMaterial(), 4);
  const o = new Object3D();
  b.begin();
  for (const c of TOWERS) { o.position.set(c[0] + 0.5, 0, c[1] + 0.5); o.updateMatrix(); b.add(o.matrix, undefined, c); }
  b.end();
  return b;
}

for (const [name, w, h] of sizes) {
  describe(`3D 탭 모드·가림 ${name}`, () => {
    const cam = makeCamera(w, h, COLS, ROWS);
    const b = towers();
    const ray = new Raycaster();
    const view = (sx: number, sy: number): Cell | null => {
      ray.setFromCamera(new Vector2((sx / w) * 2 - 1, -((sy / h) * 2 - 1)), cam);
      return pickBatches(ray, [b]) ?? pickCell(cam, w, h, sx, sy, COLS, ROWS);
    };
    const place = (sx: number, sy: number): Cell | null => pickCell(cam, w, h, sx, sy, COLS, ROWS);

    it('보기 모드: 탑 꼭대기를 누르면 그 탑 칸', () => {
      for (const c of TOWERS) {
        const [sx, sy] = boardToScreen(cam, w, h, c[0] + 0.5, c[1] + 0.5, H * 0.9);
        expect(view(sx, sy)).toEqual(c);
      }
    });

    it('배치 모드: 같은 자리를 눌러도 탑은 무시하고 그 뒤 바닥 칸(탑 칸이 아님)', () => {
      for (const c of TOWERS) {
        const [sx, sy] = boardToScreen(cam, w, h, c[0] + 0.5, c[1] + 0.5, H * 0.9);
        const p = place(sx, sy);
        expect(p).not.toBeNull();
        expect(p).not.toEqual(c);
        expect(p![1]).toBeLessThan(c[1]); // 카메라는 판 아래쪽(+Y)에 있으므로 뒤 = 위쪽 줄
      }
    });

    it('탑 바로 뒤 칸 바닥: 보기 모드는 앞 탑, 배치 모드는 그 바닥 칸', () => {
      for (const c of TOWERS) {
        const behind: Cell = [c[0], c[1] - 1];
        const [sx, sy] = boardToScreen(cam, w, h, behind[0] + 0.5, behind[1] + 0.5);
        expect(view(sx, sy)).toEqual(c);
        expect(place(sx, sy)).toEqual(behind);
      }
    });

    it('가린 물체가 없는 칸은 두 모드가 같다(모든 빈 칸 가운데)', () => {
      const tall = new Set(TOWERS.map((c) => `${c[0]},${c[1]}`));
      const hidden = new Set(TOWERS.map((c) => `${c[0]},${c[1] - 1}`));
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          if (tall.has(`${x},${y}`) || hidden.has(`${x},${y}`)) continue;
          const [sx, sy] = boardToScreen(cam, w, h, x + 0.5, y + 0.5);
          const obj = occluders(cam, [[x, y]], TOWERS.map((c) => ({ cell: c, height: H })));
          if (obj.size) continue; // 가림 대상(반투명으로 그려짐)은 다음 테스트에서
          expect(place(sx, sy)).toEqual([x, y]);
          expect(view(sx, sy)).toEqual([x, y]);
        }
    });

    it('배치 모드 반투명: 고른 칸 바로 뒤에서는 앞 탑이 가림 물체, 앞·옆 칸에서는 아님', () => {
      const objs = TOWERS.map((c) => ({ cell: c, height: H }));
      TOWERS.forEach((c, i) => {
        expect(occluders(cam, [[c[0], c[1] - 1]], objs).has(i)).toBe(true);
        expect(occluders(cam, [[c[0], c[1] + 1]], objs).has(i)).toBe(false);
        expect(occluders(cam, [[c[0] + 2, c[1] - 1]], objs).has(i)).toBe(false);
      });
    });
  });
}

describe('가림 규칙 세부', () => {
  const cam = makeCamera(540, 360, COLS, ROWS);
  it('낮은 물체(함정 0.06칸)는 가리지 않는다', () => {
    expect(occluders(cam, [[5, 4]], [{ cell: [5, 5], height: 0.06 }]).size).toBe(0);
  });
  it('고른 칸 자신에 있는 물체는 가림으로 보지 않는다', () => {
    expect(occluders(cam, [[5, 5]], [{ cell: [5, 5], height: H }]).size).toBe(0);
  });
  it('여러 칸 고스트(ㄴ자)는 칸마다 검사해 합친다', () => {
    const objs = [{ cell: [3, 6] as Cell, height: H }, { cell: [8, 6] as Cell, height: H }];
    expect([...occluders(cam, [[3, 5], [8, 5]], objs)].sort()).toEqual([0, 1]);
  });
  it('고른 칸이 없으면(보기 모드) 아무것도 반투명이 아니다', () => {
    expect(occluders(cam, [], [{ cell: [5, 5], height: H }]).size).toBe(0);
  });
});
