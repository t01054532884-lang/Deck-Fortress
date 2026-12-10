// Game 구현: 명령 트랜잭션·실행 취소·전투 진행·저장/복원. UI는 api.ts 인터페이스로만 쓴다.
import type { Cell, Command, CommandResult, DomainEvent, Game, GameFactory, GameView, PlacementPreview, ResultSummary, Rotation, SaveData, StarterDeckInfo, TutorialInput } from './api';
import type { Content, DeckEntry } from '../content/types';
import { checkDeck } from '../content/deckRules';
import { cloneState, emptyStats, type DomainState } from './state';
import { accumulateStats, summarize } from './summary';
import { TutorialController } from './tutorial';
import { contentForEncounter } from './stage';
import { contentWithEnhance } from './enhance';
import { cardIdOf, initialState, prepStart } from './deck';
import { cardUsability, demolish, isPlaceable, mulligan, playCard, redrawDrawCount, type Applied } from './commands';
import { checkPlacement, currentPath, currentPaths } from './placement';
import { pathFrom } from './grid';
import { seedToState } from './prng';
import { makeSave, parseSave, type CheckpointType, type DeckFortressSave } from './save';
import { createCombat, enemyPos, isPoisoned, pulsePhaseAt, stepTick, type CombatState } from '../sim/combat';
import { buffText, computeBuffs } from './adjacency';

/** R-08: advance() 한 번에 처리하는 최대 틱. 남은 시간은 누적값으로 다음 호출에 넘긴다. */
const MAX_TICKS_PER_ADVANCE = 10;
const FRACTION_EPS = 1e-9;

export interface GameOptions {
  /** R-14: 이 웨이브를 이기면 encounterWon. 기본은 콘텐츠 웨이브 수(8). 첫 시제품 빌드는 1. */
  maxWave?: number;
  /** 밸런스 시뮬레이션 실험 전용(예: 서리탑→화살탑 대체로 같은 카드 4장). 게임 화면에서는 쓰지 않는다. */
  skipDeckRules?: boolean;
  /** 첫 플레이 안내(기획서 13장)를 켠다. 저장에 함께 들어가 재개해도 이어진다. */
  tutorial?: boolean;
  /** M2 1-E6: 강화 단계(카드 ID → 단계). 0은 무시. 상태(state.enhance)에 저장돼 복원 때 같은 수치 */
  enhance?: Readonly<Record<string, number>>;
}

export class DeckFortressGame implements Game {
  private combat: CombatState | null = null;
  private checkpoint: DeckFortressSave | null = null;
  private tickAcc = 0;
  private tut: TutorialController | null = null;

  private constructor(
    private readonly content: Content,
    private s: DomainState,
    private undoStack: DomainState[],
    private committed: Set<string>,
  ) {}

  static create(baseContent: Content, seed: number, deck: readonly DeckEntry[] = baseContent.starterDeck, opts: GameOptions = {}, deckId?: string): DeckFortressGame {
    const levels = opts.enhance ? Object.fromEntries(Object.entries(opts.enhance).filter(([, lv]) => lv > 0)) : {};
    const content = contentWithEnhance(baseContent, levels);
    const check = checkDeck(content, deck);
    if (!check.canDepart && !opts.skipDeckRules) throw new Error('출발할 수 없는 덱: ' + check.issues.map((i) => i.message).join(', '));
    const maxWave = opts.maxWave ?? content.waves.length;
    if (!Number.isInteger(maxWave) || maxWave < 1 || maxWave > content.waves.length) throw new Error(`maxWave는 1~${content.waves.length}`);
    const s = initialState(content, seed, deck, seedToState(seed), maxWave);
    if (deckId !== undefined) s.deckId = deckId;
    if (Object.keys(levels).length) s.enhance = levels;
    s.stats = emptyStats();
    prepStart(content, s);
    const g = new DeckFortressGame(content, s, [], new Set());
    if (opts.tutorial) g.tut = TutorialController.start(content, g.view());
    return g;
  }

