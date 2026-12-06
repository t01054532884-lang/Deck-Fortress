// 고정 틱 전투 시뮬레이션(기획서 10장). core 타입·경로만 참조한다.
// 틱 순서: 예정 스폰 → 상태 만료 → 타워 공격(entityId 순) → 예약 타격(예약 순) → 사망 제거 → 이동/기지 도달 → 누출 일괄 → 패배 우선 → 성공.
// 시간 값은 모두 정수 틱(R-08). 화염 판정 R-01, 같은 틱 순서 R-10, 종료 시 포탄 폐기 R-11.
// 3단계 안 순서: 타워 공격 → 예약 타격(박격) → 독 지속 피해 → 덫(밟은 적). 인접 효과는 전투 시작 때 한 번 계산.
import type { Cell, DomainEvent } from '../core/api';
import type { Content, DamageType, EnemyDef, TowerStats } from '../content/types';

type BossPats = NonNullable<EnemyDef['bossPatterns']>;
type RiftLeapDef = NonNullable<BossPats['riftLeap']>;
type OppDef = NonNullable<BossPats['oppositeSpawn']>;
import type { DomainState } from '../core/state';
import { distAt, nextStep, UNREACHABLE } from '../core/grid';
import { currentDistance } from '../core/placement';
import { buffMultipliers, computeBuffs, computeBurns, computePulses, type Buff } from '../core/adjacency';
import type { PulseEffect } from '../content/types';

const EPS = 1e-9;
const NO_SHELLS: readonly Shell[] = [];
/** R-01: 타워 중심과의 거리가 이보다 작으면 방향을 정할 수 없으므로 무조건 적중. */
const OVERLAP_EPS = 1e-3;

export interface EnemyRt {
  spawnId: number;
  enemyId: string;
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  leak: number;
  slowMultiplier: number;
  /** 현재(떠나는) 칸과 다음 칸, 그 사이 진행률 0..1. 위치 = cell + (next−cell)×progress */
  cell: Cell;
  next: Cell;
  progress: number;
  slowAmount: number;
  slowUntilTick: number;
  /** 독(갱신형, 중첩 없음): poisonUntilTick까지, poisonNextTick마다 poisonDamage(방어 무시) */
  poisonDamage?: number;
  poisonUntilTick?: number;
  poisonNextTick?: number;
  poisonTickTicks?: number;
  poisonSource?: string;
  /** 화상(용광로, 갱신형): 독과 같은 구조, 이름이 달라 독과 동시에 걸림 */
  burnDamage?: number;
  burnUntilTick?: number;
  burnNextTick?: number;
  burnTickTicks?: number;
  burnSource?: string;
  /** 덫 entityId → 이 적에게 다시 피해를 줄 수 있는 틱 */
  trapReady?: Record<string, number>;
  /** 나온 입구 번호(E07 반대편 소환용) */
  spawnIndex?: number;
  /** E04 앞 방패 배율(진행 방향 앞쪽 탑의 피해에만) */
  frontShield?: number;
  /** E05·E07 보스 패턴 상태 */
  boss?: {
    nextRamTick: number; warnTick: number; ramTarget?: string; summoned: boolean; nextOppTick: number; oppWarnTick: number;
    /** 반대편 균열 소환 칸(경고 때 정함) */
    oppCell?: Cell;
    /** E07 균열 도약: 다음에 볼 HP 기준 번호, 준비 중이면 leap(착지 칸은 준비 시작 때 확정) */
    leapNext?: number;
    leap?: { from: Cell; to: Cell; untilTick: number; passed: Cell[] };
  };
  /** E07 균열 갑옷으로 이번 틱 더해진 방어(틱마다 다시 계산) */
  auraArmor?: number;
}

/** 보스 소환 예정 */
export interface PendingSpawn { tick: number; enemyId: string; cell: Cell; next: Cell; progress: number; spawn?: number }

/** 소환 예정은 틱 순으로 유지(같은 틱이면 넣은 순서). */
function queueSpawn(cs: CombatState, sp: PendingSpawn): void {
  let i = cs.summons.length;
  while (i > 0 && cs.summons[i - 1]!.tick > sp.tick) i--;
  cs.summons.splice(i, 0, sp);
}

/** 관통탑 방향(회전 0=오른쪽, 90=아래, 180=왼쪽, 270=위 — 화면 좌표 y 아래) */
const DIRS: Record<number, [number, number]> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };

export interface TowerRt {
  entityId: string; cardId: string; cell: Cell;
  /** 정적 버프(상한 적용)까지 반영한 수치 */
  stats: TowerStats;
  cooldownTicks: number; dir: [number, number]; buffs: Buff[]; stunnedUntilTick: number;
  /** 시간 버프 계산용: 카드 기본 수치, 상한 전 정적 피해 배율, 상한 적용 간격 배율·사거리 */
  base?: TowerStats; rawDamageMul?: number; intervalMul?: number; rangeAdd?: number;
  /** L04 주기 효과(쏠 때 상태 확인) */
  pulse?: PulseEffect;
  /** C11 과부하: 이 틱까지 피해 ×overloadMul */
  overloadUntilTick?: number; overloadMul?: number;
  /** 용광로 화상(이 탑이 맞힌 적에) */
  burn?: { damagePerTick: number; tickTicks: number; durationTicks: number };
  /** 시간 버프 상태별 수치 캐시(0: 기본, 1: 켜짐, 2: 냉각, +3: 과부하) */
  variants?: (TowerStats | undefined)[];
}
export interface TrapRt { entityId: string; cardId: string; cell: Cell; damage: number; damageType: DamageType; cooldownTicks: number }

