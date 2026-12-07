// M1 지역 1 스테이지별 봇 밸런스(1-H). 실행: npm run sim:m1 (환경 변수 M1_STAGES=1-1,1-2 M1_SEEDS=200 M1_OUT=폴더 M1_OPENING=tower-first|wall-first)
import { describe, expect, it } from 'vitest';
import { runExperiment } from './lib';
import { M1_STAGE_DECKS, M2_STAGE_DECKS } from './m1-decks';
// 지역 2(1-G2)도 같은 러너로 잰다. 덱 키 '2-9A'처럼 끝에 A·B·C가 붙으면 스테이지 2-9를 그 전략 덱으로.
const DECKS = { ...M1_STAGE_DECKS, ...M2_STAGE_DECKS };

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'm1' || !!env.M1;
const STAGES = (env.M1_STAGES ?? Object.keys(M1_STAGE_DECKS).join(',')).split(',');
const SEEDS = Number(env.M1_SEEDS ?? 200);
const OPENING = env.M1_OPENING === 'wall-first' ? 0 : 1;
/** 시험용 웨이브 표기(예: '{"1-8":"6a/11a/…"}') — 데이터 파일을 고치지 않고 측정 */
// e = E06 분열체(0.6초), X = E07 균열 군주, @1·@2 = 입구(→ spawn 0·1). 지역 2 그림자는 0.4초
const ID: Record<string, string> = { a: 'E01', b: 'E02', c: 'E03', d: 'E04', B: 'E05', e: 'E06', X: 'E07' };
const gap = (k: string, n: number, m2: boolean) => (k === 'a' ? (m2 || n > 12 ? 0.4 : 0.6) : k === 'b' ? 0.5 : k === 'c' ? 1 : k === 'd' ? 0.8 : k === 'e' ? 0.6 : 1);
const notation = (s: string, m2: boolean) => s.split('/').map((w) => ({ groups: w.split('+').map((t) => {
  const m = /^(\d*)([abcdeBX])(?:@([12]))?$/.exec(t.trim())!; const n = m[1] ? Number(m[1]) : 1;
  return m[3] ? [ID[m[2]!]!, n, gap(m[2]!, n, m2), Number(m[3]) - 1] : [ID[m[2]!]!, n, gap(m[2]!, n, m2)];
}) }));
const STAGE_WAVES: Record<string, unknown[]> = env.M1_WAVES ? Object.fromEntries(Object.entries(JSON.parse(env.M1_WAVES) as Record<string, string>).map(([k, v]) => [k, notation(v, k.startsWith('2-'))])) : {};
const TAG = env.M1_TAG ?? '';
/** M2 1-E9: 덱 카드 모두 이 강화 단계 */
const ENHANCE = Number(env.M1_ENHANCE ?? 0);
/** M2 1-E9 확정안 ⓐ 현실 강화량: M1_ENHANCE_PLAN=real → 지역 1 'r1', 지역 2 'r2' */
const PLAN = env.M1_ENHANCE_PLAN === 'real';
/** 추가 콘텐츠 덮어쓰기(예: '{"enemies":{"E05":{"hp":1400}}}') */
const EXTRA = env.M1_OVERRIDE ? (JSON.parse(env.M1_OVERRIDE) as Record<string, unknown>) : undefined;

describe.skipIf(!RUN)('M1 스테이지 밸런스', () => {
  it(`스테이지 ${STAGES.join(',')} seed ${SEEDS}`, async () => {
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    const out = env.M1_OUT ?? 'reports/m1';
    fs.mkdirSync(out, { recursive: true });
    for (const key of STAGES) {
      const stage = key.replace(/[ABC]$/, '');
      if (!DECKS[key]) throw new Error(`기준 덱 없음 ${key}`);
      const r = runExperiment({ label: key, stage, deckCards: DECKS[key], seeds: SEEDS, bots: ['maze'], towersFirstUntilWave: OPENING, ...(ENHANCE ? { enhance: ENHANCE } : {}), ...(PLAN ? { enhancePlan: stage.startsWith('1-') ? ('r1' as const) : ('r2' as const) } : {}), ...(Object.keys(STAGE_WAVES).length || EXTRA ? { override: { ...(EXTRA ?? {}), stageWaves: STAGE_WAVES } } : {}) });
      fs.writeFileSync(`${out}/${key}-${OPENING ? 'tower' : 'wall'}${TAG}.json`, JSON.stringify(r));
      const c = r.combos[0]!;
      console.log(key + TAG, (c.winRate * 100).toFixed(1) + '%', 'HP' + (c.wonHpAvg ?? 0).toFixed(1), 'leaks[' + c.leaksPerWave.map((x) => x.toFixed(1)) + ']', 'loss[' + c.lossesPerWave + ']', ...(c.lastWaveDmgAvg !== null ? ['lastDmg' + c.lastWaveDmgAvg.toFixed(2) + '/' + c.lastWaveRuns] : []), ...(c.bossNear3 !== null ? ['near3 ' + (c.bossNear3 * 100).toFixed(1) + '%/' + c.bossRuns] : []));
      expect(c.runs).toBe(SEEDS);
    }
  }, 6 * 60 * 60 * 1000);
});
