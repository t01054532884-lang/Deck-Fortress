// Game 구현: 명령 트랜잭션·실행 취소·전투 진행·저장/복원. UI는 api.ts 인터페이스로만 쓴다.
import type { Cell, Command, CommandResult, DomainEvent, Game, GameFactory, GameView, PlacementPreview, Rotation, SaveData } from './api';
import type { Content, DeckEntry } from '../content/types';
import { checkDeck } from '../content/deckRules';
import { cloneState, type DomainState } from './state';
import { cardIdOf, initialState, prepStart } from './deck';
import { cardUsability, demolish, mulligan, playCard, type Applied } from './commands';
import { checkPlacement, currentPath } from './placement';
import { pathFrom } from './grid';
import { seedToState } from './prng';
import { makeSave, parseSave, type CheckpointType, type DeckFortressSave } from './save';
import { createCombat, enemyPos, stepTick, type CombatState } from '../sim/combat';

/** 한 번의 advance로 처리할 최대 실시간(초). 백그라운드 복귀 등 큰 프레임 간격에서 폭주 방지. */
const MAX_FRAME_SECONDS = 0.25;
const FRACTION_EPS = 1e-9;

export class DeckFortressGame implements Game {
  private combat: CombatState | null = null;
  private checkpoint: DeckFortressSave | null = null;
  private tickAcc = 0;

  private constructor(
    private readonly content: Content,
    private s: DomainState,
    private undoStack: DomainState[],
    private committed: Set<string>,
  ) {}

  static create(content: Content, seed: number, deck: readonly DeckEntry[] = content.starterDeck): DeckFortressGame {
    const check = checkDeck(content, deck);
    if (!check.canDepart) throw new Error('출발할 수 없는 덱: ' + check.issues.map((i) => i.message).join(', '));
    const s = initialState(content, seed, deck, seedToState(seed));
    prepStart(content, s);
    return new DeckFortressGame(content, s, [], new Set());
  }

  static restore(content: Content, raw: SaveData | string): DeckFortressGame {
    const save = parseSave(content, raw);
    const g = new DeckFortressGame(content, cloneState(save.state), save.undoStack.map(cloneState), new Set(save.committedCommandIds));
    if (save.checkpointType === 'CombatStartCheckpoint') {
      // 전투 중 종료 → 같은 웨이브 시작 체크포인트에서 재시작. 자동 진행하지 않고 일시정지로 연다.
      g.s.phase = 'combat';
      g.combat = createCombat(content, g.s);
      g.checkpoint = makeSave(content, 'CombatStartCheckpoint', g.s, [], g.committed);
      g.s.phase = 'paused';
    }
    return g;
  }

  // ── 읽기 ──
  view(): GameView {
    const c = this.content;
    const s = this.s;
    const cs = this.combat;
    const wave = c.waves[s.wave - 1];
    const upcoming = s.phase === 'prep' && wave ? wave.groups.map((g) => ({ enemyId: g.enemyId, count: g.count })) : [];
    return {
      wave: s.wave,
      totalWaves: c.waves.length,
      phase: s.phase,
      coreHp: s.coreHp,
      coreMaxHp: s.coreMaxHp,
      supply: s.supply,
      board: { width: c.board.width, height: c.board.height, spawn: c.board.spawn, core: c.board.core },
      structures: s.structures.map((st) => ({ entityId: st.entityId, cardId: st.cardId, cells: st.cells.map((x) => [x[0], x[1]] as Cell), level: st.level })),
      enemies: (cs?.enemies ?? []).map((e) => {
        const [x, y] = enemyPos(e);
        return { spawnId: e.spawnId, enemyId: e.enemyId, x, y, hp: e.hp, maxHp: e.maxHp, slowed: e.slowAmount > 0 && e.slowUntilTick > cs!.tick };
      }),
      path: cs ? pathFrom(c.board, cs.dist, c.board.spawn) : currentPath(c, s),
      hand: s.zones.hand.map((instanceId) => {
        const reason = cardUsability(c, s, instanceId);
        return reason ? { instanceId, cardId: cardIdOf(s, instanceId)!, playable: false, reason } : { instanceId, cardId: cardIdOf(s, instanceId)!, playable: true };
      }),
      pileCounts: { draw: s.zones.draw.length, discard: s.zones.discard.length, pending: s.zones.pending.length },
      nextWave: upcoming,
      canUndo: s.phase === 'prep' && this.undoStack.length > 0,
    };
  }

  preview(cardInstanceId: string, cell: Cell, rotation: Rotation = 0): PlacementPreview {
    const c = this.content;
    const blocked = cardUsability(c, this.s, cardInstanceId);
    const def = c.cards.get(cardIdOf(this.s, cardInstanceId) ?? '');
    const path = currentPath(c, this.s);
    if (!def || (def.kind !== 'construction' && def.kind !== 'tower')) {
      return { valid: false, reason: blocked ?? 'cell_required', cells: [], path };
    }
    const check = checkPlacement(c, this.s, def, cell, rotation);
    const out: PlacementPreview = { valid: !blocked && check.ok, cells: check.cells, path: check.ok ? check.path : path };
    const reason = blocked ?? (check.ok ? undefined : check.reason);
    if (reason) out.reason = reason;
    if (def.tower) out.range = def.tower.range;
    return out;
  }

