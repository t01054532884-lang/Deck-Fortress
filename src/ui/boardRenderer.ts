// 전장 캔버스 렌더. 상태는 GameView만 읽는다.
// 그림 모드(기본, 묶음 A 스프라이트)와 도형 모드(도형·색·문자, G1 비교용)를 artMode로 바꾼다.
// 점유·사거리·고스트는 두 모드 모두 논리 격자(칸) 기준.
import { AttackFx } from './attackFx';
import { newMarks, type BoardView, type PickMode, type RenderInfo } from './boardView';
import { boardLen, boardPt, boxHitsCell, cellCenter, cellRect, fitBoard, inBoard as onBoard, screenToCell, type BoardGeom } from './boardGeom';
import type { Cell, GameView, PlacementPreview } from '../core/api';
import { ArtSet, CARD_ART, ENEMY_ART } from './art';
import enemiesData from '../../docs/gdd/data/enemies.json';
import { cardInfo, dirStep, enemyName, isDirectional } from './cardInfo';

/** shield = 앞 방패에 막힌 타격(회색 숫자 text가 위로), warn = 공성 망치 경고, stun = 탑 멈춤 순간, summon = 그림자 부르기 */
/** VIS-08 피격 물듦: 피해 유형 색(물리=흰, 화염=주황, 냉기=하늘) → canvas filter */
/** VIS-08 피격 번쩍 색(물리=흰, 화염=주황, 냉기=하늘). canvas filter는 적마다 비싸서(QA-036 예산) 더하기 합성 빛 점으로 덮는다 */
export const HIT_GLOW: Record<string, string> = { white: '#ffffff', fire: '#ff8a2a', cold: '#8fe6ff' };

export interface Fx { kind: 'shot' | 'boom' | 'die' | 'place' | 'leak' | 'trap' | 'poison' | 'shield' | 'stun' | 'summon' | 'split' | 'chain' | 'flash'; a: [number, number]; b?: [number, number]; r?: number; t: number; dur: number; color: string; text?: string }

type Shape = 'square' | 'tri' | 'circle' | 'diamond' | 'hex' | 'hexs' | 'flat' | 'wall';
/**
 * 도형 모드 표시(그림이 아직 없는 카드는 그림 모드에서도 이것으로). 색만으로 구분하지 않게 모양 계열 + 글자.
 * 공격탑 = 기존 4모양, 지원 = 육각(hexs 작은 육각), 방벽 = 칸 가득(wall, edge 테두리색), 덫 = 바닥 무늬(flat).
 */
export const STRUCT_STYLE: Record<string, { color: string; glyph: string; shape: Shape; edge?: string }> = {
  C01: { color: '#7b8494', glyph: '', shape: 'square' },
  C02: { color: '#7b8494', glyph: '', shape: 'square' },
  N02: { color: '#7b8494', glyph: '', shape: 'square' }, // I자 방벽(방벽 계열, 도형 모드에서 '?'로 나오던 것)
  C03: { color: '#4ea3ff', glyph: 'A', shape: 'tri' },
  C04: { color: '#ff8a3d', glyph: 'F', shape: 'circle' },
  C05: { color: '#e6c84a', glyph: 'M', shape: 'square' },
  C06: { color: '#6fe3ff', glyph: 'S', shape: 'diamond' },
  N01: { color: '#7b8494', glyph: '+', shape: 'wall', edge: '#c8893a' },
  N04: { color: '#a6e05a', glyph: 'R', shape: 'tri' },
  N08: { color: '#3fc1b0', glyph: 'p', shape: 'hexs' },
  C09: { color: '#2fd3c3', glyph: 'G', shape: 'hex' },
  C10: { color: '#7fb0ff', glyph: '↗', shape: 'hex' },
  R01: { color: '#b48cff', glyph: 'P', shape: 'tri' },
  R03: { color: '#6fbf3a', glyph: 'V', shape: 'circle' },
  R04: { color: '#b08a5a', glyph: '', shape: 'flat' },
  H02: { color: '#ffd34d', glyph: '◎', shape: 'hex', edge: '#fff2b0' },
  // M2 새 카드(도형 모드 우선 — 그림 소재 전)
  N03: { color: '#3d7fd6', glyph: 'L', shape: 'tri' }, // 장궁탑
  N05: { color: '#9fb8c8', glyph: 'w', shape: 'tri' }, // 감시 초소
  R02: { color: '#ffe14d', glyph: 'Z', shape: 'diamond' }, // 번개탑
  R05: { color: '#7b8494', glyph: '', shape: 'square' }, // T자 방벽
  H01: { color: '#c9a36a', glyph: 'B', shape: 'square', edge: '#fff2b0' }, // 성벽 포대
  H03: { color: '#ff6a3d', glyph: '♨', shape: 'hex', edge: '#fff2b0' }, // 용광로
  L04: { color: '#ffcc33', glyph: 'Ω', shape: 'hex', edge: '#fff7c2' }, // 과부하 발전소(전설 — 금 테두리)
};
const POISON = '#7ddc4a';
/** 1팀 api 선택 필드(병합 전후 모두 컴파일되게 교차 타입으로 읽는다) */
type StructV = GameView['structures'][number] & { rotation?: number; passable?: boolean; buffs?: { name: string; stat: string; multiplier: number }[] };
type EnemyV = GameView['enemies'][number] & { poisoned?: boolean };
type PreviewV = PlacementPreview & { line?: Cell[]; buffTargets?: string[] };
/** 입구별 경로 색: 입구 1 노랑(기존), 입구 2 청록. 미리보기는 밝은 색 */
export const SPAWN_COLORS = ['#f2c14e', '#5fd3c6'] as const;
// VIS-05 B1: 바뀔 길 = 하늘(--ally #6ec8ff) 반투명. 입구 2는 조금 밝게
// VIS-05 B2: 흙길 위 점선·화살표 색(금색 계열 안 씀). 입구 2는 청록
const DIRT_TINT = ['rgba(240,226,196,0.65)', 'rgba(127,224,212,0.7)'] as const; // 크림·베이지 알파 0.65(판정 073c4f1)
const SPAWN_PREVIEW = ['rgba(110,200,255,0.85)', 'rgba(170,230,255,0.85)'] as const;
/** 입구 목록·입구별 경로(입구 1개 맵이면 [spawn]·[path]) */
export function spawnsOf(v: GameView): Cell[] { return v.board.spawns ?? [v.board.spawn]; }
export function pathsOf(v: GameView): Cell[][] { return v.paths ?? [v.path]; }
/** 인접 효과 한 줄 문구: 피해 ×1.1 → "+10%", 간격 ×0.9 → "빠름 10%" */
/** 코어 label이 없을 때(병합 전) 효과 이름 한국어 */
export const BUFF_NAME: Record<string, string> = { power: '동력', reinforce: '보강', resonance: '공명', rapidLink: '연계', amplify: '증폭', watch: '감시', longbow: '장궁', rampart: '성벽 포대', furnace: '용광로' };
export const buffText = (b: { stat: string; multiplier: number; add?: number }): string =>
  b.stat === 'range' ? `사거리 +${b.add ?? 0}` : b.stat === 'interval' ? `빠름 ${Math.round((1 - b.multiplier) * 100)}%` : `+${Math.round((b.multiplier - 1) * 100)}%`;
export const ENEMY_STYLE: Record<string, { color: string; r: number; glyph: string }> = {
  E01: { color: '#c46bff', r: 0.26, glyph: '' },
  E02: { color: '#ff6b9a', r: 0.2, glyph: '≫' },
  E03: { color: '#a0a0a0', r: 0.34, glyph: '■' },
  E04: { color: '#6f8fb0', r: 0.28, glyph: '' }, // 방패체: 앞 방패 반원은 따로 그린다
  E05: { color: '#b0563a', r: 0.44, glyph: '◆' }, // 지역 1 보스
  E06: { color: '#3fb6a8', r: 0.3, glyph: '✕' }, // 분열체: 금 간 덩어리(죽으면 둘로)
  E06s: { color: '#7fe6d8', r: 0.18, glyph: '' }, // 작은 분열체(그림자의 60%)
  E07: { color: '#6a4bb0', r: 0.46, glyph: '◈' }, // 지역 2 보스 균열 군주
};
/** 보스 오라 반경(칸) — 데이터(enemies.json bossPatterns.aura)에서. 화면 표시용 */
const AURA_R = new Map((enemiesData as { id: string; bossPatterns?: { aura?: { radius: number } } }[]).filter((e) => e.bossPatterns?.aura).map((e) => [e.id, e.bossPatterns!.aura!.radius]));

export class BoardRenderer implements BoardView {
  readonly kind = '2d' as const;
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  cell = 40;
  private ox = 0;
  private oy = 0;
  private dpr = 1;
  /** true = 그림 모드, false = 도형 모드 */
  artMode = true;
  private art: ArtSet | null = null;
  /** 적 좌우 방향(왼쪽 이동 시 그림 반전) */
  private facing = new Map<number, { x: number; dir: 1 | -1 }>();

  private arts(): ArtSet | null {
    if (!this.artMode) return null;
    if (!this.art) this.art = new ArtSet();
    return this.art;
  }

  /** VIS-09: 판↔화면 변환(순수 함수 boardGeom). 입력·그리기·확대경·고스트·사거리가 같은 값을 쓴다 */
  geom: BoardGeom = { cell: 1, cols: 12, rows: 8 };
  /** 칸 단위 길이 → px(boardGeom.boardLen). 반지름·두께·여백도 같은 변환을 거친다 */
  private len(v: number): number { return boardLen(this.geom, v); }
  /** VIS-08 공격 연출 공통 장치(입자 풀·탑/적 변형·기지 맥동). app이 이벤트를 넣고 여기서 그린다 */
  readonly attack = new AttackFx();

  /** 2D 캔버스는 GPU 자원이 없어 놓을 것이 거의 없다(그림 캐시만 비움) */
  dispose(): void { this.bg = null; }
  renderInfo(): RenderInfo { return { renderer: '2d', pixelRatio: this.dpr }; }

