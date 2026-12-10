// 3D 1단계 ⑥ 길 미리보기(기획 B1): 하늘색 빛나는 띠를 바닥 위 0.02에 깔고, 탑·벽보다 위(깊이 무시)로 그린다. +n칸은 화면 크기 고정 글자표.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, LinearFilter, Mesh, ShaderMaterial, Sprite, SpriteMaterial, type PerspectiveCamera,
} from 'three';
import type { Cell, PlacementPreview } from '../core/api';
import { pathPreview, type PreviewPill } from './pathPreview';

/** 그리기 순서: 다른 모든 것(체력 막대 5·6) 뒤 */
const ORDER_BAND = 20, ORDER_PILL = 21;
const BAND_Y = 0.02;
/** 띠 폭(칸). 가운데가 밝고 가장자리로 갈수록 흐려지는 빛 */
const BAND_W = 0.46;

const bandVert = /* glsl */ `
attribute float along; attribute float across;
varying float vAlong; varying float vAcross;
void main() { vAlong = along; vAcross = across; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const bandFrag = /* glsl */ `
uniform vec3 uColor; uniform float uTime;
varying float vAlong; varying float vAcross;
void main() {
  float core = exp(-pow(vAcross * 4.2, 2.0));          // center line
  float glow = exp(-pow(vAcross * 1.7, 2.0)) * 0.45;    // outer glow
  float flow = 0.7 + 0.3 * sin((vAlong * 2.2 - uTime * 2.4) * 3.14159); // brightness flowing toward core
  // chevrons pointing toward the core, about 1.1 cells apart, drifting slowly (memo: direction arrows)
  float u = fract(vAlong * 0.9 - uTime * 0.7);
  float d = abs(u - 0.5 + abs(vAcross) * 0.32);
  float chev = (1.0 - smoothstep(0.035, 0.075, d)) * (1.0 - smoothstep(0.55, 0.8, abs(vAcross)));
  float a = clamp((core + glow) * flow + chev * 0.9, 0.0, 1.0);
  gl_FragColor = vec4(mix(uColor * (0.8 + core * 0.6), vec3(1.0), chev * 0.7), a);
}`;

/** 칸 가운데를 잇는 띠(꺾이는 곳은 마이터로 이어 겹침 없이). along = 길 시작부터 칸 거리, across = -1..1 */
export function ribbon(path: readonly Cell[], width = BAND_W, y = BAND_Y): BufferGeometry {
  const pts = path.map((c) => [c[0] + 0.5, c[1] + 0.5] as const);
  const n = pts.length;
  const pos = new Float32Array(n * 2 * 3), along = new Float32Array(n * 2), across = new Float32Array(n * 2);
  let dist = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i]!, a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(n - 1, i + 1)]!;
    if (i > 0) dist += Math.hypot(p[0] - a[0], p[1] - a[1]);
    let tx = b[0] - a[0], tz = b[1] - a[1];
    const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let nx = -tz, nz = tx;
    // 마이터: 앞 선분의 법선과 비교해 늘림(직각 꺾임 = 1.41배, 상한 2)
    const s0 = i > 0 ? [p[0] - a[0], p[1] - a[1]] : [b[0] - p[0], b[1] - p[1]];
    const sl = Math.hypot(s0[0]!, s0[1]!) || 1;
    const dot = Math.abs(nx * (-s0[1]! / sl) + nz * (s0[0]! / sl)) || 1;
    const m = Math.min(2, 1 / dot) * (width / 2);
    nx *= m; nz *= m;
    pos.set([p[0] - nx, y, p[1] - nz, p[0] + nx, y, p[1] + nz], i * 6);
    along[i * 2] = along[i * 2 + 1] = dist;
    across[i * 2] = -1; across[i * 2 + 1] = 1;
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('along', new BufferAttribute(along, 1));
  g.setAttribute('across', new BufferAttribute(across, 1));
  g.setIndex(idx);
  return g;
}

export class PathPreview3D {
  readonly group = new Group();
  private key = '';
  private bands: Mesh[] = [];
  private pills: { sprite: Sprite; tex: CanvasTexture; w: number; h: number; pill: PreviewPill }[] = [];
  /** 개발 확인: 지금 띠·글자표 */
  info: { bands: number; pills: string[] } = { bands: 0, pills: [] };

  update(paths: Cell[][], ghost: PlacementPreview | null, now: number, cam: PerspectiveCamera, viewH: number, pr: number): void {
    const pv = pathPreview(paths, ghost);
    const key = JSON.stringify(pv);
    if (key !== this.key) { this.key = key; this.rebuild(pv, pr); }
    for (const b of this.bands) (b.material as ShaderMaterial).uniforms.uTime!.value = now / 1000;
    // 글자표: 화면 px 크기 고정(sizeAttenuation 끔 → scale 단위 = 거리 1에서의 월드 크기)
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, viewH);
    for (const p of this.pills) p.sprite.scale.set(p.w * k, p.h * k, 1);
  }

  private rebuild(pv: ReturnType<typeof pathPreview>, pr: number): void {
    this.clear();
    for (const b of pv.bands) {
      if (b.path.length < 2) continue;
      const m = new Mesh(ribbon(b.path), new ShaderMaterial({
        vertexShader: bandVert, fragmentShader: bandFrag, uniforms: { uColor: { value: new Color(b.color) }, uTime: { value: 0 } },
        transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      }));
      m.renderOrder = ORDER_BAND + b.spawn;
      m.frustumCulled = false;
      this.bands.push(m); this.group.add(m);
    }
    for (const p of pv.pills) {
      const { tex, w, h } = pillTexture(p.text, p.color, pr);
      const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
      sprite.renderOrder = ORDER_PILL;
      sprite.center.set(0.5, -0.15 - p.stack * 1.15); // 칸 위로 띄우고 여러 개면 위로 쌓음
      sprite.position.set(p.cell[0] + 0.5, 0.15, p.cell[1] + 0.5);
      this.pills.push({ sprite, tex, w, h, pill: p }); this.group.add(sprite);
    }
    this.info = { bands: this.bands.length, pills: pv.pills.map((p) => p.text) };
  }

  private clear(): void {
    for (const b of this.bands) { this.group.remove(b); b.geometry.dispose(); (b.material as ShaderMaterial).dispose(); }
    for (const p of this.pills) { this.group.remove(p.sprite); p.tex.dispose(); p.sprite.material.dispose(); }
    this.bands = []; this.pills = [];
  }

  setPillsVisible(on: boolean): void { for (const p of this.pills) p.sprite.visible = on; }

  dispose(): void { this.clear(); this.key = ''; }
}

/** 2D pill과 같은 모양(어두운 알약 + 색 테두리 + 굵은 글자). w·h는 CSS px */
function pillTexture(text: string, color: string, pr: number): { tex: CanvasTexture; w: number; h: number } {
  const px = 15, font = `800 ${px}px system-ui, sans-serif`;
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width + px * 0.9) + 4, h = Math.ceil(px * 1.45) + 4;
  c.width = Math.ceil(w * pr); c.height = Math.ceil(h * pr);
  x.scale(pr, pr);
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = 'rgba(20,16,12,0.88)'; x.strokeStyle = color; x.lineWidth = 2;
  x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, (h - 4) / 2); x.fill(); x.stroke();
  x.lineJoin = 'round'; x.lineWidth = Math.max(2, px * 0.2); x.strokeStyle = '#000'; x.strokeText(text, w / 2, h / 2 + 1);
  x.fillStyle = color; x.fillText(text, w / 2, h / 2 + 1);
  const tex = new CanvasTexture(c);
  tex.minFilter = LinearFilter; tex.generateMipmaps = false;
  return { tex, w, h };
}
