// 3D 시험(dev2-3d-spike): BoardRenderer와 같은 겉모양(app이 쓰는 부분만)으로 전장을 Three.js로 그린다.
// - 규칙·시뮬레이션·저장은 그대로. core가 낸 GameView·이벤트(AttackFx로 들어온 것)만 읽는다.
// - 모양은 시험용 맨 도형(타일·상자·원기둥·캡슐). GLB 모델은 loadGlb(개발 메뉴 시험)로 따로 확인.
// - 고정 3/4 시점(board3dGeom.makeCamera), 방향광 1개 + 그림자(켬·끔), 픽셀 비율 상한(1·2).
import {
  ACESFilmicToneMapping, AdditiveBlending, Box3, AmbientLight, AnimationMixer, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color,
  ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, NormalBlending, Object3D, OctahedronGeometry, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Points, Raycaster, Scene,
  ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3, WebGLRenderer, type Material,
} from 'three';
import type { Cell, GameView, PlacementPreview } from '../core/api';
import { ADDITIVE, AttackFx, tint } from './attackFx';
import { fitBoard, type BoardGeom } from './boardGeom';
import { cameraFor, makeCamera, occluders, pickCell, type Occluder } from './board3dGeom';
import { HIT_GLOW, type Fx } from './boardRenderer';
import { cardKind } from './cardFrame';
import { PK } from './fxParticles';
import { Batch, mergedLook, pickBatches } from './board3dBatch';
import { PathPreview3D } from './board3dPath';
import { newMarks, type BoardView, type PickMode, type RenderInfo } from './boardView';

type Kind = 'arrow' | 'flame' | 'shell' | 'frost';
const TOWER_LOOK: Record<string, Kind> = { C03: 'arrow', C04: 'flame', C05: 'shell', C06: 'frost' };
const ENEMY_COLOR: Record<string, number> = { E01: 0x5b3f8c, E02: 0xb5483a, E03: 0x6d7480, E04: 0x8a6a3a, E05: 0x3f8c6a, E06: 0x8c3f7a, E07: 0x4a3fa0 };

/** 재질은 색마다 1개만(그리기 호출·메모리 절약) */
const mats = new Map<string, MeshLambertMaterial>();
function lam(color: number, emissive = 0): MeshLambertMaterial {
  const k = `${color}:${emissive}`;
  let m = mats.get(k);
  if (!m) { m = new MeshLambertMaterial({ color, emissive }); mats.set(k, m); }
  return m;
}
const G = {
  wall: new BoxGeometry(0.92, 0.7, 0.92).translate(0, 0.35, 0),
  trap: new BoxGeometry(0.8, 0.06, 0.8).translate(0, 0.03, 0),
  base: new CylinderGeometry(0.38, 0.42, 0.22, 8).translate(0, 0.11, 0),
  arrowBody: new CylinderGeometry(0.22, 0.28, 0.75, 8).translate(0, 0.57, 0),
  arrowRoof: new ConeGeometry(0.34, 0.35, 8).translate(0, 1.125, 0), // 꼭대기 1.3(기획 키 상한)
  flameBody: new CylinderGeometry(0.3, 0.34, 0.6, 10).translate(0, 0.52, 0),
  flameTop: new SphereGeometry(0.2, 12, 8).translate(0, 0.9, 0),
  mortarBody: new CylinderGeometry(0.4, 0.42, 0.32, 10).translate(0, 0.38, 0),
  mortarTube: new CylinderGeometry(0.12, 0.15, 0.5, 8).rotateX(-0.6).translate(0, 0.68, -0.08),
  frostBody: new CylinderGeometry(0.2, 0.26, 0.85, 6).translate(0, 0.645, 0),
  frostTop: new OctahedronGeometry(0.18).translate(0, 1.12, 0), // 꼭대기 1.3(기획 키 상한)
  tower: new BoxGeometry(0.6, 0.8, 0.6).translate(0, 0.6, 0),
  enemy: new CapsuleGeometry(0.17, 0.22, 4, 10).translate(0, 0.32, 0),
  rock: new DodecahedronGeometry(0.42).scale(1, 0.75, 1).translate(0, 0.25, 0),
  core: new OctahedronGeometry(0.32).translate(0, 0.95, 0),
  corePed: new CylinderGeometry(0.36, 0.44, 0.5, 8).translate(0, 0.25, 0),
  gate: new TorusGeometry(0.36, 0.08, 6, 16, Math.PI).translate(0, 0.1, 0),
  shell: new SphereGeometry(0.11, 8, 6),
  arrow: new CylinderGeometry(0.025, 0.025, 0.4, 4).rotateZ(Math.PI / 2),
  ice: new OctahedronGeometry(0.1).scale(1.8, 0.7, 0.7),
  bar: new PlaneGeometry(0.6, 0.07),
  mark: new PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2).translate(0, 0.012, 0),
};

