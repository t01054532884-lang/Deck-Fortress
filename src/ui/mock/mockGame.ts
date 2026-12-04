// 개발 2팀 임시 코어(mock). 1팀 src/core·src/sim 구현이 오면 교체한다.
// api.ts의 Game 계약만 따른다. 규칙은 기획서 5·6·8·9·10장을 단순화해 따른다.
import type {
  Cell, Command, CommandResult, DomainEvent, Game, GameFactory, GameView,
  PlacementPreview, Rotation, SaveData,
} from '../../core/api';
import cardsJson from '../../../docs/gdd/data/cards.json';
import enemiesJson from '../../../docs/gdd/data/enemies.json';
import wavesJson from '../../../docs/gdd/data/waves.json';
import balance from '../../../docs/gdd/data/balance-config.json';
import starter from '../../../docs/gdd/data/starter-deck.json';

interface CardDef {
  id: string; name: string; type: string; cost: number; footprint: number[][];
  damage?: number; interval?: number; range?: number; damageType?: string;
  coneDegrees?: number; aoeRadius?: number; slow?: number; slowSeconds?: number; tags: string[];
}
interface EnemyDef { id: string; name: string; hp: number; speed: number; armor: number; leak: number; slowMultiplier: number }
interface WaveDef { wave: number; groups: [string, number, number][]; supplyIncome: number; groupGapSeconds: number }

const CARDS = new Map((cardsJson as CardDef[]).map((c) => [c.id, c]));
const ENEMIES = new Map((enemiesJson as EnemyDef[]).map((e) => [e.id, e]));
const WAVES = wavesJson as unknown as WaveDef[];
const B = balance;
const W = B.board.width;
const H = B.board.height;
const SPAWN = B.board.spawn as unknown as Cell;
const CORE = B.board.core as unknown as Cell;
const NEIGH = B.board.neighborOrder as [number, number][];
const TICK = 1 / B.combat.tickHz;

export function cardDef(cardId: string): CardDef {
  const c = CARDS.get(cardId);
  if (!c) throw new Error(`unknown card ${cardId}`);
  return c;
}
export function enemyDef(id: string): EnemyDef {
  const e = ENEMIES.get(id);
  if (!e) throw new Error(`unknown enemy ${id}`);
  return e;
}

interface Structure { entityId: string; cardId: string; cells: Cell[]; level: number; cd: number; aim?: [number, number] }
interface Enemy { spawnId: number; enemyId: string; prog: number; hp: number; maxHp: number; slowUntil: number; slowAmt: number }
interface Shell { x: number; y: number; at: number; dmg: number; r: number }
interface State {
  seed: number; rng: number; wave: number; phase: GameView['phase']; coreHp: number; supply: number;
  cards: Record<string, string>; draw: string[]; hand: string[]; discard: string[]; pending: string[];
  structures: Structure[]; nextEntity: number; redrawUsed: boolean;
  enemies: Enemy[]; queue: { t: number; enemyId: string }[]; simTime: number; nextSpawnId: number;
  shells: Shell[]; combatPath: Cell[]; acc: number;
}

