// M1 지역 1 스테이지별 봇 밸런스(1-H). 실행: npm run sim:m1 (환경 변수 M1_STAGES=1-1,1-2 M1_SEEDS=200 M1_OUT=폴더 M1_OPENING=tower-first|wall-first)
import { describe, expect, it } from 'vitest';
import { runExperiment } from './lib';
import { M1_STAGE_DECKS } from './m1-decks';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'm1' || !!env.M1;
const STAGES = (env.M1_STAGES ?? Object.keys(M1_STAGE_DECKS).join(',')).split(',');
const SEEDS = Number(env.M1_SEEDS ?? 200);
const OPENING = env.M1_OPENING === 'wall-first' ? 0 : 1;
/** 시험용 웨이브 표기(예: '{"1-8":"6a/11a/…"}') — 데이터 파일을 고치지 않고 측정 */
const ID: Record<string, string> = { a: 'E01', b: 'E02', c: 'E03', d: 'E04', B: 'E05' };
const gap = (k: string, n: number) => (k === 'a' ? (n > 12 ? 0.4 : 0.6) : k === 'b' ? 0.5 : k === 'c' ? 1 : k === 'd' ? 0.8 : 1);
const notation = (s: string) => s.split('/').map((w) => ({ groups: w.split('+').map((t) => { const m = /^(\d*)([abcdB])$/.exec(t.trim())!; const n = m[1] ? Number(m[1]) : 1; return [ID[m[2]!]!, n, gap(m[2]!, n)]; }) }));
const STAGE_WAVES: Record<string, unknown[]> = env.M1_WAVES ? Object.fromEntries(Object.entries(JSON.parse(env.M1_WAVES) as Record<string, string>).map(([k, v]) => [k, notation(v)])) : {};
const TAG = env.M1_TAG ?? '';
/** 추가 콘텐츠 덮어쓰기(예: '{"enemies":{"E05":{"hp":1400}}}') */
const EXTRA = env.M1_OVERRIDE ? (JSON.parse(env.M1_OVERRIDE) as Record<string, unknown>) : undefined;

describe.skipIf(!RUN)('M1 스테이지 밸런스', () => {
  it(`스테이지 ${STAGES.join(',')} seed ${SEEDS}`, async () => {
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    const out = env.M1_OUT ?? 'reports/m1';
    fs.mkdirSync(out, { recursive: true });
    for (const stage of STAGES) {
      const r = runExperiment({ label: stage, stage, deckCards: M1_STAGE_DECKS[stage], seeds: SEEDS, bots: ['maze'], towersFirstUntilWave: OPENING, ...(Object.keys(STAGE_WAVES).length || EXTRA ? { override: { ...(EXTRA ?? {}), stageWaves: STAGE_WAVES } } : {}) });
      fs.writeFileSync(`${out}/${stage}-${OPENING ? 'tower' : 'wall'}${TAG}.json`, JSON.stringify(r));
      const c = r.combos[0]!;
      console.log(stage + TAG, (c.winRate * 100).toFixed(1) + '%', 'HP' + (c.wonHpAvg ?? 0).toFixed(1), 'leaks[' + c.leaksPerWave.map((x) => x.toFixed(1)) + ']', 'loss[' + c.lossesPerWave + ']');
      expect(c.runs).toBe(SEEDS);
    }
  }, 6 * 60 * 60 * 1000);
});
