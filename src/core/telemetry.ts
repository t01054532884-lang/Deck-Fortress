// 플레이테스트 로그(docs/plan/첫-플레이테스트-계획.md 6장). 코어 명령·DomainEvent → 로그 레코드(JSON Lines 한 줄 = 한 이벤트).
// 순수 TS: 파일 쓰기·내보내기·시각(now)·빌드 문자열·플랫폼 이름은 호출자(2팀)가 넣는다. 개인정보 없음.
//
// 사용(2팀):
//   const log = new TelemetryRecorder(content, { runId, build, platform, now: () => isoNow() });
//   const game = instrumentGame(gameFactory.newGame(seed, deckId), log, { seed, deckId, testerSlot });
//   …게임은 평소처럼 game.execute/advance/setPaused 사용 → log.drain()으로 레코드를 꺼내 파일에 덧붙인다.
//   잘못된 칸을 눌렀을 때(미리보기 거절)만 log.previewRejected(game, cardInstanceId, cell, preview.reason).
//   저장 재개 직후 log.resumeFromCheckpoint(game, save), 앱 중단·복귀는 log.appPause/appResume(game).
import type { Cell, Command, CommandResult, DomainEvent, Game, GameView, PlacementPreview, Rotation, SaveData, ResultSummary, TutorialInput } from './api';
import type { Content } from '../content/types';
import type { DeckFortressGame } from './game';

export const TELEMETRY_SCHEMA_VERSION = 1;

export interface TelemetryContext {
  runId: string;
  build: string;
  platform: string; // 'windows' | 'android' | 'ios' | 'web' | 'headless'
  now(): string;
}

export interface TelemetryRecord {
  event: string;
  t: string;
  runId: string;
  build: string;
  contentVersion: string;
  platform: string;
  wave: number;
  simTick: number | null;
  [field: string]: unknown;
}

interface TowerAgg { entityId: string; cardId: string; effectiveDamage: number; overkill: number; hits: number; areaHitsMax: number; slowTicks: number; damageToSlowed: number }

/** 텔레메트리가 읽는 게임 기능(DeckFortressGame이 만족). */
type ObservedGame = Pick<DeckFortressGame, 'view' | 'debugCombat' | 'debugState'>;

export class TelemetryRecorder {
  private out: TelemetryRecord[] = [];
  private undoable: { kind: Command['kind']; cardId?: string }[] = [];
  private towers = new Map<string, TowerAgg>();
  private burst = new Map<string, number>(); // entityId → 현재 발사 묶음의 적중 수
  private pendingLeaks: DomainEvent[] = [];
  private waveLeaks = 0;
  private totalLeaks = 0;
  private speedTicks: Record<'1' | '2', number> = { '1': 0, '2': 0 };
  private pauseCount = 0;
  private lastTick = 0;
  private combatWave = 0;

  constructor(private readonly content: Content, private readonly ctx: TelemetryContext) {}

  /** 쌓인 레코드를 꺼내고 비운다. */
  drain(): TelemetryRecord[] {
    const r = this.out;
    this.out = [];
    return r;
  }
  /** JSON Lines 문자열(끝 줄바꿈 포함). */
  static toJsonl(records: readonly TelemetryRecord[]): string {
    return records.map((r) => JSON.stringify(r)).join('\n') + (records.length ? '\n' : '');
  }

  private emit(game: ObservedGame, event: string, fields: Record<string, unknown>, simTick?: number | null): void {
    const v = game.view();
    const tick = simTick !== undefined ? simTick : (game.debugCombat()?.tick ?? null);
    this.out.push({
      event, t: this.ctx.now(), runId: this.ctx.runId, build: this.ctx.build, contentVersion: this.content.contentVersion,
      platform: this.ctx.platform, wave: v.wave, simTick: v.phase === 'prep' ? null : tick, ...fields,
    });
  }