function mulberry(s: State): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(s: State, a: T[]): void {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(mulberry(s) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
}
const key = (c: Cell) => c[0] + c[1] * W;
const eq = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

export function rotateFootprint(fp: number[][], rot: Rotation): Cell[] {
  let pts = fp.map(([x, y]) => [x!, y!] as [number, number]);
  for (let r = 0; r < rot; r += 90) pts = pts.map(([x, y]) => [-y, x]);
  const mx = Math.min(...pts.map((p) => p[0]));
  const my = Math.min(...pts.map((p) => p[1]));
  return pts.map(([x, y]) => [x - mx, y - my] as Cell);
}

/** 기지에서 역방향 BFS 거리장 → 입구에서 +x,−y,+y,−x 순으로 최단 경로. 없으면 null. */
function computePath(blocked: Set<number>): Cell[] | null {
  const dist = new Int32Array(W * H).fill(-1);
  dist[key(CORE)] = 0;
  const q: Cell[] = [CORE];
  for (let i = 0; i < q.length; i++) {
    const c = q[i]!;
    for (const [dx, dy] of NEIGH) {
      const n: Cell = [c[0] + dx, c[1] + dy];
      if (n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H) continue;
      if (blocked.has(key(n)) || dist[key(n)] !== -1) continue;
      dist[key(n)] = dist[key(c)]! + 1;
      q.push(n);
    }
  }
  if (dist[key(SPAWN)] === -1) return null;
  const path: Cell[] = [SPAWN];
  let cur = SPAWN;
  while (!eq(cur, CORE)) {
    let best: Cell | null = null;
    for (const [dx, dy] of NEIGH) {
      const n: Cell = [cur[0] + dx, cur[1] + dy];
      if (n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H) continue;
      const d = dist[key(n)]!;
      if (d === -1 || blocked.has(key(n))) continue;
      if (d < dist[key(cur)]! && (!best || d < dist[key(best)]!)) best = n;
    }
    if (!best) return null;
    path.push(best);
    cur = best;
  }
  return path;
}

class MockGame implements Game {
  private s: State;
  private undoStack: string[] = [];
  private seen = new Set<string>();
  private paused = false;

  constructor(s: State, undo: string[] = []) {
    this.s = s;
    this.undoStack = undo;
  }

  static fresh(seed: number): MockGame {
    const s: State = {
      seed, rng: seed | 0, wave: 1, phase: 'prep', coreHp: B.core.startHp, supply: WAVES[0]!.supplyIncome,
      cards: {}, draw: [], hand: [], discard: [], pending: [], structures: [], nextEntity: 1, redrawUsed: false,
      enemies: [], queue: [], simTime: 0, nextSpawnId: 1, shells: [], combatPath: [], acc: 0,
    };
    let n = 1;
    for (const { cardId, count } of starter.cards) {
      for (let i = 0; i < count; i++) {
        const id = `card-${String(n++).padStart(3, '0')}`;
        s.cards[id] = cardId;
        s.draw.push(id);
      }
    }
    const g = new MockGame(s);
    shuffle(s, s.draw);
    // 첫 손패: 공격 타워 1장 보장 후 4장
    const towerIdx = s.draw.findIndex((id) => cardDef(s.cards[id]!).type === '타워');
    if (towerIdx >= 0) s.hand.push(...s.draw.splice(towerIdx, 1));
    g.drawCards(B.deck.handSize - s.hand.length);
    return g;
  }

  private drawCards(n: number): number {
    const s = this.s;
    let drawn = 0;
    for (let i = 0; i < n && s.hand.length < B.deck.handLimit; i++) {
      if (s.draw.length === 0) {
        if (s.discard.length === 0) break;
        s.draw = s.discard.splice(0);
        shuffle(s, s.draw);
      }
      s.hand.push(s.draw.shift()!);
      drawn++;
    }
    return drawn;
  }

  private blockedSet(): Set<number> {
    const b = new Set<number>();
    for (const st of this.s.structures) for (const c of st.cells) b.add(key(c));
    return b;
  }

  view(): GameView {
    const s = this.s;
    const path = s.phase === 'prep' ? computePath(this.blockedSet()) ?? [] : s.combatPath;
    const wd = WAVES[s.wave - 1];
    const next = new Map<string, number>();
    if (s.phase === 'prep' && wd) for (const [e, c] of wd.groups) next.set(e, (next.get(e) ?? 0) + c);
    else for (const q of s.queue) next.set(q.enemyId, (next.get(q.enemyId) ?? 0) + 1);
    return {
      wave: s.wave, totalWaves: WAVES.length, phase: this.paused && s.phase === 'combat' ? 'paused' : s.phase,
      coreHp: s.coreHp, coreMaxHp: B.core.maxHp, supply: s.supply,
      board: { width: W, height: H, spawn: SPAWN, core: CORE },
      structures: s.structures.map((st) => ({ entityId: st.entityId, cardId: st.cardId, cells: st.cells, level: st.level })),
      enemies: s.enemies.map((e) => {
        const [x, y] = this.enemyPos(e);
        return { spawnId: e.spawnId, enemyId: e.enemyId, x, y, hp: e.hp, maxHp: e.maxHp, slowed: e.slowUntil > s.simTime };
      }),
      path,
      hand: s.hand.map((id) => {
        const r = this.playableReason(id);
        return { instanceId: id, cardId: s.cards[id]!, playable: !r, ...(r ? { reason: r } : {}) };
      }),
      pileCounts: { draw: s.draw.length, discard: s.discard.length, pending: s.pending.length },
      nextWave: [...next].map(([enemyId, count]) => ({ enemyId, count })),
      canUndo: s.phase === 'prep' && this.undoStack.length > 0,
    };
  }

  private playableReason(id: string): string | undefined {
    const s = this.s;
    if (s.phase !== 'prep') return '준비 단계 전용';
    const d = cardDef(s.cards[id]!);
    if (s.supply < d.cost) return `보급 부족(${d.cost})`;
    if (d.id === 'C07' && s.coreHp >= B.core.maxHp) return '기지 체력 가득';
    if (d.id === 'C08') {
      if (s.redrawUsed) return '이번 웨이브 사용함';
      if (s.hand.length < 2) return '다른 카드 없음';
      if (s.draw.length + s.discard.length === 0) return '뽑을 카드 없음';
    }
    if (d.type === '타워' && s.structures.filter((x) => cardDef(x.cardId).type === '타워').length >= B.construction.attackTowerCap)
      return '타워 상한';
    return undefined;
  }

  preview(cardInstanceId: string, cell: Cell, rotation: Rotation = 0): PlacementPreview {
    const s = this.s;
    const cardId = s.cards[cardInstanceId];
    if (!cardId || !s.hand.includes(cardInstanceId)) return { valid: false, reason: '손패에 없음', cells: [], path: [] };
    const d = cardDef(cardId);
    const cells = rotateFootprint(d.footprint, d.tags.includes('rotate') ? rotation : 0).map(
      ([x, y]) => [x + cell[0], y + cell[1]] as Cell,
    );
    const cur = computePath(this.blockedSet()) ?? [];
    const base = { cells, path: cur, ...(d.range ? { range: d.range } : {}) };
    const r = this.playableReason(cardInstanceId);
    if (r) return { valid: false, reason: r, ...base };
    if (cells.length === 0) return { valid: false, reason: '설치형 카드 아님', ...base };
    const blocked = this.blockedSet();
    for (const c of cells) {
      if (c[0] < 0 || c[1] < 0 || c[0] >= W || c[1] >= H) return { valid: false, reason: '전장 밖', ...base };
      if (eq(c, SPAWN) || eq(c, CORE)) return { valid: false, reason: '입구·기지 칸', ...base };
      if (blocked.has(key(c))) return { valid: false, reason: '이미 점유됨', ...base };
    }
    for (const c of cells) blocked.add(key(c));
    const path = computePath(blocked);
    if (!path) return { valid: false, reason: '경로 차단', ...base };
    return { valid: true, cells, path, ...(d.range ? { range: d.range } : {}) };
  }

  execute(cmd: Command): CommandResult {
    if (this.seen.has(cmd.commandId)) return { ok: false, reason: '중복 명령' };
    const s = this.s;
    const before = JSON.stringify(s);
    const res = this.apply(cmd);
    if (res.ok) {
      this.seen.add(cmd.commandId);
      if (cmd.kind === 'playCard' || cmd.kind === 'demolish' || cmd.kind === 'mulligan') this.undoStack.push(before);
    } else {
      this.s = JSON.parse(before) as State;
    }
    return res;
  }

  private apply(cmd: Command): CommandResult {
    const s = this.s;
    if (cmd.kind === 'undo') {
      const prev = this.undoStack.pop();
      if (!prev || s.phase !== 'prep') return { ok: false, reason: '되돌릴 행동 없음' };
      this.s = JSON.parse(prev) as State;
      return { ok: true, events: [{ type: 'undone' }] };
    }
    if (cmd.kind === 'startCombat') {
      if (s.phase !== 'prep') return { ok: false, reason: '준비 단계 아님' };
      const path = computePath(this.blockedSet());
      if (!path) return { ok: false, reason: '경로 없음' };
      s.pending.push(...s.hand.splice(0));
      this.undoStack = [];
      s.combatPath = path;
      s.queue = [];
      const wd = WAVES[s.wave - 1]!;
      let t = B.combat.firstSpawnDelay;
      wd.groups.forEach(([e, count, gap], gi) => {
        if (gi > 0) t += wd.groupGapSeconds;
        for (let i = 0; i < count; i++) { s.queue.push({ t, enemyId: e }); t += gap; }
      });
      s.simTime = 0;
      s.acc = 0;
      s.phase = 'combat';
      for (const st of s.structures) { st.cd = 0; delete st.aim; }
      return { ok: true, events: [{ type: 'combatStarted', wave: s.wave }] };
    }
    if (cmd.kind === 'demolish') return { ok: false, reason: 'P0 mock: 실행 취소를 사용하세요' };
    if (cmd.kind === 'mulligan') return { ok: false, reason: 'mock 미구현' };
    // playCard
    const id = cmd.cardInstanceId;
    const cardId = s.cards[id];
    if (!cardId || !s.hand.includes(id)) return { ok: false, reason: '손패에 없음' };
    const d = cardDef(cardId);
    const r = this.playableReason(id);
    if (r) return { ok: false, reason: r };
    const events: DomainEvent[] = [];
    if (d.footprint.length > 0) {
      if (!cmd.cell) return { ok: false, reason: '칸 선택 필요' };
      const p = this.preview(id, cmd.cell, cmd.rotation ?? 0);
      if (!p.valid) return { ok: false, reason: p.reason ?? '설치 불가' };
      const entityId = `ent-${s.nextEntity++}`;
      s.structures.push({ entityId, cardId, cells: p.cells, level: 1, cd: 0 });
      events.push({ type: 'structurePlaced', entityId, cardId, cells: p.cells });
    } else if (d.id === 'C07') {
      s.coreHp = Math.min(B.core.maxHp, s.coreHp + 4);
      events.push({ type: 'coreRepaired', hp: s.coreHp });
    } else if (d.id === 'C08') {
      const t = cmd.targetCardInstanceId;
      if (!t || t === id || !s.hand.includes(t)) return { ok: false, reason: '보낼 카드 선택 필요' };
      s.hand = s.hand.filter((x) => x !== t);
      s.pending.push(t);
      s.redrawUsed = true;
      s.hand = s.hand.filter((x) => x !== id);
      s.pending.push(id);
      s.supply -= d.cost;
      const n = this.drawCards(2);
      events.push({ type: 'redrawn', drawn: n });
      events.push({ type: 'cardPlayed', cardId, cardInstanceId: id });
      return { ok: true, events };
    } else return { ok: false, reason: '이 카드는 P0에서 사용 불가' };
    s.hand = s.hand.filter((x) => x !== id);
    s.pending.push(id);
    s.supply -= d.cost;
    events.push({ type: 'cardPlayed', cardId, cardInstanceId: id });
    return { ok: true, events };
  }

  setPaused(p: boolean): void { this.paused = p; }

  advance(realSeconds: number, speed: 1 | 2): DomainEvent[] {
    const s = this.s;
    if (s.phase !== 'combat' || this.paused) return [];
    const ev: DomainEvent[] = [];
    s.acc += Math.min(realSeconds, 0.25) * speed;
    while (s.acc >= TICK && s.phase === 'combat') {
      s.acc -= TICK;
      this.tick(ev);
    }
    return ev;
  }

  private enemyPos(e: Enemy): [number, number] {
    const p = this.s.combatPath;
    const i = Math.min(Math.floor(e.prog), p.length - 1);
    const a = p[i] ?? SPAWN;
    const b = p[Math.min(i + 1, p.length - 1)] ?? a;
    const f = e.prog - i;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  private tick(ev: DomainEvent[]): void {
    const s = this.s;
    s.simTime += TICK;
    // 1 스폰
    while (s.queue.length && s.queue[0]!.t <= s.simTime) {
      const q = s.queue.shift()!;
      const d = enemyDef(q.enemyId);
      s.enemies.push({ spawnId: s.nextSpawnId++, enemyId: q.enemyId, prog: 0, hp: d.hp, maxHp: d.hp, slowUntil: 0, slowAmt: 0 });
    }
    // 2 상태 만료
    for (const e of s.enemies) if (e.slowUntil <= s.simTime) e.slowAmt = 0;
    // 3 타워 공격 / 예약 타격
    const remain = (e: Enemy) => s.combatPath.length - 1 - e.prog;
    const hit = (e: Enemy, raw: number, type?: string) => {
      const dmg = type === 'physical' ? Math.max(1, raw - enemyDef(e.enemyId).armor) : raw;
      e.hp -= dmg;
    };
    for (const st of s.structures) {
      const d = cardDef(st.cardId);
      if (d.type !== '타워' || !d.range || !d.interval || !d.damage) continue;
      st.cd = Math.max(0, st.cd - TICK);
      if (st.cd > 0) continue;
      const [tx, ty] = st.cells[0]!;
      const inRange = s.enemies
        .filter((e) => e.hp > 0)
        .map((e) => ({ e, p: this.enemyPos(e) }))
        .filter(({ p }) => Math.hypot(p[0] - tx, p[1] - ty) <= d.range!)
        .sort((a, b) => remain(a.e) - remain(b.e) || a.e.spawnId - b.e.spawnId);
      const target = inRange[0];
      if (!target) continue;
      st.cd = d.interval;
      st.aim = target.p;
      ev.push({ type: 'towerFired', entityId: st.entityId, cardId: d.id, from: [tx, ty], to: target.p });
      if (d.aoeRadius) {
        s.shells.push({ x: target.p[0], y: target.p[1], at: s.simTime + 0.4, dmg: d.damage, r: d.aoeRadius });
      } else if (d.coneDegrees) {
        const ang = Math.atan2(target.p[1] - ty, target.p[0] - tx);
        for (const { e, p } of inRange) {
          const dx = p[0] - tx, dy = p[1] - ty;
          if (Math.hypot(dx, dy) < 1e-6) { hit(e, d.damage, d.damageType); continue; }
          let da = Math.abs(Math.atan2(dy, dx) - ang);
          if (da > Math.PI) da = 2 * Math.PI - da;
          if (da <= (d.coneDegrees * Math.PI) / 360) hit(e, d.damage, d.damageType);
        }
      } else {
        hit(target.e, d.damage, d.damageType);
        if (d.slow) {
          const amt = d.slow * enemyDef(target.e.enemyId).slowMultiplier;
          if (amt >= target.e.slowAmt) { target.e.slowAmt = amt; target.e.slowUntil = s.simTime + (d.slowSeconds ?? 2); }
        }
      }
    }
    s.shells = s.shells.filter((sh) => {
      if (sh.at > s.simTime) return true;
      for (const e of s.enemies) {
        const p = this.enemyPos(e);
        if (Math.hypot(p[0] - sh.x, p[1] - sh.y) <= sh.r) hit(e, sh.dmg, 'physical');
      }
      ev.push({ type: 'shellImpact', x: sh.x, y: sh.y, r: sh.r });
      return false;
    });
    // 4 사망
    for (const e of s.enemies) if (e.hp <= 0) ev.push({ type: 'enemyDied', spawnId: e.spawnId, at: this.enemyPos(e) });
    s.enemies = s.enemies.filter((e) => e.hp > 0);
    // 5 이동 / 6 누출
    const end = s.combatPath.length - 1;
    let leak = 0;
    s.enemies = s.enemies.filter((e) => {
      const d = enemyDef(e.enemyId);
      e.prog += d.speed * (1 - e.slowAmt) * TICK;
      if (e.prog >= end) { leak += d.leak; ev.push({ type: 'enemyLeaked', spawnId: e.spawnId, leak: d.leak }); return false; }
      return true;
    });
    if (leak) s.coreHp -= leak;
    // 7 패배 우선
    if (s.coreHp <= 0) {
      s.coreHp = 0;
      s.phase = 'defeat';
      ev.push({ type: 'defeat', wave: s.wave });
      return;
    }
    // 8 성공
    if (s.queue.length === 0 && s.enemies.length === 0) {
      ev.push({ type: 'waveWon', wave: s.wave });
      s.discard.push(...s.pending.splice(0));
      s.shells = [];
      if (s.wave >= WAVES.length) { s.phase = 'encounterWon'; ev.push({ type: 'encounterWon' }); return; }
      s.wave++;
      const income = WAVES[s.wave - 1]!.supplyIncome;
      s.supply = Math.min(B.economy.totalCap, Math.min(B.economy.carryMax, s.supply) + income);
      s.redrawUsed = false;
      s.phase = 'prep';
      this.drawCards(B.deck.handSize);
    }
  }

  snapshot(): SaveData {
    const s = this.s;
    // 전투 중 강제 종료 시 웨이브 시작 스냅샷에서 재시작해야 하므로, 전투 중 호출은 UI가 하지 않는다(시작 직후만).
    return {
      schemaVersion: 1, contentVersion: B.contentVersion,
      checkpointType: s.phase === 'prep' ? 'PrepCheckpoint' : 'CombatStartCheckpoint',
      mock: true, state: JSON.parse(JSON.stringify(s)) as State, undo: [...this.undoStack],
    };
  }

  static restore(save: SaveData): MockGame {
    if (save.schemaVersion !== 1 || !save.mock) throw new Error('지원하지 않는 저장 형식');
    const st = save.state as State;
    if (!st || typeof st.wave !== 'number' || !Array.isArray(st.hand)) throw new Error('저장 데이터 손상');
    return new MockGame(JSON.parse(JSON.stringify(st)) as State, Array.isArray(save.undo) ? (save.undo as string[]) : []);
  }
}

export const mockFactory: GameFactory = {
  newGame: (seed) => MockGame.fresh(seed),
  restore: (save) => MockGame.restore(save),
};
