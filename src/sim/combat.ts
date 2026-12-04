// 고정 틱 전투 시뮬레이션(기획서 10장). core 타입·경로만 참조한다.
// 틱 순서: 예정 스폰 → 상태 만료 → 예약 타격·타워 공격 → 사망 제거 → 이동/기지 도달 → 누출 일괄 → 패배 우선 → 성공.
import type { Cell, DomainEvent } from '../core/api';
import type { Content, DamageType, TowerStats } from '../content/types';
import type { DomainState } from '../core/state';
import { distAt, nextStep } from '../core/grid';
import { currentDistance } from '../core/placement';

const EPS = 1e-9;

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
}

export interface TowerRt { entityId: string; cardId: string; cell: Cell; stats: TowerStats; cooldownTicks: number; intervalTicks: number }

export interface Shell { entityId: string; x: number; y: number; impactTick: number; damage: number; radius: number; damageType: DamageType }

export type CombatOutcome = 'won' | 'defeat';

export interface CombatState {
  tick: number;
  hz: number;
  schedule: { tick: number; enemyId: string }[];
  scheduleIdx: number;
  nextSpawnId: number;
  enemies: EnemyRt[];
  towers: TowerRt[];
  shells: Shell[];
  dist: Int16Array;
  killed: number;
  leaked: number;
  outcome: CombatOutcome | null;
}

export const enemyPos = (e: EnemyRt): [number, number] => [
  e.cell[0] + (e.next[0] - e.cell[0]) * e.progress,
  e.cell[1] + (e.next[1] - e.cell[1]) * e.progress,
];

const remainingPath = (c: Content, cs: CombatState, e: EnemyRt): number => distAt(c.board, cs.dist, e.cell) - e.progress;

export function applyDamage(e: { hp: number; armor: number }, raw: number, type: DamageType): number {
  const amount = type === 'physical' ? Math.max(1, raw - e.armor) : raw;
  e.hp -= amount;
  return amount;
}

/** 웨이브 스폰 예정표: 첫 스폰 firstSpawnDelay, 그룹 안 interval, 그룹 사이 groupGap(앞 그룹 마지막 스폰 기준). */
export function buildSchedule(content: Content, wave: number): { tick: number; enemyId: string }[] {
  const w = content.waves[wave - 1];
  if (!w) throw new Error(`웨이브 ${wave} 데이터 없음`);
  const hz = content.balance.combat.tickHz;
  const out: { tick: number; enemyId: string }[] = [];
  let t = content.balance.combat.firstSpawnDelay;
  w.groups.forEach((g, gi) => {
    if (gi > 0) t += w.groupGapSeconds;
    for (let k = 0; k < g.count; k++) {
      if (k > 0) t += g.interval;
      out.push({ tick: Math.round(t * hz), enemyId: g.enemyId });
    }
  });
  return out;
}