  static restore(baseContent: Content, raw: SaveData | string): DeckFortressGame {
    // 스테이지 전투 저장이면 그 스테이지의 보드·웨이브로 복원
    let peek: unknown = raw;
    if (typeof raw === 'string') { try { peek = JSON.parse(raw); } catch { peek = null; } }
    const peekState = (peek as { state?: { encounterId?: unknown; enhance?: unknown } } | null)?.state;
    const enc = peekState?.encounterId;
    const lv = peekState?.enhance;
    // 강화 단계는 저장된 상태에서(형식 검사는 parseSave가 한다)
    const content = contentWithEnhance(contentForEncounter(baseContent, enc), lv && typeof lv === 'object' ? (lv as Record<string, number>) : undefined);
    const save = parseSave(content, raw);
    const g = new DeckFortressGame(content, cloneState(save.state), save.undoStack.map(cloneState), new Set(save.committedCommandIds));
    g.tut = TutorialController.fromState(content, save.tutorial);
    if (save.checkpointType === 'CombatStartCheckpoint') {
      // 전투 중 종료 → 같은 웨이브 시작 체크포인트에서 재시작. 자동 진행하지 않고 일시정지로 연다.
      g.s.phase = 'combat';
      g.combat = createCombat(content, g.s);
      g.checkpoint = makeSave(content, 'CombatStartCheckpoint', g.s, [], g.committed, g.tut?.state());
      g.s.phase = 'paused';
    }
    return g;
  }

  // ── 읽기 ──
  view(): GameView {
    const v = this.baseView();
    const t = this.tut?.view({ view: () => v, preview: (id, cell, rot) => this.preview(id, cell, rot) });
    if (t) v.tutorial = t;
    return v;
  }

  private baseView(): GameView {
    const c = this.content;
    const s = this.s;
    const cs = this.combat;
    const wave = c.waves[s.wave - 1];
    const multi = c.board.spawns.length > 1;
    const groupsOf = (w: NonNullable<typeof wave>) => w.groups.map((g) => (multi ? { enemyId: g.enemyId, count: g.count, spawn: g.spawn } : { enemyId: g.enemyId, count: g.count }));
    const upcoming = s.phase === 'prep' && wave ? groupsOf(wave) : [];
    // VIS-02 V2-b: 전투 중 다음 웨이브(읽기만, 상태·저장 그대로)
    const after = (s.phase === 'combat' || s.phase === 'paused') && s.wave < s.maxWave ? c.waves[s.wave] : undefined;
    return {
      wave: s.wave,
      totalWaves: s.maxWave,
      phase: s.phase,
      coreHp: s.coreHp,
      coreMaxHp: s.coreMaxHp,
      supply: s.supply,
      board: { width: c.board.width, height: c.board.height, spawn: c.board.spawn, core: c.board.core, obstacles: c.board.obstacles.map((o) => [o[0], o[1]] as Cell), ...(multi ? { spawns: c.board.spawns.map((o) => [o[0], o[1]] as Cell) } : {}) },
      structures: this.structureViews(),
      enemies: (cs?.enemies ?? []).map((e) => {
        const [x, y] = enemyPos(e);
        const ev: GameView['enemies'][number] = { spawnId: e.spawnId, enemyId: e.enemyId, x, y, hp: e.hp, maxHp: e.maxHp, slowed: e.slowAmount > 0 && e.slowUntilTick > cs!.tick };
        if (ev.slowed) ev.slow = { amount: e.slowAmount, secondsLeft: (e.slowUntilTick - cs!.tick) / cs!.hz };
        if (isPoisoned(e, cs!.tick)) ev.poisoned = true;
        if (e.boss) ev.boss = true;
        if (e.auraArmor) ev.auraArmor = e.auraArmor;
        if (e.boss?.leap) ev.leap = { to: [e.boss.leap.to[0], e.boss.leap.to[1]], secondsLeft: Math.max(0, e.boss.leap.untilTick - cs!.tick) / cs!.hz };
        if (e.frontShield !== undefined) {
          ev.frontShield = e.frontShield;
          const hx = e.next[0] - e.cell[0];
          const hy = e.next[1] - e.cell[1];
          if (hx || hy) ev.heading = [hx, hy];
        }
        return ev;
      }),
      path: cs ? pathFrom(c.board, cs.dist, c.board.spawn) : currentPath(c, s),
      ...(cs ? { combatTick: cs.tick } : {}),
      ...(multi ? { paths: cs ? c.board.spawns.map((sp) => pathFrom(c.board, cs.dist, sp)) : currentPaths(c, s) } : {}),
      hand: s.zones.hand.map((instanceId) => {
        const cardId = cardIdOf(s, instanceId)!;
        const reason = cardUsability(c, s, instanceId);
        const h: GameView['hand'][number] = reason ? { instanceId, cardId, playable: false, reason } : { instanceId, cardId, playable: true };
        const t = c.cards.get(cardId)?.tactic;
        if (t?.kind === 'redraw') h.drawCount = redrawDrawCount(c, s, t.draw);
        return h;
      }),
      pileCounts: { draw: s.zones.draw.length, discard: s.zones.discard.length, pending: s.zones.pending.length },
      nextWave: upcoming,
      ...(after ? { upcomingWave: { wave: s.wave + 1, groups: groupsOf(after) } } : {}),
      canUndo: s.phase === 'prep' && this.undoStack.length > 0,
    };
  }

