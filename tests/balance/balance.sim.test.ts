// 밸런스 자동 플레이(헤드리스): 봇 2종 × 덱 2종 × seed N개로 8웨이브 → 승률·도달 웨이브·누출·타워별 유효 피해.
// 실행: npm run sim:balance   (옵션: BALANCE_SEEDS=40, BALANCE_OUT=reports/balance-sim-001.md)
// 수치는 바꾸지 않는다. 결과만 낸다. 기본 npm test에서는 건너뛴다. 보고서 6장(관찰)은 사람이 덧붙이는 부분이라 재실행 시 다시 써야 한다.
import { describe, expect, it } from 'vitest';
import { createGameFactory } from '../../src/core/game';
import { instrumentGame, TelemetryRecorder, type TelemetryRecord } from '../../src/core/telemetry';
import { botPrep, BOT_KINDS, type BotKind } from '../../src/sim/bots';
import { defaultContent } from '../../src/content';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'balance' || !!env.BALANCE;
const SEEDS = Number(env.BALANCE_SEEDS ?? 40);
const OUT = env.BALANCE_OUT ?? 'reports/balance-sim-001.md';

const content = defaultContent();
const factory = createGameFactory(content);
const DECKS = [...content.starterDecks.keys()];

interface RunResult { bot: BotKind; deckId: string; seed: number; records: TelemetryRecord[] }

