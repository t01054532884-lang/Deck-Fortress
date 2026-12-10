// 3D 1단계 ③ 인스턴싱: 같은 도형·재질을 InstancedMesh 하나로(그리기 호출 1번 + 그림자 1번). 목표: QA-036에서 그리기 호출 ≤ 50.
// - Batch: 프레임마다 begin → add(행렬, 색, 칸) → end. 칸은 피킹(어느 칸을 눌렀나)에 쓴다.
// - mergedLook: 탑 부품(받침·몸통·지붕)을 정점 색으로 합친 도형 1개 → 탑 1종 = 배치 1개.
import { BufferAttribute, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, type BufferGeometry, type Material, type Object3D, type Raycaster } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Cell } from '../core/api';

export class Batch {
  mesh: InstancedMesh;
  /** 인스턴스 번호 → 칸(피킹용, 없으면 null) */
  cells: (Cell | null)[] = [];
  n = 0;
  private cap: number;

  constructor(private parent: Object3D, private geo: BufferGeometry, private mat: Material, cap: number, private opts: { cast?: boolean; receive?: boolean; color?: boolean; order?: number } = {}) {
    this.cap = cap;
    this.mesh = this.make(cap);
    parent.add(this.mesh);
  }

  private make(cap: number): InstancedMesh {
    const m = new InstancedMesh(this.geo, this.mat, cap);
    m.castShadow = !!this.opts.cast;
    m.receiveShadow = !!this.opts.receive;
    m.frustumCulled = false; // 인스턴스가 매 프레임 움직임 → 경계 구 계산 대신 판 전체를 그린다(판은 늘 화면 안)
    if (this.opts.order !== undefined) m.renderOrder = this.opts.order;
    if (this.opts.color) m.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.count = 0;
    m.visible = false;
    return m;
  }

  begin(): void { this.n = 0; }

  add(m: Matrix4, color?: Color, cell: Cell | null = null): void {
    if (this.n >= this.cap) this.grow();
    this.mesh.setMatrixAt(this.n, m);
    if (color && this.mesh.instanceColor) this.mesh.setColorAt(this.n, color);
    this.cells[this.n] = cell;
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.mesh.boundingSphere = null; // 피킹 때 다시 계산
  }

  /** 자리가 모자라면 두 배로(옛 행렬·색 복사). 판 하나에 적 수백이 와도 버틴다 */
  private grow(): void {
    const old = this.mesh;
    this.cap *= 2;
    const m = this.make(this.cap);
    (m.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
    if (old.instanceColor && m.instanceColor) (m.instanceColor.array as Float32Array).set(old.instanceColor.array as Float32Array);
    this.parent.remove(old);
    old.dispose();
    this.parent.add(m);
    this.mesh = m;
  }

  dispose(): void { this.parent.remove(this.mesh); this.mesh.dispose(); }
}

/** 부품 [도형, 색(hex)] 목록 → 정점 색을 넣어 합친 도형 1개 */
export function mergedLook(parts: [BufferGeometry, number][]): BufferGeometry {
  const c = new Color();
  const gs = parts.map(([g, hex]) => {
    const x = (g.index ? g.toNonIndexed() : g.clone());
    for (const k of Object.keys(x.attributes)) if (k !== 'position' && k !== 'normal') x.deleteAttribute(k); // uv 등은 안 씀(합치려면 속성이 같아야 함)
    c.setHex(hex);
    const n = x.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    x.setAttribute('color', new BufferAttribute(a, 3));
    return x;
  });
  const merged = mergeGeometries(gs, false);
  for (const g of gs) g.dispose();
  if (!merged) throw new Error('mergedLook: 합치기 실패');
  return merged;
}

/**
 * 보기 모드 피킹(3D-0 판정 2장): 레이에 처음 맞는 높은 물체(바닥에서 0.05칸 위)의 칸.
 * 배치는 인스턴스 번호 → 칸, 그 밖의 물체는 userData.cell을 따라 올라가 찾는다. 없으면 null(→ 바닥 피킹).
 */
export function pickBatches(ray: Raycaster, batches: readonly Batch[], others: readonly Object3D[] = []): Cell | null {
  const live = batches.filter((b) => b.n > 0);
  for (const b of live) if (!b.mesh.boundingSphere) b.mesh.computeBoundingSphere();
  const objs: Object3D[] = [...live.map((b) => b.mesh), ...others];
  if (!objs.length) return null;
  for (const h of ray.intersectObjects(objs, true)) {
    if (h.point.y <= 0.05) continue;
    const b = live.find((x) => x.mesh === h.object);
    if (b) { const c = h.instanceId !== undefined ? b.cells[h.instanceId] : null; if (c) return c; continue; }
    let o: Object3D | null = h.object;
    while (o && !o.userData.cell) o = o.parent;
    if (o?.userData.cell) return o.userData.cell as Cell;
  }
  return null;
}
