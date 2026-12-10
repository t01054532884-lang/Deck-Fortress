// 3D 시험(dev2-3d-spike): 판(칸) ↔ 3D 세계 ↔ 화면(px) 변환. DOM·WebGL 없이 three 수학만 써서 테스트에서도 같은 함수를 쓴다.
// 세계 좌표: X = 판 x(칸), Z = 판 y(칸), Y = 높이(칸). 칸 [x, y]의 가운데 = (x + 0.5, 0, y + 0.5). 타일 윗면 = Y 0.
import { Box3, PerspectiveCamera, Plane, Ray, Raycaster, Vector2, Vector3 } from 'three';
import type { Cell } from '../core/api';

/** 내려다보는 각도(수평에서 위로, 도). 요청: 약 50~60° */
export const TILT_DEG = 55;
/** 세로 시야각(도). 좁을수록 원근 왜곡이 적다(뒤쪽 칸이 너무 작아지지 않게) */
export const FOV_DEG = 30;
/** 화면에 꼭 들어와야 하는 높이(칸): 가장 높은 탑 + 여유 */
const TOP_H = 1.5;
/** 판 옆면 두께(칸): 화면에 함께 보이게 */
export const SIDE_H = 0.45;

/**
 * w×h(CSS px) 화면에 cols×rows 판이 꽉 차게(가장자리 여백 margin 비율) 보이는 고정 3/4 시점 카메라.
 * 판 상자(옆면·탑 높이 포함) 8꼭짓점을 화면에 투영해 거리·중심을 맞춘다.
 */
/** 세로 화면 카메라(3D-0 판정 3장): 판을 90° 돌려 입구 쪽이 화면 위, 기지 쪽이 화면 아래 */
export const PORTRAIT_TILT_DEG = 60;
/** 세로 시야각(3D-1단계 세로카메라 판정: 원근 차이를 1.15배 안으로). 가로는 FOV_DEG 30 */
export const PORTRAIT_FOV_DEG = 20;
/** 세로 좌우 여백(CSS px) */
export const PORTRAIT_SIDE_PX = 8;

export interface CamOpts {
  /** 판을 도는 각도(도). 0 = 가로(판 아래쪽에서 봄), 90 = 판 오른쪽(+X)에서 봄 → 왼쪽 열이 화면 위, -90 = 반대 */
  yaw?: number;
  /** 내려보기(수평에서, 도) */
  tilt?: number;
  /** 가장자리 여백(화면 비율). marginX를 따로 주면 좌우만 그 값 */
  margin?: number;
  marginX?: number;
  /** 세로 시야각(도). 기본 FOV_DEG */
  fov?: number;
  /** 맞춤 상자 높이(칸). 기본 TOP_H */
  topH?: number;
}

/** 화면이 세로이고 판이 가로로 길면 90° 돌려 본다. 입구가 기지보다 왼쪽이면 +90(입구 위), 오른쪽이면 -90 */
export function cameraFor(w: number, h: number, gateX: number, coreX: number, portraitLayout = false): CamOpts {
  // 세로 휴대폰 배치(.root.r3d 세로 CSS와 같은 조건)이거나 판 영역이 거의 정사각형 이상이면 돌린다. 가로 휴대폰 판 영역은 약 0.68.
  // 배치로 정하는 까닭: 세로에서 카드를 고르면 아래 선택 칸이 커져 판 영역이 납작해져도 카메라가 가로로 뒤집히지 않게
  if (!portraitLayout && h < w * 0.9) return {};
  return { yaw: coreX >= gateX ? 90 : -90, tilt: PORTRAIT_TILT_DEG, fov: PORTRAIT_FOV_DEG, margin: 0.02, marginX: (2 * PORTRAIT_SIDE_PX) / Math.max(1, w), topH: 1.3 };
}

