// 밸런스 실험 공용: 봇으로 여러 판을 돌려 지표를 모으고, 밸런스 조정안 001의 확인 기준으로 판정한다.
import { applyContentOverride, defaultContent, loadContent, RAW_DEFAULT_CONTENT, type Content, type ContentOverride, type DeckEntry } from '../../src/content';
import { createGameFactory } from '../../src/core/game';
import { contentForStage } from '../../src/core/stage';
import { instrumentGame, TelemetryRecorder, type TelemetryRecord } from '../../src/core/telemetry';
import { botPrep, BOT_KINDS, type BotKind } from '../../src/sim/bots';
import { distAt, UNREACHABLE } from '../../src/core/grid';

export interface ExperimentConfig {
  label?: string;
  seeds?: number;
  override?: ContentOverride;
  /** 덱 카드 바꾸기: { C06: 'C03' } = 서리탑을 화살탑으로 */
  replace?: Record<string, string>;
  /** 덱에서 카드 빼기 */
  exclude?: string[];
  fireCone?: boolean;
  /** 봇이 이 웨이브까지 공격 타워를 먼저 짓는다(0 = 방벽 먼저) */
  towersFirstUntilWave?: number;
  bots?: BotKind[];
  decks?: string[];
  /** M1: 이 스테이지(맵·웨이브)에서 잰다 */
  stage?: string;
  /** M1: 시작 덱 대신 이 카드 목록(덱 id 자리에는 stage id) */
  deckCards?: DeckEntry[];
  /** M2 1-E9: 덱 카드 모두 이 강화 단계(0 = 강화 없음) */
  enhance?: number;
  /** M2 1-E9 확정안(명세 §5.4 ⓐ) 현실 강화량: r1 = 공격탑 4장 강화 1, r2 = 12장 중 2장 강화 2 + 8장 강화 1(공격탑 먼저). enhance보다 우선 */
  enhancePlan?: 'r1' | 'r2';
}

/**
 * 현실 강화량 배정(장수로 셈). 우선순위: 공격탑(덱 순서) → 지원·덫·전설 효과 카드 → 나머지(방벽·전술, 효과 없음).
 * 같은 카드는 단계가 하나라, 남은 장수에 통째로 들어가는 카드만 고른다.
 */
export function enhancePlanLevels(content: Content, deck: readonly DeckEntry[], plan: 'r1' | 'r2'): Record<string, number> {
  const def = (id: string) => content.cards.get(id)!;
  const tier = (id: string) => (def(id).kind === 'tower' && def(id).tower ? 0 : def(id).kind === 'trap' || def(id).kind === 'support' || def(id).pulseEffect ? 1 : 2);
  const order = deck.map((e, i) => ({ ...e, i })).sort((a, b) => tier(a.cardId) - tier(b.cardId) || a.i - b.i);
  const out: Record<string, number> = {};
  const fill = (lv: number, budget: number, only?: (id: string) => boolean) => {
    for (const e of order) {
      if (out[e.cardId] || (only && !only(e.cardId)) || e.count > budget) continue;
      out[e.cardId] = lv;
      budget -= e.count;
    }
  };
  if (plan === 'r1') fill(1, 4, (id) => tier(id) === 0);
  else { fill(2, 2); fill(1, 8); }
  return out;
}

export interface TowerMetric { towerWaves: number; dmgPerTowerWave: number; perSupply: number; share: number; overkillRatio: number; areaMax: number }
export interface ComboMetrics {
  bot: BotKind; deckId: string; runs: number;
  winRate: number; avgReached: number; minReached: number; avgLeaks: number; wonHpAvg: number | null;
  lastPath: number; towers: number; walls: number;
  leaksPerWave: number[]; lossesPerWave: number[];
  tower: Record<string, TowerMetric>;
  firstNoAttack: number; zeroPlayable: number; preps: number; maxAlive: number;
  /** A-4: 서리 감속이 걸린 적이 받은 다른 타워(서리 제외) 유효 피해 합 / 판, 전체 피해 대비 비율 */
  slowAssistPerRun: number; slowAssistShare: number;
  /** 마지막 웨이브까지 간 판의 마지막 웨이브 기지 피해 평균(간 판 없으면 null) */
  lastWaveDmgAvg: number | null; lastWaveRuns: number;
  /** 보스가 나온 판 중 보스가 기지 거리 3칸 안까지 온 판 비율(보스 없으면 null) */
  bossNear3: number | null; bossRuns: number;
}
export interface ExperimentResult { config: ExperimentConfig; contentVersion: string; waves: number; seconds: number; combos: ComboMetrics[] }