/** 탑·건물 모양(부품 합친 도형, 정점 색). 처음 쓸 때 만든다 */
type Look = Kind | 'tower' | 'wall' | 'trap';
const looks = new Map<Look, BufferGeometry>();
function lookGeo(k: Look): BufferGeometry {
  let g = looks.get(k);
  if (g) return g;
  const base: [BufferGeometry, number] = [G.base, 0x8a8478];
  g = k === 'arrow' ? mergedLook([base, [G.arrowBody, 0xb08a5a], [G.arrowRoof, 0xa8453a]])
    : k === 'flame' ? mergedLook([base, [G.flameBody, 0x7a2e22], [G.flameTop, 0xffa040]])
    : k === 'shell' ? mergedLook([base, [G.mortarBody, 0x5a5f6a], [G.mortarTube, 0x2e3138]])
    : k === 'frost' ? mergedLook([base, [G.frostBody, 0x9fd8ee], [G.frostTop, 0xe8fbff]])
    : k === 'tower' ? mergedLook([base, [G.tower, 0x8c8c96]])
    : k === 'wall' ? mergedLook([[G.wall, 0x9a8c78]])
    : mergedLook([[G.trap, 0x8a6a3a]]);
  looks.set(k, g);
  return g;
}
/** 정점 색 재질(모든 건물 배치가 같이 씀) */
let vcMat: MeshLambertMaterial | null = null;
const vertexColorMat = (): MeshLambertMaterial => (vcMat ??= new MeshLambertMaterial({ vertexColors: true }));
/** 가림 반투명(40%) 재질: 고른 칸이 보이도록 깊이를 쓰지 않는다 */
const FADE = 0.4;
let vcFade: MeshLambertMaterial | null = null;
const vertexColorFadeMat = (): MeshLambertMaterial => (vcFade ??= new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: FADE, depthWrite: false }));
let rockFade: MeshLambertMaterial | null = null;
const rockFadeMat = (): MeshLambertMaterial => (rockFade ??= new MeshLambertMaterial({ color: 0x7c7a74, transparent: true, opacity: FADE, depthWrite: false }));
/** 가림 검사 높이(칸). 도형 맨 위 기준 */
const LOOK_H: Record<Look, number> = { arrow: 1.3, flame: 1.1, shell: 0.95, frost: 1.3, tower: 1.0, wall: 0.7, trap: 0.06 };
const ROCK_H = 0.57, CORE_H = 1.27;

/** 입자 셰이더: 부드러운 점(크기는 칸 단위 → 화면 px로) */
function pointsMaterial(additive: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uScale: { value: 400 } },
    vertexShader: `attribute float size; attribute vec4 rgba; varying vec4 vC;
      uniform float uScale;
      void main(){ vC = rgba; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec4 vC;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; if (d > 1.0) discard; gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - d * d)); }`,
    transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
  });
}

class PointBatch {
  readonly geo = new BufferGeometry();
  readonly pts: Points;
  readonly pos: Float32Array; readonly col: Float32Array; readonly size: Float32Array;
  n = 0;
  constructor(cap: number, additive: boolean) {
    this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    this.geo.setAttribute('position', new BufferAttribute(this.pos, 3));
    this.geo.setAttribute('rgba', new BufferAttribute(this.col, 4));
    this.geo.setAttribute('size', new BufferAttribute(this.size, 1));
    this.pts = new Points(this.geo, pointsMaterial(additive));
    this.pts.frustumCulled = false;
    this.pts.renderOrder = additive ? 3 : 2;
  }
  push(x: number, y: number, z: number, c: Color, a: number, s: number): void {
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = a;
    this.size[i] = s;
  }
  commit(): void {
    this.geo.setDrawRange(0, this.n);
    for (const k of ['position', 'rgba', 'size']) (this.geo.getAttribute(k) as BufferAttribute).needsUpdate = true;
    this.n = 0;
  }
}

/** 입자 종류별 높이(칸): 2D에서 y를 당겨 흉내 내던 높이를 3D에서는 실제 높이로 */
function particleHeight(kind: PK, rest: number): number {
  switch (kind) {
    case PK.Flame: return 0.62 + (1 - rest) * 0.15;
    case PK.Smoke: return 0.5 + (1 - rest) * 0.7;
    case PK.Ember: case PK.Spark: return 0.5;
    case PK.Dust: return 0.08 + (1 - rest) * 0.25;
    case PK.Scorch: return 0.02;
    case PK.Shadow: return 0.3 + (1 - rest) * 0.4;
    case PK.Ice: case PK.Crystal: return 0.15;
    default: return 0.3;
  }
}

const colorCache = new Map<string, Color>();
const col = (s: string): Color => { let c = colorCache.get(s); if (!c) { c = new Color(s); colorCache.set(s, c); } return c; };

/**
 * 3D 품질 단계(3D-0 판정 1장·기획 4.2).
 * - high(기본): 배율 상한 2 · 그림자 1024 · 안티에일리어싱
 * - low(저품질): 배율 상한 1.25 · 그림자 끔 · 안티에일리어싱 끔
 * 배율 3(아이폰 기본)은 쓰지 않는다: 픽셀 수가 2.25배라 GPU가 예산을 넘는다(QA-036 배율 2에서 이미 ~16ms).
 */
