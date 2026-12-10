// VIS-08 공통 장치(기준 문서 docs/plan/전장개선/VIS-08_공격연출_기준.md 3장).
// - 입자 풀 하나(fxParticles) + 코드로 만든 "부드러운 점" 텍스처(색별 1장)
// - 탑 그림 변형(반동·눌림·떨림·발광), 적 그림 변형(피격 물듦·밀림), 기지 맥동
// - 모든 시간은 화면 시간 ÷ 배속. 저품질·감소 모션이면 입자 50%, 반동·밀림 끔(색 번쩍은 정보라 남김)
// 판정은 건드리지 않는다: 코어 이벤트가 온 뒤 그리기만 한다.
import { boardLen, boardPt, type BoardGeom } from './boardGeom';
import { ParticlePool, PK, reducedMotion, type ParticleSpawn } from './fxParticles';

/** 탑 그림 변형: 반동(dx,dy 이동) · 눌림(세로 배율) · 떨림 · 발광 */
interface TowerMotion { t: number; dur: number; dx: number; dy: number; squash: number; shake: number; glow?: string }
/** 적 피격: 색 번쩍 + 밀림 */
interface EnemyHit { t: number; dur: number; color: string; dx: number; dy: number }

export interface Xform { dx: number; dy: number; sx: number; sy: number; glow?: { color: string; a: number } }

/** 입자 종류별 그리기 색(남은 비율 rest 1→0) */
function tint(kind: PK, rest: number): string {
  switch (kind) {
    case PK.Flame: return rest > 0.62 ? '#ffb23a' : rest > 0.32 ? '#ff5a1f' : '#3a2a24';
    case PK.Smoke: return '#cfcac2';
    case PK.Dust: return '#d8bf92';
    case PK.Ice: return '#bff1ff';
    case PK.Spark: return '#fffbe6';
    case PK.Chip: return '#4a3a2a';
    case PK.Shadow: return '#7a4fc2';
    case PK.Ember: return '#ff9a2e';
    case PK.Scorch: return '#1c1510';
  }
  return '#fff';
}
/** 더하기 섞기(빛) 종류 */
const ADDITIVE: ReadonlySet<PK> = new Set<PK>([PK.Spark, PK.Ember, PK.Ice]);
const SHARP: ReadonlySet<PK> = new Set<PK>([PK.Chip]); // 파편은 작은 각진 조각

export class AttackFx {
  readonly pool = new ParticlePool(400);
  /** 지금 배속(연출 시간 ÷ 배속) */
  speed = 1;
  private low = false;
  private reduced = reducedMotion();
  private tower = new Map<string, TowerMotion>();
  private enemy = new Map<number, EnemyHit>();
  private core: { t: number; dur: number } | null = null;
  private dots = new Map<string, HTMLCanvasElement>();
  /** 날아가는 박격 포탄(towerFired에서 생기고 같은 탑의 shellImpact에서 터짐) */
  private shells: { ent: string; from: [number, number]; to: [number, number]; t: number; flight: number }[] = [];
  /** 개발 확인용: 박격 착탄 동기 로그 */
  readonly sync: { shell: string; eventAt: number; landAt: number }[] = [];

  constructor() { this.applyQuality(); }

  /** 저품질 단계(개발 메뉴·자동 품질에서) */
  setLowQuality(low: boolean): void { this.low = low; this.applyQuality(); }
  get lowQuality(): boolean { return this.low; }
  private applyQuality(): void { this.pool.quality = this.low || this.reduced ? 0.5 : 1; }
  /** 반동·떨림·밀림을 써도 되는지(감소 모션·저품질이면 끔) */
  get motion(): boolean { return !this.reduced && !this.low; }

  /** 배속을 반영한 화면 시간(ms) */
  ms(base: number): number { return base / Math.max(1, this.speed); }

  /** 입자 n개(품질 반영) */
  burst(n: number, now: number, make: (i: number) => ParticleSpawn, ownerCap = 0): void {
    const k = this.pool.count(n);
    for (let i = 0; i < k; i++) this.pool.spawn(make(i), now, ownerCap);
  }

  // ── 탑 ──
  kickTower(entityId: string, now: number, m: Partial<TowerMotion> & { dur: number }): void {
    const motion = this.motion;
    this.tower.set(entityId, { t: now, dur: this.ms(m.dur), dx: motion ? m.dx ?? 0 : 0, dy: motion ? m.dy ?? 0 : 0, squash: motion ? m.squash ?? 0 : 0, shake: motion ? m.shake ?? 0 : 0, ...(m.glow ? { glow: m.glow } : {}) });
  }
  towerXform(entityId: string, now: number): Xform | null {
    const m = this.tower.get(entityId);
    if (!m) return null;
    const k = (now - m.t) / m.dur;
    if (k >= 1 || k < 0) { if (k >= 1) this.tower.delete(entityId); return null; }
    const back = Math.sin(Math.PI * Math.min(1, k * 1.4)) * (1 - k * 0.3); // 빨리 밀리고 천천히 돌아옴
    const shake = m.shake ? Math.sin(k * Math.PI * 8) * m.shake * (1 - k) : 0;
    const sq = m.squash ? (k < 0.4 ? 1 - m.squash * (k / 0.4) : 1 - m.squash + (m.squash + 0.05) * Math.sin(((k - 0.4) / 0.6) * Math.PI) * (1 - k) + m.squash * ((k - 0.4) / 0.6)) : 1;
    return { dx: m.dx * back, dy: m.dy * back + shake, sx: 1, sy: sq, ...(m.glow ? { glow: { color: m.glow, a: 1 - k } } : {}) };
  }

