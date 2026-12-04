// 고정 틱 전투 시뮬레이션(기획서 10장). core 타입·경로만 참조한다.
// 틱 순서: 예정 스폰 → 상태 만료 → 타워 공격(entityId 순) → 예약 타격(예약 순) → 사망 제거 → 이동/기지 도달 → 누출 일괄 → 패배 우선 → 성공.
// 시간 값은 모두 정수 틱(R-08). 화염 판정 R-01, 같은 틱 순서 R-10, 종료 시 포탄 폐기 R-11.
import type { Cell, DomainEvent } from '../core/api';
import type { Content, DamageType, TowerStats } from '../content/types';
import type { DomainState } from '../core/state';
import { distAt, nextStep } from '../core/grid';
import { currentDistance } from '../core/placement';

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
}

export interface TowerRt { entityId: string; cardId: string; cell: Cell; stats: TowerStats; cooldownTicks: number }

/**
 * 타워 수치 수정자(P1 발전기·증폭기·강화·과부하가 붙을 자리). P0에서는 항상 빈 목록.
 * 수치는 반드시 effectiveTowerStats 한 곳에서 "정의값 × 수정자"로 계산한다.
 */
export interface TowerModifier { damageMul?: number; rangeAdd?: number }

export function effectiveTowerStats(base: TowerStats, mods: readonly TowerModifier[] = []): TowerStats {
  let damage = base.damage;
  let range = base.range;
  for (const m of mods) {
    if (m.damageMul !== undefined) damage *= m.damageMul;
    if (m.rangeAdd !== undefined) range += m.rangeAdd;
  }
  return { ...base, damage, range };
}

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

const entitySeq = (id: string): number => Number(/(\d+)$/.exec(id)?.[1] ?? 0);

// 핫패스용(배열 할당 없음)
const posX = (e: EnemyRt) => e.cell[0] + (e.next[0] - e.cell[0]) * e.progress;
const posY = (e: EnemyRt) => e.cell[1] + (e.next[1] - e.cell[1]) * e.progress;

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
  const out: { tick: number; enemyId: string }[] = [];
  let t = content.balance.combat.firstSpawnDelayTicks;
  w.groups.forEach((g, gi) => {
    if (gi > 0) t += w.groupGapTicks;
    for (let k = 0; k < g.count; k++) {
      if (k > 0) t += g.intervalTicks;
      out.push({ tick: t, enemyId: g.enemyId });
    }
  });
  return out;
}

export function createCombat(content: Content, s: DomainState): CombatState {
  const towers: TowerRt[] = [];
  for (const st of s.structures) {
    const def = content.cards.get(st.cardId);
    if (def?.kind !== 'tower' || !def.tower) continue;
    towers.push({ entityId: st.entityId, cardId: st.cardId, cell: st.cells[0]!, stats: effectiveTowerStats(def.tower), cooldownTicks: 0 });
  }
  towers.sort((a, b) => entitySeq(a.entityId) - entitySeq(b.entityId));
  return {
    tick: 0, hz: content.balance.combat.tickHz, schedule: buildSchedule(content, s.wave), scheduleIdx: 0, nextSpawnId: 1,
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
    if (dist2(t.cell[0], t.cell[1], posX(e), posY(e)) > t.stats.range + EPS) continue;
    const rem = remainingPath(content, cs, e);
    if (rem < bestRem - EPS || (Math.abs(rem - bestRem) <= EPS && best && e.spawnId < best.spawnId)) {
      best = e;
      bestRem = rem;
    }
  }
  return best;
}

/** 피해 적용. 이벤트 amount = 유효 피해(과잉 피해 제외, R-10). */
function hit(e: EnemyRt, raw: number, type: DamageType, by: string, events: DomainEvent[], tick: number): DomainEvent {
  const before = e.hp;
  const slowed = e.slowAmount > 0 && e.slowUntilTick > tick;
  applyDamage(e, raw, type);
  const dealt = before - e.hp;
  const amount = Math.min(dealt, before);
  const ev: DomainEvent = { type: 'enemyHit', spawnId: e.spawnId, entityId: by, amount, overkill: dealt - amount, damageType: type, hp: e.hp };
  if (slowed) ev.slowed = true;
  events.push(ev);
  return ev;
}

function fireTower(content: Content, cs: CombatState, t: TowerRt, target: EnemyRt, events: DomainEvent[]) {
  const st = t.stats;
  const [tx, ty] = enemyPos(target);
  events.push({ type: 'towerFired', entityId: t.entityId, cardId: t.cardId, targetSpawnId: target.spawnId, x: tx, y: ty });
  if (st.aoeRadius !== undefined) {
    // 박격: 발사 시 지점 고정, impactDelay 뒤 판정
    cs.shells.push({ entityId: t.entityId, x: tx, y: ty, impactTick: cs.tick + Math.max(1, st.impactDelayTicks ?? 0), damage: st.damage, radius: st.aoeRadius, damageType: st.damageType });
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
      hit(e, st.damage, st.damageType, t.entityId, events, cs.tick);
    }
    return;
  }
  const hitEv = hit(target, st.damage, st.damageType, t.entityId, events, cs.tick);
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

  // 3. 타워 공격(entityId 순) → 예약 타격(예약 순). HP ≤ 0 적은 타깃·범위 피해에서 제외(R-10)
  for (const t of cs.towers) {
    if (t.cooldownTicks > 0) t.cooldownTicks--;
    if (t.cooldownTicks > 0) continue;
    const target = pickTarget(content, cs, t);
    if (!target) continue; // 목표 없으면 쿨다운 0 유지(축적 없음)
    fireTower(content, cs, t, target, events);
    t.cooldownTicks = t.stats.intervalTicks;
  }
  const due = cs.shells.some((sh) => sh.impactTick <= cs.tick) ? cs.shells.filter((sh) => sh.impactTick <= cs.tick) : NO_SHELLS;
  if (due.length) cs.shells = cs.shells.filter((sh) => sh.impactTick > cs.tick);
  for (const sh of due) {
    events.push({ type: 'shellImpact', entityId: sh.entityId, x: sh.x, y: sh.y, radius: sh.radius });
    for (const e of cs.enemies) {
      if (!alive(e)) continue;
      if (dist2(sh.x, sh.y, posX(e), posY(e)) <= sh.radius + EPS) hit(e, sh.damage, sh.damageType, sh.entityId, events, cs.tick);
    }
  }

  // 4. 사망 제거
  // 제자리 압축(새 배열 할당 없음, 순서 유지)
  let keep = 0;
  for (const e of cs.enemies) {
    if (alive(e)) cs.enemies[keep++] = e;
    else { cs.killed++; events.push({ type: 'enemyKilled', spawnId: e.spawnId, enemyId: e.enemyId }); }
  }
  cs.enemies.length = keep;

  // 5. 이동·기지 도달
  const dt = 1 / cs.hz;
  let leakDamage = 0;
  keep = 0;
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
  else if (cs.scheduleIdx >= cs.schedule.length && cs.enemies.length === 0) cs.outcome = 'won';
  if (cs.outcome) cs.shells = []; // R-11: 착탄 대기 포탄 폐기
}