export type Quality3D = 'high' | 'low';
export const QUALITY_3D: Record<Quality3D, { dpr: number; shadows: boolean; antialias: boolean; label: string }> = {
  high: { dpr: 2, shadows: true, antialias: true, label: '기본' },
  low: { dpr: 1.25, shadows: false, antialias: false, label: '저품질' },
};
/** 어떤 값이 와도 넘지 않는 배율 상한 */
export const MAX_DPR_3D = 2;
export function savedQuality3D(): Quality3D {
  try { return localStorage.getItem('df.3d.quality') === 'low' ? 'low' : 'high'; } catch { return 'high'; }
}

export class Board3D implements BoardView {
  readonly kind = '3d' as const;
  onFatal?: (reason: string) => void;
  private lostTimer = 0;
  private disposed = false;
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly attack = new AttackFx();
  cell = 40;
  artMode = true;
  geom: BoardGeom = { cell: 1, cols: 12, rows: 8 };
  magnifyBelow = 0;
  readonly shieldHit = new Map<number, number>();
  readonly spawnWarn = new Map<number, number>();
  readonly riftWarn = new Map<string, { cell: Cell; until: number }>();
  readonly marks = newMarks();

  private scene = new Scene();
  /** 개발 확인용(탭 검사) */
  cam: PerspectiveCamera = new PerspectiveCamera();
  private w = 1; private h = 1;
  private sun = new DirectionalLight(0xfff1dc, 2.2);
  private boardKey = '';
  private pathKey = '';
  private boardGroup = new Group();
  private tiles: InstancedMesh | null = null;
  /** ③ 인스턴싱: 건물 모양별 배치, 적·체력 막대·바위·포탄 배치(그리기 호출 ≤ 50) */
  private looks = new Map<Look, Batch>();
  /** ④ 가림 반투명: 배치 모드에서 카메라와 고른 칸 사이 물체는 이 배치로(40%) */
  private looksFade = new Map<Look, Batch>();
  private rocksFade: Batch | null = null;
  private obstacles: Cell[] = [];
  /** 지금 반투명으로 그리는 칸('x,y') */
  faded = new Set<string>();
  private coreFaded = false;
  /** 세로 카메라 방향(입구 위·기지 아래)을 정하는 입구·기지 x */
  /** ⑥ 길 미리보기 띠·+n칸(깊이 무시, 맨 위) */
  readonly pathFx = new PathPreview3D();
  private gateX = 0;
  private coreX = 11;
  private cols = 12;
  private rows = 8;
  private rocks: Batch | null = null;
  private enemyBatch: Batch | null = null;
  private barBg: Batch | null = null;
  private barFill: Batch | null = null;
  private projBatch = new Map<'shell' | 'arrow' | 'ice', Batch>();
  private structCount = 0;
  private coreObj: Group | null = null;
  private marksGroup = new Group();
  private markPool: Mesh[] = [];
  private projGroup = new Group();
  private normalPts = new PointBatch(400, false);
  private addPts = new PointBatch(400, true);
  private shadowsOn = true;
  private dprCap = 2;
  private mixers: AnimationMixer[] = [];
  private lastT = 0;
  /** 개발 확인: 마지막 그리기 정보(그리기 호출·삼각형) */
  info = { calls: 0, triangles: 0, geometries: 0, textures: 0 };

  readonly quality: Quality3D;