  resize(w: number, h: number, cols: number, rows: number): void {
    this.dpr = window.devicePixelRatio || 1;
    const fit = fitBoard(w, h, cols, rows);
    this.geom = { cell: fit.cell, cols, rows };
    this.cell = fit.cell;
    const cw = fit.width;
    const ch = fit.height;
    // 같은 크기면 캔버스를 다시 만들지 않는다(크기 재설정은 캔버스를 지워 깜빡임이 생김)
    if (this.canvas.width === Math.round(cw * this.dpr) && this.canvas.height === Math.round(ch * this.dpr)) return;
    this.canvas.style.width = `${cw}px`;
    this.canvas.style.height = `${ch}px`;
    this.canvas.width = Math.round(cw * this.dpr);
    this.canvas.height = Math.round(ch * this.dpr);
  }

  /** 2D는 위에서 보므로 배치·보기 모드가 같다 */
  cellAt(clientX: number, clientY: number, cols: number, rows: number, _mode?: PickMode): Cell | null {
    const r = this.canvas.getBoundingClientRect();
    return screenToCell({ cell: this.cell, cols, rows }, r.left, r.top, clientX, clientY);
  }

  /** 칸이 이 크기(CSS px)보다 작으면 고른 칸 주변을 확대해 보여 준다(기획서 13장 '선택 확대경'). */
  magnifyBelow = 46;
  private bg: HTMLCanvasElement | null = null;
  private bgKey = '';