export function makeCamera(w: number, h: number, cols: number, rows: number, opts: CamOpts | number = {}): PerspectiveCamera {
  const o: CamOpts = typeof opts === 'number' ? { margin: opts } : opts;
  const margin = o.margin ?? 0.04;
  const fov = o.fov ?? FOV_DEG;
  const cam = new PerspectiveCamera(fov, w / Math.max(1, h), 0.5, 400);
  const tilt = ((o.tilt ?? TILT_DEG) * Math.PI) / 180;
  const yaw = ((o.yaw ?? 0) * Math.PI) / 180;
  // 판 가운데에서 카메라 쪽 방향. yaw 0 = 판 아래쪽(+Z, 화면 아래) 하늘, yaw 90 = 판 오른쪽(+X) 하늘
  const dir = new Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
  const target = new Vector3(cols / 2, 0, rows / 2);
  const corners: Vector3[] = [];
  for (const x of [0, cols]) for (const y of [-SIDE_H, o.topH ?? TOP_H]) for (const z of [0, rows]) corners.push(new Vector3(x, y, z));
  const limY = 1 - margin, limX = 1 - (o.marginX ?? margin);
  let dist = Math.max(cols, rows) * 2;
  const v = new Vector3();
  const place = (): { x0: number; x1: number; y0: number; y1: number } => {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld(true);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of corners) { v.copy(c).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    return { x0, x1, y0, y1 };
  };
  for (let it = 0; it < 4; it++) {
    // 거리: 화면 비율에 맞게(투영 크기는 거리에 거의 반비례)
    let b = place();
    const need = Math.max((b.x1 - b.x0) / (2 * limX), (b.y1 - b.y0) / (2 * limY));
    dist *= need;
    // 중심: 화면 가운데로(카메라를 화면 방향으로 평행 이동)
    b = place();
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const halfH = Math.tan((fov * Math.PI) / 360) * dist, halfW = halfH * cam.aspect;
    target.addScaledVector(right, cx * halfW).addScaledVector(up, cy * halfH);
  }
  place();
  cam.updateProjectionMatrix();
  return cam;
}

const ray = new Raycaster();
const ground = new Plane(new Vector3(0, 1, 0), 0);
const hit = new Vector3();
const ndc = new Vector2();

/** 화면 좌표(캔버스 안 CSS px) → 3D 레이 → 타일 윗면(Y 0)과 만나는 칸. 판 밖이면 null */
export function pickCell(cam: PerspectiveCamera, w: number, h: number, px: number, py: number, cols: number, rows: number): Cell | null {
  ndc.set((px / w) * 2 - 1, -((py / h) * 2 - 1));
  ray.setFromCamera(ndc, cam);
  if (!ray.ray.intersectPlane(ground, hit)) return null;
  const x = Math.floor(hit.x), y = Math.floor(hit.z);
  return x >= 0 && y >= 0 && x < cols && y < rows ? [x, y] : null;
}

/** 판 좌표(칸, 소수 가능)와 높이 → 화면(캔버스 안 CSS px). 그리기 위치 확인용 */
export function boardToScreen(cam: PerspectiveCamera, w: number, h: number, bx: number, by: number, height = 0): [number, number] {
  const p = new Vector3(bx, height, by).project(cam);
  return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
}

/** 판 좌표 → 세계 좌표 */
export const boardToWorld = (bx: number, by: number, height = 0, out = new Vector3()): Vector3 => out.set(bx, height, by);

/** 가림 검사용 물체: 칸 하나 + 높이(칸 단위) */
export interface Occluder { cell: Cell; height: number }

const occRay = new Ray();
const occBox = new Box3();
const occPt = new Vector3();
const occHit = new Vector3();
/**
 * 가림 처리(3D-전환-기획 2.3·3D-0 판정 2장): 카메라에서 목표 칸 바닥(가운데 + 안쪽 네 귀)으로 가는 선이 지나는 물체 번호.
 * 물체는 칸 상자(가로·세로 0.92칸, 높이 height)로 본다. 목표 칸에 있는 물체는 넣지 않는다.
 */
export function occluders(cam: PerspectiveCamera, targets: readonly Cell[], objs: readonly Occluder[]): Set<number> {
  const out = new Set<number>();
  if (!targets.length || !objs.length) return out;
  const tk = new Set(targets.map((c) => `${c[0]},${c[1]}`));
  cam.updateMatrixWorld();
  const eye = cam.getWorldPosition(new Vector3());
  for (const t of targets) {
    for (const [dx, dz] of [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]] as const) {
      occPt.set(t[0] + dx, 0.01, t[1] + dz);
      const len = eye.distanceTo(occPt);
      occRay.origin.copy(eye);
      occRay.direction.copy(occPt).sub(eye).normalize();
      objs.forEach((o, i) => {
        if (out.has(i) || o.height <= 0.1 || tk.has(`${o.cell[0]},${o.cell[1]}`)) return;
        occBox.min.set(o.cell[0] + 0.04, 0, o.cell[1] + 0.04);
        occBox.max.set(o.cell[0] + 0.96, o.height, o.cell[1] + 0.96);
        if (occRay.intersectBox(occBox, occHit) && eye.distanceTo(occHit) < len - 0.01) out.add(i);
      });
    }
  }
  return out;
}