  constructor(quality: Quality3D = savedQuality3D()) {
    this.quality = quality;
    const q = QUALITY_3D[quality];
    // 안티에일리어싱은 문맥을 만들 때만 정할 수 있다 → 품질을 바꾸면 Board3D를 새로 만든다(app.load3d)
    this.renderer = new WebGLRenderer({ antialias: q.antialias, alpha: true, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    this.canvas.classList.add('board3d');
    this.canvas.width = 0; // app은 너비 0이면 배치를 다시 잡는다(판 영역이 아직 0일 때)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap; // three 0.187에서 PCFSoft는 없어지고 PCF로 바뀜
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.shadowsOn = q.shadows;
    this.dprCap = q.dpr;
    this.renderer.shadowMap.enabled = this.shadowsOn;
    this.scene.add(new HemisphereLight(0xdfe8ff, 0x3a3326, 1.1));
    this.scene.add(new AmbientLight(0xffffff, 0.25));
    this.sun.castShadow = this.shadowsOn;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    // 문맥 잃음: 기본 동작(영구 잃음)을 막아 되살릴 기회를 얻고, 3초 안에 안 돌아오면 2D로(app.onFatal)
    this.canvas.addEventListener('webglcontextlost', this.onLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onRestored, false);
    this.scene.add(this.pathFx.group);
    this.scene.add(this.sun, this.sun.target, this.boardGroup, this.marksGroup, this.projGroup, this.normalPts.pts, this.addPts.pts);
  }

  // ── 개발 토글(측정용) ──
  setShadows(on: boolean): void { this.shadowsOn = on; this.renderer.shadowMap.enabled = on; this.sun.castShadow = on; for (const m of mats.values()) m.needsUpdate = true; }
  get shadows(): boolean { return this.shadowsOn; }
  setPixelRatioCap(cap: number): void { this.dprCap = Math.min(MAX_DPR_3D, cap); this.applySize(); }
  /** QA-036 결과·캡처 기록용 */
  renderInfo(): RenderInfo {
    return { renderer: '3d', quality: this.quality, pixelRatio: +this.renderer.getPixelRatio().toFixed(2), shadows: this.shadowsOn, antialias: QUALITY_3D[this.quality].antialias, drawCalls: this.info.calls, triangles: this.info.triangles };
  }
  get pixelRatio(): number { return this.renderer.getPixelRatio(); }

  resize(w: number, h: number, cols: number, rows: number): void {
    // 3D는 받은 영역 전체를 캔버스로 쓴다(기울여 보면 판이 납작해져 12:8 상자보다 가로가 넓게 맞음)
    const fit = fitBoard(w, h, cols, rows);
    this.geom = { cell: fit.cell, cols, rows };
    this.cell = fit.cell;
    // 판 영역이 아직 0이면 2D처럼 최소 판 크기로(배치가 자라면 ResizeObserver가 다시 부름)
    w = Math.max(w, fit.width); h = Math.max(h, fit.height);
    if (this.canvas.width > 0 && this.w === Math.round(w) && this.h === Math.round(h) && this.cam.aspect === w / h) return;
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h));
    this.cols = cols; this.rows = rows;
    this.cam = makeCamera(this.w, this.h, cols, rows, cameraFor(this.w, this.h, this.gateX, this.coreX));
    this.faceGates();
    this.applySize();
  }