export function createCombat(content: Content, s: DomainState): CombatState {
  const hz = content.balance.combat.tickHz;
  const towers: TowerRt[] = [];
  for (const st of s.structures) {
    const def = content.cards.get(st.cardId);
    if (def?.kind !== 'tower' || !def.tower) continue;
    towers.push({ entityId: st.entityId, cardId: st.cardId, cell: st.cells[0]!, stats: def.tower, cooldownTicks: 0, intervalTicks: Math.max(1, Math.round(def.tower.interval * hz)) });
  }
  return {
    tick: 0, hz, schedule: buildSchedule(content, s.wave), scheduleIdx: 0, nextSpawnId: 1,
    enemies: [], towers, shells: [], dist: currentDistance(content, s), killed: 0, leaked: 0, outcome: null,
  };
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const alive = (e: EnemyRt) => e.hp > 0;

function pickTarget(content: Content, cs: CombatState, t: TowerRt): EnemyRt | null {
  let best: EnemyRt | null = null;
  let bestRem = Infinity;
  for (const e of cs.enemies) {
    if (!alive(e)) continue;
    const [x, y] = enemyPos(e);
    if (dist2(t.cell[0], t.cell[1], x, y) > t.stats.range + EPS) continue;
    const rem = remainingPath(content, cs, e);
    if (rem < bestRem - EPS || (Math.abs(rem - bestRem) <= EPS && best && e.spawnId < best.spawnId)) {
      best = e;
      bestRem = rem;
    }
  }
  return best;
}

function hit(e: EnemyRt, raw: number, type: DamageType, by: string, events: DomainEvent[]) {
  const amount = applyDamage(e, raw, type);
  events.push({ type: 'enemyHit', spawnId: e.spawnId, entityId: by, amount, damageType: type, hp: e.hp });
}

function fireTower(content: Content, cs: CombatState, t: TowerRt, target: EnemyRt, events: DomainEvent[]) {
  const st = t.stats;
  const [tx, ty] = enemyPos(target);
  events.push({ type: 'towerFired', entityId: t.entityId, cardId: t.cardId, targetSpawnId: target.spawnId, x: tx, y: ty });
  if (st.aoeRadius !== undefined) {
    // 박격: 발사 시 지점 고정, impactDelay 뒤 판정
    cs.shells.push({ entityId: t.entityId, x: tx, y: ty, impactTick: cs.tick + Math.max(1, Math.round((st.impactDelay ?? 0) * cs.hz)), damage: st.damage, radius: st.aoeRadius, damageType: st.damageType });
    return;
  }
  if (st.coneDegrees !== undefined) {
    // 화염: 목표 방향 부채꼴 안 모든 적
    const half = (st.coneDegrees / 2) * (Math.PI / 180);
    const dx = tx - t.cell[0];
    const dy = ty - t.cell[1];
    const dl = Math.hypot(dx, dy);
    for (const e of cs.enemies) {
      if (!alive(e)) continue;
      const [ex, ey] = enemyPos(e);
      const ox = ex - t.cell[0];
      const oy = ey - t.cell[1];
      const d = Math.hypot(ox, oy);
      if (d > st.range + EPS) continue;
      if (d > EPS && dl > EPS) {
        const cos = (ox * dx + oy * dy) / (d * dl);
        if (Math.acos(Math.min(1, Math.max(-1, cos))) > half + EPS) continue;
      }
      hit(e, st.damage, st.damageType, t.entityId, events);
    }
    return;
  }
  hit(target, st.damage, st.damageType, t.entityId, events);
  if (st.slow !== undefined && st.slowSeconds !== undefined) {
    // 감속 비중첩: 더 강하거나 같은 감속이면 덮어쓰고 만료 갱신
    const amount = st.slow * target.slowMultiplier;
    const active = target.slowUntilTick > cs.tick ? target.slowAmount : 0;
    if (amount >= active - EPS) {
      target.slowAmount = amount;
      target.slowUntilTick = cs.tick + Math.round(st.slowSeconds * cs.hz);
    }
  }
}

/** 한 틱 진행. s.coreHp를 바꾼다. 결과가 나면 cs.outcome 설정. */
export function stepTick(content: Content, s: DomainState, cs: CombatState, events: DomainEvent[]): void {
  if (cs.outcome) return;
  cs.tick++;
  const b = content.board;

  // 1. 예정 스폰
  while (cs.scheduleIdx < cs.schedule.length && cs.schedule[cs.scheduleIdx]!.tick <= cs.tick) {
    const { enemyId } = cs.schedule[cs.scheduleIdx++]!;
    const def = content.enemies.get(enemyId)!;
    const spawn: Cell = [b.spawn[0], b.spawn[1]];
    const e: EnemyRt = {
      spawnId: cs.nextSpawnId++, enemyId, hp: def.hp, maxHp: def.hp, speed: def.speed, armor: def.armor, leak: def.leak,
      slowMultiplier: def.slowMultiplier, cell: spawn, next: nextStep(b, cs.dist, spawn) ?? spawn, progress: 0, slowAmount: 0, slowUntilTick: 0,
    };
    cs.enemies.push(e);
    events.push({ type: 'enemySpawned', spawnId: e.spawnId, enemyId });
  }

  // 2. 상태 만료
  for (const e of cs.enemies) if (e.slowAmount > 0 && e.slowUntilTick <= cs.tick) e.slowAmount = 0;

  // 3. 예약 타격 → 타워 공격(설치 순서)
  const due = cs.shells.filter((sh) => sh.impactTick <= cs.tick);
  cs.shells = cs.shells.filter((sh) => sh.impactTick > cs.tick);
  for (const sh of due) {
    events.push({ type: 'shellImpact', entityId: sh.entityId, x: sh.x, y: sh.y, radius: sh.radius });
    for (const e of cs.enemies) {
      if (!alive(e)) continue;
      const [ex, ey] = enemyPos(e);
      if (dist2(sh.x, sh.y, ex, ey) <= sh.radius + EPS) hit(e, sh.damage, sh.damageType, sh.entityId, events);
    }
  }
  for (const t of cs.towers) {
    if (t.cooldownTicks > 0) t.cooldownTicks--;
    if (t.cooldownTicks > 0) continue;
    const target = pickTarget(content, cs, t);
    if (!target) continue; // 목표 없으면 쿨다운 0 유지(축적 없음)
    fireTower(content, cs, t, target, events);
    t.cooldownTicks = t.intervalTicks;
  }

  // 4. 사망 제거
  const survivors: EnemyRt[] = [];
  for (const e of cs.enemies) {
    if (alive(e)) survivors.push(e);
    else { cs.killed++; events.push({ type: 'enemyKilled', spawnId: e.spawnId, enemyId: e.enemyId }); }
  }
  cs.enemies = survivors;

  // 5. 이동·기지 도달
  const dt = 1 / cs.hz;
  let leakDamage = 0;
  const moving: EnemyRt[] = [];
  for (const e of cs.enemies) {
    const slow = e.slowUntilTick > cs.tick ? e.slowAmount : 0;
    let move = e.speed * (1 - slow) * dt;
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
      events.push({ type: 'enemyLeaked', spawnId: e.spawnId, enemyId: e.enemyId, leak: e.leak });
    } else moving.push(e);
  }
  cs.enemies = moving;

  // 6. 누출 피해 일괄
  if (leakDamage > 0) {
    s.coreHp -= leakDamage;
    events.push({ type: 'coreDamaged', amount: leakDamage, coreHp: s.coreHp });
  }

  // 7. 패배 우선 → 8. 성공
  if (s.coreHp <= 0) cs.outcome = 'defeat';
  else if (cs.scheduleIdx >= cs.schedule.length && cs.enemies.length === 0) cs.outcome = 'won';
}