  preview(cardInstanceId: string, cell: Cell, rotation: Rotation = 0): PlacementPreview {
    const c = this.content;
    const blocked = cardUsability(c, this.s, cardInstanceId);
    const def = c.cards.get(cardIdOf(this.s, cardInstanceId) ?? '');
    const path = currentPath(c, this.s);
    if (!def || !isPlaceable(def.kind)) {
      return { valid: false, reason: blocked ?? 'INVALID_TARGET', cells: [], path };
    }
    const check = checkPlacement(c, this.s, def, cell, rotation);
    const out: PlacementPreview = { valid: !blocked && check.ok, cells: check.cells, path: check.ok ? check.path : path };
    if (c.board.spawns.length > 1) {
      // 입구별 설치 후 경로(유효할 때만 계산 — 같은 거리장)
      if (check.ok) {
        const ghost = { entityId: '~preview', cardId: def.id, anchor: cell, rotation: check.rotation, cells: check.cells, level: 1, originalBuildCost: def.cost, placedWave: this.s.wave };
        out.paths = currentPaths(c, { ...this.s, structures: [...this.s.structures, ghost] });
      } else out.paths = currentPaths(c, this.s);
    }
    const reason = blocked ?? (check.ok ? undefined : check.reason);
    if (reason) out.reason = reason;
    if (!check.ok && check.blockedSpawn) out.blockedSpawn = check.blockedSpawn;
    if (def.tower) out.range = def.tower.range;
    if (def.tower?.line && check.cells[0]) {
      const dir = ({ 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] } as Record<number, [number, number]>)[check.ok ? check.rotation : rotation] ?? [1, 0];
      const [ax, ay] = check.cells[0];
      out.line = [];
      for (let k = 1; k <= def.tower.line.length; k++) {
        const x = ax + dir[0] * k;
        const y = ay + dir[1] * k;
        if (x >= 0 && y >= 0 && x < c.board.width && y < c.board.height) out.line.push([x, y]);
      }
    }
    if (check.ok && (def.adjacentEffect || def.kind === 'tower')) {
      // 놓았다고 가정한 사본에서 인접 효과가 달라지는 탑
      const ghost = { entityId: '~preview', cardId: def.id, anchor: cell, rotation: check.rotation, cells: check.cells, level: 1, originalBuildCost: def.cost, placedWave: this.s.wave };
      const before = computeBuffs(c, this.s.structures);
      const after = computeBuffs(c, [...this.s.structures, ghost]);
      const targets = [...after.keys()].filter((id) => id !== '~preview' && JSON.stringify(after.get(id)) !== JSON.stringify(before.get(id)));
      if (targets.length) out.buffTargets = targets;
    }
    return out;
  }

  private structureViews(): GameView['structures'] {
    const c = this.content;
    const buffs = computeBuffs(c, this.s.structures);
    return this.s.structures.map((st) => {
      const def = c.cards.get(st.cardId);
      const v: GameView['structures'][number] = { entityId: st.entityId, cardId: st.cardId, cells: st.cells.map((x) => [x[0], x[1]] as Cell), level: st.level };
      if (def?.rotatable || def?.directional) v.rotation = st.rotation;
      if (def?.kind === 'trap') v.passable = true;
      const b = buffs.get(st.entityId);
      if (b?.length) v.buffs = b.map(({ name, label, stat, multiplier, add }) => ({ name, stat, multiplier, ...(add !== undefined ? { add } : {}), label, text: buffText({ stat, multiplier, add }) }));
      const rt = this.combat?.towers.find((t) => t.entityId === st.entityId);
      if (rt && rt.stunnedUntilTick > this.combat!.tick) v.stunned = true;
      if (this.combat?.enemies.some((e) => e.boss?.ramTarget === st.entityId)) v.warned = true;
      // L04 주기: 전투 중에만. 다음에 처리할 틱(cs.tick + 1) 기준 — statsNow가 그 틱에 쓰는 값과 같다
      const pe = this.combat ? (rt?.pulse ?? def?.pulseEffect) : undefined;
      if (pe && this.combat) {
        const ph = pulsePhaseAt(pe, this.combat.tick + 1);
        v.pulse = { on: ph.on, secondsLeft: ph.ticksLeft / this.combat.hz };
      }
      return v;
    });
  }

  /**
   * R-05: 이번 준비에서 지은 건물을 없애려면 실행 취소를 몇 번 해야 하는지(1 = 마지막 명령).
   * 이전 웨이브 건물이거나 없는 건물이면 null. UI는 2 이상이면 "이후 행동 N−1개도 함께 취소됩니다"를 띄운다.
   */
  undoStepsToRemove(entityId: string): number | null {
    if (this.s.phase !== 'prep' || !this.s.structures.some((st) => st.entityId === entityId && st.placedWave >= this.s.wave)) return null;
    for (let i = this.undoStack.length - 1; i >= 0; i--) {
      if (!this.undoStack[i]!.structures.some((st) => st.entityId === entityId)) return this.undoStack.length - i;
    }
    return null;
  }

  // ── 안내·요약 ──
  tutorialInput(input: TutorialInput): void {
    this.tut?.input(this.tutHost(), input);
  }
  summary(): ResultSummary {
    return summarize(this.content, this.s);
  }
  private tutHost() {
    return { view: () => this.baseView(), preview: (id: string, cell: Cell, rot?: Rotation) => this.preview(id, cell, rot) };
  }

  // ── 명령 ──
  execute(cmd: Command): CommandResult {
    const r = this.executeInner(cmd);
    if (cmd && typeof cmd === 'object' && !(cmd.kind === 'startCombat' && r.ok)) this.tut?.onCommand(this.tutHost(), cmd, r);
    return r;
  }

  private executeInner(cmd: Command): CommandResult {
    if (!cmd || typeof cmd !== 'object' || typeof cmd.commandId !== 'string' || cmd.commandId === '') return { ok: false, reason: 'INVALID_COMMAND' };
    // R-12 순서: NOT_PREP > DUPLICATE_COMMAND
    if (this.s.phase !== 'prep') return { ok: false, reason: 'NOT_PREP' };
    if (this.committed.has(cmd.commandId)) return { ok: false, reason: 'DUPLICATE_COMMAND' };

    if (cmd.kind === 'undo') {
      const prev = this.undoStack.pop();
      if (!prev) return { ok: false, reason: 'NOTHING_TO_UNDO' };
      // R-04: 한 번이라도 다른 명령을 하면 첫 손패 교체는 되살아나지 않는다
      prev.openingMulliganUsed ||= this.s.openingMulliganUsed;
      this.s = prev;
      this.committed.add(cmd.commandId);
      return { ok: true, events: [{ type: 'undone', supply: prev.supply }] };
    }
    if (cmd.kind === 'startCombat') return this.startCombat(cmd.commandId);

    const draft = cloneState(this.s);
    let r: Applied;
    switch (cmd.kind) {
      case 'playCard': r = playCard(this.content, draft, cmd); break;
      case 'demolish': r = demolish(this.content, draft, cmd); break;
      case 'mulligan': r = mulligan(this.content, draft, cmd); break;
      default: return { ok: false, reason: 'INVALID_COMMAND' };
    }
    if (!r.ok) return r;
    // R-04: 교체는 실행 취소 대상이 아니고, 다른 명령을 하면 교체 기회가 사라진다
    if (cmd.kind === 'mulligan') this.undoStack = [];
    else {
      draft.openingMulliganUsed = true;
      this.undoStack.push(this.s);
    }
    this.s = draft;
    this.committed.add(cmd.commandId);
    return r;
  }

  private startCombat(commandId: string): CommandResult {
    if (currentPath(this.content, this.s).length === 0) return { ok: false, reason: 'NO_PATH_CORRUPT' };
    const s = this.s;
    const handToPending = [...s.zones.hand];
    s.zones.pending.push(...handToPending);
    s.zones.hand = [];
    s.phase = 'combat';
    this.undoStack = [];
    this.committed.add(commandId);
    this.combat = createCombat(this.content, s);
    this.tickAcc = 0;
    const result: CommandResult = { ok: true, events: [{ type: 'combatStarted', wave: s.wave, handToPending, enemies: this.combat.schedule.length }] };
    // 안내 진행을 먼저 반영해야 체크포인트에서 재개할 때 같은 안내 단계가 나온다
    this.tut?.onCommand(this.tutHost(), { kind: 'startCombat', commandId }, result);
    this.checkpoint = makeSave(this.content, 'CombatStartCheckpoint', s, [], this.committed, this.tut?.state());
    return result;
  }

  // ── 전투 ──
  setPaused(paused: boolean): void {
    if (paused && this.s.phase === 'combat') this.s.phase = 'paused';
    else if (!paused && this.s.phase === 'paused') this.s.phase = 'combat';
  }

  advance(realSeconds: number, speed: 1 | 2): DomainEvent[] {
    if (this.s.phase !== 'combat' || !this.combat) return [];
    const sec = Math.max(0, Number.isFinite(realSeconds) ? realSeconds : 0);
    this.tickAcc += sec * (speed === 2 ? 2 : 1) * this.combat.hz;
    const ticks = Math.min(MAX_TICKS_PER_ADVANCE, Math.floor(this.tickAcc + FRACTION_EPS));
    this.tickAcc = Math.max(0, this.tickAcc - ticks);
    return this.advanceTicks(ticks);
  }

  /** 시뮬레이션 틱을 직접 n번 진행(헤드리스 테스트·도구용). 결과가 나면 멈춘다. */
  advanceTicks(n: number): DomainEvent[] {
    const events: DomainEvent[] = [];
    for (let i = 0; i < n && this.s.phase === 'combat' && this.combat; i++) {
      const from = events.length;
      stepTick(this.content, this.s, this.combat, events);
      accumulateStats(this.content, this.s, events, from);
      if (this.combat.outcome) this.finishCombat(events);
    }
    if (events.length) this.tut?.onEvents(this.tutHost(), events);
    return events;
  }

  /** 전투가 끝날 때까지 진행(헤드리스). 안전 상한 틱 수를 넘으면 예외. */
  runUntilCombatEnds(maxTicks = 20 * 60 * 30): DomainEvent[] {
    const events: DomainEvent[] = [];
    let n = 0;
    while (this.s.phase === 'combat') {
      if (n++ > maxTicks) throw new Error('전투가 끝나지 않음');
      events.push(...this.advanceTicks(1));
    }
    return events;
  }

  private finishCombat(events: DomainEvent[]): void {
    const cs = this.combat!;
    const s = this.s;
    if (cs.outcome === 'defeat') {
      s.phase = 'defeat';
      events.push({ type: 'defeat', wave: s.wave, killed: cs.killed, leaked: cs.leaked, ticks: cs.tick, coreHp: s.coreHp });
      this.checkpoint = null;
      return;
    }
    events.push({ type: 'waveWon', wave: s.wave, killed: cs.killed, leaked: cs.leaked, coreHp: s.coreHp, ticks: cs.tick });
    // R-02: 준비 단계에 들어갈 때 필드 위 적은 0
    if (cs.enemies.length !== 0) throw new Error('불변 조건 위반: 웨이브 승리 시 남은 적이 있음');
    s.zones.discard.push(...s.zones.pending);
    s.zones.pending = [];
    this.combat = null;
    this.checkpoint = null;
    this.tickAcc = 0;
    if (s.wave >= s.maxWave) {
      s.phase = 'encounterWon';
      events.push({ type: 'encounterWon', coreHp: s.coreHp });
      return;
    }
    s.wave++;
    const r = prepStart(this.content, s);
    events.push({ type: 'prepStarted', wave: s.wave, supply: s.supply, supplyGained: r?.supplyGained ?? 0, carry: r?.carry ?? 0, income: r?.income ?? 0, drawn: r?.drawn ?? [] });
  }

  // ── 저장 ──
  snapshot(): SaveData {
    if ((this.s.phase === 'combat' || this.s.phase === 'paused') && this.checkpoint) return JSON.parse(JSON.stringify(this.checkpoint)) as SaveData;
    const type: CheckpointType = this.s.phase === 'prep' ? 'PrepCheckpoint' : 'ResultCheckpoint';
    return makeSave(this.content, type, this.s, this.undoStack, this.committed, this.tut?.state());
  }

  /** 테스트·디버그용 내부 상태 사본. */
  debugState(): DomainState {
    return cloneState(this.s);
  }
  debugCombat(): Readonly<CombatState> | null {
    return this.combat;
  }
}