export const isPoisoned = (e: EnemyRt, tick: number): boolean => e.poisonUntilTick !== undefined && e.poisonUntilTick >= tick;

/**
 * 타워 수치 = 정의값 × 인접 효과(이 한 지점에서만 계산). 간격 배율이 붙으면 틱 수는 반올림(최소 1틱, R-08 정수 틱 유지).
 * 독 피해도 피해 배율을 받는다.
 */
export function effectiveTowerStats(base: TowerStats, buffs: readonly Buff[] = [], caps?: Content['balance']['buffCaps']): TowerStats {
  if (buffs.length === 0) return base;
  const { damageMul, intervalMul, rangeAdd } = buffMultipliers(buffs, caps);
  return scaledStats(base, damageMul, intervalMul, rangeAdd);
}

function scaledStats(base: TowerStats, damageMul: number, intervalMul: number, rangeAdd: number): TowerStats {
  const out: TowerStats = { ...base, damage: base.damage * damageMul, intervalTicks: Math.max(1, Math.round(base.intervalTicks * intervalMul)), range: base.range + rangeAdd };
  if (base.poison) out.poison = { ...base.poison, damagePerTick: base.poison.damagePerTick * damageMul };
  return out;
}

/**
 * L04 주기 단계: 전투 시작부터 periodTicks마다 처음 onTicks는 켜짐(1), 나머지는 냉각(2).
 * tick은 처리하는 틱 번호(1부터). ticksLeft = 지금 단계가 끝날 때까지 남은 틱(이 틱 포함).
 * statsNow와 뷰(pulse.on·secondsLeft)가 같은 계산을 쓴다.
 */
export function pulsePhaseAt(p: Pick<PulseEffect, 'periodTicks' | 'onTicks'>, tick: number): { on: boolean; ticksLeft: number } {
  const pos = (tick - 1) % p.periodTicks;
  return pos < p.onTicks ? { on: true, ticksLeft: p.onTicks - pos } : { on: false, ticksLeft: p.periodTicks - pos };
}

/**
 * 쏘는 틱의 수치. L04(켜짐 피해 ×, 냉각 간격 × — 냉각은 벌칙이라 상한과 무관)와 C11 과부하(이름 "과부하")는
 * 정적 피해 배율에 곱한 뒤 상한(M2 §9.1). 시간 버프가 없는 탑은 정적 수치 그대로(할당 없음).
 */
function statsNow(content: Content, cs: CombatState, t: TowerRt): TowerStats {
  if (!t.pulse && t.overloadUntilTick === undefined) return t.stats;
  const p = t.pulse;
  const phase = p ? (pulsePhaseAt(p, cs.tick).on ? 1 : 2) : 0;
  const ov = t.overloadUntilTick !== undefined && cs.tick <= t.overloadUntilTick ? 3 : 0;
  const key = phase + ov;
  if (key === 0) return t.stats;
  const cache = (t.variants ??= []);
  const hit = cache[key];
  if (hit) return hit;
  const caps = content.balance.buffCaps;
  const raw = t.rawDamageMul! * (phase === 1 ? p!.damageMultiplier : 1) * (ov ? t.overloadMul! : 1);
  const dmgMul = Math.min(caps.damageMultiplierMax, raw);
  const intMul = t.intervalMul! * (phase === 2 ? p!.offIntervalMultiplier : 1);
  const s = scaledStats(t.base!, dmgMul, intMul, t.rangeAdd!);
  cache[key] = s;
  return s;
}

export interface Shell { entityId: string; x: number; y: number; impactTick: number; damage: number; radius: number; damageType: DamageType; src: Cell }

export type CombatOutcome = 'won' | 'defeat';

export interface CombatState {
  tick: number;
  hz: number;
  schedule: { tick: number; enemyId: string; spawn?: number }[];
  scheduleIdx: number;
  nextSpawnId: number;
  enemies: EnemyRt[];
  towers: TowerRt[];
  traps: TrapRt[];
  shells: Shell[];
  /** 보스가 부른 적(예정 틱 순) */
  summons: PendingSpawn[];
  dist: Int16Array;
  killed: number;
  leaked: number;
  outcome: CombatOutcome | null;
}

const entitySeq = (id: string): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

// 핫패스용(배열 할당 없음)
const posX = (e: EnemyRt) => e.cell[0] + (e.next[0] - e.cell[0]) * e.progress;
const posY = (e: EnemyRt) => e.cell[1] + (e.next[1] - e.cell[1]) * e.progress;

export const enemyPos = (e: EnemyRt): [number, number] => [
  e.cell[0] + (e.next[0] - e.cell[0]) * e.progress,
  e.cell[1] + (e.next[1] - e.cell[1]) * e.progress,
];

const remainingPath = (c: Content, cs: CombatState, e: EnemyRt): number => distAt(c.board, cs.dist, e.cell) - e.progress;

export function applyDamage(e: { hp: number; armor: number; auraArmor?: number }, raw: number, type: DamageType, multiplier = 1): number {
  const amount = (type === 'physical' ? Math.max(1, raw - e.armor - (e.auraArmor ?? 0)) : raw) * multiplier;
  e.hp -= amount;
  return amount;
}