  // ── 명령 ──
  execute(cmd: Command): CommandResult {
    if (!cmd || typeof cmd !== 'object' || typeof cmd.commandId !== 'string' || cmd.commandId === '') return { ok: false, reason: 'invalid_command' };
    if (this.committed.has(cmd.commandId)) return { ok: false, reason: 'duplicate_command' };
    if (this.s.phase !== 'prep') return { ok: false, reason: 'not_prep' };

    if (cmd.kind === 'undo') {
      const prev = this.undoStack.pop();
      if (!prev) return { ok: false, reason: 'nothing_to_undo' };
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
      default: return { ok: false, reason: 'invalid_command' };
    }
    if (!r.ok) return r;
    this.undoStack.push(this.s);
    this.s = draft;
    this.committed.add(cmd.commandId);
    return r;
  }

  private startCombat(commandId: string): CommandResult {
    if (currentPath(this.content, this.s).length === 0) return { ok: false, reason: 'no_path' };
    const s = this.s;
    const handToPending = [...s.zones.hand];
    s.zones.pending.push(...handToPending);
    s.zones.hand = [];
    s.phase = 'combat';
    this.undoStack = [];
    this.committed.add(commandId);
    this.combat = createCombat(this.content, s);
    this.tickAcc = 0;
    this.checkpoint = makeSave(this.content, 'CombatStartCheckpoint', s, [], this.committed);
    return { ok: true, events: [{ type: 'combatStarted', wave: s.wave, handToPending, enemies: this.combat.schedule.length }] };
  }

  // ── 전투 ──
  setPaused(paused: boolean): void {
    if (paused && this.s.phase === 'combat') this.s.phase = 'paused';
    else if (!paused && this.s.phase === 'paused') this.s.phase = 'combat';
  }

  advance(realSeconds: number, speed: 1 | 2): DomainEvent[] {
    if (this.s.phase !== 'combat' || !this.combat) return [];
    const sec = Math.min(MAX_FRAME_SECONDS, Math.max(0, Number.isFinite(realSeconds) ? realSeconds : 0));
    this.tickAcc += sec * (speed === 2 ? 2 : 1) * this.combat.hz;
    const ticks = Math.floor(this.tickAcc + FRACTION_EPS);
    this.tickAcc = Math.max(0, this.tickAcc - ticks);
    return this.advanceTicks(ticks);
  }

  /** 시뮬레이션 틱을 직접 n번 진행(헤드리스 테스트·도구용). 결과가 나면 멈춘다. */
  advanceTicks(n: number): DomainEvent[] {
    const events: DomainEvent[] = [];
    for (let i = 0; i < n && this.s.phase === 'combat' && this.combat; i++) {
      stepTick(this.content, this.s, this.combat, events);
      if (this.combat.outcome) this.finishCombat(events);
    }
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
      events.push({ type: 'defeat', wave: s.wave, killed: cs.killed, leaked: cs.leaked });
      this.checkpoint = null;
      return;
    }
    events.push({ type: 'waveWon', wave: s.wave, killed: cs.killed, leaked: cs.leaked, coreHp: s.coreHp });
    s.zones.discard.push(...s.zones.pending);
    s.zones.pending = [];
    this.combat = null;
    this.checkpoint = null;
    if (s.wave >= this.content.waves.length) {
      s.phase = 'encounterWon';
      events.push({ type: 'encounterWon', coreHp: s.coreHp });
      return;
    }
    s.wave++;
    const r = prepStart(this.content, s);
    events.push({ type: 'prepStarted', wave: s.wave, supply: s.supply, supplyGained: r?.supplyGained ?? 0, drawn: r?.drawn ?? [] });
  }

  // ── 저장 ──
  snapshot(): SaveData {
    if ((this.s.phase === 'combat' || this.s.phase === 'paused') && this.checkpoint) return JSON.parse(JSON.stringify(this.checkpoint)) as SaveData;
    const type: CheckpointType = this.s.phase === 'prep' ? 'PrepCheckpoint' : 'ResultCheckpoint';
    return makeSave(this.content, type, this.s, this.undoStack, this.committed);
  }

  /** 테스트·디버그용 내부 상태 사본. */
  debugState(): DomainState {
    return cloneState(this.s);
  }
  debugCombat(): Readonly<CombatState> | null {
    return this.combat;
  }
}

export function createGameFactory(content: Content): GameFactory & { newGameWithDeck(seed: number, deck: readonly DeckEntry[]): DeckFortressGame } {
  return {
    newGame: (seed) => DeckFortressGame.create(content, seed),
    newGameWithDeck: (seed, deck) => DeckFortressGame.create(content, seed, deck),
    restore: (save) => DeckFortressGame.restore(content, save),
  };
}