  // ── 적 ──
  hitEnemy(spawnId: number, now: number, color: string, durBase: number, push: [number, number] = [0, 0]): void {
    const motion = this.motion;
    this.enemy.set(spawnId, { t: now, dur: this.ms(durBase), color, dx: motion ? push[0] : 0, dy: motion ? push[1] : 0 }); // 반복 맞으면 겹치지 않고 다시 시작
  }
  enemyXform(spawnId: number, now: number): { dx: number; dy: number; color: string; a: number } | null {
    const h = this.enemy.get(spawnId);
    if (!h) return null;
    const k = (now - h.t) / h.dur;
    if (k >= 1 || k < 0) { if (k >= 1) this.enemy.delete(spawnId); return null; }
    const back = Math.sin(Math.PI * k);
    return { dx: h.dx * back, dy: h.dy * back, color: h.color, a: 1 - k };
  }

  // ── 기지 ──
  pulseCore(now: number): void { this.core = { t: now, dur: this.ms(600) }; }
  /** 기지 맥동 세기 0~1(2회) */
  corePulse(now: number): number {
    if (!this.core) return 0;
    const k = (now - this.core.t) / this.core.dur;
    if (k >= 1) { this.core = null; return 0; }
    return Math.max(0, Math.sin(k * Math.PI * 2)) * (1 - k * 0.4);
  }

  clear(): void { this.pool.clear(); this.tower.clear(); this.enemy.clear(); this.core = null; this.shells.length = 0; this.sync.length = 0; }

  // ───────── 탑별 연출(기준 2장). 코어 이벤트가 온 뒤 그리기만 ─────────

  /** C05 박격 발사: 포신 눌림 + 포구 연기 + 포물선 포탄(비행 = impactDelay ÷ 배속) */
  shellFired(ent: string, from: [number, number], to: [number, number], impactDelaySec: number, now: number): void {
    this.kickTower(ent, now, { dur: 120, squash: 0.1 });
    const o = ownerId(ent);
    this.burst(3, now, (i) => ({ kind: PK.Smoke, x: from[0] + 0.5 + (i - 1) * 0.08, y: from[1] + 0.12, vx: (Math.random() - 0.5) * 0.3, vy: -0.7 - Math.random() * 0.3, life: this.ms(560), size: 0.11, grow: 2.4, owner: o }), 6);
    this.shells.push({ ent, from: [from[0] + 0.5, from[1] + 0.15], to: [to[0] + 0.5, to[1] + 0.5], t: now, flight: this.ms(impactDelaySec * 1000) });
  }

  /** C05 박격 착탄(shellImpact): 흙먼지·돌 파편·짧은 섬광·그을음. 원 테두리 없음 */
  shellImpact(ent: string, x: number, y: number, now: number): void {
    const i = this.shells.findIndex((sh) => sh.ent === ent);
    if (i >= 0) {
      const sh = this.shells[i]!;
      if (this.sync.length < 50) this.sync.push({ shell: ent, eventAt: +now.toFixed(1), landAt: +(sh.t + sh.flight).toFixed(1) });
      this.shells.splice(i, 1);
    }
    const cx = x + 0.5, cy = y + 0.5, o = ownerId(ent) + 1;
    this.burst(1, now, () => ({ kind: PK.Spark, x: cx, y: cy, vx: 0, vy: 0, life: this.ms(90), size: 0.7, grow: 1.4, owner: o }), 18);
    this.burst(11, now, (k) => { const an = (k / 11) * Math.PI * 2 + Math.random() * 0.5, v = 0.9 + Math.random() * 0.8; return { kind: PK.Dust, x: cx + Math.cos(an) * 0.1, y: cy + 0.05, vx: Math.cos(an) * v, vy: Math.sin(an) * v * 0.5 - 0.55, ay: 1.6, life: this.ms(600 + Math.random() * 220), size: 0.15, grow: 2.3, owner: o }; }, 18);
    this.burst(5, now, () => { const an = -Math.PI / 2 + (Math.random() - 0.5) * 2.2; return { kind: PK.Chip, x: cx, y: cy, vx: Math.cos(an) * 1.8, vy: Math.sin(an) * 2.6, ay: 9, life: this.ms(440), size: 0.09, owner: o }; }, 18);
    if (!this.low) this.pool.spawn({ kind: PK.Scorch, x: cx, y: cy + 0.15, vx: 0, vy: 0, life: this.ms(800), size: 0.34, grow: 1.1, owner: o }, now, 18);
  }