  // ── 시작·재개 ──
  runStart(game: ObservedGame, info: { seed: number; deckId?: string; testerSlot?: string }): void {
    const s = game.debugState();
    const counts = new Map<string, number>();
    for (const c of s.cards) counts.set(c.cardId, (counts.get(c.cardId) ?? 0) + 1);
    this.emit(game, 'run_start', {
      schema: TELEMETRY_SCHEMA_VERSION, seed: info.seed, deckId: info.deckId ?? this.content.defaultDeckId,
      deckCards: [...counts].map(([cardId, count]) => ({ cardId, count })), maxWave: s.maxWave, testerSlot: info.testerSlot ?? null,
    });
    if (game.view().phase === 'prep') this.prepStart(game, 0);
  }

  resumeFromCheckpoint(game: ObservedGame, save: SaveData): void {
    const type = String((save as { checkpointType?: string }).checkpointType ?? '');
    this.undoable = []; // 저장 이전 명령 내역은 모름
    this.emit(game, 'resume_from_checkpoint', { checkpointType: type === 'CombatStartCheckpoint' ? 'CombatStart' : type === 'PrepCheckpoint' ? 'Prep' : type });
  }

  appPause(game: ObservedGame): void {
    this.emit(game, 'app_pause', { phase: game.view().phase });
  }
  appResume(game: ObservedGame): void {
    this.emit(game, 'app_resume', { phase: game.view().phase });
  }

  previewRejected(game: ObservedGame, cardInstanceId: string, cell: Cell, reason: string | undefined): void {
    this.emit(game, 'placement_rejected', { cardId: cardOfHand(game.view(), cardInstanceId), cell, reason: reason ?? null, source: 'preview' });
  }

  private prepStart(game: ObservedGame, carry: number): void {
    const v = game.view();
    this.emit(game, 'prep_start', {
      supply: v.supply, carry, hand: v.hand.map((h) => h.cardId),
      hasAttackInHand: v.hand.some((h) => this.content.cards.get(h.cardId)?.kind === 'tower'),
      playableCount: v.hand.filter((h) => h.playable).length, pileCounts: v.pileCounts,
    }, null);
  }

  // ── 명령 ──
  /** execute 결과 기록. before = 실행 직전 view(). */
  command(game: ObservedGame, cmd: Command, result: CommandResult, before: GameView): void {
    if (!result.ok) {
      if (cmd.kind === 'playCard' && result.reason !== 'DUPLICATE_COMMAND') {
        this.emit(game, 'placement_rejected', { cardId: cardOfHand(before, cmd.cardInstanceId), cell: cmd.cell ?? null, rotation: cmd.rotation ?? 0, reason: result.reason, source: 'commit' });
      }
      return;
    }
    const ev = (type: string) => result.events.find((e) => e.type === type);
    switch (cmd.kind) {
      case 'playCard': {
        const played = ev('cardPlayed');
        const cardId = String(played?.cardId ?? cardOfHand(before, cmd.cardInstanceId));
        this.undoable.push({ kind: 'playCard', cardId });
        this.emit(game, 'card_play', {
          cardId, cell: cmd.cell ?? null, rotation: (cmd.rotation ?? 0) as Rotation, supplyBefore: before.supply, supplyAfter: game.view().supply,
          pathLengthAfter: pathLength(game.view().path), ...(cmd.targetCardInstanceId ? { targetCardId: cardOfHand(before, cmd.targetCardInstanceId) } : {}),
        });
        break;
      }
      case 'demolish': {
        const d = ev('structureDemolished');
        this.undoable.push({ kind: 'demolish', cardId: String(d?.cardId) });
        this.emit(game, 'demolish', { entityId: cmd.entityId, cardId: d?.cardId, refund: d?.refund });
        break;
      }
      case 'mulligan': {
        const m = ev('mulliganed');
        this.emit(game, 'mulligan', {
          chosen: cmd.cardInstanceIds.map((id) => cardOfHand(before, id)),
          drawn: ((m?.instanceIds as string[]) ?? []).map((id) => cardOfHand(game.view(), id)),
        });
        break;
      }
      case 'undo': {
        const u = this.undoable.pop();
        this.emit(game, 'undo', { undoneCommandKind: u?.kind ?? 'unknown', cardId: u?.cardId ?? null });
        break;
      }
      case 'startCombat': {
        const c = ev('combatStarted');
        this.undoable = [];
        this.resetWave();
        const v = game.view();
        this.combatWave = v.wave;
        // 한 번도 쏘지 않은 타워도 tower_damage(0)로 남기도록 미리 등록
        for (const st of v.structures) { const k = this.content.cards.get(st.cardId)?.kind; if (k === 'tower' || k === 'trap') this.tower(st.entityId, st.cardId); }
        this.emit(game, 'wave_start', {
          structures: v.structures.map((s) => ({ cardId: s.cardId, cells: s.cells })), pathLength: pathLength(v.path),
          handDiscarded: ((c?.handToPending as string[]) ?? []).length, supplyLeft: v.supply,
        }, 0);
        break;
      }
    }
  }