export interface DeckFortressFactory extends GameFactory {
  newGame(seed: number, deckId?: string): DeckFortressGame;
  /** 편집한 덱 또는 content.starterDecks의 덱으로 시작. */
  newGameWithDeck(seed: number, deck: readonly DeckEntry[] | string): DeckFortressGame;
  restore(save: SaveData | string): DeckFortressGame;
  listStarterDecks(): StarterDeckInfo[];
}

/** opts.maxWave = 1 이면 첫 시제품(1웨이브 승리 → encounterWon). */
export function createGameFactory(content: Content, opts: GameOptions = {}): DeckFortressFactory {
  const deckOf = (d: readonly DeckEntry[] | string) => {
    if (typeof d !== 'string') return d;
    const found = content.starterDecks.get(d);
    if (!found) throw new Error(`없는 덱 ${d}`);
    return found.cards;
  };
  return {
    newGame: (seed, deckId) => DeckFortressGame.create(content, seed, deckId === undefined ? content.starterDeck : deckOf(deckId), opts, deckId ?? content.defaultDeckId),
    newGameWithDeck: (seed, deck) => DeckFortressGame.create(content, seed, deckOf(deck), opts, typeof deck === 'string' ? deck : undefined),
    restore: (save) => DeckFortressGame.restore(content, save),
    // G1 테스트 메뉴용: prototype 규칙 덱만(튜토리얼 등 story 덱은 프로필이 관리)
    listStarterDecks: () => [...content.starterDecks].filter(([, d]) => d.deckRule === 'prototype').map(([id, d]) => ({
      id, name: d.name, description: d.description, isDefault: id === content.defaultDeckId,
      total: d.cards.reduce((a, e) => a + e.count, 0), canDepart: checkDeck(content, d.cards).canDepart,
      cards: d.cards.map((e) => {
        const c = content.cards.get(e.cardId)!;
        return { cardId: e.cardId, name: c.name, count: e.count, cost: c.cost, kind: c.kind, rarity: c.rarity, effect: c.effect };
      }),
    })),
  };
}