  private applySize(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap, MAX_DPR_3D));
    this.renderer.setSize(this.w, this.h, true);
    const s = (this.h * this.renderer.getPixelRatio()) / (2 * Math.tan((this.cam.fov * Math.PI) / 360));
    (this.normalPts.pts.material as ShaderMaterial).uniforms.uScale!.value = s;
    (this.addPts.pts.material as ShaderMaterial).uniforms.uScale!.value = s;
  }

  /** 탭 → 칸: 높이 있는 물체(탑·방벽·바위)를 먼저, 없으면 타일 윗면 평면 */
  cellAt(clientX: number, clientY: number, cols: number, rows: number, mode: PickMode = 'view'): Cell | null {
    const r = this.canvas.getBoundingClientRect();
    const px = clientX - r.left, py = clientY - r.top;
    // 배치 모드: 놓을 곳은 늘 빈 바닥 → 물체 무시하고 바닥 평면(3D-0 판정 2장)
    const hit = mode === 'view' ? this.pickObject(px, py) : null;
    if (hit) return hit;
    return pickCell(this.cam, this.w, this.h, px, py, cols, rows);
  }

  private ray = new Raycaster();
  /** 보기 모드 피킹: 높이 있는 물체(건물·바위·기지) 중 레이에 처음 맞는 것의 칸 */
  private pickObject(px: number, py: number): Cell | null {
    const batches = [...this.looks.values(), ...this.looksFade.values(), this.rocks, this.rocksFade].filter((b): b is Batch => !!b);
    this.ray.setFromCamera(new Vector2((px / this.w) * 2 - 1, -((py / this.h) * 2 - 1)), this.cam);
    return pickBatches(this.ray, batches, this.coreObj ? [this.coreObj] : []);
  }

  // ── 판(바닥·옆면·바위·입구) ──
  private buildBoard(v: GameView): void {
    const { width: W, height: H } = v.board;
    const key = `${W}x${H}:${JSON.stringify(v.board.obstacles ?? [])}:${JSON.stringify(v.board.spawns ?? [v.board.spawn])}:${v.board.core}`;
    if (key === this.boardKey) return;
    this.boardKey = key;
    const spawns = v.board.spawns ?? [v.board.spawn];
    const gx = spawns.reduce((a, c) => a + c[0], 0) / Math.max(1, spawns.length);
    if (gx !== this.gateX || v.board.core[0] !== this.coreX || W !== this.cols || H !== this.rows) {
      this.gateX = gx; this.coreX = v.board.core[0]; this.cols = W; this.rows = H;
      this.cam = makeCamera(this.w, this.h, W, H, cameraFor(this.w, this.h, gx, this.coreX));
      this.faceGates();
      this.applySize();
    }
    for (const c of [...this.boardGroup.children]) this.boardGroup.remove(c);
    // 판 옆면(흙 단면) + 바깥 바닥
    const side = new Mesh(new BoxGeometry(W + 0.24, 0.45, H + 0.24).translate(W / 2, -0.225 - 0.06, H / 2), lam(0x6b4a2e));
    side.receiveShadow = true;
    // 타일: 인스턴스 하나(그리기 호출 1번), 체크 무늬 + 길 색
    this.tiles = new InstancedMesh(new BoxGeometry(0.97, 0.12, 0.97).translate(0, -0.06, 0), new MeshLambertMaterial({ color: 0xffffff }), W * H);
    const m = new Matrix4();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) this.tiles.setMatrixAt(y * W + x, m.makeTranslation(x + 0.5, 0, y + 0.5));
    this.tiles.receiveShadow = true;
    this.pathKey = '';
    this.boardGroup.add(side, this.tiles); // 판 밖은 투명(화면 배경이 보임)
    this.rocks?.dispose(); this.rocksFade?.dispose();
    this.obstacles = (v.board.obstacles ?? []).map((o) => [o[0], o[1]] as Cell);
    const n = Math.max(4, this.obstacles.length);
    this.rocks = new Batch(this.boardGroup, G.rock, lam(0x7c7a74), n, { cast: true, receive: true });
    this.rocksFade = new Batch(this.boardGroup, G.rock, rockFadeMat(), n, { cast: true });
    for (const s of v.board.spawns ?? [v.board.spawn]) {
      const g = new Mesh(G.gate, lam(0x6a3fa8, 0x2a1050));
      g.position.set(s[0] + 0.5, 0, s[1] + 0.5); g.castShadow = true;
      g.userData.gate = true;
      this.boardGroup.add(g);
    }
    this.faceGates();
    const core = new Group();
    // 기지는 재질을 따로(가림 반투명을 기지만 켜고 끄려고)
    const ped = new Mesh(G.corePed, new MeshLambertMaterial({ color: 0x5a5f6a })); ped.castShadow = true; ped.receiveShadow = true;
    const gem = new Mesh(G.core, new MeshLambertMaterial({ color: 0x3fa8ff, emissive: 0x1a5aa0 })); gem.castShadow = true;
    this.coreFaded = false;
    core.add(ped, gem); core.position.set(v.board.core[0] + 0.5, 0, v.board.core[1] + 0.5);
    core.userData.cell = [v.board.core[0], v.board.core[1]];
    this.coreObj = core;
    this.boardGroup.add(core);
    // 그림자 상자: 판을 덮게
    const sc = this.sun.shadow.camera;
    const R = Math.hypot(W, H) / 2 + 1;
    sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 0.5; sc.far = 60; sc.updateProjectionMatrix();
    this.sun.target.position.set(W / 2, 0, H / 2);
    this.sun.position.set(W / 2 - 6, 14, H / 2 + 4); // 왼쪽 위 뒤에서(그림자가 오른쪽 아래로)
  }

  private paintTiles(v: GameView): void {
    if (!this.tiles) return;
    const path = new Set<string>();
    for (const p of v.paths ?? [v.path]) for (const c of p) path.add(`${c[0]},${c[1]}`);
    const key = [...path].join(';');
    if (key === this.pathKey) return;
    this.pathKey = key;
    const { width: W, height: H } = v.board;
    const c = new Color();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const onPath = path.has(`${x},${y}`);
      c.setHex(onPath ? ((x + y) % 2 ? 0xb08a5a : 0xa98354) : (x + y) % 2 ? 0x5f8f4e : 0x588848);
      this.tiles.setColorAt(y * W + x, c);
    }
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  // ── 건물(모양별 배치) ──
  private tmpO = new Object3D();
  private tmpM = new Matrix4();
  private tmpC = new Color();
  private lookBatch(k: Look, fade = false): Batch {
    const m = fade ? this.looksFade : this.looks;
    let b = m.get(k);
    if (!b) { b = fade ? new Batch(this.scene, lookGeo(k), vertexColorFadeMat(), 8, { cast: true }) : new Batch(this.scene, lookGeo(k), vertexColorMat(), 32, { cast: true, receive: true }); m.set(k, b); }
    return b;
  }
  private static lookOf(s: GameView['structures'][number]): Look {
    return TOWER_LOOK[s.cardId] ?? (cardKind(s.cardId) === 'tower' ? 'tower' : s.passable ? 'trap' : 'wall');
  }

  /**
   * ④ 가림 반투명(3D-전환-기획 2.3): 배치 모드(고른 칸이 있을 때)에서 카메라와 고른 칸 사이에 있는 탑·벽·바위·기지를 40%로.
   * 보기 모드(targets 없음)는 모두 불투명.
   */
  private computeFaded(v: GameView, targets: readonly Cell[]): void {
    this.faded.clear();
    if (!targets.length) return;
    const objs: Occluder[] = [];
    for (const s of v.structures) { const h = LOOK_H[Board3D.lookOf(s)]; for (const c of s.cells) objs.push({ cell: [c[0], c[1]], height: h }); }
    for (const o of this.obstacles) objs.push({ cell: o, height: ROCK_H });
    objs.push({ cell: [v.board.core[0], v.board.core[1]], height: CORE_H });
    for (const i of occluders(this.cam, targets, objs)) this.faded.add(`${objs[i]!.cell[0]},${objs[i]!.cell[1]}`);
  }

  /** 입구 고리(반원)가 늘 카메라를 보게: 세로(yaw ±90)에서 옆으로 누워 보이지 않게 */
  private faceGates(): void {
    const yaw = Math.atan2(this.cam.position.x - this.cols / 2, this.cam.position.z - this.rows / 2);
    for (const c of this.boardGroup.children) if (c.userData.gate) c.rotation.y = yaw;
  }

  private syncRocks(): void {
    if (!this.rocks || !this.rocksFade) return;
    this.rocks.begin(); this.rocksFade.begin();
    const o = this.tmpO;
    for (const c of this.obstacles) {
      o.position.set(c[0] + 0.5, 0, c[1] + 0.5); o.rotation.set(0, (c[0] * 7 + c[1] * 13) % 6, 0); o.scale.set(1, 1, 1); o.updateMatrix();
      (this.faded.has(`${c[0]},${c[1]}`) ? this.rocksFade : this.rocks).add(o.matrix, undefined, c);
    }
    this.rocks.end(); this.rocksFade.end();
  }

  private syncCoreFade(v: GameView): void {
    const f = this.faded.has(`${v.board.core[0]},${v.board.core[1]}`);
    if (!this.coreObj || f === this.coreFaded) return;
    this.coreFaded = f;
    for (const c of this.coreObj.children) {
      const m = (c as Mesh).material as MeshLambertMaterial;
      m.transparent = f; m.opacity = f ? FADE : 1; m.depthWrite = !f; m.needsUpdate = true;
    }
  }

  private syncStructs(v: GameView, now: number): void {
    for (const b of this.looks.values()) b.begin();
    for (const b of this.looksFade.values()) b.begin();
    const k = 1 / Math.max(20, this.cell);
    const o = this.tmpO;
    for (const s of v.structures) {
      const look = Board3D.lookOf(s);
      // 반동·눌림(AttackFx 2D 값: dx,dy px → 칸으로 대략 /cell). 여러 칸 건물(ㄴ자)은 칸마다 1개, 피킹도 그 칸
      const xf = this.attack.towerXform(s.entityId, now);
      for (const c of s.cells) {
        o.position.set(c[0] + 0.5 + (xf ? xf.dx * k : 0), 0, c[1] + 0.5 + (xf ? xf.dy * k : 0));
        o.rotation.set(0, 0, 0);
        o.scale.set(1, xf ? xf.sy : 1, 1);
        o.updateMatrix();
        this.lookBatch(look, this.faded.has(`${c[0]},${c[1]}`)).add(o.matrix, undefined, [c[0], c[1]]);
      }
    }
    for (const b of this.looks.values()) b.end();
    for (const b of this.looksFade.values()) b.end();
    this.structCount = v.structures.length;
  }

  // ── 적(캡슐 배치 + 체력 막대 배치 2개) ──
  private syncEnemies(v: GameView, now: number): void {
    if (!this.enemyBatch) {
      this.enemyBatch = new Batch(this.scene, G.enemy, new MeshLambertMaterial({ color: 0xffffff }), 64, { cast: true, color: true });
      this.barBg = new Batch(this.scene, G.bar, new MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.8 }), 64, { color: true, order: 5 });
      this.barFill = new Batch(this.scene, G.bar, new MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }), 64, { color: true, order: 6 }); // 투명 목록에 같이 넣어야 renderOrder로 배경 위에 그려짐
    }
    const eb = this.enemyBatch, bg = this.barBg!, fill = this.barFill!;
    eb.begin(); bg.begin(); fill.begin();
    const camQ = this.cam.quaternion;
    const right = this.tmpV.set(1, 0, 0).applyQuaternion(camQ);
    const k = 1 / Math.max(20, this.cell);
    const o = this.tmpO, c = this.tmpC, dark = this.tmpC2.setHex(0x1a1a1a);
    for (const en of v.enemies) {
      const xf = this.attack.enemyXform(en.spawnId, now);
      const x = en.x + 0.5 + (xf ? xf.dx * k : 0), z = en.y + 0.5 + (xf ? xf.dy * k : 0);
      const sc = en.boss ? 1.8 : en.enemyId === 'E03' ? 1.3 : en.enemyId === 'E02' ? 0.85 : 1;
      o.position.set(x, 0, z); o.rotation.set(0, en.heading ? Math.atan2(en.heading[0], en.heading[1]) : 0, 0); o.scale.setScalar(sc); o.updateMatrix();
      // 피격 번쩍(발광 대신 인스턴스 색을 피해 색 쪽으로) · 감속(푸른 기운)
      c.setHex(ENEMY_COLOR[en.enemyId] ?? 0x6a4a8a);
      if (en.slowed) c.lerp(this.tmpC3.setHex(0x8fe6ff), 0.3);
      if (xf) c.lerp(this.tmpC3.set(HIT_GLOW[xf.color] ?? xf.color), Math.min(1, xf.a * 0.8));
      eb.add(o.matrix, c);
      // 체력 막대: 카메라를 보게(카메라 회전 그대로), 채움은 왼쪽 기준으로 줄어듦
      const top = 0.85 * sc, f = Math.max(0, Math.min(1, en.hp / en.maxHp));
      o.position.set(x, top, z); o.quaternion.copy(camQ); o.scale.set(1, 1, 1); o.updateMatrix();
      bg.add(o.matrix, dark);
      o.position.addScaledVector(right, -(1 - f) * 0.3); o.scale.set(Math.max(0.001, f), 1, 1); o.updateMatrix();
      fill.add(o.matrix, c.setHex(f > 0.5 ? 0x5ad25a : f > 0.25 ? 0xe6c040 : 0xe0503a));
    }
    eb.end(); bg.end(); fill.end();
  }
  private tmpV = new Vector3();
  private tmpC2 = new Color();
  private tmpC3 = new Color();

  // ── 화살·얼음·포탄(종류별 배치) ──
  private syncProjectiles(now: number): void {
    const get = (kind: 'shell' | 'arrow' | 'ice'): Batch => {
      let b = this.projBatch.get(kind);
      if (!b) {
        // 포탄 그림자 = 착탄 예고(2D drawShellShadows 대신 진짜 그림자)
        b = new Batch(this.projGroup, kind === 'shell' ? G.shell : kind === 'arrow' ? G.arrow : G.ice, kind === 'shell' ? lam(0x2a2622) : kind === 'arrow' ? lam(0x5a3d22) : lam(0xc9f3ff, 0x4aa0c0), 32, { cast: true });
        this.projBatch.set(kind, b);
      }
      return b;
    };
    for (const k of ['shell', 'arrow', 'ice'] as const) get(k).begin();
    const o = this.tmpO;
    this.attack.eachProjectile(now, (kind, x, y, h, dx, dy) => {
      // 2D는 탑 꼭대기를 y로 당겨 흉내 냄 → 3D에서는 높이로
      const base = kind === 'shell' ? 0.7 : 0.6;
      o.position.set(x, base + h, y); o.rotation.set(0, -Math.atan2(dy, dx), 0); o.scale.set(1, 1, 1); o.updateMatrix();
      get(kind).add(o.matrix);
    });
    for (const b of this.projBatch.values()) b.end();
  }

  // ── 입자(AttackFx 풀 그대로, 위치만 3D) ──
  private syncParticles(now: number): void {
    let alive = 0;
    this.attack.pool.each(now, (kind, x, y, size, rest) => {
      const isAdd = ADDITIVE.has(kind) || (kind === PK.Flame && rest > 0.15);
      const a = Math.min(0.85, kind === PK.Flame ? (rest > 0.15 ? 0.85 : rest * 4) : rest * 0.85);
      (isAdd ? this.addPts : this.normalPts).push(x, particleHeight(kind, rest), y, col(tint(kind, rest)), a, size * 2);
      alive++;
    });
    this.normalPts.commit(); this.addPts.commit();
    (this.attack as unknown as { lastAlive: number }).lastAlive = alive;
  }

  // ── 표시(고스트·안내 칸·고른 칸) ──
  private syncMarks(ghost: PlacementPreview | null, hl: readonly Cell[], focus: Cell | null): void {
    let i = 0;
    const put = (c: Cell, color: number, opacity: number): void => {
      let m = this.markPool[i];
      if (!m) { m = new Mesh(G.mark, new MeshBasicMaterial({ transparent: true, depthWrite: false })); this.markPool.push(m); this.marksGroup.add(m); }
      i++;
      m.visible = true; m.position.set(c[0] + 0.5, 0, c[1] + 0.5);
      const mm = m.material as MeshBasicMaterial; mm.color.setHex(color); mm.opacity = opacity;
    };
    if (ghost) for (const c of ghost.cells) put(c, ghost.valid ? 0x6ae06a : 0xe05a4a, 0.55);
    for (const c of hl) put(c, 0xffd65a, 0.4);
    if (focus) put(focus, 0xffffff, 0.35);
    for (let k = i; k < this.markPool.length; k++) this.markPool[k]!.visible = false;
  }

  draw(v: GameView, ghost: PlacementPreview | null, _fx: Fx[], now: number, _coreSelected: boolean, hlCells: readonly Cell[] = [], focus: Cell | null = null): void {
    if (this.lost || this.disposed) return;
    this.buildBoard(v);
    this.paintTiles(v);
    // 배치 모드 = 고른 칸(고스트 칸, 없으면 후보 칸)이 있을 때
    this.computeFaded(v, ghost?.cells ?? (focus ? [focus] : []));
    this.syncRocks();
    this.syncCoreFade(v);
    this.syncStructs(v, now);
    this.syncEnemies(v, now);
    this.syncProjectiles(now);
    this.syncParticles(now);
    this.syncMarks(ghost, hlCells, focus);
    this.pathFx.update(v.paths ?? [v.path], ghost, now, this.cam, this.h, this.renderer.getPixelRatio());
    if (this.coreObj) {
      const p = this.attack.coreGlow(now);
      const gem = this.coreObj.children[1] as Mesh;
      gem.rotation.y = now / 900;
      gem.scale.setScalar(1 + 0.25 * p);
      (gem.material as MeshLambertMaterial).emissive.setHex(p > 0.05 ? 0xa02a1a : 0x1a5aa0);
    }
    const nowT = performance.now() / 1000, dt = this.lastT ? Math.min(0.1, nowT - this.lastT) : 0; this.lastT = nowT;
    for (const m of this.mixers) m.update(dt);
    this.renderer.render(this.scene, this.cam);
    const r = this.renderer.info;
    this.info = { calls: r.render.calls, triangles: r.render.triangles, geometries: r.memory.geometries, textures: r.memory.textures };
  }

  /**
   * GLB 불러오기 시험(개발 메뉴): 판 가운데 칸에 모델을 올리고 첫 애니메이션을 돈다.
   * 반환: 메시 수·애니메이션 이름·불러온 시간(ms)
   */
  async loadGlb(url: string, cell: Cell, height = 1.2): Promise<{ meshes: number; clips: string[]; ms: number }> {
    const t0 = performance.now();
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const gltf = await new GLTFLoader().loadAsync(url);
    const root = gltf.scene;
    let meshes = 0;
    root.traverse((o) => { if ((o as Mesh).isMesh) { meshes++; o.castShadow = true; o.receiveShadow = true; } });
    // 크기 맞추기: 높이 height칸
    const box = new Box3().setFromObject(root);
    const size = new Vector3(); box.getSize(size);
    const s = height / Math.max(0.001, size.y);
    root.scale.setScalar(s);
    root.position.set(cell[0] + 0.5, -box.min.y * s, cell[1] + 0.5);
    this.scene.add(root);
    const clips = gltf.animations.map((a) => a.name);
    if (gltf.animations.length) {
      const mx = new AnimationMixer(root);
      mx.clipAction(gltf.animations[0]!).play();
      this.mixers.push(mx);
    }
    return { meshes, clips, ms: Math.round(performance.now() - t0) };
  }

  /** 문맥 잃음 상태(그리기 건너뜀) */
  private lost = false;
  private readonly onLost = (e: Event): void => {
    e.preventDefault();
    this.lost = true;
    clearTimeout(this.lostTimer);
    this.lostTimer = window.setTimeout(() => { if (this.lost && !this.disposed) this.onFatal?.('webglcontextlost: 3초 안에 되살아나지 않음'); }, 3000);
  };
  private readonly onRestored = (): void => {
    // three가 GL 상태·셰이더·버퍼를 다시 만든다. 판 캐시만 비워 다음 draw에서 새로 짓게 한다
    this.lost = false;
    clearTimeout(this.lostTimer);
    this.boardKey = ''; this.pathKey = '';
  };

  /** 개발 확인: 문맥 잃음 흉내(WEBGL_lose_context). restore=false면 되살리지 않아 2D 전환까지 본다 */
  simulateContextLoss(restore = true): boolean {
    const ext = this.renderer.getContext().getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    if (restore) setTimeout(() => ext.restoreContext(), 500);
    return true;
  }

  /**
   * dispose 규칙: 장면의 모든 geometry·material·texture를 놓고, 렌더러·문맥을 버린다.
   * 공용 도형(G)·재질 캐시(mats)도 놓는다(다음 Board3D가 쓰면 three가 GPU에 다시 올림).
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.lostTimer);
    this.canvas.removeEventListener('webglcontextlost', this.onLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored, false);
    this.pathFx.dispose();
    const geos = new Set<BufferGeometry>(), mts = new Set<Material>();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) geos.add(m.geometry);
      const mm = m.material as Material | Material[] | undefined;
      if (Array.isArray(mm)) mm.forEach((x) => mts.add(x)); else if (mm) mts.add(mm);
    });
    for (const g of Object.values(G)) geos.add(g);
    for (const g of looks.values()) geos.add(g);
    looks.clear();
    for (const m of [vcMat, vcFade, rockFade]) if (m) mts.add(m);
    vcMat = null; vcFade = null; rockFade = null;
    for (const b of [...this.looks.values(), ...this.looksFade.values(), ...this.projBatch.values(), this.rocks, this.rocksFade, this.enemyBatch, this.barBg, this.barFill]) b?.dispose();
    this.looks.clear(); this.looksFade.clear(); this.projBatch.clear();
    for (const m of mats.values()) mts.add(m);
    mats.clear();
    let tex = 0;
    for (const m of mts) {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) if (v && typeof v === 'object' && (v as { isTexture?: boolean }).isTexture) { (v as { dispose(): void }).dispose(); tex++; }
      m.dispose();
    }
    for (const g of geos) g.dispose();
    this.disposedCounts = { geometries: geos.size, materials: mts.size, textures: tex };
    for (const mx of this.mixers) mx.stopAllAction();
    this.mixers = [];
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
  /** 개발 확인: 마지막 dispose에서 놓은 수 */
  disposedCounts = { geometries: 0, materials: 0, textures: 0 };
}