function playRun(bot: BotKind, deckId: string, seed: number): RunResult {
  const log = new TelemetryRecorder(content, { runId: `${bot}-${deckId}-${seed}`, build: 'balance-sim', platform: 'headless', now: () => '' });
  const g = instrumentGame(factory.newGame(seed, deckId), log, { seed, deckId });
  for (let w = 0; w < 20 && g.view().phase === 'prep'; w++) {
    botPrep(g, content, bot);
    expect(g.execute({ kind: 'startCombat', commandId: `start-${w}` }).ok).toBe(true);
    for (let n = 0; n < 200000 && g.view().phase === 'combat'; n++) g.advanceTicks(20);
  }
  return { bot, deckId, seed, records: log.drain() };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const f1 = (x: number) => x.toFixed(1);
const pctStr = (x: number) => `${Math.round(x * 100)}%`;

function summarize(runs: RunResult[]) {
  const by = new Map<string, RunResult[]>();
  for (const r of runs) {
    const k = `${r.bot}|${r.deckId}`;
    by.set(k, [...(by.get(k) ?? []), r]);
  }
  const rows: string[] = [];
  const waveRows: string[] = [];
  const towerRows: string[] = [];
  const handRows: string[] = [];
  const waves = content.waves.length;
  for (const [k, rs] of by) {
    const [bot, deckId] = k.split('|');
    const ends = rs.map((r) => r.records.find((x) => x.event === 'encounter_end')!);
    const won = ends.filter((e) => e.result === 'won').length;
    const reached = ends.map((e) => Number(e.reachedWave));
    const leaks = ends.map((e) => Number(e.totalLeaks));
    const wonHp = rs.filter((_, i) => ends[i]!.result === 'won').map((r) => Number(r.records.filter((x) => x.event === 'wave_end').at(-1)!.coreHp));
    const lastPath = rs.map((r) => Number(r.records.filter((x) => x.event === 'wave_start').at(-1)!.pathLength));
    const builds = rs.map((r) => r.records.filter((x) => x.event === 'wave_start').at(-1)!.structures as { cardId: string }[]);
    const walls = avg(builds.map((b) => b.filter((s) => content.cards.get(s.cardId)!.kind === 'construction').length));
    const towers = avg(builds.map((b) => b.filter((s) => content.cards.get(s.cardId)!.kind === 'tower').length));
    rows.push(`| ${bot} | ${deckId} | ${rs.length} | ${pctStr(won / rs.length)} | ${f1(avg(reached))} | ${Math.min(...reached)} | ${f1(avg(leaks))} | ${wonHp.length ? f1(avg(wonHp)) : '-'} | ${f1(avg(lastPath))} | ${f1(towers)} / ${f1(walls)} |`);

    const perWave: string[] = [];
    for (let w = 1; w <= waves; w++) {
      const ends2 = rs.flatMap((r) => r.records.filter((x) => x.event === 'wave_end' && x.wave === w));
      const lost = ends2.filter((e) => e.result === 'lost').length;
      perWave.push(ends2.length ? `${f1(avg(ends2.map((e) => Number(e.leaks))))}${lost ? ` (패${lost})` : ''}` : '-');
    }
    waveRows.push(`| ${bot} | ${deckId} | ${perWave.join(' | ')} |`);

    const td = rs.flatMap((r) => r.records.filter((x) => x.event === 'tower_damage'));
    const ids = [...new Set(td.map((t) => String(t.cardId)))].sort();
    const total = td.reduce((s, t) => s + Number(t.effectiveDamage), 0);
    for (const id of ids) {
      const ts = td.filter((t) => t.cardId === id);
      const dmg = ts.reduce((s, t) => s + Number(t.effectiveDamage), 0);
      const over = ts.reduce((s, t) => s + Number(t.overkill), 0);
      const cost = content.cards.get(id)!.cost;
      towerRows.push(`| ${bot} | ${deckId} | ${id} ${content.cards.get(id)!.name} | ${ts.length} | ${f1(dmg / ts.length)} | ${f1(dmg / ts.length / cost)} | ${pctStr(dmg / total)} | ${pctStr(over / (dmg + over || 1))} | ${f1(avg(ts.map((t) => Number(t.areaHitsMax))))} |`);
    }

    const preps = rs.flatMap((r) => r.records.filter((x) => x.event === 'prep_start'));
    const firstNoAttack = rs.filter((r) => r.records.find((x) => x.event === 'prep_start')!.hasAttackInHand === false).length;
    const zeroPlayable = preps.filter((p) => Number(p.playableCount) === 0).length;
    handRows.push(`| ${bot} | ${deckId} | ${firstNoAttack} | ${zeroPlayable} / ${preps.length} | ${f1(avg(preps.map((p) => Number(p.playableCount))))} |`);
  }
  return { rows, waveRows, towerRows, handRows };
}

describe.skipIf(!RUN)('밸런스 자동 플레이', () => {
  it(`봇 ${BOT_KINDS.length} × 덱 ${DECKS.length} × seed ${SEEDS}`, async () => {
    const t0 = performance.now();
    const runs: RunResult[] = [];
    for (const bot of BOT_KINDS) for (const deckId of DECKS) for (let seed = 1; seed <= SEEDS; seed++) runs.push(playRun(bot, deckId, seed));
    const sec = (performance.now() - t0) / 1000;
    const s = summarize(runs);
    const waves = content.waves.length;
    const md = `# 밸런스 자동 플레이 결과 001

- 만든 곳: 개발 1팀 \`npm run sim:balance\` (tests/balance/balance.sim.test.ts, 봇 src/sim/bots.ts)
- 콘텐츠: ${content.contentVersion} (docs/gdd/data 그대로, 수치 변경 없음) · 웨이브 ${waves} · seed 1~${SEEDS} · 봇 ${BOT_KINDS.join('/')} · 덱 ${DECKS.join('/')}
- 실행 시간: ${sec.toFixed(1)}초(헤드리스, 렌더 없음)
- **주의**: 단순 규칙 봇이다. 사람보다 서툴거나(재정비·철거·회전을 거의 활용 안 함) 다르게 둔다. 절대 난이도가 아니라 **덱·전략 간 상대 비교와 이상치 발견**용.

## 봇 규칙
- **미로형(maze)**: 방벽은 경로 길이를 늘리는 칸 중 가장 많이 늘리는 곳에 먼저. 타워는 사거리 안 경로 칸 수가 가장 많은 칸.
- **집중형(focus)**: 준비 시작 시 경로 가운데 칸을 킬존 중심으로 정하고, 타워는 그 근처(반경 4칸)에서 경로를 많이 덮는 칸. 방벽은 킬존(반경 2.5칸) 안 경로 칸 수가 늘 때만.
- 공통: 수리는 회복량을 다 쓸 수 있을 때, 재정비는 지금 못 쓰는 카드가 있을 때 그 카드를 보낸다. 철거·첫 손패 교체는 안 함. 보급이 남으면 둘 수 있는 건물이 없다는 뜻.

## 1. 요약

| 봇 | 덱 | 판 수 | 승률 | 평균 도달 웨이브 | 최저 도달 | 평균 총 누출 | 승리 시 남은 기지 HP | 마지막 웨이브 경로 길이 | 타워 / 방벽 수 |
|---|---|---|---|---|---|---|---|---|---|
${s.rows.join('\n')}

## 2. 웨이브별 평균 누출 (괄호 = 그 웨이브에서 패배한 판 수)

| 봇 | 덱 | ${Array.from({ length: waves }, (_, i) => `W${i + 1}`).join(' | ')} |
|---|---|${'---|'.repeat(waves)}
${s.waveRows.join('\n')}

## 3. 타워 종류별 유효 피해 (tower_damage 기준, 타워 1기·웨이브 1회 평균)

| 봇 | 덱 | 타워 | 타워·웨이브 수 | 유효 피해/기/웨이브 | 보급 1당 | 전체 피해 비중 | 과잉 피해 비율 | 평균 최대 동시 적중 |
|---|---|---|---|---|---|---|---|---|
${s.towerRows.join('\n')}

## 4. 손패 불능 지표 (prep_start)

| 봇 | 덱 | 첫 손패에 공격 타워 없음 | 사용 가능 카드 0인 준비 / 전체 준비 | 준비당 평균 사용 가능 카드 |
|---|---|---|---|---|
${s.handRows.join('\n')}

## 5. 읽는 법·한계
- 승률·도달 웨이브는 봇 실력에 크게 좌우된다. 사람 플레이테스트(G1)의 기준선으로만 쓴다.
- "보급 1당 유효 피해"는 설치 비용 대비 효율. 같은 웨이브에 오래 살아 있는 타워일수록 커지므로 초반에 지은 타워가 유리하다.
- 과잉 피해 비율이 높으면 그 타워가 이미 거의 죽은 적에 피해를 낭비한다는 뜻(박격·화염의 범위 판정 포함).
- 재현: 같은 seed·덱·봇이면 결과가 같다(결정적 시뮬레이션).
`;
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync(OUT, md);
    console.log(md);
    expect(runs).toHaveLength(BOT_KINDS.length * DECKS.length * SEEDS);
  }, 60 * 60 * 1000);
});
