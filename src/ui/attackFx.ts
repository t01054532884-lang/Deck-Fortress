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
export function tint(kind: PK, rest: number): string {
  switch (kind) {
    case PK.Flame: return rest > 0.7 ? '#ffd65a' : rest > 0.4 ? '#ff9a26' : rest > 0.15 ? '#ff4a1a' : '#3a2a24'; // 0~60% 노랑~주황, 60~85% 빨강, 뒤는 연기
    case PK.Smoke: return '#cfcac2';
    case PK.Dust: return '#d8bf92';
    case PK.Ice: return '#bff1ff';
    case PK.Spark: return '#fffbe6';
    case PK.Chip: return '#4a3a2a';
    case PK.Shadow: return '#7a4fc2';
    case PK.Ember: return '#ff9a2e';
    case PK.Scorch: return '#1c1510';
    case PK.Splinter: return '#e8c48a';
    case PK.Crystal: return '#d8f6ff';
  }
  return '#fff';
}
/** 더하기 섞기(빛) 종류 */
export const ADDITIVE: ReadonlySet<PK> = new Set<PK>([PK.Spark, PK.Ember, PK.Ice]);
const SHARP: ReadonlySet<PK> = new Set<PK>([PK.Chip, PK.Splinter, PK.Crystal]); // 파편은 작은 각진 조각