/** 웨이브 스폰 예정표: 첫 스폰 firstSpawnDelay, 그룹 안 interval, 그룹 사이 groupGap(앞 그룹 마지막 스폰 기준). */
/**
 * 웨이브 스폰 예정표. 입구마다 따로 줄을 선다(M2 §9.2): 같은 입구의 묶음은 차례대로(앞 묶음 마지막 스폰 + groupGap),
 * 다른 입구의 줄은 웨이브 시작과 동시에. 입구 1개면 지금과 같다. 결과는 틱 → 입구 → 원래 순서로 정렬.
 */
export function buildSchedule(content: Content, wave: number): { tick: number; enemyId: string; spawn: number }[] {
  const w = content.waves[wave - 1];
  if (!w) throw new Error(`웨이브 ${wave} 데이터 없음`);
  const out: { tick: number; enemyId: string; spawn: number; ord: number }[] = [];
  const cursor = new Map<number, number>(); // 입구 → 다음 묶음 시작 기준 틱(마지막 스폰 틱)
  let ord = 0;
  for (const g of w.groups) {
    const last = cursor.get(g.spawn);
    let t = last === undefined ? content.balance.combat.firstSpawnDelayTicks : last + w.groupGapTicks;
    for (let k = 0; k < g.count; k++) {
      if (k > 0) t += g.intervalTicks;
      out.push({ tick: t, enemyId: g.enemyId, spawn: g.spawn, ord: ord++ });
    }
    cursor.set(g.spawn, t);
  }
  out.sort((a, b) => a.tick - b.tick || a.spawn - b.spawn || a.ord - b.ord);
  return out.map(({ tick, enemyId, spawn }) => ({ tick, enemyId, spawn }));
}