export function buildContent(o?: ContentOverride): Content {
  return o ? loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, o)) : defaultContent();
}

function transformDeck(deck: readonly DeckEntry[], cfg: ExperimentConfig): DeckEntry[] {
  const counts = new Map<string, number>();
  for (const e of deck) {
    if (cfg.exclude?.includes(e.cardId)) continue;
    const id = cfg.replace?.[e.cardId] ?? e.cardId;
    counts.set(id, (counts.get(id) ?? 0) + e.count);
  }
  return [...counts].map(([cardId, count]) => ({ cardId, count }));
}

function playRun(content: Content, cfg: ExperimentConfig, bot: BotKind, deckId: string, seed: number) {
  const deck = transformDeck(cfg.deckCards ?? content.starterDecks.get(deckId)!.cards, cfg);
  const enhance = cfg.enhancePlan ? enhancePlanLevels(content, deck, cfg.enhancePlan) : cfg.enhance ? Object.fromEntries(deck.map((e) => [e.cardId, cfg.enhance!])) : undefined;
  const factory = createGameFactory(content, { skipDeckRules: !!(cfg.replace || cfg.exclude || cfg.deckCards), ...(enhance ? { enhance } : {}) });
  const log = new TelemetryRecorder(content, { runId: `${bot}-${deckId}-${seed}`, build: 'balance-sim', platform: 'headless', now: () => '' });
  const g = instrumentGame(factory.newGameWithDeck(seed, deck), log, { seed, deckId });
  let maxAlive = 0;
  let lastWaveDmg: number | null = null;
  let bossSeen = false;
  let bossMinDist = Infinity;
  const W = content.waves.length;
  for (let w = 0; w < 20 && g.view().phase === 'prep'; w++) {
    botPrep(g, content, bot, { fireCone: cfg.fireCone ?? true, towersFirstUntilWave: cfg.towersFirstUntilWave ?? 0 });
    const hpStart = g.view().coreHp;
    const waveNo = w + 1;
    if (!g.execute({ kind: 'startCombat', commandId: `start-${w}` }).ok) throw new Error('전투 시작 실패');
    for (let n = 0; n < 2_000_000 && g.view().phase === 'combat'; n++) {
      g.advanceTicks(1);
      const c = g.inner.debugCombat();
      if (c && c.enemies.length > maxAlive) maxAlive = c.enemies.length;
      if (c) for (const e of c.enemies) {
        if (!e.boss) continue;
        bossSeen = true;
        for (const cell of [e.cell, e.next]) { const d = distAt(content.board, c.dist, cell); if (d !== UNREACHABLE && d < bossMinDist) bossMinDist = d; }
      }
    }
    if (waveNo === W) lastWaveDmg = Math.min(hpStart, hpStart - g.view().coreHp);
  }
  return { records: log.drain(), maxAlive, lastWaveDmg, bossSeen, bossNear3: bossSeen && bossMinDist <= 3 };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function runExperiment(cfg: ExperimentConfig): ExperimentResult {
  const base = buildContent(cfg.override);
  const content = cfg.stage ? contentForStage(base, cfg.stage) : base;
  const seeds = cfg.seeds ?? 50;
  const t0 = performance.now();
  const combos: ComboMetrics[] = [];
  const waves = content.waves.length;
  for (const bot of cfg.bots ?? BOT_KINDS) {
    for (const deckId of cfg.deckCards ? [cfg.stage ?? 'custom'] : cfg.decks ?? [...content.starterDecks.keys()]) {
      const runs: ReturnType<typeof playRun>[] = [];
      for (let seed = 1; seed <= seeds; seed++) runs.push(playRun(content, cfg, bot, deckId, seed));
      const rs = runs.map((r) => r.records);
      const ends = rs.map((r) => r.find((x) => x.event === 'encounter_end')!);
      const reached = ends.map((e) => Number(e.reachedWave));
      const wonIdx = ends.map((e, i) => (e.result === 'won' ? i : -1)).filter((i) => i >= 0);
      const lastStart = rs.map((r) => r.filter((x) => x.event === 'wave_start').at(-1)!);
      const builds = lastStart.map((s) => s.structures as { cardId: string }[]);
      const leaksPerWave: number[] = [];
      const lossesPerWave: number[] = [];
      for (let w = 1; w <= waves; w++) {
        const we = rs.flatMap((r) => r.filter((x) => x.event === 'wave_end' && x.wave === w));
        leaksPerWave.push(we.length ? avg(we.map((e) => Number(e.leaks))) : 0);
        lossesPerWave.push(we.filter((e) => e.result === 'lost').length);
      }
      const td = rs.flatMap((r) => r.filter((x) => x.event === 'tower_damage'));
      const total = td.reduce((s, t) => s + Number(t.effectiveDamage), 0) || 1;
      const tower: Record<string, TowerMetric> = {};
      for (const id of [...new Set(td.map((t) => String(t.cardId)))].sort()) {
        const ts = td.filter((t) => t.cardId === id);
        const dmg = ts.reduce((s, t) => s + Number(t.effectiveDamage), 0);
        const over = ts.reduce((s, t) => s + Number(t.overkill), 0);
        tower[id] = {
          towerWaves: ts.length, dmgPerTowerWave: dmg / ts.length, perSupply: dmg / ts.length / content.cards.get(id)!.cost,
          share: dmg / total, overkillRatio: over / (dmg + over || 1), areaMax: avg(ts.map((t) => Number(t.areaHitsMax))),
        };
      }
      const preps = rs.flatMap((r) => r.filter((x) => x.event === 'prep_start'));
      const assist = td.filter((t) => t.cardId !== 'C06').reduce((s, t) => s + Number(t.damageToSlowed ?? 0), 0);
      combos.push({
        bot, deckId, runs: seeds,
        winRate: wonIdx.length / seeds, avgReached: avg(reached), minReached: Math.min(...reached),
        avgLeaks: avg(ends.map((e) => Number(e.totalLeaks))),
        wonHpAvg: wonIdx.length ? avg(wonIdx.map((i) => Number(rs[i]!.filter((x) => x.event === 'wave_end').at(-1)!.coreHp))) : null,
        lastPath: avg(lastStart.map((s) => Number(s.pathLength))),
        towers: avg(builds.map((b) => b.filter((s) => content.cards.get(s.cardId)!.kind === 'tower').length)),
        walls: avg(builds.map((b) => b.filter((s) => content.cards.get(s.cardId)!.kind === 'construction').length)),
        leaksPerWave, lossesPerWave, tower,
        firstNoAttack: rs.filter((r) => r.find((x) => x.event === 'prep_start')!.hasAttackInHand === false).length,
        zeroPlayable: preps.filter((p) => Number(p.playableCount) === 0).length, preps: preps.length,
        maxAlive: Math.max(...runs.map((r) => r.maxAlive)),
        slowAssistPerRun: assist / seeds, slowAssistShare: assist / total,
        ...(() => {
          const lw = runs.filter((r) => r.lastWaveDmg !== null);
          const br = runs.filter((r) => r.bossSeen);
          return {
            lastWaveDmgAvg: lw.length ? avg(lw.map((r) => r.lastWaveDmg!)) : null, lastWaveRuns: lw.length,
            bossNear3: br.length ? br.filter((r) => r.bossNear3).length / br.length : null, bossRuns: br.length,
          };
        })(),
      });
    }
  }
  return { config: cfg, contentVersion: content.contentVersion, waves, seconds: (performance.now() - t0) / 1000, combos };
}

// ── 확인 기준(밸런스 조정안 001 1장) ──
export interface Criterion { id: string; label: string; pass: boolean; detail: string }

export function evaluate(r: ExperimentResult): Criterion[] {
  const c = r.combos;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const f1 = (x: number) => x.toFixed(1);
  const f2 = (x: number) => x.toFixed(2);
  const name = (m: ComboMetrics) => `${m.bot}/${m.deckId.replace('starter-', '')}`;
  const all = (pred: (m: ComboMetrics) => boolean) => c.every(pred);
  const list = (fmt: (m: ComboMetrics) => string) => c.map((m) => `${name(m)} ${fmt(m)}`).join(', ');
  const wr = c.map((m) => m.winRate);
  const totalLoss = c.reduce((s, m) => s + m.lossesPerWave.reduce((a, b) => a + b, 0), 0);
  const lateLoss = c.reduce((s, m) => s + m.lossesPerWave.slice(5).reduce((a, b) => a + b, 0), 0);
  const ratio = (m: ComboMetrics, id: string) => (m.tower[id] && m.tower.C03 ? m.tower[id]!.perSupply / m.tower.C03.perSupply : NaN);
  const lateLeakWaves = (m: ComboMetrics) => m.leaksPerWave.slice(4, 8).filter((x) => x >= 0.3).length;
  return [
    { id: 'win', label: '승률 60~85%(4조합 각각)', pass: all((m) => m.winRate >= 0.6 && m.winRate <= 0.85), detail: list((m) => pct(m.winRate)) },
    { id: 'spread', label: '조합 간 승률 차 ≤25%p', pass: Math.max(...wr) - Math.min(...wr) <= 0.25 + 1e-9, detail: `${pct(Math.max(...wr) - Math.min(...wr))}p` },
    { id: 'late', label: 'W5~W8 중 누출 ≥0.3 웨이브 2개+', pass: all((m) => lateLeakWaves(m) >= 2), detail: list((m) => `${lateLeakWaves(m)}개`) },
    { id: 'lossWave', label: '패배의 70%+가 W6~W8', pass: totalLoss > 0 && lateLoss / totalLoss >= 0.7, detail: totalLoss ? `${lateLoss}/${totalLoss} = ${pct(lateLoss / totalLoss)}` : '패배 없음' },
    { id: 'hp', label: '승리 시 남은 HP 평균 8~15', pass: all((m) => m.wonHpAvg !== null && m.wonHpAvg >= 8 && m.wonHpAvg <= 15), detail: list((m) => (m.wonHpAvg === null ? '-' : f1(m.wonHpAvg))) },
    { id: 'early', label: 'W1·W2 누출 ≤2.5', pass: all((m) => m.leaksPerWave[0]! <= 2.5 && m.leaksPerWave[1]! <= 2.5), detail: list((m) => `${f1(m.leaksPerWave[0]!)}/${f1(m.leaksPerWave[1]!)}`) },
    // 관리자팀 지침(12-06): 밀집형 덱(박격포 2장 콘셉트)은 ≤55%, 기본 덱 ≤50%
    { id: 'mortar', label: '박격 피해 비중 ≤50%(밀집형 ≤55%)', pass: all((m) => (m.tower.C05?.share ?? 0) <= (m.deckId === 'starter-dense' ? 0.55 : 0.5)), detail: list((m) => pct(m.tower.C05?.share ?? 0)) },
    // 조정안 002 A-3: G1 전까지 하한 0.65로 임시 완화
    { id: 'eff', label: '화염·박격 보급당 효율 = 화살의 0.65~1.3배', pass: all((m) => ['C04', 'C05'].every((id) => !m.tower[id] || (ratio(m, id) >= 0.65 && ratio(m, id) <= 1.3))), detail: list((m) => `화염 ${f2(ratio(m, 'C04'))}·박격 ${f2(ratio(m, 'C05'))}`) },
    { id: 'hand', label: '손패 불능 0', pass: all((m) => m.firstNoAttack === 0 && m.zeroPlayable === 0), detail: list((m) => `${m.firstNoAttack}/${m.zeroPlayable}`) },
    { id: 'alive', label: '동시 적 ≤60(QA-036)', pass: all((m) => m.maxAlive <= 60), detail: `최대 ${Math.max(...c.map((m) => m.maxAlive))}` },
  ];
}

// ── 마크다운 ──
const pctS = (x: number) => `${Math.round(x * 100)}%`;
const f1S = (x: number) => x.toFixed(1);

export function summaryTable(r: ExperimentResult): string {
  return ['| 봇 | 덱 | 판 | 승률 | 평균 도달 | 최저 | 총 누출 | 승리 시 HP | 경로 | 타워/방벽 | 동시 적 최대 |', '|---|---|---|---|---|---|---|---|---|---|---|',
    ...r.combos.map((m) => `| ${m.bot} | ${m.deckId} | ${m.runs} | ${pctS(m.winRate)} | ${f1S(m.avgReached)} | ${m.minReached} | ${f1S(m.avgLeaks)} | ${m.wonHpAvg === null ? '-' : f1S(m.wonHpAvg)} | ${f1S(m.lastPath)} | ${f1S(m.towers)}/${f1S(m.walls)} | ${m.maxAlive} |`)].join('\n');
}
export function waveTable(r: ExperimentResult): string {
  const W = r.waves;
  return [`| 봇 | 덱 | ${Array.from({ length: W }, (_, i) => `W${i + 1}`).join(' | ')} |`, `|---|---|${'---|'.repeat(W)}`,
    ...r.combos.map((m) => `| ${m.bot} | ${m.deckId} | ${m.leaksPerWave.map((x, i) => `${f1S(x)}${m.lossesPerWave[i] ? ` (패${m.lossesPerWave[i]})` : ''}`).join(' | ')} |`)].join('\n');
}
export function towerTable(r: ExperimentResult, content: Content): string {
  const rows = r.combos.flatMap((m) => Object.entries(m.tower).map(([id, t]) =>
    `| ${m.bot} | ${m.deckId} | ${id} ${content.cards.get(id)?.name ?? ''} | ${t.towerWaves} | ${f1S(t.dmgPerTowerWave)} | ${f1S(t.perSupply)} | ${m.tower.C03 ? (t.perSupply / m.tower.C03.perSupply).toFixed(2) : '-'} | ${pctS(t.share)} | ${pctS(t.overkillRatio)} | ${f1S(t.areaMax)} |`));
  return ['| 봇 | 덱 | 타워 | 타워·웨이브 | 유효 피해/기/웨이브 | 보급 1당 | 화살 대비 | 피해 비중 | 과잉 피해 | 최대 동시 적중 |', '|---|---|---|---|---|---|---|---|---|---|', ...rows].join('\n');
}
export function slowTable(r: ExperimentResult): string {
  return ['| 봇 | 덱 | 감속 기여 피해/판(slowAssistDamage) | 전체 피해 대비 | 서리탑 유효 피해 비중 |', '|---|---|---|---|---|',
    ...r.combos.map((m) => `| ${m.bot} | ${m.deckId} | ${m.slowAssistPerRun.toFixed(0)} | ${pctS(m.slowAssistShare)} | ${pctS(m.tower.C06?.share ?? 0)} |`)].join('\n');
}
export function handTable(r: ExperimentResult): string {
  return ['| 봇 | 덱 | 첫 손패 무공격 | 사용 가능 0 준비 / 전체 |', '|---|---|---|---|', ...r.combos.map((m) => `| ${m.bot} | ${m.deckId} | ${m.firstNoAttack} | ${m.zeroPlayable} / ${m.preps} |`)].join('\n');
}
export function criteriaTable(r: ExperimentResult): string {
  const cs = evaluate(r);
  return [`**확인 기준 ${cs.filter((x) => x.pass).length}/${cs.length} 통과**`, '', '| 기준 | 결과 | 값 |', '|---|---|---|', ...cs.map((x) => `| ${x.label} | ${x.pass ? '✅' : '❌'} | ${x.detail} |`)].join('\n');
}
export function describeConfig(cfg: ExperimentConfig): string {
  const parts: string[] = [];
  if (cfg.override) parts.push(`override \`${JSON.stringify(cfg.override)}\``);
  if (cfg.replace) parts.push(`덱 바꾸기 ${Object.entries(cfg.replace).map(([a, b]) => `${a}→${b}`).join(', ')}`);
  if (cfg.exclude?.length) parts.push(`덱 빼기 ${cfg.exclude.join(', ')}`);
  if (cfg.fireCone === false) parts.push('화염 배치 규칙 001(단순)');
  if (cfg.towersFirstUntilWave) parts.push(cfg.towersFirstUntilWave === 1 ? '첫 웨이브 타워 먼저(--opening tower-first)' : `W${cfg.towersFirstUntilWave}까지 타워 먼저`);
  return parts.length ? parts.join(' · ') : '기준(데이터 그대로)';
}