/** 화염 입자를 그림의 불 입구 높이로 올리는 양(칸). 판정 원뿔은 칸 중심 기준 그대로 */
const FLAME_LIFT = 0.18;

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
  /** 화살·얼음 조각(직선 비행, 시작·끝 시각이 정해짐) */
  private bolts: { kind: 'arrow' | 'ice'; from: [number, number]; to: [number, number]; t: number; flight: number }[] = [];
  /** 기지 맥동 세기(누출 피해에 비례, 0.4~1) */
  private coreAmp = 1;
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
    // 부하 조절: 지난 프레임에 살아 있던 입자가 150개를 넘으면 새로 만드는 수만 60%로(상한 400은 그대로, QA-036 예산)
    const k = this.lastAlive > 150 ? Math.max(1, Math.round(this.pool.count(n) * 0.6)) : this.pool.count(n);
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

  clear(): void { this.pool.clear(); this.tower.clear(); this.enemy.clear(); this.core = null; this.shells.length = 0; this.bolts.length = 0; this.sync.length = 0; this.lastCone.clear(); this.cones.length = 0; }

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
    this.burst(11, now, (k) => { const an = (k / 11) * Math.PI * 2 + Math.random() * 0.5, v = 0.9 + Math.random() * 0.8; return { kind: PK.Dust, x: cx + Math.cos(an) * 0.1, y: cy + 0.05, vx: Math.cos(an) * v, vy: Math.sin(an) * v * 0.5 - 0.55, ay: 1.6, life: this.ms(600 + Math.random() * 220), size: 0.18, grow: 2.6, owner: o }; }, 18);
    this.burst(5, now, () => { const an = -Math.PI / 2 + (Math.random() - 0.5) * 2.2; return { kind: PK.Chip, x: cx, y: cy, vx: Math.cos(an) * 1.8, vy: Math.sin(an) * 2.6, ay: 9, life: this.ms(440), size: 0.09, owner: o }; }, 18);
    if (!this.low) this.pool.spawn({ kind: PK.Scorch, x: cx, y: cy + 0.15, vx: 0, vy: 0, life: this.ms(800), size: 0.34, grow: 1.1, owner: o }, now, 18);
  }

  /**
   * 착탄 예고 그림자(정보 표시, 비행 동안만): 적 위·경고 아래 층. 반지름 0.35 → 0.6칸으로 커지는 부드러운 채운 타원, 테두리 없음
   */
  drawShellShadows(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    if (!this.shells.length) return;
    c.save();
    for (const sh of this.shells) {
      // 비행 동안 0.35 → 0.6칸으로 커지고 처음부터 잘 보이게(2배속 비행 ~0.2초), 착탄 뒤 0.1초 동안 옅어짐
      const age = now - sh.t, after = age - sh.flight, fade = this.ms(100);
      if (after > fade) continue;
      const k = Math.min(1, age / sh.flight);
      const [tx, ty] = boardPt(g, sh.to[0], sh.to[1] + 0.2);
      const r = boardLen(g, 0.35 + 0.25 * k);
      c.globalAlpha = (0.5 + 0.3 * k) * (after > 0 ? 1 - after / fade : 1);
      c.save(); c.translate(tx, ty); c.scale(1, 0.5); // 납작한 타원(세로 0.5)
      c.drawImage(this.dot('#000000'), -r, -r, r * 2, r * 2);
      c.restore();
    }
    c.restore();
  }

  /** 날아가는 포탄(그림자는 drawShellShadows) */
  private drawShells(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i]!;
      const k = Math.min(1, (now - sh.t) / sh.flight);
      if (now - sh.t > sh.flight + 600) { this.shells.splice(i, 1); continue; } // 이벤트가 안 오면(판 끝) 치움
      const [tx, ty] = boardPt(g, sh.to[0], sh.to[1]);
      void tx; void ty; // 땅 그림자는 drawShellShadows(적 위·경고 아래)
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
  enemyHitFx(spawnId: number, damageType: string, at: [number, number] | undefined, from: [number, number] | null, down: boolean, now: number, delayMs = 0): void {
    const color = damageType === 'fire' ? 'fire' : damageType === 'cold' ? 'cold' : 'white';
    let push: [number, number] = [0, 0];
    if (down) push = [0, 1.2];
    else if (from && at) { const dx = at[0] - from[0], dy = at[1] - from[1], l = Math.hypot(dx, dy) || 1; push = [(dx / l) * 1.6, (dy / l) * 1.6]; }
    this.hitEnemy(spawnId, now + delayMs, color, color === 'cold' ? 80 : color === 'fire' ? 70 : 60, push);
  }

  /** 화살·얼음 조각 비행 시간(ms, 화면 시간): 거리에 비례, 최대 maxMs(1배속) */
  boltFlight(from: [number, number], to: [number, number], maxMs: number): number {
    return this.ms(Math.min(maxMs, 45 + Math.hypot(to[0] - from[0], to[1] - from[1]) * 22));
  }

  /** C03 화살: 반동 + 꼭대기 흰 반짝임 → 가는 화살(짧은 흐린 꼬리) → 타격점 파편 3~4개. 반환 = 비행 시간(적 번쩍을 그때로) */
  arrowFired(ent: string, from: [number, number], to: [number, number], now: number): number {
    const f: [number, number] = [from[0] + 0.5, from[1] + 0.05], t: [number, number] = [to[0] + 0.5, to[1] + 0.45];
    const dx = t[0] - f[0], dy = t[1] - f[1], l = Math.hypot(dx, dy) || 1;
    this.kickTower(ent, now, { dur: 80, dx: (-dx / l) * 2.5, dy: (-dy / l) * 2.5 });
    const o = ownerId(ent);
    this.pool.spawn({ kind: PK.Spark, x: f[0], y: f[1] - 0.1, vx: 0, vy: 0, life: this.ms(90), size: 0.16, grow: 0.6, owner: o }, now, 10);
    const flight = this.boltFlight(f, t, 120);
    this.bolts.push({ kind: 'arrow', from: f, to: t, t: now, flight });
    this.burst(4, now + flight, (i) => { const an = Math.atan2(-dy, -dx) + (i - 1.5) * 0.5; return { kind: PK.Splinter, x: t[0], y: t[1], vx: Math.cos(an) * 1.5, vy: Math.sin(an) * 1.5 - 0.6, ay: 7, life: this.ms(260), size: 0.05, owner: o }; }, 10);
    this.pool.spawn({ kind: PK.Spark, x: t[0], y: t[1], vx: 0, vy: 0, life: this.ms(60), size: 0.14, owner: o }, now + flight, 10);
    return flight;
  }

  /** C06 서리: 수정 하늘색 발광 + 서리 입자 → 짧고 굵은 얼음 조각(화살보다 느리게, 꼬리 서리) → 결정 파편 4~6 */
  frostFired(ent: string, from: [number, number], to: [number, number], now: number): number {
    const f: [number, number] = [from[0] + 0.5, from[1] - 0.05], t: [number, number] = [to[0] + 0.5, to[1] + 0.45];
    this.kickTower(ent, now, { dur: 110, glow: '#8fe6ff' });
    const o = ownerId(ent);
    this.burst(3, now, () => ({ kind: PK.Ice, x: f[0] + (Math.random() - 0.5) * 0.3, y: f[1], vx: (Math.random() - 0.5) * 0.8, vy: -0.4 - Math.random() * 0.4, life: this.ms(320), size: 0.07, owner: o }), 10);
    const flight = Math.min(this.ms(150), this.boltFlight(f, t, 150) * 1.25);
    this.bolts.push({ kind: 'ice', from: f, to: t, t: now, flight });
    this.burst(3, now, (i) => { const k = (i + 1) / 4; return { kind: PK.Ice, x: f[0] + (t[0] - f[0]) * k, y: f[1] + (t[1] - f[1]) * k, vx: 0, vy: 0.15, life: this.ms(260), size: 0.05, grow: 0.5, owner: o }; }, 10);
    this.burst(5, now + flight, (i) => { const an = (i / 5) * Math.PI * 2 + Math.random(); return { kind: PK.Crystal, x: t[0], y: t[1], vx: Math.cos(an) * 1.3, vy: Math.sin(an) * 1.0 - 0.3, ay: 3, life: this.ms(280), size: 0.06, owner: o }; }, 10);
    return flight;
  }

  /** C04 화염: 탑 입구 주황 발광·떨림 + 불꽃 입자 1묶음(12~18, 실제 부채꼴 100°·사거리 안에서만). 맞은 적 수와 상관없이 1묶음, 탑당 40 */
  flameFired(ent: string, from: [number, number], to: [number, number], range: number, now: number): void {
    this.kickTower(ent, now, { dur: 100, shake: 1, glow: '#ff9a2e' });
    // 원뿔 꼭짓점 = 탑 칸 중심(코어 판정과 같음). 그림의 불 입구 높이만큼 화면에서 위로 올려 그린다(FLAME_LIFT)
    const cx = from[0] + 0.5, cy = from[1] + 0.5;
    const base = Math.atan2(to[1] + 0.5 - cy, to[0] + 0.5 - cx), half = (50 * Math.PI) / 180;
    const o = ownerId(ent);
    this.flameBursts++;
    this.lastCone.set(ent, { cx, cy, base, range, t: now });
    if (import.meta.env.DEV) { this.cones.push({ cx, cy, base, range, t: now }); if (this.cones.length > 16) this.cones.shift(); }
    this.burst(15, now, () => {
      const an = base + (Math.random() * 2 - 1) * half * 0.9;
      const T = this.ms(420 + Math.random() * 180) / 1000; // 화면 수명(초, 배속 적용 뒤). 밝은 구간(85%)이 발사 간격 0.5초를 덮어 사이가 끊기지 않게
      const st = 0.18 + Math.random() * 0.08;
      const reach = st + (range - 0.12 - st) * Math.sqrt(0.15 + 0.85 * Math.random()); // 끝 거리 ≤ 사거리, 먼 쪽 많이
      const R = reach - st;
      // 위치 = st + R·(1-(1-k)²): 처음 빠르고 끝에서 느려짐 → v0 = 2R/T, 가속 = -2R/T²
      const v0 = (2 * R) / T, acc = (-2 * R) / (T * T);
      return { kind: PK.Flame, x: cx + Math.cos(an) * st, y: cy + Math.sin(an) * st - FLAME_LIFT, vx: Math.cos(an) * v0, vy: Math.sin(an) * v0, ax: Math.cos(an) * acc, ay: Math.sin(an) * acc, life: T * 1000, size: 0.1 + Math.random() * 0.05, grow: 1.5, owner: o };
    }, 40);
  }
  /** 개발 확인용: 화염 입자 묶음 수(맞은 적 수와 무관해야 함) */
  flameBursts = 0;
  /** 지난 그리기에서 살아 있던 입자 수(부하 조절용) */
  private lastAlive = 0;
  /** 개발 메뉴 전용: 실제 부채꼴(100°·사거리) 외곽선 보기. 출시 빌드에서는 그리지 않는다 */
  showCone = false;
  private lastCone = new Map<string, { cx: number; cy: number; base: number; range: number; t: number }>();
  /** 개발 확인용: 최근 묶음별 원뿔(입자는 자기 묶음 원뿔 안에 있어야 함 → 최근 원뿔 중 하나 안) */
  private cones: { cx: number; cy: number; base: number; range: number; t: number }[] = [];
  /** 개발 확인용: 지금 살아 있는 화염 입자 중 부채꼴 밖(꼭짓점 기준 각도 > 50° 또는 거리 > 사거리) 수 */
  flameOutside(now: number): { alive: number; outside: number; maxDist: number; brightMax: number } {
    let alive = 0, outside = 0, maxDist = 0, brightMax = 0;
    const cones = this.cones.length ? this.cones : [...this.lastCone.values()];
    this.pool.each(now, (kind, x, y, _size, rest) => {
      if (kind !== PK.Flame || !cones.length) return;
      alive++;
      const yy = y + FLAME_LIFT;
      let ok = false;
      for (const c of cones) {
        const d = Math.hypot(x - c.cx, yy - c.cy);
        let da = Math.atan2(yy - c.cy, x - c.cx) - c.base; da = Math.atan2(Math.sin(da), Math.cos(da));
        if (d <= c.range + 1e-6 && Math.abs(da) <= (50 * Math.PI) / 180 + 1e-6) { ok = true; maxDist = Math.max(maxDist, d); if (rest > 0.15) brightMax = Math.max(brightMax, d); break; }
      }
      if (!ok) outside++;
    });
    return { alive, outside, maxDist, brightMax };
  }

  private drawCones(c: CanvasRenderingContext2D, g: BoardGeom): void {
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.setLineDash([4, 3]); c.lineWidth = 1.5;
    for (const k of this.lastCone.values()) {
      const [px, py] = boardPt(g, k.cx, k.cy - FLAME_LIFT), r = boardLen(g, k.range), h = (50 * Math.PI) / 180;
      c.beginPath(); c.moveTo(px, py); c.arc(px, py, r, k.base - h, k.base + h); c.closePath(); c.stroke();
    }
    c.restore();
  }

  /** 화염 피격 불씨 1~2개(그 탑의 상한 안) */
  ember(ent: string, at: [number, number], now: number): void {
    const o = ownerId(ent);
    this.burst(2, now, () => ({ kind: PK.Ember, x: at[0] + 0.5 + (Math.random() - 0.5) * 0.3, y: at[1] + 0.35, vx: (Math.random() - 0.5) * 1.2, vy: -1.2 - Math.random() * 0.6, ay: 5, life: this.ms(380), size: 0.05, owner: o }), 40);
  }

  /** 사망: 보라 그림자 연기 6~10개가 위로 흩어지며 옅어짐(0.4초) + 빛 조각 1~2 */
  death(at: [number, number], now: number): void {
    const cx = at[0] + 0.5, cy = at[1] + 0.45;
    this.burst(8, now, (i) => { const an = -Math.PI / 2 + (i / 7 - 0.5) * 2.4; return { kind: PK.Shadow, x: cx + Math.cos(an) * 0.08, y: cy, vx: Math.cos(an) * 0.6, vy: Math.sin(an) * 0.6 - 0.5, life: this.ms(420), size: 0.12, grow: 2, owner: 1 }; });
    this.burst(2, now, () => ({ kind: PK.Spark, x: cx + (Math.random() - 0.5) * 0.3, y: cy - 0.1, vx: 0, vy: -0.9, life: this.ms(300), size: 0.06, owner: 1 }));
  }

  /** 설치: 바닥 먼지 한 번(D1이 들어오면 D1로) */
  placeDust(cell: [number, number], now: number): void {
    const cx = cell[0] + 0.5, cy = cell[1] + 0.88;
    this.burst(7, now, (i) => { const d = i % 2 ? 1 : -1, v = 0.5 + Math.random() * 0.6; return { kind: PK.Dust, x: cx + d * 0.2, y: cy, vx: d * v, vy: -0.2 - Math.random() * 0.2, ay: 0.8, life: this.ms(480), size: 0.1, grow: 2, owner: 1 }; });
  }

  /** 누출 적 자리 작은 먼지(enemyLeaked마다) */
  leakDust(at: [number, number], now: number): void {
    this.burst(4, now, (i) => ({ kind: PK.Dust, x: at[0] + 0.5 + (i - 1.5) * 0.12, y: at[1] + 0.8, vx: (i - 1.5) * 0.4, vy: -0.3, ay: 0.8, life: this.ms(380), size: 0.09, grow: 1.8, owner: 1 }));
  }

  /** 기지 피해(coreDamaged, 틱당 1번): 맥동 2회 + HP 숫자 튐. 세기는 amount에 비례(상한 1) */
  coreHit(amount: number, now: number): void {
    this.coreAmp = Math.max(0.4, Math.min(1, amount / 3));
    this.pulseCore(now);
  }
  /** HP 숫자 배율(1 → 최대 1.3) */
  coreTextScale(now: number): number { return 1 + 0.3 * this.corePulse(now) * this.coreAmp; }
  /** 기지 맥동 세기(0~1) × 누출 세기 */
  coreGlow(now: number): number { return this.corePulse(now) * this.coreAmp; }

  /** 화살·얼음 조각 그리기 */
  private drawBolts(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      const k = (now - b.t) / b.flight;
      if (k >= 1) { this.bolts.splice(i, 1); continue; }
      if (k < 0) continue;
      const dx = b.to[0] - b.from[0], dy = b.to[1] - b.from[1], an = Math.atan2(dy, dx);
      const [px, py] = boardPt(g, b.from[0] + dx * k, b.from[1] + dy * k);
      c.save(); c.translate(px, py); c.rotate(an);
      if (b.kind === 'arrow') {
        const L = boardLen(g, 0.35);
        c.globalAlpha = 0.35; c.strokeStyle = '#fff6dc'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-L * 1.6, 0); c.lineTo(-L, 0); c.stroke(); // 짧은 흐린 꼬리
        c.globalAlpha = 1; c.strokeStyle = '#5a3d22'; c.lineWidth = 2; c.beginPath(); c.moveTo(-L, 0); c.lineTo(0, 0); c.stroke();
        c.fillStyle = '#e8eef4'; c.beginPath(); c.moveTo(4, 0); c.lineTo(-3, -2.5); c.lineTo(-3, 2.5); c.closePath(); c.fill(); // 뾰족한 촉
        c.fillStyle = '#f4f1ea'; c.fillRect(-L, -2, 3, 4); // 깃
      } else {
        const L = boardLen(g, 0.22), W = boardLen(g, 0.08);
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55;
        c.drawImage(this.dot('#8fe6ff'), -L * 1.2, -L * 1.2, L * 2.4, L * 2.4); // 빛 번짐
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 0.85;
        c.fillStyle = '#c9f3ff'; c.beginPath(); c.moveTo(L, 0); c.lineTo(0, -W); c.lineTo(-L * 0.8, 0); c.lineTo(0, W); c.closePath(); c.fill();
        c.fillStyle = '#ffffff'; c.globalAlpha = 0.7; c.beginPath(); c.moveTo(L * 0.8, 0); c.lineTo(0, -W * 0.4); c.lineTo(-L * 0.2, 0); c.closePath(); c.fill();
      }
      c.restore();
    }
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
  /**
   * 3D 시험(dev2-3d-spike): 날아가는 화살·얼음·포탄 위치를 판 좌표(칸)와 높이(칸)로 넘긴다. 2D drawShells·drawBolts와 같은 식·같은 정리.
   * dx, dy = 진행 방향(판 좌표). 높이 h는 포탄 포물선만 의미가 있고 화살·얼음은 0.
   */
  eachProjectile(now: number, cb: (kind: 'arrow' | 'ice' | 'shell', x: number, y: number, h: number, dx: number, dy: number) => void): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i]!;
      if (now - sh.t > sh.flight + 600) { this.shells.splice(i, 1); continue; }
      const k = Math.min(1, (now - sh.t) / sh.flight);
      if (k >= 1) continue;
      const dist = Math.hypot(sh.to[0] - sh.from[0], sh.to[1] - sh.from[1]);
      const hgt = 0.9 + dist * 0.35;
      cb('shell', sh.from[0] + (sh.to[0] - sh.from[0]) * k, sh.from[1] + (sh.to[1] - sh.from[1]) * k, hgt * 4 * k * (1 - k), sh.to[0] - sh.from[0], sh.to[1] - sh.from[1]);
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i]!;
      const k = (now - b.t) / b.flight;
      if (k >= 1) { this.bolts.splice(i, 1); continue; }
      if (k < 0) continue;
      const dx = b.to[0] - b.from[0], dy = b.to[1] - b.from[1];
      cb(b.kind, b.from[0] + dx * k, b.from[1] + dy * k, 0, dx, dy);
    }
  }

  drawParticles(c: CanvasRenderingContext2D, g: BoardGeom, now: number): void {
    if (this.shells.length) this.drawShells(c, g, now);
    if (this.bolts.length) this.drawBolts(c, g, now);
    if (import.meta.env.DEV && this.showCone) this.drawCones(c, g);
    // 두 번에 나눠 그림(보통 → 더하기 합성): 입자마다 합성 모드를 바꾸지 않게(QA-036 예산)
    c.save();
    const cell = g.cell;
    let alive = 0;
    for (const additive of [false, true]) {
      c.globalCompositeOperation = additive ? 'lighter' : 'source-over';
      this.pool.each(now, (kind, x, y, size, rest) => {
        const isAdd = ADDITIVE.has(kind) || (kind === PK.Flame && rest > 0.15);
        if (isAdd !== additive) return;
        if (!additive) alive++;
        const px = x * cell, py = y * cell; // boardPt와 같음(배열 할당 없이)
        const r = Math.max(1, size * cell);
        c.globalAlpha = Math.min(0.85, kind === PK.Flame ? (rest > 0.15 ? 0.85 : rest * 4) : rest * 0.85);
        const col = tint(kind, rest);
        if (SHARP.has(kind)) { c.fillStyle = col; c.fillRect(px - r / 2, py - r / 2, r, r * 0.7); return; }
        c.drawImage(this.dot(col), px - r, py - r, r * 2, r * 2);
      });
    }
    this.lastAlive = alive;
    c.restore();
  }
}

/** 탑 entityId → 입자 주인 번호(탑별 상한) */
function ownerId(ent: string): number {
  let h = 7;
  for (let i = 0; i < ent.length; i++) h = (h * 31 + ent.charCodeAt(i)) & 0xffff;
  return (h & 0x7ffe) + 2; // 0 = 공통, 착탄은 +1 → 짝수 시작
}