  /** 날아가는 포탄 + 착탄 예고 땅 그림자(정보 표시, 비행 동안만) */
  private drawShells(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i]!;
      const k = Math.min(1, (now - sh.t) / sh.flight);
      if (now - sh.t > sh.flight + 600) { this.shells.splice(i, 1); continue; } // 이벤트가 안 오면(판 끝) 치움
      const [tx, ty] = boardPt(g, sh.to[0], sh.to[1]);
      // 땅 그림자: 비행 동안 점점 진해짐
      c.save(); c.globalAlpha = 0.15 + 0.4 * k; c.fillStyle = '#000';
      c.beginPath(); c.ellipse(tx, ty + boardLen(g, 0.12), boardLen(g, 0.12 + 0.1 * k), boardLen(g, 0.05 + 0.03 * k), 0, 0, Math.PI * 2); c.fill(); c.restore();
      // 포물선: 거리에 따라 높이
      const dist = Math.hypot(sh.to[0] - sh.from[0], sh.to[1] - sh.from[1]);
      const hgt = 0.9 + dist * 0.35;
      const bx = sh.from[0] + (sh.to[0] - sh.from[0]) * k, by = sh.from[1] + (sh.to[1] - sh.from[1]) * k - hgt * 4 * k * (1 - k);
      const [px, py] = boardPt(g, bx, by);
      const r = Math.max(3, boardLen(g, 0.11));
      c.fillStyle = '#2a2622'; c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(255,240,210,0.7)'; c.beginPath(); c.arc(px - r * 0.35, py - r * 0.35, r * 0.35, 0, Math.PI * 2); c.fill();
    }
  }

  /**
   * 피격(enemyHit): 피해 유형 색 번쩍(물리=흰, 화염=주황, 냉기=하늘) 0.06~0.08초 + 밀림.
   * from = 쏜 탑 칸(없으면 덫·독 등 → 밀림 없음), down = 박격처럼 아래로 눌림
   */
  enemyHitFx(spawnId: number, damageType: string, at: [number, number] | undefined, from: [number, number] | null, down: boolean, now: number): void {
    const color = damageType === 'fire' ? 'fire' : damageType === 'cold' ? 'cold' : 'white';
    let push: [number, number] = [0, 0];
    if (down) push = [0, 1.2];
    else if (from && at) { const dx = at[0] - from[0], dy = at[1] - from[1], l = Math.hypot(dx, dy) || 1; push = [(dx / l) * 1.6, (dy / l) * 1.6]; }
    this.hitEnemy(spawnId, now, color, color === 'cold' ? 80 : color === 'fire' ? 70 : 60, push);
  }

  /** 코드로 만든 부드러운 점(원형 그라데이션) — 색별 1장 캐시 */
  dot(color: string): HTMLCanvasElement {
    let d = this.dots.get(color);
    if (d) return d;
    d = document.createElement('canvas');
    d.width = d.height = 32;
    const g = d.getContext('2d')!;
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, color); gr.addColorStop(0.45, color + 'cc'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    this.dots.set(color, d);
    return d;
  }

  /** 입자 그리기(적·효과 위, 경고·체력 막대 아래). 알파 0.85 이하 */
  drawParticles(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    if (this.shells.length) this.drawShells(c, g, now);
    let add = false;
    c.save();
    this.pool.each(now, (kind, x, y, size, rest) => {
      const [px, py] = boardPt(g, x, y);
      const r = Math.max(1, boardLen(g, size));
      const a = Math.min(0.85, kind === PK.Flame ? 0.35 + rest * 0.6 : rest * 0.85);
      const wantAdd = ADDITIVE.has(kind) || (kind === PK.Flame && rest > 0.32);
      if (wantAdd !== add) { c.globalCompositeOperation = wantAdd ? 'lighter' : 'source-over'; add = wantAdd; }
      c.globalAlpha = a;
      const col = tint(kind, rest);
      if (SHARP.has(kind)) { c.fillStyle = col; c.fillRect(px - r / 2, py - r / 2, r, r * 0.7); return; }
      c.drawImage(this.dot(col), px - r, py - r, r * 2, r * 2);
    });
    c.restore();
  }
}

/** 탑 entityId → 입자 주인 번호(탑별 상한) */
function ownerId(ent: string): number {
  let h = 7;
  for (let i = 0; i < ent.length; i++) h = (h * 31 + ent.charCodeAt(i)) & 0xffff;
  return (h & 0x7ffe) + 2; // 0 = 공통, 착탄은 +1 → 짝수 시작
}
