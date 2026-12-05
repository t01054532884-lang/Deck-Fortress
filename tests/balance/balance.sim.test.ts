// 밸런스 자동 플레이(헤드리스). 수치 변경은 override로만(데이터 파일 그대로). 기본 npm test에서는 건너뛴다.
// 실행: npm run sim:balance -- [--seeds 50] [--override file.json | --override '{"cards":{"C05":{"damage":12}}}']
//         [--wave-mult 1.5 [--wave-mult-from 4]] [--replace C06=C03] [--exclude C05] [--no-fire-cone] [--opening tower-first|wall-first] [--towers-first 2]
//         [--label 이름] [--out reports/x.md] [--json reports/x.json]
// (scripts/sim-balance.mjs가 인자를 BALANCE_CONFIG 환경 변수로 넘긴다)
import { describe, expect, it } from 'vitest';
import { slowTable, criteriaTable, describeConfig, buildContent, handTable, runExperiment, summaryTable, towerTable, waveTable, type ExperimentConfig } from './lib';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'balance' || !!env.BALANCE;
const cfg: ExperimentConfig & { out?: string; json?: string } = env.BALANCE_CONFIG ? JSON.parse(env.BALANCE_CONFIG) : {};
if (env.BALANCE_SEEDS) cfg.seeds = Number(env.BALANCE_SEEDS);

describe.skipIf(!RUN)('밸런스 자동 플레이', () => {
  it(cfg.label ?? 'balance', async () => {
    const r = runExperiment(cfg);
    const content = buildContent(cfg.override);
    const md = `# 밸런스 자동 플레이 — ${cfg.label ?? '실험'}

- 설정: ${describeConfig(cfg)}
- 콘텐츠 ${r.contentVersion} · 웨이브 ${r.waves} · seed 1~${cfg.seeds ?? 50} · 봇 ${[...new Set(r.combos.map((c) => c.bot))].join('/')} · 실행 ${r.seconds.toFixed(1)}초
- 봇 규칙은 src/sim/bots.ts(미로형·집중형, M-3 화염 부채꼴 배치 ${cfg.fireCone === false ? '끔' : '켬'}). 단순 규칙 봇이라 상대 비교용.

## 확인 기준(밸런스 조정안 001)
${criteriaTable(r)}

## 요약
${summaryTable(r)}

## 웨이브별 평균 누출 (괄호 = 그 웨이브 패배 판 수)
${waveTable(r)}

## 타워별 유효 피해
${towerTable(r, content)}

## 감속 기여(A-4)
${slowTable(r)}

## 손패 불능
${handTable(r)}
`;
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    const out = cfg.out ?? 'reports/balance-sim-latest.md';
    fs.mkdirSync(out.replace(/[\/][^\/]*$/, '') || '.', { recursive: true });
    fs.writeFileSync(out, md);
    if (cfg.json) fs.writeFileSync(cfg.json, JSON.stringify(r, null, 1));
    console.log(md);
    expect(r.combos.length).toBeGreaterThan(0);
  }, 3 * 60 * 60 * 1000);
});