  setPaused(paused: boolean): void {
    if (paused) this.pauseCount++;
  }

  // ── 전투 진행 ──
  /** advance/advanceTicks가 돌려준 이벤트를 넘긴다. */
  combatEvents(game: ObservedGame, events: readonly DomainEvent[], speed: 1 | 2, tickBefore: number): void {
    const tickNow = game.debugCombat()?.tick;
    for (const e of events) {
      switch (e.type) {
        case 'towerFired':
          this.burst.set(String(e.entityId), 0);
          this.tower(String(e.entityId), String(e.cardId));
          break;
        case 'shellImpact':
          this.burst.set(String(e.entityId), 0);
          break;
        case 'enemyHit': {
          const id = String(e.entityId);
          const t = this.tower(id);
          t.effectiveDamage += Number(e.amount);
          if (e.slowed) t.damageToSlowed += Number(e.amount);
          t.overkill += Number(e.overkill ?? 0);
          t.hits++;
          if (e.slowTicks) t.slowTicks += Number(e.slowTicks);
          const b = (this.burst.get(id) ?? 0) + 1;
          this.burst.set(id, b);
          t.areaHitsMax = Math.max(t.areaHitsMax, b);
          break;
        }
        case 'enemyLeaked':
          this.pendingLeaks.push(e);
          break;
        case 'coreDamaged':
          for (const l of this.pendingLeaks) {
            this.waveLeaks++;
            this.totalLeaks++;
            this.out.push(this.record(game, 'enemy_leak', this.combatWave, Number(l.tick ?? tickNow ?? 0), { enemyId: l.enemyId, spawnId: l.spawnId, leak: l.leak, coreHpAfter: e.coreHp }));
          }
          this.pendingLeaks = [];
          break;
        case 'waveWon':
        case 'defeat': {
          const endTick = Number(e.ticks ?? tickNow ?? this.lastTick);
          this.speedTicks[speed === 2 ? '2' : '1'] += Math.max(0, endTick - tickBefore);
          tickBefore = endTick;
          for (const t of this.towers.values()) {
            const { entityId, cardId, effectiveDamage, overkill, hits, areaHitsMax, slowTicks, damageToSlowed } = t;
            this.out.push(this.record(game, 'tower_damage', Number(e.wave), endTick, {
              entityId, cardId, effectiveDamage, overkill, hits, areaHitsMax, slowSeconds: slowTicks / this.content.balance.combat.tickHz, damageToSlowed,
            }));
          }
          this.out.push(this.record(game, 'wave_end', Number(e.wave), endTick, {
            result: e.type === 'waveWon' ? 'won' : 'lost', leaks: this.waveLeaks, coreHp: e.coreHp, durationTicks: endTick,
            speedUsage: { ...this.speedTicks }, pauseCount: this.pauseCount,
          }));
          if (e.type === 'defeat') this.encounterEnd(game, 'lost', Number(e.wave));
          break;
        }
        case 'encounterWon':
          this.encounterEnd(game, 'won', game.view().wave);
          break;
        case 'prepStarted':
          this.prepStart(game, Number(e.carry ?? 0));
          break;
      }
    }
    if (tickNow !== undefined) {
      this.speedTicks[speed === 2 ? '2' : '1'] += Math.max(0, tickNow - tickBefore);
      this.lastTick = tickNow;
    }
  }