  draw(v: GameView, ghost: PlacementPreview | null, fx: Fx[], now: number, coreSelected: boolean, hlCells: readonly Cell[] = [], focus: Cell | null = null, ghostCard: string | null = null): void {
    const c = this.ctx;
    const s = this.cell;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const { width: W, height: H, core } = v.board;
    const art = this.arts();
    const tiles = art?.tiles.filter((t) => t.complete && t.naturalWidth) ?? [];
    // 바닥 + 격자: VIS-05 B2 정적 캐시(판 크기·칸·dpr·타일·단계가 같으면 다시 그리지 않음)
    // 그림 모드 격자는 준비 단계에만 은은하게, 전투 중에는 숨김. 도형 모드는 그대로
    const gridOn = !tiles.length || v.phase === 'prep';
    const bgKey = `${W}x${H}@${s}/${this.dpr}/${tiles.length}/${gridOn ? 1 : 0}`;
    if (this.bgKey !== bgKey || !this.bg) {
      const bg = this.bg ?? document.createElement('canvas');
      bg.width = Math.round(this.len(W) * this.dpr); bg.height = Math.round(this.len(H) * this.dpr);
      const b = bg.getContext('2d')!;
      b.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          if (tiles.length === 2) b.drawImage(tiles[hash2(x, y) & 1]!, ...cellRect(this.geom, [x, y]));
          else { b.fillStyle = (x + y) % 2 ? '#1d2430' : '#1a202b'; b.fillRect(...cellRect(this.geom, [x, y])); }
        }
      if (gridOn) {
        b.strokeStyle = tiles.length ? 'rgba(10,30,20,0.14)' : '#2a3342';
        b.lineWidth = 1;
        for (let x = 0; x <= W; x++) { const [lx, ly] = boardPt(this.geom, x, H); b.beginPath(); b.moveTo(lx + 0.5, 0); b.lineTo(lx + 0.5, ly); b.stroke(); }
        for (let y = 0; y <= H; y++) { const [lx, ly] = boardPt(this.geom, W, y); b.beginPath(); b.moveTo(0, ly + 0.5); b.lineTo(lx, ly + 0.5); b.stroke(); }
      }
      this.bg = bg; this.bgKey = bgKey;
    }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.bg, this.ox * this.dpr, this.oy * this.dpr); c.restore();
    // 카드를 고르면 관련 칸(고른 칸 둘레 사거리 안, 없으면 1칸)만 격자를 선명하게
    if (tiles.length && v.phase === 'prep' && focus) {
      const r = Math.max(1, Math.ceil(ghost?.range ?? 1));
      c.save(); c.strokeStyle = 'rgba(235,245,255,0.35)'; c.lineWidth = 1;
      for (let y = Math.max(0, focus[1] - r); y <= Math.min(H - 1, focus[1] + r); y++)
        for (let x = Math.max(0, focus[0] - r); x <= Math.min(W - 1, focus[0] + r); x++) c.strokeRect(...cellRect(this.geom, [x, y], 0.5));
      c.restore();
    }

    // 장애물(바위): 지을 수 없고 적도 못 지나가는 칸
    for (const [ox, oy] of v.board.obstacles ?? []) {
      const [x, y] = boardPt(this.geom, ox, oy), m = Math.max(2, this.len(0.08)), rr = this.len(0.22);
      // VIS-06 C1: 바위 아래쪽 옆면 띠(4~6px) — 칸 안에서만
      { const band = Math.max(4, Math.min(6, this.len(0.12))); c.fillStyle = 'rgba(40,36,32,0.9)'; c.beginPath(); c.roundRect(x + m, y + s - m - band + 2, s - 2 * m, band, rr * 0.5); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.roundRect(x + m + 2, y + m + 3, s - 2 * m, s - 2 * m, rr); c.fill();
      c.fillStyle = '#5b616b'; c.beginPath(); c.roundRect(x + m, y + m, s - 2 * m, s - 2 * m, rr); c.fill();
      c.fillStyle = '#737a85'; c.beginPath(); c.roundRect(x + m + this.len(0.1), y + m + this.len(0.08), this.len(0.5), this.len(0.3), rr * 0.7); c.fill();
      c.strokeStyle = '#2f343b'; c.lineWidth = Math.max(1, this.len(0.04)); c.beginPath(); c.roundRect(x + m, y + m, s - 2 * m, s - 2 * m, rr); c.stroke();
    }

    // 입구 / 기지
    const spawns = spawnsOf(v);
    const multi = spawns.length > 1;
    const paths = pathsOf(v);
    if (art?.get('spawn_gate') && art.get('core_beacon')) {
      for (const sp of spawns) { c.fillStyle = 'rgba(122,35,35,0.35)'; c.fillRect(...cellRect(this.geom, sp)); }
      c.fillStyle = coreSelected ? 'rgba(80,150,255,0.55)' : 'rgba(29,63,115,0.35)'; c.fillRect(...cellRect(this.geom, core));
    } else {
      spawns.forEach((sp, i) => this.label(sp, '#7a2323', multi ? `IN${i + 1}` : 'IN', '#ffb3b3'));
      this.label(core, coreSelected ? '#2b5ea8' : '#1d3f73', 'CORE', '#cfe3ff');
    }

    // 덫(통행 가능 건물): 경로 선·적보다 먼저 바닥에 납작하게
    const structs = v.structures as StructV[];
    const isTrap = (st: StructV) => st.passable === true || STRUCT_STYLE[st.cardId]?.shape === 'flat';
    for (const st of structs) if (isTrap(st)) for (const cell of st.cells) this.trap(cell, STRUCT_STYLE[st.cardId]?.color ?? '#b08a5a', 1);
    const gv = ghost as PreviewV | null;
    // 관통탑 미리보기: 공격 4칸(경로 칸은 진하게)
    if (gv?.line?.length) {
      const onPath = new Set(paths.flat().map((p) => `${p[0]},${p[1]}`));
      for (const q of gv.line) {
        c.fillStyle = onPath.has(`${q[0]},${q[1]}`) ? 'rgba(180,140,255,0.55)' : 'rgba(180,140,255,0.2)';
        c.fillRect(...cellRect(this.geom, q, 1));
      }
    }

    // 경로: 현재(그림 모드 = 흙길 + 크림 점선, 도형 모드 = 입구 색 실선) + 미리보기(다르면 하늘 점선)
    // 입구 2개: 입구별 색. 입구 2 경로는 입구 1 경로와 만나는 칸까지만 그리고 그 칸에 합류 표시
    const prevPaths = ghost && ghost.valid ? (gv?.paths ?? [ghost.path]) : null;
    const lines = paths.map((p, i) => {
      const pv = prevPaths?.[i] ?? null;
      return { cur: p, pv: pv && !samePath(pv, p) ? pv : null, i };
    });
    const clip = (p: Cell[], base: Cell[] | undefined): { p: Cell[]; join: Cell | null } => {
      if (!base) return { p, join: null };
      const on = new Set(base.map((q) => `${q[0]},${q[1]}`));
      const k = p.findIndex((q) => on.has(`${q[0]},${q[1]}`));
      return k < 0 ? { p, join: null } : { p: p.slice(0, k + 1), join: p[k]! };
    };
    const joins: Cell[] = [];
    for (const { cur, pv, i } of [...lines].reverse()) { // 입구 1이 위에 오도록 입구 2부터
      const col = SPAWN_COLORS[i] ?? SPAWN_COLORS[0];
      const cc = i ? clip(cur, paths[0]) : { p: cur, join: null };
      if (this.art && this.artMode) this.dirtPath(cc.p, DIRT_TINT[i] ?? DIRT_TINT[0], !!pv); else this.path(cc.p, pv ? col + '59' : col, false);
      if (cc.join) joins.push(cc.join);
      if (pv) {
        const pc = i ? clip(pv, prevPaths?.[0] ?? paths[0]) : { p: pv, join: null };
        this.path(pc.p, SPAWN_PREVIEW[i] ?? SPAWN_PREVIEW[0], true);
      }
    }
    for (const j of joins) this.joinMark(j);
    const pills: [number, number, string, string][] = [];
    // VIS-05 B1: 길 +n칸 — 미리보기 경로 길이 − 지금 경로 길이(UI 계산, 코어 그대로). 입구 2개면 입구마다, 막히면 빨강 '길 막힘'
    if (ghost && prevPaths) {
      const ds = paths.map((cur, i) => (prevPaths[i] ? prevPaths[i]!.length - cur.length : 0));
      if (ds.some((d) => d !== 0)) ds.forEach((d, i) => {
        if (!multi && d === 0) return;
        const pv = prevPaths[i] ?? paths[i]!;
        const at = pv[Math.max(0, pv.length - 3)] ?? pv[pv.length - 1]!; // 길 끝(기지) 조금 앞
        const txt = (multi ? `입구${i + 1} ` : '') + (d > 0 ? `+${d}칸` : d < 0 ? `−${-d}칸` : '+0');
        pills.push([...boardPt(this.geom, at[0] + 0.5, at[1] - 0.15 - i * 0.55), txt, d > 0 ? '#6ec8ff' : d < 0 ? '#ffb36e' : '#b3a690']);
      });
    } else if (ghost && !ghost.valid && ghost.reason === 'BLOCKS_PATH') {
      const f = ghost.cells[0];
      const b = (ghost as { blockedSpawn?: number[] }).blockedSpawn;
      if (f) pills.push([...boardPt(this.geom, f[0] + 0.5, f[1] - 0.2), b?.length ? `길 막힘 · 입구 ${b.map((i) => i + 1).join('·')}` : '길 막힘 · 기지까지 길이 없어요', '#ff5a5a']);
    }

    // 건물(그림 모드: 아래 줄이 앞에 오도록 y 순서로, 입구·기지 포함)
    if (art?.get('core_beacon')) {
      // 그림이 없는 새 카드는 도형으로(방벽 계열은 방벽 블록 + 표시)
      const items: { cell: Cell; name?: string; card?: string; ent?: string }[] = [...spawns.map((cell) => ({ cell, name: 'spawn_gate' })), { cell: core, name: 'core_beacon' }];
      for (const st of structs) {
        if (isTrap(st)) continue;
        for (const cell of st.cells) {
          const named = CARD_ART[st.cardId];
          const wall = cardInfo(st.cardId).tags.includes('wall');
          items.push(named && art.get(named) ? { cell, name: named, ent: st.entityId } : wall ? { cell, name: (cell[0] + cell[1]) & 1 ? 'wall_block_b' : 'wall_block_a', card: st.cardId } : { cell, card: st.cardId });
        }
      }
      items.sort((a, b) => a.cell[1] - b.cell[1] || a.cell[0] - b.cell[0]);
      // VIS-06 C1: 건물 바닥 접지 그림자(타원) + 방벽은 아래쪽 옆면 띠(4~6px). 그림은 그대로, 코드로 덧그림
      c.save();
      for (const it of items) {
        const [cx, by] = boardPt(this.geom, it.cell[0] + 0.5, it.cell[1] + 0.9);
        c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(cx, by, this.len(0.38), this.len(0.12), 0, 0, Math.PI * 2); c.fill();
        if (it.name?.startsWith('wall_block')) {
          const band = Math.max(4, Math.min(6, this.len(0.12)));
          c.fillStyle = 'rgba(70,52,36,0.85)'; { const [bx0, by0] = boardPt(this.geom, it.cell[0] + 0.1, it.cell[1] + 1); c.fillRect(bx0, by0 - band, this.len(0.8), band); };
        }
      }
      c.restore();
      for (const it of items) {
        if (it.name) {
          const [ix, iy] = boardPt(this.geom, it.cell[0] + 0.5, it.cell[1] + 0.92);
          const xf = it.ent ? this.attack.towerXform(it.ent, now) : it.name === 'core_beacon' ? this.corePulseXf(now) : null;
          if (xf) { // VIS-08: 반동·눌림·떨림(그림 발 위치 기준 변형) + 발광
            c.save(); c.translate(ix + xf.dx, iy + xf.dy); c.scale(xf.sx, xf.sy); c.translate(-ix, -iy);
            const d = art.draw(c, it.name, ix, iy, s);
            c.restore();
            if (xf.glow && d) { c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.7 * xf.glow.a; const g = this.len(0.42); c.drawImage(this.attack.dot(xf.glow.color), ix - g, (d.top + iy) / 2 - g, g * 2, g * 2); c.restore(); }
          } else art.draw(c, it.name, ix, iy, s);
        }
        const sty = it.card ? STRUCT_STYLE[it.card] : undefined;
        if (it.card && !it.name) this.shape(it.cell, sty?.color ?? '#888', sty?.shape ?? 'square', sty?.glyph ?? '?', 1, sty?.edge);
        else if (sty?.glyph && it.name?.startsWith('wall_block')) this.badge(it.cell, sty.glyph, sty.edge ?? '#fff');
      }
      if (multi) spawns.forEach((sp, i) => this.spawnNo(sp, i));
      // 기지 체력(그림 위 글자)
      const t = `${Math.max(0, Math.ceil(v.coreHp))}/${v.coreMaxHp}`;
      c.font = `bold ${Math.max(10, this.len(0.26)) * this.attack.coreTextScale(now)}px system-ui`; // VIS-08 누출: HP 숫자 튐
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const tw = c.measureText(t).width + 8, [tx, ty0] = boardPt(this.geom, core[0] + 0.5, core[1] + 1), ty = ty0 - Math.max(7, this.len(0.16));
      c.fillStyle = 'rgba(10,14,22,0.75)'; c.fillRect(tx - tw / 2, ty - Math.max(7, this.len(0.15)), tw, Math.max(14, this.len(0.3)));
      c.fillStyle = v.coreHp < v.coreMaxHp * 0.3 ? '#ff8080' : '#ffe6a8'; c.fillText(t, tx, ty); c.textBaseline = 'alphabetic';
    } else {
      c.fillStyle = '#cfe3ff';
      c.font = `${Math.max(10, this.len(0.24))}px system-ui`;
      c.textAlign = 'center';
      c.fillText(`${Math.max(0, Math.ceil(v.coreHp))}/${v.coreMaxHp}`, ...boardPt(this.geom, core[0] + 0.5, core[1] + 0.9));
      for (const st of structs) {
        if (isTrap(st)) continue;
        const style = STRUCT_STYLE[st.cardId] ?? { color: '#888', glyph: '?', shape: 'square' as const };
        for (const cell of st.cells) this.shape(cell, style.color, style.shape, style.glyph, 1, style.edge);
      }
    }
    // 관통탑 방향(두 모드 공통: 칸 가장자리 화살촉)
    for (const st of structs) if (st.rotation !== undefined && isDirectional(st.cardId)) this.dirArrow(st.cells[0]!, st.rotation, '#d9c4ff');
    // 보스 공성 망치: 멈춘 탑은 회색 덮개 + "멈춤", 곧 맞을 탑은 빨간 점멸 테두리 + "!"
    for (const st of structs) {
      if (st.stunned) for (const cell of st.cells) this.stunnedCell(cell, now);
      if (st.warned) this.warnCell(st.cells[0]!, now);
    }
    // 배치 미리보기가 입구 길을 끊으면 그 입구를 빨갛게 깜빡(입구 2개 맵, 입구 그림 위에)
    if (ghost && !ghost.valid && multi) for (const i of ghost.blockedSpawn ?? []) { const sp = spawns[i]; if (sp) this.warnCell(sp, now); }
    this.drawMarks(structs, now);
    // 반대편 균열 경고(E07): 소환 직전 그 입구가 깜빡
    for (const [i, until] of this.spawnWarn) { const sp = spawns[i]; if (now < until && sp) this.warnCell(sp, now); else if (now >= until) this.spawnWarn.delete(i); }
    // 반대편 균열(길 가운데 칸) 소환 경고: 그 칸에 보라 테두리 깜빡
    for (const [k, w] of this.riftWarn) { if (now < w.until) this.riftCell(w.cell, now); else this.riftWarn.delete(k); }
    // 준비 단계: 인접 효과 받는 탑에 작은 표시(효과 개수), 미리보기에서 효과가 바뀌는 탑은 청록 테두리 + 연결선
    if (v.phase === 'prep') {
      for (const st of structs) if (st.buffs?.length) this.buffDot(st.cells[0]!, st.buffs.length);
      if (gv?.buffTargets?.length && gv.cells[0]) {
        const g0 = gv.cells[0];
        c.save(); c.strokeStyle = 'rgba(80,230,210,0.9)'; c.lineWidth = 2;
        for (const id of gv.buffTargets) {
          const t = structs.find((q) => q.entityId === id)?.cells[0];
          if (!t) continue;
          c.strokeRect(...cellRect(this.geom, t, 3));
          c.beginPath(); c.moveTo(...boardPt(this.geom, g0[0] + 0.5, g0[1] + 0.5)); c.lineTo(...boardPt(this.geom, t[0] + 0.5, t[1] + 0.5)); c.stroke();
        }
        c.restore();
      }
    }

    // 첫 플레이 안내 강조 칸(점멸 테두리)
    if (hlCells.length) {
      const c2 = this.ctx; c2.save();
      c2.strokeStyle = `rgba(110,200,255,${0.45 + 0.45 * Math.abs(Math.sin(now / 300))})`; c2.lineWidth = 3; c2.setLineDash([5, 4]);
      for (const hc of hlCells) c2.strokeRect(...cellRect(this.geom, hc, 3));
      c2.restore();
    }

    // 설치 고스트
    if (ghost && ghost.cells.length) {
      const col = ghost.valid ? 'rgba(62,207,110,0.45)' : 'rgba(255,90,90,0.45)';
      const edge = ghost.valid ? '#3ecf6e' : '#ff5a5a';
      const gm: BoardGeom = { cell: s, cols: W, rows: H };
      for (const g of ghost.cells) {
        if (!onBoard(gm, g)) continue;
        const [gx, gy, gw, gh] = cellRect(gm, g, 2);
        c.fillStyle = col;
        c.fillRect(gx, gy, gw, gh);
        c.strokeStyle = edge;
        c.lineWidth = 3;
        c.strokeRect(gx, gy, gw, gh);
      }
      const g0 = ghost.cells[0]!;
      // 그림 모드: 놓일 건물 그림을 반투명으로(확대경에도 그대로 보임)
      const gSty = ghostCard ? STRUCT_STYLE[ghostCard] : undefined;
      const gNamed = ghostCard ? CARD_ART[ghostCard] : undefined;
      const gWall = !!ghostCard && cardInfo(ghostCard).tags.includes('wall');
      const ghostArt = art && ghostCard && ((gNamed && art.get(gNamed)) || gWall) ? art : null;
      const inBoard = ghost.cells.filter((g) => g[0] >= 0 && g[1] >= 0 && g[0] < W && g[1] < H).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      if (ghostArt) {
        for (const g of inBoard)
          ghostArt.draw(c, gNamed && ghostArt.get(gNamed) ? gNamed : ((g[0] + g[1]) & 1 ? 'wall_block_b' : 'wall_block_a'), ...boardPt(this.geom, g[0] + 0.5, g[1] + 0.92), s, false, ghost.valid ? 0.8 : 0.55);
      } else if (art && gSty) { // 그림 없는 새 카드: 도형을 반투명으로
        for (const g of inBoard) gSty.shape === 'flat' ? this.trap(g, gSty.color, 0.75) : this.shape(g, gSty.color, gSty.shape, gSty.glyph, 0.75, gSty.edge);
      }
      if (ghostCard && isDirectional(ghostCard)) this.dirArrow(g0, (gv?.line?.[0] ? lineRot(g0, gv.line[0]) : 0), '#ffffff');
      // 관통탑(방향 카드)은 직선 칸 강조로 대신 — 설치 불가(직선 없음)일 때도 원은 그리지 않는다
      if (ghost.range && !gv?.line?.length && !(ghostCard && isDirectional(ghostCard))) {
        // VIS-05 B1: 사거리 = 하늘(아군 범위) 반투명. 설치 불가면 빨강
        c.strokeStyle = ghost.valid ? 'rgba(110,200,255,0.85)' : 'rgba(255,90,90,0.8)';
        c.fillStyle = ghost.valid ? 'rgba(110,200,255,0.10)' : 'rgba(255,90,90,0.08)';
        c.setLineDash([6, 4]);
        c.lineWidth = 2;
        c.beginPath();
        const [rcx, rcy] = cellCenter({ cell: s, cols: W, rows: H }, g0);
        c.arc(rcx, rcy, this.len(ghost.range), 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.setLineDash([]);
      }
      // 체크·금지 아이콘(색상만으로 구분하지 않음)
      // 그림이 있으면 그림을 가리지 않게 칸 오른쪽 위에 작게(원 배경)
      const [mx, my] = ghostArt ? boardPt(this.geom, g0[0] + 0.8, g0[1] + 0.2) : boardPt(this.geom, g0[0] + 0.5, g0[1] + 0.5);
      if (ghostArt) { c.fillStyle = ghost.valid ? '#1f8f4a' : '#b23b3b'; c.beginPath(); c.arc(mx, my, this.len(0.2), 0, Math.PI * 2); c.fill(); }
      c.font = `bold ${this.len((ghostArt ? 0.3 : 0.5))}px system-ui`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#fff';
      c.fillText(ghost.valid ? '✓' : '⊘', mx, my);
      c.textBaseline = 'alphabetic';
    }

    // 적
    const seen = new Set<number>();
    // 균열 갑옷(보스 오라): 반경 원(옅게). 적보다 먼저 바닥에
    const leaps: { px: number; top: number; to: Cell }[] = [];
    const bars: [number, number, number, number][] = [];
    for (const e of v.enemies) {
      const ar = AURA_R.get(e.enemyId);
      if (!ar) continue;
      const [ax, ay] = boardPt(this.geom, e.x + 0.5, e.y + 0.5);
      c.save(); c.fillStyle = 'rgba(150,110,255,0.12)'; c.strokeStyle = 'rgba(170,130,255,0.55)'; c.lineWidth = 2; c.setLineDash([6, 5]);
      c.beginPath(); c.arc(ax, ay, this.len(ar), 0, Math.PI * 2); c.fill(); c.stroke(); c.restore();
    }
    const crowd = v.enemies.length > 12; // 몰리면 적을 조금 투명하게(경로·타워 가독성)
    const enemies = art ? [...v.enemies].sort((a, b) => a.y - b.y) : v.enemies;
    for (const e of enemies as EnemyV[]) {
      seen.add(e.spawnId);
      if (e.poisoned) { // 독: 발밑 초록 고리 + 올라가는 점(두 모드 공통, 감속 고리와 겹쳐도 구분)
        const [px0, py0] = boardPt(this.geom, e.x + 0.5, e.y + 0.5);
        c.save(); c.strokeStyle = POISON; c.lineWidth = 2; c.setLineDash([3, 2]);
        c.beginPath(); c.ellipse(px0, py0 + this.len(0.26), this.len(0.24), this.len(0.08), 0, 0, Math.PI * 2); c.stroke(); c.restore();
        const ph = ((now / 600 + e.spawnId * 0.37) % 1);
        c.fillStyle = POISON; c.globalAlpha = 1 - ph;
        c.beginPath(); c.arc(px0 + this.len(0.14), py0 - this.len(0.1) - this.len(ph) * 0.3, this.len(0.05), 0, Math.PI * 2); c.fill();
        c.globalAlpha = 1;
      }
      const st = ENEMY_STYLE[e.enemyId] ?? { color: '#fff', r: 0.25, glyph: '' };
      const [px, py] = boardPt(this.geom, e.x + 0.5, e.y + 0.5);
      let r = this.len(st.r), top = py - r;
      const name = art ? ENEMY_ART[e.enemyId] : undefined;
      if (art && name && art.get(name)) {
        const f = this.facing.get(e.spawnId);
        const dir: 1 | -1 = !f ? 1 : e.x < f.x - 1e-4 ? -1 : e.x > f.x + 1e-4 ? 1 : f.dir;
        this.facing.set(e.spawnId, { x: e.x, dir });
        const bob = Math.abs(Math.sin(now / 140 + e.spawnId)) * this.len(0.04); // 걷기 대신 통통 튀기
        this.frostFeet(e, px, py, now); // VIS-08: 하늘색 타원 대신 발밑 서리 결정(slow.amount로 개수, 끝나면 0.2초 녹음)
        const hx = this.attack.enemyXform(e.spawnId, now);
        let d: { top: number } | null;
        if (hx) { // VIS-08 피격: 피해 유형 색으로 물듦 + 맞은 반대쪽으로 1~2px 밀림
          d = art.draw(c, name, px + hx.dx, py + this.len(0.26) - bob + hx.dy, s, dir < 0, crowd ? 0.82 : 1);
          const gr = this.len(0.42), gy = d ? (d.top + py + this.len(0.26)) / 2 : py;
          c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.8;
          c.drawImage(this.attack.dot(HIT_GLOW[hx.color] ?? '#ffffff'), px + hx.dx - gr, gy + hx.dy - gr, gr * 2, gr * 2);
          c.restore();
        } else d = art.draw(c, name, px, py + this.len(0.26) - bob, s, dir < 0, crowd ? 0.82 : 1);
        if (d) { top = d.top; r = this.len(0.3); }
      } else {
        c.fillStyle = st.color;
        c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
        if (e.slowed) { c.strokeStyle = '#6fe3ff'; c.lineWidth = 3; c.stroke(); }
        if (st.glyph) { c.fillStyle = '#111'; c.font = `bold ${r}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(st.glyph, px, py); c.textBaseline = 'alphabetic'; }
      }
      if (e.frontShield !== undefined && e.heading) this.frontShield(px, py, r, e.heading, now - (this.shieldHit.get(e.spawnId) ?? -1e9));
      if (e.auraArmor) this.armorIcon(px + r * 0.75, top - this.len(0.02), Math.max(6, this.len(0.13)));
      // E07 균열 도약 준비(view.leap, 준비 중일 때만): 머리 위 "!" 깜빡 + 착지 칸 빨간 테두리(적 다 그린 뒤)
      const lp = (e as { leap?: { to: Cell; secondsLeft: number } }).leap;
      if (lp) leaps.push({ px, top, to: lp.to });
      if (e.boss) { c.save(); c.strokeStyle = '#ffd25a'; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(px, py, r + this.len(0.1), 0, Math.PI * 2); c.stroke(); c.restore(); continue; } // 보스 체력은 위 막대로
      const w = this.len(0.6), hp = Math.max(0, e.hp / e.maxHp);
      if (hp >= 0.999) continue; // 다친 적만 체력바(밀집 시 가독성)
      bars.push([px, top, w, hp]); // VIS-08: 체력 막대는 효과·입자 위에(나중에 그림)
    }
    if (this.facing.size > seen.size) for (const id of this.facing.keys()) if (!seen.has(id)) this.facing.delete(id);
    if (this.shieldHit.size > seen.size) for (const id of this.shieldHit.keys()) if (!seen.has(id)) this.shieldHit.delete(id);
    // 적이 경로를 덮어도 길이 보이도록 얇은 경로선을 적 위에 한 번 더(W8 가독성)
    if (v.enemies.length) paths.forEach((p, i) => this.pathThin(i ? clip(p, paths[0]).p : p, i));

    // 효과
    for (const f of fx) {
      if (f.t - now > 30) continue; // 일부러 늦게 시작하는 효과(지나친 덫 차례 번쩍)는 그때까지 안 그림
      const k = Math.min(1, Math.max(0, (now - f.t) / f.dur)); // 이번 프레임 시작보다 늦게 생긴 효과는 0부터(음수 반지름 → arc 예외 → 그리기 멈춤 방지)
      const a = 1 - k;
      c.globalAlpha = a;
      const [ax, ay] = boardPt(this.geom, f.a[0] + 0.5, f.a[1] + 0.5);
      if (f.kind === 'shot' && f.b) {
        c.strokeStyle = f.color; c.lineWidth = 3;
        c.beginPath(); c.moveTo(ax, ay); c.lineTo(...boardPt(this.geom, f.b[0] + 0.5, f.b[1] + 0.5)); c.stroke();
      } else if (f.kind === 'boom') {
        c.strokeStyle = f.color; c.lineWidth = 4;
        c.beginPath(); c.arc(ax, ay, this.len((f.r ?? 1)) * (0.5 + 0.5 * k), 0, Math.PI * 2); c.stroke();
      } else if (f.kind === 'die') {
        c.fillStyle = f.color;
        for (let i = 0; i < 6; i++) { const an = (i / 6) * Math.PI * 2; c.fillRect(ax + this.len(Math.cos(an)) * 0.4 * k - 2, ay + this.len(Math.sin(an)) * 0.4 * k - 2, 4, 4); }
      } else if (f.kind === 'place') {
        c.strokeStyle = f.color; c.lineWidth = 4;
        const g = this.len(0.5) * k;
        { const [fx, fy] = boardPt(this.geom, f.a[0], f.a[1]); c.strokeRect(fx - g, fy - g, s + 2 * g, s + 2 * g); };
      } else if (f.kind === 'leak') {
        c.fillStyle = f.color; c.fillRect(ax - s / 2, ay - s / 2, s, s);
      } else if (f.kind === 'trap') { // 덫 발동: 칸이 잠깐 밝아짐
        c.fillStyle = f.color; c.fillRect(...cellRect(this.geom, f.a, 2));
      } else if (f.kind === 'poison') { // 독 묻음: 초록 방울 퍼짐
        c.strokeStyle = f.color; c.lineWidth = 2;
        c.beginPath(); c.arc(ax, ay, this.len((0.15 + 0.25 * k)), 0, Math.PI * 2); c.stroke();
      } else if (f.kind === 'shield' && f.text) { // 앞 방패에 막힌 피해: 회색 숫자가 위로
        c.font = `bold ${Math.max(10, this.len(0.26))}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.7)'; c.strokeText(f.text, ax, ay - this.len((0.35 + 0.35 * k)));
        c.fillStyle = f.color; c.fillText(f.text, ax, ay - this.len((0.35 + 0.35 * k))); c.textBaseline = 'alphabetic';
      } else if (f.kind === 'stun') { // 망치가 내려침: 회색 충격파
        c.strokeStyle = f.color; c.lineWidth = 5;
        c.beginPath(); c.arc(ax, ay, this.len((0.3 + 0.7 * k)), 0, Math.PI * 2); c.stroke();
      } else if (f.kind === 'chain' && f.b) { // 번개 연쇄: 지그재그 선
        const [bx, by] = boardPt(this.geom, f.b[0] + 0.5, f.b[1] + 0.5);
        const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
        c.strokeStyle = f.color; c.lineWidth = 2.5; c.beginPath(); c.moveTo(ax, ay);
        for (let i = 1; i < 6; i++) { const q = i / 6, w = this.len((i % 2 ? 1 : -1)) * 0.12; c.lineTo(ax + dx * q + nx * w, ay + dy * q + ny * w); }
        c.lineTo(bx, by); c.stroke();
      } else if (f.kind === 'split') { // 분열: 금이 벌어지며 조각 둘이 양옆으로
        c.strokeStyle = f.color; c.lineWidth = 2;
        c.beginPath(); c.moveTo(ax - this.len(0.12), ay - this.len(0.2)); c.lineTo(ax + this.len(0.04), ay); c.lineTo(ax - this.len(0.06), ay + this.len(0.2)); c.stroke();
        c.fillStyle = f.color;
        for (const d of [-1, 1]) { c.beginPath(); c.arc(ax + this.len(d) * (0.1 + 0.35 * k), ay - this.len(0.15) * Math.sin(k * Math.PI), this.len(0.1), 0, Math.PI * 2); c.fill(); }
      } else if (f.kind === 'flash') { // 균열 도약: 출발·착지 칸이 번쩍(밝은 칸 + 퍼지는 테두리)
        c.fillStyle = f.color; c.globalAlpha = a * 0.75; c.fillRect(...cellRect(this.geom, f.a));
        c.globalAlpha = a; c.strokeStyle = '#ffffff'; c.lineWidth = 3;
        const g = this.len(0.35) * k; { const [fx, fy] = boardPt(this.geom, f.a[0], f.a[1]); c.strokeRect(fx - g, fy - g, s + 2 * g, s + 2 * g); };
      } else if (f.kind === 'summon') { // 그림자 부르기: 보라 고리가 커짐
        c.strokeStyle = f.color; c.lineWidth = 4;
        c.beginPath(); c.arc(ax, ay, this.len((0.4 + 1.4 * k)), 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = 1;
    }
    // VIS-08 입자(적·효과 위). 그다음 경고·체력 막대가 맨 위(기준 3장 3번)
    this.attack.drawShellShadows(c, this.geom, now); // 착탄 예고: 적 위·경고 아래
    this.attack.drawParticles(c, this.geom, now);
    for (const [bx, top, w, hp] of bars) {
      c.fillStyle = '#000a'; c.fillRect(bx - w / 2, top - 7, w, 4);
      c.fillStyle = hp > 0.5 ? '#3ecf6e' : hp > 0.25 ? '#f2c14e' : '#ff5a5a';
      c.fillRect(bx - w / 2, top - 7, w * hp, 4);
    }
    for (const l of leaps) this.leapMark(l.px, l.top, l.to, now);
    const boss = v.enemies.find((e) => e.boss);
    // 맨 윗줄(막대가 덮는 줄)에 적이 있으면 막대를 흐리게 — 길이 윗줄로 지나는 맵에서 보스·적이 가려지지 않게
    if (boss) this.bossBar(boss, this.len(W), v.enemies.some((e) => e.y < 0.9) ? 0.35 : 1);
    let mag: [number, number, number] | null = null;
    if (focus && s < this.magnifyBelow) mag = this.magnifier(focus, W, H, ghost, [v.board.core, ...spawns], [...paths.flat(), ...pills.flatMap(([x, y]) => { const cx = Math.floor(x / s), cy = Math.floor(y / s); return [[cx - 1, cy], [cx, cy], [cx + 1, cy]] as Cell[]; })], (gv?.paths ?? (ghost?.valid ? [ghost.path] : [])).flat());
    // 건물·적·확대경 위에(확대경이 글자를 복사하지 않게). 그래도 확대경과 겹치는 알약은 길 반대쪽(위↔아래)으로 비켜 놓는다
    for (const pl of pills) {
      if (mag) {
        const [mx, my, mb] = mag, ph = this.len(0.55);
        const over = (y: number) => pl[0] + this.len(1.6) > mx && pl[0] - this.len(1.6) < mx + mb && y + ph / 2 > my && y - ph / 2 < my + mb;
        if (over(pl[1])) { const up = pl[1] - this.len(0.9), dn = pl[1] + this.len(0.9); pl[1] = !over(up) && up > ph ? up : !over(dn) ? dn : pl[1]; }
      }
      this.pill(pl[0], pl[1], pl[2], pl[3], W, H);
    }
  }

  /** 앞 방패에 막힌 타격 시각(spawnId → performance.now). 앱이 enemyHit.shielded 때 기록 → 반원이 잠깐 밝아짐 */
  readonly shieldHit = new Map<number, number>();
  /** 반대편 균열 경고: 입구 번호 → 깜빡임 끝(performance.now). 앱이 bossSummonWarning 때 넣는다 */
  readonly spawnWarn = new Map<number, number>();
  /** 균열 칸 소환 경고(키 'x,y' → 칸·끝 시각) */
  readonly riftWarn = new Map<string, { cell: Cell; until: number }>();
  /**
   * 2-E2 표시 상태(앱이 매 프레임 채움):
   * pulse — L04 본체·효과 받는 탑의 켜짐/냉각(전투 중), pulseRings — L04 반경 원,
   * overload — 과부하 걸린 탑(이번 웨이브), targetable/target — C11 대상 고르기
   */
  readonly marks = newMarks();

  /** 균열 갑옷으로 방어가 오른 적: 머리 위 작은 보라 방패(앞 방패 반원과 다른 모양) */
  /** VIS-08 누출: 기지 그림이 2회 맥동(커졌다 돌아옴) + 빨간 빛 */
  private corePulseXf(now: number): { dx: number; dy: number; sx: number; sy: number; glow?: { color: string; a: number } } | null {
    const k = this.attack.coreGlow(now);
    if (!k) return null;
    const m = this.attack.motion ? 0.08 * k : 0;
    return { dx: 0, dy: 0, sx: 1 + m, sy: 1 + m, glow: { color: '#ff4a3a', a: k } };
  }

  /** 감속 결정이 녹는 중인 적(slow가 사라진 시각) */
  private frostGone = new Map<number, { t: number; n: number }>();
  private frostHad = new Map<number, number>();
  /**
   * VIS-08 서리 상태(코어 view.slow를 따름): 발밑 결정 3~4개(amount ≥ 0.25) / 2개, 몸 살짝 하늘색.
   * secondsLeft ≤ 0.2이거나 slow가 사라지면 0.2초 동안 녹아 사라진다
   */
  private frostFeet(e: EnemyV, px: number, py: number, now: number): void {
    const sl = (e as { slow?: { amount: number; secondsLeft: number } }).slow;
    let n = 0, a = 1;
    if (sl) {
      n = sl.amount >= 0.25 ? 4 : 2;
      a = sl.secondsLeft <= 0.2 ? Math.max(0, sl.secondsLeft / 0.2) : 1;
      this.frostHad.set(e.spawnId, n); this.frostGone.delete(e.spawnId);
    } else {
      const had = this.frostHad.get(e.spawnId);
      if (had) { this.frostHad.delete(e.spawnId); this.frostGone.set(e.spawnId, { t: now, n: had }); }
      const g = this.frostGone.get(e.spawnId);
      if (!g) return;
      const k = (now - g.t) / this.attack.ms(200);
      if (k >= 1) { this.frostGone.delete(e.spawnId); return; }
      n = g.n; a = 0.6 * (1 - k);
    }
    if (!n || a <= 0) return;
    const c = this.ctx, fy = py + this.len(0.26);
    c.save();
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.28 * a;
    const gr = this.len(0.3); c.drawImage(this.attack.dot('#8fe6ff'), px - gr, py - gr * 0.9, gr * 2, gr * 2); // 몸 살짝 하늘색
    c.globalCompositeOperation = 'source-over';
    // 결정 n개를 한 경로로 모아 한 번에 채우고 그림(적마다 상태 변경 줄임, QA-036 예산)
    const rx = this.len(0.22), ry = this.len(0.06), h0 = this.len(0.1);
    c.globalAlpha = 0.9 * a; c.fillStyle = '#d8f6ff'; c.strokeStyle = '#5fc8e8'; c.lineWidth = 1;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2 + e.spawnId;
      const cx = px + Math.cos(an) * rx, cy = fy + Math.sin(an) * ry;
      const h = h0 * (0.8 + 0.2 * Math.sin(now / 300 + i)), w = h * 0.45;
      c.moveTo(cx, cy - h); c.lineTo(cx + w, cy - h * 0.35); c.lineTo(cx, cy); c.lineTo(cx - w, cy - h * 0.35); c.closePath();
    }
    c.fill(); c.stroke();
    c.restore();
  }

  private armorIcon(x: number, y: number, h: number): void {
    const c = this.ctx;
    c.save(); c.fillStyle = '#9a7bff'; c.strokeStyle = '#1b1430'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(x, y - h); c.lineTo(x + h * 0.8, y - h * 0.6); c.lineTo(x + h * 0.6, y + h * 0.4); c.lineTo(x, y + h); c.lineTo(x - h * 0.6, y + h * 0.4); c.lineTo(x - h * 0.8, y - h * 0.6); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.font = `bold ${h * 1.1}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('+', x, y + 0.5); c.restore();
  }

  /** 진행 방향 앞쪽 반원(방패). since = 마지막 막힘 뒤 지난 ms(짧으면 흰색으로 번쩍) */
  private frontShield(px: number, py: number, r: number, h: [number, number], since: number): void {
    const c = this.ctx, s = this.cell;
    const ang = Math.atan2(h[1], h[0]);
    const flash = since < 160;
    const rr = r + this.len(0.09);
    c.save();
    c.lineCap = 'round';
    c.lineWidth = Math.max(3, this.len(0.1));
    c.strokeStyle = 'rgba(0,0,0,.55)';
    c.beginPath(); c.arc(px, py, rr + 1, ang - Math.PI / 2, ang + Math.PI / 2); c.stroke();
    c.lineWidth = Math.max(2, this.len(0.07));
    c.strokeStyle = flash ? '#ffffff' : '#9fd0ff';
    c.beginPath(); c.arc(px, py, rr, ang - Math.PI / 2, ang + Math.PI / 2); c.stroke();
    c.restore();
  }

  /** 멈춘 탑: 회색 덮개 + 멈춤 글자(색만으로 구분하지 않게) */
  private stunnedCell(cell: Cell, now: number): void {
    const c = this.ctx, s = this.cell;
    c.save();
    c.fillStyle = 'rgba(60,64,72,0.62)'; c.fillRect(...cellRect(this.geom, cell, 1));
    c.strokeStyle = '#9aa0aa'; c.lineWidth = 2; c.setLineDash([4, 3]); c.strokeRect(...cellRect(this.geom, cell, 2));
    c.setLineDash([]);
    c.font = `bold ${Math.max(9, this.len(0.24))}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#e6e9ef'; c.fillText('멈춤', ...boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.5));
    // 머리 위 도는 별 두 개
    for (let i = 0; i < 2; i++) {
      const an = now / 260 + i * Math.PI;
      c.fillStyle = '#ffd25a';
      { const [sx0, sy0] = boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.12); c.fillText('✦', sx0 + this.len(Math.cos(an)) * 0.28, sy0 + this.len(Math.sin(an)) * 0.06); };
    }
    c.restore();
  }

  /** 곧 공성 망치를 맞을 탑: 빨간 점멸 테두리 + 위쪽 "!" */
  /** 균열 칸: 보라 테두리 깜빡 + 안쪽 옅은 보라 */
  private riftCell(cell: Cell, now: number): void {
    const c = this.ctx, s = this.cell;
    const a = 0.4 + 0.6 * Math.abs(Math.sin(now / 110));
    c.save();
    c.fillStyle = `rgba(150,90,255,${0.35 * a})`; c.fillRect(...cellRect(this.geom, cell));
    c.strokeStyle = `rgba(190,140,255,${a})`; c.lineWidth = 5; c.setLineDash([6, 4]); c.lineDashOffset = -now / 40;
    c.strokeRect(...cellRect(this.geom, cell, 2));
    c.restore();
  }

  /** 균열 도약 준비: 적 머리 위 빨간 "!" 깜빡 + 착지 칸 빨간 테두리 */
  private leapMark(px: number, top: number, to: Cell, now: number): void {
    const c = this.ctx, s = this.cell;
    const a = 0.45 + 0.55 * Math.abs(Math.sin(now / 80));
    c.save();
    c.strokeStyle = `rgba(255,60,60,${a})`; c.lineWidth = 4;
    c.strokeRect(...cellRect(this.geom, to, 2));
    c.fillStyle = `rgba(255,60,60,${0.2 * a})`; c.fillRect(...cellRect(this.geom, to, 2));
    const br = Math.max(9, this.len(0.22)), by = Math.max(br, top - br - 2);
    c.globalAlpha = a; c.fillStyle = '#e23b3b'; c.beginPath(); c.arc(px, by, br, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#fff'; c.font = `bold ${br * 1.4}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('!', px, by + 1);
    c.restore();
  }

  private warnCell(cell: Cell, now: number): void {
    const c = this.ctx, s = this.cell;
    const a = 0.45 + 0.55 * Math.abs(Math.sin(now / 90));
    c.save();
    c.strokeStyle = `rgba(255,70,70,${a})`; c.lineWidth = 4;
    c.strokeRect(...cellRect(this.geom, cell, 2));
    const [bx, by] = boardPt(this.geom, cell[0] + 0.5, cell[1] - 0.05), br = Math.max(8, this.len(0.2));
    c.fillStyle = '#e23b3b'; c.beginPath(); c.arc(bx, Math.max(br, by), br, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff'; c.font = `bold ${br * 1.4}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('!', bx, Math.max(br, by) + 1);
    c.restore();
  }

  /** 보스 체력 막대(전장 위쪽 가운데). 50% 지점에 눈금(그림자 부르기) */
  private bossBar(e: GameView['enemies'][number], width: number, alpha = 1): void {
    const c = this.ctx, s = this.cell;
    const w = Math.min(width * 0.62, this.len(9)), h = Math.max(10, this.len(0.22)), x = (width - w) / 2, y = Math.max(16, this.len(0.42));
    const hp = Math.max(0, e.hp / e.maxHp);
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = 'rgba(10,12,18,0.8)'; c.fillRect(x - 3, y - 3, w + 6, h + 6);
    c.fillStyle = '#3a1d1d'; c.fillRect(x, y, w, h);
    c.fillStyle = hp > 0.5 ? '#e0603a' : '#ff3b3b'; c.fillRect(x, y, w * hp, h);
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + w * 0.5 + 0.5, y); c.lineTo(x + w * 0.5 + 0.5, y + h); c.stroke();
    c.font = `bold ${Math.max(10, this.len(0.24))}px system-ui`; c.textBaseline = 'bottom'; c.textAlign = 'left';
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)';
    const label = `${enemyName(e.enemyId)}  ${Math.ceil(e.hp)}/${e.maxHp}`;
    c.strokeText(label, x, y - 4); c.fillStyle = '#ffd9c8'; c.fillText(label, x, y - 4);
    c.restore();
  }

  /**
   * 선택 확대경: 고른 칸 둘레(2칸 폭, 위로 조금 더)를 확대해 모서리에 그린다.
   * 크기 = 전장 높이의 40% 이하. 고른 칸의 반대쪽(좌우) 위 모서리부터, 고른 칸이나 기지·입구와 겹치면 다음 모서리.
   */
  /** hard = 기지·입구(절대 안 덮음), curCells = 지금 경로 칸, pathCells = 바뀔 경로 칸 */
  private magnifier(f: Cell, W: number, H: number, ghost: PlacementPreview | null, hard: Cell[], curCells: Cell[] = [], pathCells: Cell[] = []): [number, number, number] {
    const avoid = [...hard, ...curCells];
    const c = this.ctx, s = this.cell, d = this.dpr;
    const span = 2;
    // VIS-02 P1: 2.5칸 이하(기존 3.2칸), 판 높이 40% 이하. 아래에서 다 겹치면 2칸으로 줄인다
    let box = Math.min(this.len(span) * 1.25, this.len(H) * 0.4);
    const sx = Math.min(Math.max(f[0] + 0.5 - span / 2, 0), W - span);
    const sy = Math.min(Math.max(f[1] + 0.3 - span / 2, 0), H - span); // 건물 그림이 위로 솟아서 위쪽을 조금 더
    const m = 6;
    const oppX = f[0] < W / 2 ? 'r' : 'l', sameX = oppX === 'r' ? 'l' : 'r';
    const gm: BoardGeom = { cell: s, cols: W, rows: H };
    const hit = (bx: number, by: number, cell: Cell) => boxHitsCell(gm, bx, by, box, cell);
    // 손가락은 보통 아래에서 오므로 위 모서리 우선: 반대쪽 위 → 반대쪽 아래 → 같은 쪽 위 → 같은 쪽 아래
    const corners = (): [number, number][] => {
      const xs = { l: m, r: this.len(W) - box - m }, ys = { t: m, b: this.len(H) - box - m };
      return [[xs[oppX], ys.t], [xs[oppX], ys.b], [xs[sameX], ys.t], [xs[sameX], ys.b]];
    };
    // 총괄 판정(ad81aff) 순서: ① 고른 칸·지금 경로·기지·입구·바뀔 길을 하나도 안 덮는 모서리
    // ② 없으면 고른 칸·지금 경로·기지·입구는 안 덮고 바뀔 길을 가장 적게 덮는 모서리 ③ 그래도 겹치면 2칸 크기로 줄여 다시
    const n = (x: number, y: number, cells: Cell[]) => cells.filter((q) => hit(x, y, q)).length;
    const pick = (): [number, number] | null => {
      const cs = corners().filter(([x, y]) => !hit(x, y, f) && n(x, y, avoid) === 0);
      const clean = cs.find(([x, y]) => n(x, y, pathCells) === 0);
      if (clean) return clean;
      return cs.length ? cs.reduce((b, q) => (n(q[0], q[1], pathCells) < n(b[0], b[1], pathCells) ? q : b)) : null;
    };
    let at = pick();
    // 모서리가 모두 걸리면(가장자리를 도는 길) 판 안 빈 자리를 반 칸 간격으로 찾는다 — 고른 칸 반대쪽 위에 가까운 곳 우선
    if (!at || n(at[0], at[1], pathCells) > 0) {
      const tx = oppX === 'r' ? this.len(W) : 0;
      let best: [number, number] | null = null, bd = Infinity;
      for (let y = m; y <= this.len(H) - box - m; y += s / 2)
        for (let x = m; x <= this.len(W) - box - m; x += s / 2) {
          if (hit(x, y, f) || n(x, y, avoid) || n(x, y, pathCells)) continue;
          const dd = Math.hypot(x + box / 2 - tx, y);
          if (dd < bd) { bd = dd; best = [x, y]; }
        }
      if (best) at = best;
    }
    if (!at || n(at[0], at[1], pathCells) > 0) { const big = box; box = Math.min(box, this.len(span)); const small = pick(); if (small) at = small; else if (at) box = big; }
    // 판 가장자리에 길이 도는 맵(2-3 등): 2칸 크기로, 고른 칸·기지·입구는 절대 피하고 경로를 가장 적게 덮는 모서리
    const cost = ([x, y]: [number, number]) => (hit(x, y, f) ? 1e6 : 0) + n(x, y, hard) * 1e4 + n(x, y, curCells) + n(x, y, pathCells);
    const [bx, by] = at ?? corners().reduce((best, cnd) => (cost(cnd) < cost(best) ? cnd : best));
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true;
    c.fillStyle = '#000'; c.globalAlpha = 0.5; c.fillRect((bx + 3) * d, (by + 3) * d, box * d, box * d); c.globalAlpha = 1;
    c.drawImage(this.canvas, this.len(sx) * d, this.len(sy) * d, this.len(span) * d, this.len(span) * d, bx * d, by * d, box * d, box * d);
    c.restore();
    c.strokeStyle = ghost ? (ghost.valid ? '#3ecf6e' : '#ff5a5a') : '#fff'; c.lineWidth = 3;
    c.strokeRect(bx, by, box, box);
    const fh = 16;
    c.fillStyle = 'rgba(10,14,22,0.82)'; c.fillRect(bx, by + box - fh, box, fh);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    // 글자는 확대경 안쪽에만: 길면 사거리를 줄이고, 그래도 길면 글자를 줄인다(잘리지 않게)
    const head = ghost ? (ghost.valid ? '✓ 설치 가능' : '⊘ 설치 불가') : `(${f[0]},${f[1]})`;
    const opts = ghost?.range ? [`${head} · 사거리 ${ghost.range}칸`, `${head} · ${ghost.range}칸`, head] : [head];
    let px = 11;
    c.font = `bold ${px}px system-ui`;
    let text = opts.find((t) => c.measureText(t).width <= box - 6) ?? head;
    while (px > 8 && c.measureText(text).width > box - 6) { px--; c.font = `bold ${px}px system-ui`; }
    c.save(); c.beginPath(); c.rect(bx, by, box, box); c.clip();
    c.fillText(text, bx + box / 2, by + box - fh / 2);
    c.restore();
    c.textBaseline = 'alphabetic';
    return [bx, by, box];
  }


  /** 입구 번호 배지(입구 2개 맵, 그림 모드): 문 왼쪽 위에 경로 색 동그라미 + 번호 */
  private spawnNo(cell: Cell, i: number): void {
    const c = this.ctx, s = this.cell, r = Math.max(8, this.len(0.2));
    const [x0c, y0c] = boardPt(this.geom, cell[0], cell[1]), x = x0c + r + 1, y = y0c + r + 1;
    c.fillStyle = SPAWN_COLORS[i] ?? SPAWN_COLORS[0]; c.strokeStyle = '#141820'; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#141820'; c.font = `bold ${r * 1.3}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(i + 1), x, y + 0.5); c.textBaseline = 'alphabetic';
  }

  /** 두 입구 길이 만나는 칸: 흰 고리 */
  private joinMark(cell: Cell): void {
    const c = this.ctx, s = this.cell;
    c.save(); c.strokeStyle = '#fff'; c.lineWidth = Math.max(2, this.len(0.06)); c.setLineDash([this.len(0.12), this.len(0.08)]);
    c.beginPath(); c.arc(...boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.5), this.len(0.32), 0, Math.PI * 2); c.stroke(); c.restore();
  }

  /** 판 위 알약 글자(숫자 외곽선). 판 밖으로 나가지 않게 안쪽으로 민다 */
  private pill(cx: number, cy: number, text: string, color: string, W: number, H: number): void {
    const c = this.ctx, s = this.cell;
    const px = Math.max(12, Math.round(this.len(0.36)));
    c.save();
    c.font = `800 ${px}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(text).width + px * 0.9, h = px * 1.45;
    const x = Math.min(Math.max(cx, w / 2 + 2), this.len(W) - w / 2 - 2), y = Math.min(Math.max(cy, h / 2 + 2), this.len(H) - h / 2 - 2);
    c.fillStyle = 'rgba(20,16,12,0.88)'; c.strokeStyle = color; c.lineWidth = 2;
    c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h / 2); c.fill(); c.stroke();
    c.lineJoin = 'round'; c.lineWidth = Math.max(2, px * 0.2); c.strokeStyle = '#000'; c.strokeText(text, x, y + 1);
    c.fillStyle = color; c.fillText(text, x, y + 1);
    c.restore();
  }

  private label(cell: Cell, bg: string, text: string, fg: string): void {
    const c = this.ctx, s = this.cell;
    c.fillStyle = bg;
    c.fillRect(...cellRect(this.geom, cell, 1));
    c.fillStyle = fg;
    c.font = `bold ${Math.max(9, this.len((text.length > 2 ? 0.24 : 0.34)))}px system-ui`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, ...boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.42));
    c.textBaseline = 'alphabetic';
  }

  private shape(cell: Cell, color: string, shape: string, glyph: string, alpha: number, edge?: string): void {
    const c = this.ctx, s = this.cell;
    const [cx, cy] = boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.5);
    const r = this.len((shape === 'hexs' ? 0.3 : shape === 'hex' ? 0.38 : shape === 'wall' ? 0.46 : 0.4));
    c.globalAlpha = alpha;
    c.fillStyle = color;
    c.beginPath();
    if (shape === 'square' || shape === 'wall') c.rect(cx - r, cy - r, 2 * r, 2 * r);
    else if (shape === 'circle') c.arc(cx, cy, r, 0, Math.PI * 2);
    else if (shape === 'tri') { c.moveTo(cx, cy - r); c.lineTo(cx + r, cy + r); c.lineTo(cx - r, cy + r); c.closePath(); }
    else if (shape === 'hex' || shape === 'hexs') { for (let i = 0; i < 6; i++) { const an = Math.PI / 6 + (i * Math.PI) / 3; i ? c.lineTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r) : c.moveTo(cx + Math.cos(an) * r, cy + Math.sin(an) * r); } c.closePath(); }
    else { c.moveTo(cx, cy - r); c.lineTo(cx + r, cy); c.lineTo(cx, cy + r); c.lineTo(cx - r, cy); c.closePath(); }
    c.fill();
    if (edge) { c.strokeStyle = edge; c.lineWidth = Math.max(2, this.len(0.06)); c.stroke(); }
    if (glyph) {
      c.fillStyle = '#111';
      c.font = `bold ${this.len(0.36)}px system-ui`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(glyph, cx, cy + (shape === 'tri' ? this.len(0.1) : 0));
      c.textBaseline = 'alphabetic';
    }
    c.globalAlpha = 1;
  }

  /** 덫: 칸 안쪽 납작한 격자 판 + 작은 가시(적·경로보다 아래 층) */
  private trap(cell: Cell, color: string, alpha: number): void {
    const c = this.ctx, s = this.cell;
    const [x0, y0] = boardPt(this.geom, cell[0] + 0.12, cell[1] + 0.12), w = this.len(0.76);
    c.save(); c.globalAlpha = 0.7 * alpha;
    c.fillStyle = 'rgba(40,30,20,0.55)'; c.fillRect(x0, y0, w, w);
    c.strokeStyle = color; c.lineWidth = Math.max(1.5, this.len(0.04)); c.strokeRect(x0, y0, w, w);
    c.fillStyle = color;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { // 3×3 가시
      const px = x0 + w * (0.2 + 0.3 * i), py = y0 + w * (0.25 + 0.3 * j), z = this.len(0.07);
      c.beginPath(); c.moveTo(px, py - z); c.lineTo(px + z, py + z); c.lineTo(px - z, py + z); c.closePath(); c.fill();
    }
    c.restore();
  }

  /** 방향 화살촉: 칸 가운데에서 rotation 쪽 가장자리로 */
  private dirArrow(cell: Cell, rot: number, color: string): void {
    const c = this.ctx, s = this.cell;
    const [dx, dy] = dirStep(rot);
    const [cx, cy] = boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.5);
    const tx = cx + this.len(dx) * 0.48, ty = cy + this.len(dy) * 0.48, z = this.len(0.16);
    c.save();
    c.fillStyle = color; c.strokeStyle = '#1a1030'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(tx, ty);
    c.lineTo(tx - dx * z * 1.4 - dy * z, ty - dy * z * 1.4 - dx * z);
    c.lineTo(tx - dx * z * 1.4 + dy * z, ty - dy * z * 1.4 + dx * z);
    c.closePath(); c.fill(); c.stroke();
    c.restore();
  }

  /** L04 반경·켜짐/냉각, 과부하 표시, C11 대상 고르기 테두리 */
  private drawMarks(structs: readonly StructV[], now: number): void {
    const c = this.ctx, s = this.cell, m = this.marks;
    const at = (id: string) => structs.find((q) => q.entityId === id)?.cells[0];
    c.save();
    for (const ring of m.pulseRings) {
      const on = ring.state === 'on', prep = ring.state === 'prep';
      c.strokeStyle = on ? 'rgba(255,204,51,0.85)' : prep ? 'rgba(255,204,51,0.45)' : 'rgba(150,158,170,0.6)';
      c.fillStyle = on ? 'rgba(255,204,51,0.10)' : 'rgba(0,0,0,0)';
      c.lineWidth = on ? 2.5 : 1.5; c.setLineDash(on ? [] : [6, 5]);
      c.beginPath(); c.arc(...boardPt(this.geom, ring.cell[0] + 0.5, ring.cell[1] + 0.5), this.len(ring.r), 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.setLineDash([]);
    // L04 아래 글자: 켜짐 n초 / 냉각 n초
    for (const ring of m.pulseRings) {
      if (ring.left === undefined || ring.state === 'prep') continue;
      const on = ring.state === 'on', [tx, ty] = boardPt(this.geom, ring.cell[0] + 0.5, ring.cell[1] + 1.02);
      const label = `${on ? '켜짐' : '냉각'} ${Math.ceil(ring.left)}초`;
      c.font = `bold ${Math.max(10, this.len(0.22))}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const w = c.measureText(label).width + 8, hgt = Math.max(13, this.len(0.28));
      c.fillStyle = on ? 'rgba(255,204,51,0.92)' : 'rgba(60,66,78,0.92)'; c.fillRect(tx - w / 2, ty - hgt / 2, w, hgt);
      c.fillStyle = on ? '#3a2a00' : '#e5e7eb'; c.fillText(label, tx, ty + 0.5); c.textBaseline = 'alphabetic';
    }
    const ringAt = new Set(m.pulseRings.map((r) => `${r.cell[0]},${r.cell[1]}`));
    for (const [id, st] of m.pulse) { const p = at(id); if (p && !ringAt.has(`${p[0]},${p[1]}`)) this.pulsePip(p, st, now); }
    for (const id of m.overload) { const p = at(id); if (p) this.boltBadge(p); }
    for (const id of m.targetable) {
      const p = at(id); if (!p || id === m.target) continue;
      c.strokeStyle = `rgba(255,255,255,${0.45 + 0.4 * Math.abs(Math.sin(now / 280))})`; c.lineWidth = 2; c.setLineDash([5, 4]);
      c.strokeRect(...cellRect(this.geom, p, 3));
    }
    c.setLineDash([]);
    const tp = m.target ? at(m.target) : undefined;
    if (tp) { c.strokeStyle = '#ffb347'; c.lineWidth = 4; c.strokeRect(...cellRect(this.geom, tp, 2)); }
    c.restore();
  }

  /** L04 상태 점: 왼쪽 아래. 켜짐 = 금색 번쩍, 냉각 = 회색 모래시계 */
  private pulsePip(cell: Cell, st: 'on' | 'cool', now: number): void {
    const c = this.ctx, s = this.cell;
    const [x, y] = boardPt(this.geom, cell[0] + 0.16, cell[1] + 0.84), r = Math.max(6, this.len(0.13));
    c.fillStyle = st === 'on' ? `rgba(255,204,51,${0.8 + 0.2 * Math.sin(now / 120)})` : '#6b7280';
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = st === 'on' ? '#fff7c2' : '#2a2f38'; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = st === 'on' ? '#3a2a00' : '#e5e7eb'; c.font = `bold ${r * 1.25}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(st === 'on' ? '↑' : '⧗', x, y + 0.5); c.textBaseline = 'alphabetic';
  }

  /** 과부하 걸린 탑: 왼쪽 위 주황 번개 */
  private boltBadge(cell: Cell): void {
    const c = this.ctx, s = this.cell;
    const [x, y] = boardPt(this.geom, cell[0] + 0.16, cell[1] + 0.16), r = Math.max(6, this.len(0.13));
    c.fillStyle = '#ff8c1a'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#3a1a00'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#fff'; c.font = `bold ${r * 1.3}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('⚡', x, y + 0.5); c.textBaseline = 'alphabetic';
  }

  /** 인접 효과를 받는 탑: 오른쪽 위 작은 청록 점 + 개수 */
  private buffDot(cell: Cell, n: number): void {
    const c = this.ctx, s = this.cell;
    const [x, y] = boardPt(this.geom, cell[0] + 0.86, cell[1] + 0.14), r = Math.max(5, this.len(0.12));
    c.fillStyle = '#18a999'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#0b2b28'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#fff'; c.font = `bold ${r * 1.3}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(n > 1 ? String(n) : '+', x, y + 0.5); c.textBaseline = 'alphabetic';
  }

  /** 그림 위 작은 글자 표시(보강 성벽 등 그림 없는 방벽 변형) */
  private badge(cell: Cell, glyph: string, color: string): void {
    const c = this.ctx, s = this.cell;
    const [x, y] = boardPt(this.geom, cell[0] + 0.5, cell[1] + 0.45), r = Math.max(6, this.len(0.15));
    c.fillStyle = 'rgba(20,16,10,0.75)'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = color; c.lineWidth = 2; c.stroke();
    c.fillStyle = color; c.font = `bold ${r * 1.5}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(glyph, x, y + 0.5); c.textBaseline = 'alphabetic';
  }

  private pathThin(p: Cell[], spawnIdx = 0): void {
    if (p.length < 2) return;
    const c = this.ctx, s = this.cell;
    c.save();
    c.strokeStyle = (SPAWN_COLORS[spawnIdx] ?? SPAWN_COLORS[0]) + 'b3'; c.lineWidth = Math.max(1.5, this.len(0.035)); c.lineJoin = 'round'; c.setLineDash([this.len(0.18), this.len(0.14)]);
    c.beginPath();
    p.forEach((q, i) => (i ? c.lineTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)) : c.moveTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5))));
    c.stroke();
    c.restore();
  }

  /** VIS-05 B2: 지금 경로 = 흙길(넓은 갈색 띠 + 밝은 가운데) + 작은 점선 화살표(입구 색). 미리보기가 있으면 흐리게 */
  private dirtPath(p: Cell[], tint: string, dim: boolean): void {
    if (p.length < 2) return;
    const c = this.ctx, s = this.cell;
    const trace = () => { c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)) : c.moveTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)))); };
    c.save();
    c.globalAlpha = dim ? 0.45 : 1;
    c.lineJoin = 'round'; c.lineCap = 'round';
    // 가장자리(그늘): 알파를 낮추고 바깥 1~2px을 흐리게 — 균일한 짙은 외곽선이 도형처럼 보이지 않게
    c.save(); c.shadowColor = 'rgba(40,28,16,0.45)'; c.shadowBlur = 2; c.strokeStyle = 'rgba(60,40,22,0.32)'; c.lineWidth = this.len(0.6); trace(); c.stroke(); c.restore();
    c.strokeStyle = 'rgba(150,112,70,0.78)'; c.lineWidth = this.len(0.52); trace(); c.stroke(); // 흙
    c.strokeStyle = 'rgba(196,160,110,0.45)'; c.lineWidth = this.len(0.22); trace(); c.stroke(); // 밟혀 밝은 가운데
    // 작은 점선 + 방향 화살표(입구 색)
    c.strokeStyle = tint; c.lineWidth = Math.max(1.5, this.len(0.05)); c.setLineDash([this.len(0.08), this.len(0.16)]); trace(); c.stroke(); c.setLineDash([]);
    c.fillStyle = tint;
    for (let i = 1; i < p.length - 1; i += 2) {
      const a = p[i]!, b = p[i + 1]!;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const [mx, my] = boardPt(this.geom, (a[0] + b[0] + 1) / 2, (a[1] + b[1] + 1) / 2), z = this.len(0.11);
      c.beginPath();
      c.moveTo(mx + Math.cos(ang) * z, my + Math.sin(ang) * z);
      c.lineTo(mx + Math.cos(ang + 2.5) * z, my + Math.sin(ang + 2.5) * z);
      c.lineTo(mx + Math.cos(ang - 2.5) * z, my + Math.sin(ang - 2.5) * z);
      c.closePath(); c.fill();
    }
    c.restore();
  }

  private path(p: Cell[], color: string, dashed: boolean): void {
    if (p.length < 2) return;
    const c = this.ctx, s = this.cell;
    if (this.art && this.artMode) { // 풀밭 위 대비: 어두운 테두리 먼저
      c.save(); c.strokeStyle = 'rgba(20,24,30,0.55)'; c.lineWidth = Math.max(5, this.len(0.16)); c.lineJoin = 'round'; if (dashed) c.setLineDash([8, 6]);
      c.beginPath(); p.forEach((q, i) => (i ? c.lineTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)) : c.moveTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)))); c.stroke(); c.restore();
    }
    c.strokeStyle = color;
    c.lineWidth = Math.max(3, this.len(0.1));
    c.lineJoin = 'round';
    if (dashed) c.setLineDash([8, 6]);
    c.beginPath();
    p.forEach((q, i) => (i ? c.lineTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5)) : c.moveTo(...boardPt(this.geom, q[0] + 0.5, q[1] + 0.5))));
    c.stroke();
    c.setLineDash([]);
    // 방향 화살표(색상만이 아닌 모양 병행)
    c.fillStyle = color;
    for (let i = 1; i < p.length - 1; i += 2) {
      const a = p[i]!, b = p[i + 1]!;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const [mx, my] = boardPt(this.geom, (a[0] + b[0] + 1) / 2, (a[1] + b[1] + 1) / 2), z = this.len(0.16);
      c.beginPath();
      c.moveTo(mx + Math.cos(ang) * z, my + Math.sin(ang) * z);
      c.lineTo(mx + Math.cos(ang + 2.5) * z, my + Math.sin(ang + 2.5) * z);
      c.lineTo(mx + Math.cos(ang - 2.5) * z, my + Math.sin(ang - 2.5) * z);
      c.closePath();
      c.fill();
    }
  }
}

/** 칸 좌표 → 고정 의사난수(타일·방벽 변형 고르기) */
function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 시작 칸 → 첫 공격 칸 방향을 rotation으로 */
function lineRot(from: Cell, to: Cell): number {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 180) : (dy >= 0 ? 90 : 270);
}

function samePath(a: Cell[], b: Cell[]): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);
}
