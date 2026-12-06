// M1 지역 1 스테이지별 봇 밸런스(1-H). 실행: npm run sim:m1 (환경 변수 M1_STAGES=1-1,1-2 M1_SEEDS=200 M1_OUT=폴더 M1_OPENING=tower-first|wall-first)
import { describe, expect, it } from 'vitest';
import { runExperiment } from './lib';
import { M1_STAGE_DECKS } from './m1-decks';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'm1' || !!env.M1;
const STAGES = (env.M1_STAGES ?? Object.keys(M1_STAGE_DECKS).join(',')).split(',');
const SEEDS = Number(env.M1_SEEDS ?? 200);
const OPENING = env.M1_OPENING === 'wall-first' ? 0 : 1;

describe.skipIf(!RUN)('M1 스테이지 밸런스', () => {
  it(`스테이지 ${STAGES.join(',')} seed ${SEEDS}`, async () => {
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    const out = env.M1_OUT ?? 'reports/m1';
    fs.mkdirSync(out, { recursive: true });
    for (const stage of STAGES) {
      const r = runExperiment({ label: stage, stage, deckCards: M1_STAGE_DECKS[stage], seeds: SEEDS, bots: ['maze'], towersFirstUntilWave: OPENING });
      fs.writeFileSync(`${out}/${stage}-${OPENING ? 'tower' : 'wall'}.json`, JSON.stringify(r));
      const c = r.combos[0]!;
      console.log(stage, (c.winRate * 100).toFixed(1) + '%', 'HP' + (c.wonHpAvg ?? 0).toFixed(1), 'leaks[' + c.leaksPerWave.map((x) => x.toFixed(1)) + ']', 'loss[' + c.lossesPerWave + ']');
      expect(c.runs).toBe(SEEDS);
    }
  }, 6 * 60 * 60 * 1000);
});