  private encounterEnd(game: ObservedGame, result: 'won' | 'lost', reachedWave: number): void {
    this.out.push(this.record(game, 'encounter_end', reachedWave, null, { result, reachedWave, totalLeaks: this.totalLeaks }));
  }

  private record(game: ObservedGame, event: string, wave: number, simTick: number | null, fields: Record<string, unknown>): TelemetryRecord {
    void game;
    return { event, t: this.ctx.now(), runId: this.ctx.runId, build: this.ctx.build, contentVersion: this.content.contentVersion, platform: this.ctx.platform, wave, simTick, ...fields };
  }

  private tower(entityId: string, cardId = ''): TowerAgg {
    let t = this.towers.get(entityId);
    if (!t) this.towers.set(entityId, (t = { entityId, cardId, effectiveDamage: 0, overkill: 0, hits: 0, areaHitsMax: 0, slowTicks: 0, damageToSlowed: 0 }));
    if (cardId && !t.cardId) t.cardId = cardId;
    return t;
  }

  private resetWave(): void {
    this.towers.clear();
    this.burst.clear();
    this.pendingLeaks = [];
    this.waveLeaks = 0;
    this.speedTicks = { '1': 0, '2': 0 };
    this.pauseCount = 0;
    this.lastTick = 0;
  }
}

const pathLength = (path: readonly Cell[]): number => Math.max(0, path.length - 1);
const cardOfHand = (v: GameView, instanceId: string): string | null => v.hand.find((h) => h.instanceId === instanceId)?.cardId ?? null;

/**
 * Game을 감싸 명령·전투 이벤트를 자동 기록한다. 반환값은 같은 Game 인터페이스(+ advanceTicks).
 * runStart를 바로 기록한다(재개한 게임이면 opts.resumedFrom에 저장을 넘겨 resume_from_checkpoint로 기록).
 */
export function instrumentGame(
  game: DeckFortressGame, log: TelemetryRecorder,
  opts: { seed: number; deckId?: string; testerSlot?: string; resumedFrom?: SaveData },
): InstrumentedGame {
  if (opts.resumedFrom) log.resumeFromCheckpoint(game, opts.resumedFrom);
  else log.runStart(game, opts);
  return {
    inner: game,
    view: () => game.view(),
    preview: (id: string, cell: Cell, rotation?: Rotation): PlacementPreview => game.preview(id, cell, rotation),
    execute(cmd: Command): CommandResult {
      const before = game.view();
      const r = game.execute(cmd);
      log.command(game, cmd, r, before);
      return r;
    },
    advance(realSeconds: number, speed: 1 | 2): DomainEvent[] {
      const tick = game.debugCombat()?.tick ?? 0;
      const ev = game.advance(realSeconds, speed);
      log.combatEvents(game, ev, speed, tick);
      return ev;
    },
    advanceTicks(n: number): DomainEvent[] {
      const tick = game.debugCombat()?.tick ?? 0;
      const ev = game.advanceTicks(n);
      log.combatEvents(game, ev, 1, tick);
      return ev;
    },
    setPaused(paused: boolean): void {
      const was = game.view().phase;
      game.setPaused(paused);
      if (paused && was === 'combat') log.setPaused(true);
    },
    snapshot: () => game.snapshot(),
    // 선택 메서드도 그대로 전달(UI가 inner로 우회하지 않게)
    tutorialInput: (input: TutorialInput): void => game.tutorialInput(input),
    summary: (): ResultSummary => game.summary(),
    undoStepsToRemove: (entityId: string): number | null => game.undoStepsToRemove(entityId),
  };
}

/** instrumentGame 반환형: Game의 선택 메서드까지 모두 구현한다. */
export type InstrumentedGame = Required<Game> & {
  advanceTicks(n: number): DomainEvent[];
  undoStepsToRemove(entityId: string): number | null;
  inner: DeckFortressGame;
};