export function createCombat(content: Content, s: DomainState): CombatState {
  const towers: TowerRt[] = [];
  const traps: TrapRt[] = [];
  const buffs = computeBuffs(content, s.structures);
  const pulses = computePulses(content, s.structures);
  const burns = computeBurns(content, s.structures);
  for (const st of s.structures) {
    const def = content.cards.get(st.cardId);
    if (def?.kind === 'trap' && def.trap) {
      traps.push({ entityId: st.entityId, cardId: st.cardId, cell: st.cells[0]!, damage: def.trap.damage, damageType: def.trap.damageType, cooldownTicks: def.trap.hitCooldownTicks });
      continue;
    }
    if (def?.kind !== 'tower' || !def.tower) continue;
    const b = buffs.get(st.entityId) ?? [];
    const tot = buffMultipliers(b, content.balance.buffCaps);
    const rt: TowerRt = { entityId: st.entityId, cardId: st.cardId, cell: st.cells[0]!, stats: effectiveTowerStats(def.tower, b, content.balance.buffCaps), cooldownTicks: 0, dir: DIRS[st.rotation] ?? [1, 0], buffs: b, stunnedUntilTick: 0 };
    const pulse = pulses.get(st.entityId);
    const ov = (s.overloads ?? []).find((o) => o.entityId === st.entityId && o.wave === s.wave);
    if (pulse || ov) {
      rt.base = def.tower; rt.rawDamageMul = tot.rawDamageMul; rt.intervalMul = tot.intervalMul; rt.rangeAdd = tot.rangeAdd;
      if (pulse) rt.pulse = pulse;
      if (ov) { rt.overloadUntilTick = ov.durationTicks; rt.overloadMul = ov.damageMultiplier; }
    }
    const burn = burns.get(st.entityId);
    if (burn) rt.burn = { damagePerTick: burn.damagePerTick, tickTicks: burn.tickTicks, durationTicks: burn.durationTicks };
    towers.push(rt);
  }
  towers.sort((a, b) => entitySeq(a.entityId) - entitySeq(b.entityId));
  traps.sort((a, b) => entitySeq(a.entityId) - entitySeq(b.entityId));
  return {
    tick: 0, hz: content.balance.combat.tickHz, schedule: buildSchedule(content, s.wave), scheduleIdx: 0, nextSpawnId: 1,
    enemies: [], towers, traps, shells: [], summons: [], dist: currentDistance(content, s), killed: 0, leaked: 0, outcome: null,
  };
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const alive = (e: EnemyRt) => e.hp > 0;

function applyBurn(cs: CombatState, e: EnemyRt, t: TowerRt): void {
  const b = t.burn!;
  if (e.burnUntilTick === undefined || e.burnUntilTick < cs.tick) e.burnNextTick = cs.tick + b.tickTicks;
  e.burnUntilTick = cs.tick + b.durationTicks;
  e.burnDamage = b.damagePerTick;
  e.burnTickTicks = b.tickTicks;
  e.burnSource = t.entityId;
}

/** 관통탑 직선 판정: 탑 중심에서 방향으로 0.5~length+0.5칸, 폭 width칸(칸 단위 직사각형) */
function inLine(t: TowerRt, e: EnemyRt): boolean {
  const line = t.stats.line!;
  const rx = posX(e) - t.cell[0];
  const ry = posY(e) - t.cell[1];
  const along = rx * t.dir[0] + ry * t.dir[1];
  const perp = Math.abs(rx * t.dir[1] - ry * t.dir[0]);
  return along >= 0.5 - EPS && along <= line.length + 0.5 + EPS && perp <= line.width / 2 + EPS;
}

function pickTarget(content: Content, cs: CombatState, t: TowerRt): EnemyRt | null {
  let best: EnemyRt | null = null;
  let bestRem = Infinity;
  // 독탑: 독이 없는 적을 먼저 노린다(같은 조건이면 기본 규칙)
  const poison = t.stats.poison !== undefined;
  let bestFresh = false;
  for (const e of cs.enemies) {
    if (!alive(e)) continue;
    if (t.stats.line) { if (!inLine(t, e)) continue; }
    else if (dist2(t.cell[0], t.cell[1], posX(e), posY(e)) > t.stats.range + EPS) continue;
    const rem = remainingPath(content, cs, e);
    if (poison) {
      const fresh = !isPoisoned(e, cs.tick);
      if (fresh !== bestFresh && best) { if (fresh) { best = e; bestRem = rem; bestFresh = true; } continue; }
      if (!best) bestFresh = fresh;
    }
    if (rem < bestRem - EPS || (Math.abs(rem - bestRem) <= EPS && best && e.spawnId < best.spawnId)) {
      best = e;
      bestRem = rem;
    }
  }
  return best;
}

/**
 * E04 앞 방패: 적의 지금 이동 방향 h(다음 칸 − 현재 칸)와 적→탑 벡터 v의 내적이 양수면 앞쪽(정확히 옆 = 0은 앞 아님).
 * 멈춰 있어 방향이 없으면 앞쪽 아님.
 */
export function isFrontOf(e: EnemyRt, src: Cell): boolean {
  const hx = e.next[0] - e.cell[0];
  const hy = e.next[1] - e.cell[1];
  return hx * (src[0] - posX(e)) + hy * (src[1] - posY(e)) > EPS;
}

/** 피해 적용. 이벤트 amount = 유효 피해(과잉 피해 제외, R-10). src = 쏜 탑 위치(앞 방패 판정, 덫·독 지속 피해는 없음) */
function hit(e: EnemyRt, raw: number, type: DamageType, by: string, events: DomainEvent[], tick: number, src?: Cell): DomainEvent {
  const before = e.hp;
  const slowed = e.slowAmount > 0 && e.slowUntilTick > tick;
  const shielded = e.frontShield !== undefined && src !== undefined && isFrontOf(e, src);
  applyDamage(e, raw, type, shielded ? e.frontShield! : 1);
  const dealt = before - e.hp;
  const amount = Math.min(dealt, before);
  const ev: DomainEvent = { type: 'enemyHit', spawnId: e.spawnId, entityId: by, amount, overkill: dealt - amount, damageType: type, hp: e.hp };
  if (slowed) ev.slowed = true;
  if (shielded) ev.shielded = true;
  events.push(ev);
  return ev;
}

function fireTower(content: Content, cs: CombatState, t: TowerRt, target: EnemyRt, events: DomainEvent[], st: TowerStats = t.stats) {
  const [tx, ty] = enemyPos(target);
  events.push({ type: 'towerFired', entityId: t.entityId, cardId: t.cardId, targetSpawnId: target.spawnId, x: tx, y: ty });
  if (st.aoeRadius !== undefined) {
    // 박격: 발사 시 지점 고정, impactDelay 뒤 판정
    cs.shells.push({ entityId: t.entityId, x: tx, y: ty, impactTick: cs.tick + Math.max(1, st.impactDelayTicks ?? 0), damage: st.damage, radius: st.aoeRadius, damageType: st.damageType, src: t.cell });
    return;
  }
  if (st.line) {
    // 관통: 직선 안 모든 적(살아 있는 적만)
    for (const e of cs.enemies) if (alive(e) && inLine(t, e)) hit(e, st.damage, st.damageType, t.entityId, events, cs.tick, t.cell);
    return;
  }
  if (st.poison) {
    // 독: 직접 피해 없음. 갱신형(시간만 다시 채우고 중첩하지 않음)
    const p = st.poison;
    if (!isPoisoned(target, cs.tick)) target.poisonNextTick = cs.tick + p.tickTicks;
    target.poisonUntilTick = cs.tick + p.durationTicks;
    target.poisonDamage = p.damagePerTick;
    target.poisonTickTicks = p.tickTicks;
    target.poisonSource = t.entityId;
    events.push({ type: 'poisonApplied', entityId: t.entityId, spawnId: target.spawnId, untilTick: target.poisonUntilTick });
    return;
  }
  if (st.coneDegrees !== undefined) {
    // 화염(R-01): 방향 = 타워 중심 → 목표 중심(발동 틱 재계산). 적 중심 점 판정, 거리 ≤ range 그리고 각도 차 ≤ 절반(경계 포함).
    const cosHalf = Math.cos((st.coneDegrees / 2) * (Math.PI / 180));
    const dx = tx - t.cell[0];
    const dy = ty - t.cell[1];
    const dl = Math.hypot(dx, dy);
    for (const e of cs.enemies) {
      if (!alive(e)) continue;
      const ox = posX(e) - t.cell[0];
      const oy = posY(e) - t.cell[1];
      const d = Math.hypot(ox, oy);
      if (d > st.range + EPS) continue;
      if (d >= OVERLAP_EPS && dl >= OVERLAP_EPS && (ox * dx + oy * dy) / (d * dl) < cosHalf - EPS) continue;
      hit(e, st.damage, st.damageType, t.entityId, events, cs.tick, t.cell);
      if (t.burn && alive(e)) applyBurn(cs, e, t);
    }
    return;
  }
  const hitEv = hit(target, st.damage, st.damageType, t.entityId, events, cs.tick, t.cell);
  if (t.burn && alive(target)) applyBurn(cs, target, t);
  if (st.chain) {
    // 번개 연쇄: 맞힌 적에서 radius 안 다른 적 count마리(남은 거리 짧은 순 → spawnId). 원 피해 × damageRatio
    const tx0 = posX(target);
    const ty0 = posY(target);
    for (let k = 0; k < st.chain.count; k++) {
      let best: EnemyRt | null = null;
      let bestRem = Infinity;
      for (const e of cs.enemies) {
        if (e === target || !alive(e) || dist2(tx0, ty0, posX(e), posY(e)) > st.chain.radius + EPS) continue;
        const rem = remainingPath(content, cs, e);
        if (rem < bestRem - EPS || (Math.abs(rem - bestRem) <= EPS && best && e.spawnId < best.spawnId)) { best = e; bestRem = rem; }
      }
      if (!best) break;
      const ev = hit(best, st.damage * st.chain.damageRatio, st.damageType, t.entityId, events, cs.tick, t.cell);
      ev.chain = true;
    }
  }
  if (st.slow !== undefined && st.slowTicks !== undefined && alive(target)) {
    // 감속 비중첩: 더 강하거나 같은 감속이면 덮어쓰고 만료 갱신
    const amount = st.slow * target.slowMultiplier;
    const active = target.slowUntilTick > cs.tick ? target.slowAmount : 0;
    if (amount >= active - EPS) {
      target.slowAmount = amount;
      target.slowUntilTick = cs.tick + st.slowTicks;
      hitEv.slowTicks = st.slowTicks;
    }
  }
}

function spawnEnemy(content: Content, cs: CombatState, enemyId: string, cell: Cell, next: Cell, progress: number, events: DomainEvent[], summoned = false, spawnIndex = 0): void {
  const def = content.enemies.get(enemyId)!;
  const e: EnemyRt = {
    spawnId: cs.nextSpawnId++, enemyId, hp: def.hp, maxHp: def.hp, speed: def.speed, armor: def.armor, leak: def.leak,
    slowMultiplier: def.slowMultiplier, cell: [cell[0], cell[1]], next: [next[0], next[1]], progress, slowAmount: 0, slowUntilTick: 0,
  };
  if (def.frontShield) e.frontShield = def.frontShield.damageMultiplier;
  e.spawnIndex = spawnIndex;
  const ram = def.bossPatterns?.siegeRam;
  if (def.bossPatterns) {
    const first = cs.tick + (ram?.firstDelayTicks ?? 0);
    const opp = def.bossPatterns.oppositeSpawn;
    const oppFirst = opp ? cs.tick + opp.firstDelayTicks : Number.MAX_SAFE_INTEGER;
    e.boss = {
      nextRamTick: ram ? first : Number.MAX_SAFE_INTEGER, warnTick: ram ? first - ram.warnTicks : Number.MAX_SAFE_INTEGER, summoned: false,
      nextOppTick: oppFirst, oppWarnTick: opp ? oppFirst - opp.warnTicks : Number.MAX_SAFE_INTEGER, leapNext: 0,
    };
  }
  cs.enemies.push(e);
  const ev: DomainEvent = { type: 'enemySpawned', spawnId: e.spawnId, enemyId };
  if (summoned) ev.summoned = true;
  if (spawnIndex) ev.spawn = spawnIndex;
  events.push(ev);
}

/** E05 공성 망치: 경고 틱에 보스 위치 반경 안 가장 가까운 공격탑(같으면 entityId 작은 것)을 고르고, 발동 틱에 멈춘다. */
function bossPatterns(content: Content, cs: CombatState, events: DomainEvent[]): void {
  for (const e of cs.enemies) {
    if (!e.boss || !alive(e)) continue;
    const pat = content.enemies.get(e.enemyId)!.bossPatterns!;
    const ram = pat.siegeRam;
    if (ram && cs.tick === e.boss.warnTick) {
      let best: TowerRt | undefined;
      let bestD = Infinity;
      for (const t of cs.towers) {
        const d = dist2(posX(e), posY(e), t.cell[0], t.cell[1]);
        if (d <= ram.radius + EPS && (d < bestD - EPS || (Math.abs(d - bestD) <= EPS && best && entitySeq(t.entityId) < entitySeq(best.entityId)))) { best = t; bestD = d; }
      }
      e.boss.ramTarget = best?.entityId;
      if (best) events.push({ type: 'bossWarning', spawnId: e.spawnId, entityId: best.entityId, atTick: e.boss.nextRamTick });
    }
    if (ram && cs.tick === e.boss.nextRamTick) {
      const t = e.boss.ramTarget ? cs.towers.find((x) => x.entityId === e.boss!.ramTarget) : undefined;
      if (t) {
        t.stunnedUntilTick = cs.tick + ram.stunTicks;
        events.push({ type: 'towerStunned', entityId: t.entityId, untilTick: t.stunnedUntilTick, bySpawnId: e.spawnId });
      }
      e.boss.ramTarget = undefined;
      e.boss.nextRamTick += ram.intervalTicks;
      e.boss.warnTick = e.boss.nextRamTick - ram.warnTicks;
    }
    // E07 반대편 균열: 보스가 나온 입구가 아닌 입구(입구 1개면 같은 입구). 보스가 죽으면 새 소환 없음(이미 시작한 묶음은 끝까지)
    const opp = pat.oppositeSpawn;
    if (opp) {
      const b = content.board;
      const si = b.spawns.length > 1 ? (e.spawnIndex === 0 ? 1 : 0) : 0;
      if (cs.tick === e.boss.oppWarnTick) {
        e.boss.oppCell = oppositeCell(content, cs, si, opp);
        events.push({ type: 'bossSummonWarning', spawnId: e.spawnId, spawn: si, atTick: e.boss.nextOppTick, cell: [e.boss.oppCell[0], e.boss.oppCell[1]] });
      }
      if (cs.tick === e.boss.nextOppTick) {
        // 경고 때 정한 칸. 그 사이 벽으로 막혔으면 지금 다시 정함
        let cell = e.boss.oppCell ?? oppositeCell(content, cs, si, opp);
        if (distAt(b, cs.dist, cell) === UNREACHABLE) cell = oppositeCell(content, cs, si, opp);
        e.boss.oppCell = undefined;
        const next = nextStep(b, cs.dist, cell) ?? cell;
        for (let k = 0; k < opp.count; k++) queueSpawn(cs, { tick: cs.tick + 1 + k * opp.gapTicks, enemyId: opp.enemyId, cell: [cell[0], cell[1]], next: [next[0], next[1]], progress: 0, spawn: si });
        events.push({ type: 'bossSummon', spawnId: e.spawnId, enemyId: opp.enemyId, count: opp.count, spawn: si, cell: [cell[0], cell[1]] });
        e.boss.nextOppTick += opp.intervalTicks;
        e.boss.oppWarnTick = e.boss.nextOppTick - opp.warnTicks;
      }
    }
    if (pat.riftLeap) riftLeap(content, cs, e, pat.riftLeap, events);
  }
}

/** 반대편 균열 소환 칸: entrance = 그 입구, midPath = 입구→기지 거리장 길에서 기지 거리 max(floor(D/2), minDistToCore)인 칸(D보다 멀면 입구) */
function oppositeCell(content: Content, cs: CombatState, si: number, opp: OppDef): Cell {
  const b = content.board;
  const start = b.spawns[si] ?? b.spawn;
  if (opp.spawnAt !== 'midPath') return [start[0], start[1]];
  const total = distAt(b, cs.dist, start);
  if (total === UNREACHABLE) return [start[0], start[1]];
  const want = Math.min(total, Math.max(Math.floor(total / 2), opp.minDistToCore));
  let cur: Cell = [start[0], start[1]];
  while (distAt(b, cs.dist, cur) > want) {
    const n = nextStep(b, cs.dist, cur);
    if (!n) break;
    cur = n;
  }
  return cur;
}

/**
 * E07 균열 도약(명세 5.5). 준비: HP가 처음 기준 아래면 그 자리에서 windup 멈춤(공격은 계속 받음), 착지 칸을 지금 확정.
 * 도약: 준비 끝 틱에 착지 칸으로 순간이동(지나친 칸의 덫·사거리는 발동 없음 — 위치가 바로 바뀜). 상태 이상은 그대로.
 * 한 틱에 기준을 둘 넘어도 1번만, 다음 기준은 도약이 끝난 뒤 다음 틱부터 본다.
 */
function riftLeap(content: Content, cs: CombatState, e: EnemyRt, rl: RiftLeapDef, events: DomainEvent[]): void {
  const b = content.board;
  const bs = e.boss!;
  if (bs.leap) {
    if (cs.tick < bs.leap.untilTick) return;
    const { from, to, passed } = bs.leap;
    bs.leap = undefined;
    // 착지 칸이 그 사이 막혔으면(벽) 도약 취소 — 제자리에서 이어 감
    if (distAt(b, cs.dist, to) === UNREACHABLE) return;
    e.cell = [to[0], to[1]];
    e.next = nextStep(b, cs.dist, e.cell) ?? e.cell;
    e.progress = 0;
    // 명세 5.6 ①: 지나친 칸(출발 다음 ~ 착지 앞)의 덫을 길 순서대로 1번씩. 재사용 대기 중이면 없음. 착지 칸 덫은 평소대로(이동 단계 뒤 덫 판정)
    const skipped: string[] = [];
    if (rl.triggerSkippedTraps) {
      for (const c of passed) {
        for (const tr of cs.traps) {
          if (tr.cell[0] !== c[0] || tr.cell[1] !== c[1] || !alive(e)) continue;
          const ready = (e.trapReady ??= {})[tr.entityId] ?? 0;
          if (ready > cs.tick) continue;
          e.trapReady[tr.entityId] = cs.tick + tr.cooldownTicks;
          const ev = hit(e, tr.damage, tr.damageType, tr.entityId, events, cs.tick);
          events.push({ type: 'trapTriggered', entityId: tr.entityId, spawnId: e.spawnId, amount: ev.amount, byLeap: true, order: skipped.length });
          skipped.push(tr.entityId);
        }
      }
    }
    const lev: DomainEvent = { type: 'riftLeap', spawnId: e.spawnId, from, to: [to[0], to[1]] };
    if (skipped.length) lev.skippedTraps = skipped;
    events.push(lev);
    return;
  }
  const li = bs.leapNext ?? 0;
  if (li >= rl.hpThresholds.length || e.hp >= e.maxHp * rl.hpThresholds[li]!) return;
  bs.leapNext = li + 1;
  // 착지 칸: 지금 칸에서 거리장 길을 따라 cells칸, 단 기지 거리 minDistToCore보다 가까이는 안 감
  let to: Cell = [e.cell[0], e.cell[1]];
  const path: Cell[] = [];
  for (let k = 0; k < rl.cells; k++) {
    const n = nextStep(b, cs.dist, to);
    if (!n || distAt(b, cs.dist, n) < rl.minDistToCore) break;
    to = n;
    path.push(n);
  }
  if (to[0] === e.cell[0] && to[1] === e.cell[1]) return; // 이미 기지 가까이: 도약 없음(기준은 씀)
  const from: Cell = [e.cell[0], e.cell[1]];
  // 지나친 칸 = 출발 다음 ~ 착지 앞(준비 시작 때의 길)
  bs.leap = { from, to, untilTick: cs.tick + rl.windupTicks, passed: path.slice(0, -1) };
  events.push({ type: 'riftLeapWindup', spawnId: e.spawnId, from, to: [to[0], to[1]], seconds: rl.windupTicks / cs.hz });
}

function applyAuras(content: Content, cs: CombatState): void {
  let any = false;
  for (const e of cs.enemies) { e.auraArmor = 0; if (e.boss && content.enemies.get(e.enemyId)!.bossPatterns?.aura) any = true; }
  if (!any) return;
  for (const src of cs.enemies) {
    if (!src.boss || !alive(src)) continue;
    const aura = content.enemies.get(src.enemyId)!.bossPatterns?.aura;
    if (!aura) continue;
    const sx = posX(src);
    const sy = posY(src);
    for (const e of cs.enemies) {
      if (e === src) continue;
      if (dist2(sx, sy, posX(e), posY(e)) <= aura.radius + EPS && aura.armorBonus > (e.auraArmor ?? 0)) e.auraArmor = aura.armorBonus;
    }
  }
}

/** E05 그림자 부르기: HP가 처음으로 비율 아래(살아 있을 때)면 그 자리에서 count마리를 interval 간격으로 */
function bossSummons(content: Content, cs: CombatState, events: DomainEvent[]): void {
  for (const e of cs.enemies) {
    if (!e.boss || e.boss.summoned || !alive(e)) continue;
    const sm = content.enemies.get(e.enemyId)!.bossPatterns!.summon;
    if (!sm || e.hp >= e.maxHp * sm.belowHpRatio) continue;
    e.boss.summoned = true;
    for (let k = 0; k < sm.count; k++) queueSpawn(cs, { tick: cs.tick + 1 + k * sm.intervalTicks, enemyId: sm.enemyId, cell: [e.cell[0], e.cell[1]], next: [e.next[0], e.next[1]], progress: e.progress, spawn: e.spawnIndex ?? 0 });
    events.push({ type: 'bossSummon', spawnId: e.spawnId, enemyId: sm.enemyId, count: sm.count });
  }
}

/** 한 틱 진행. s.coreHp를 바꾼다. 결과가 나면 cs.outcome 설정. */
export function stepTick(content: Content, s: DomainState, cs: CombatState, events: DomainEvent[]): void {
  if (cs.outcome) return;
  cs.tick++;
  const b = content.board;

  // 1. 예정 스폰(웨이브 표 → 보스 소환 순)
  while (cs.scheduleIdx < cs.schedule.length && cs.schedule[cs.scheduleIdx]!.tick <= cs.tick) {
    const { enemyId, spawn: si = 0 } = cs.schedule[cs.scheduleIdx++]!;
    const sp = b.spawns[si] ?? b.spawn;
    const spawn: Cell = [sp[0], sp[1]];
    spawnEnemy(content, cs, enemyId, spawn, nextStep(b, cs.dist, spawn) ?? spawn, 0, events, false, si);
  }
  while (cs.summons.length && cs.summons[0]!.tick <= cs.tick) {
    const sm = cs.summons.shift()!;
    spawnEnemy(content, cs, sm.enemyId, sm.cell, sm.next, sm.progress, events, true, sm.spawn ?? 0);
  }

  // 2. 상태 만료
  for (const e of cs.enemies) {
    if (e.slowAmount > 0 && e.slowUntilTick <= cs.tick) e.slowAmount = 0;
    if (e.poisonUntilTick !== undefined && e.poisonUntilTick < cs.tick) e.poisonUntilTick = e.poisonNextTick = e.poisonDamage = undefined;
    if (e.burnUntilTick !== undefined && e.burnUntilTick < cs.tick) e.burnUntilTick = e.burnNextTick = e.burnDamage = undefined;
  }

  // 2-1. 보스 패턴(공성 망치 경고·발동, 반대편 균열)
  bossPatterns(content, cs, events);
  // 2-2. 균열 갑옷: 오라 보스 반경 안의 다른 적 방어 +bonus(겹쳐도 한 번). 할당 없이 숫자만
  applyAuras(content, cs);

  // 3. 타워 공격(entityId 순) → 예약 타격(예약 순). HP ≤ 0 적은 타깃·범위 피해에서 제외(R-10). 멈춘 탑은 쏘지 않음
  for (const t of cs.towers) {
    if (t.cooldownTicks > 0) t.cooldownTicks--;
    if (t.cooldownTicks > 0 || t.stunnedUntilTick > cs.tick) continue;
    const target = pickTarget(content, cs, t);
    if (!target) continue; // 목표 없으면 쿨다운 0 유지(축적 없음)
    const now = statsNow(content, cs, t);
    fireTower(content, cs, t, target, events, now);
    t.cooldownTicks = now.intervalTicks;
  }
  const due = cs.shells.some((sh) => sh.impactTick <= cs.tick) ? cs.shells.filter((sh) => sh.impactTick <= cs.tick) : NO_SHELLS;
  if (due.length) cs.shells = cs.shells.filter((sh) => sh.impactTick > cs.tick);
  for (const sh of due) {
    events.push({ type: 'shellImpact', entityId: sh.entityId, x: sh.x, y: sh.y, radius: sh.radius });
    for (const e of cs.enemies) {
      if (!alive(e)) continue;
      if (dist2(sh.x, sh.y, posX(e), posY(e)) <= sh.radius + EPS) hit(e, sh.damage, sh.damageType, sh.entityId, events, cs.tick, sh.src);
    }
  }
  // 독 지속 피해(방어 무시)
  for (const e of cs.enemies) {
    if (!alive(e) || e.poisonNextTick === undefined || e.poisonNextTick > cs.tick || e.poisonUntilTick === undefined || e.poisonNextTick > e.poisonUntilTick) continue;
    hit(e, e.poisonDamage!, 'poison', e.poisonSource!, events, cs.tick);
    e.poisonNextTick += e.poisonTickTicks!;
  }
  // 화상 지속 피해(방어 무시, 방패 판정 없음)
  for (const e of cs.enemies) {
    if (!alive(e) || e.burnNextTick === undefined || e.burnNextTick > cs.tick || e.burnUntilTick === undefined || e.burnNextTick > e.burnUntilTick) continue;
    hit(e, e.burnDamage!, 'burn', e.burnSource!, events, cs.tick);
    e.burnNextTick += e.burnTickTicks!;
  }
  // 덫: 적 위치가 덫 칸 안이면, 같은 적에게 cooldown마다 1회
  for (const tr of cs.traps) {
    for (const e of cs.enemies) {
      if (!alive(e) || Math.abs(posX(e) - tr.cell[0]) > 0.5 + EPS || Math.abs(posY(e) - tr.cell[1]) > 0.5 + EPS) continue;
      const ready = (e.trapReady ??= {})[tr.entityId] ?? 0;
      if (ready > cs.tick) continue;
      e.trapReady[tr.entityId] = cs.tick + tr.cooldownTicks;
      const ev = hit(e, tr.damage, tr.damageType, tr.entityId, events, cs.tick);
      events.push({ type: 'trapTriggered', entityId: tr.entityId, spawnId: e.spawnId, amount: ev.amount });
    }
  }

  // 3-1. 보스 소환(피해 반영 뒤 HP 확인)
  bossSummons(content, cs, events);

  // 4. 사망 제거
  // 제자리 압축(새 배열 할당 없음, 순서 유지)
  let keep = 0;
  for (const e of cs.enemies) {
    if (alive(e)) cs.enemies[keep++] = e;
    else {
      cs.killed++;
      events.push({ type: 'enemyKilled', spawnId: e.spawnId, enemyId: e.enemyId });
      // E06 분열: 죽은 자리(cell·next·progress)에서 나뉨. 적 배열이 spawnId 순이라 같은 틱 여러 마리도 결정적
      const split = content.enemies.get(e.enemyId)!.onDeathSpawn;
      if (split) {
        for (let k = 0; k < split.count; k++) queueSpawn(cs, { tick: cs.tick + 1 + k * split.intervalTicks, enemyId: split.enemyId, cell: [e.cell[0], e.cell[1]], next: [e.next[0], e.next[1]], progress: e.progress, spawn: e.spawnIndex ?? 0 });
        events.push({ type: 'enemySplit', spawnId: e.spawnId, enemyId: split.enemyId, count: split.count });
      }
    }
  }
  cs.enemies.length = keep;

  // 5. 이동·기지 도달
  const dt = 1 / cs.hz;
  let leakDamage = 0;
  keep = 0;
  for (const e of cs.enemies) {
    const slow = e.slowUntilTick > cs.tick ? e.slowAmount : 0;
    // 균열 도약 준비 중에는 이동만 멈춤
    let move = e.boss?.leap ? 0 : e.speed * (1 - slow) * dt;
    let reached = false;
    while (move > EPS) {
      const remain = 1 - e.progress;
      if (move + EPS < remain) { e.progress += move; break; }
      move -= remain;
      e.cell = e.next;
      e.progress = 0;
      if (e.cell[0] === b.core[0] && e.cell[1] === b.core[1]) { reached = true; break; }
      e.next = nextStep(b, cs.dist, e.cell) ?? e.cell;
    }
    if (reached) {
      leakDamage += e.leak;
      cs.leaked++;
      events.push({ type: 'enemyLeaked', spawnId: e.spawnId, enemyId: e.enemyId, leak: e.leak, tick: cs.tick });
    } else cs.enemies[keep++] = e;
  }
  cs.enemies.length = keep;

  // 6. 누출 피해 일괄
  if (leakDamage > 0) {
    s.coreHp -= leakDamage;
    events.push({ type: 'coreDamaged', amount: leakDamage, coreHp: s.coreHp });
  }

  // 7. 패배 우선 → 8. 성공
  if (s.coreHp <= 0) cs.outcome = 'defeat';
  else if (cs.scheduleIdx >= cs.schedule.length && cs.summons.length === 0 && cs.enemies.length === 0) cs.outcome = 'won';
  if (cs.outcome) cs.shells = []; // R-11: 착탄 대기 포탄 폐기
}
