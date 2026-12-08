// QA-036 부하 장면 헤드리스 측정: 적 60(동시 유지)·공격 타워 20·2배속.
// 기본 `npm test`에서는 건너뛴다. 실행:  npm run bench   (= vitest run tests/perf --mode bench)
// 옵션: PERF_SECONDS(실시간 초, 기본 600 = 10분), PERF_FPS(기본 60), PERF_OUT(결과 JSON 경로)
// 적은 삭제하지 않는다. 기지에 도달해 빠진 수만큼 즉시 다시 넣어 항상 60마리를 유지한다(체력·기지 HP는 충분히 크게).
import { describe, expect, it } from 'vitest';
import type { CombatState } from '../../src/sim/combat';
import { openLoadScene, type LoadSceneFile } from '../../src/core/loadScene';
import qa036 from '../../src/content/scenes/qa036.json';
import { content } from '../helpers';

// @types/node 없이 쓰기 위한 최소 타입
const nodeProcess = (globalThis as unknown as {
  process: { env: Record<string, string | undefined>; memoryUsage(): { heapUsed: number }; version: string; platform: string; arch: string };
}).process;
const process = nodeProcess;

const SECONDS = Number(process.env.PERF_SECONDS ?? 600);
const FPS = Number(process.env.PERF_FPS ?? 60);
const ENEMIES = 60;
const TOWER_CARDS = ['C03', 'C04', 'C05', 'C06'];

function pct(sorted: number[], p: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]!;
}
function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const avg = xs.reduce((a, b) => a + b, 0) / xs.length;
  return { avgMs: +avg.toFixed(4), p50Ms: +pct(s, 50).toFixed(4), p95Ms: +pct(s, 95).toFixed(4), p99Ms: +pct(s, 99).toFixed(4), maxMs: +s.at(-1)!.toFixed(4) };
}

const BENCH = import.meta.env.MODE === 'bench' || !!process.env.PERF;

describe.skipIf(!BENCH)('QA-036 부하 측정', () => {
  it(`적 ${ENEMIES}·타워 20·2배속 ${SECONDS}초`, async () => {
    // VIS-09: 장면은 src/content/scenes/qa036.json(개발 메뉴와 같은 파일). 열 때 60마리를 넣고 400틱 워밍업한다
    const run = openLoadScene(content, qa036 as unknown as LoadSceneFile);
    const g = run.game;
    const cs = g.debugCombat() as CombatState;

    const frames = Math.round(SECONDS * FPS);
    const advanceMs: number[] = [];
    const viewMs: number[] = [];
    let events = 0;
    let maxAlive = 0;
    const heapStart = process.memoryUsage().heapUsed;
    let heapPeak = heapStart;
    const tick0 = cs.tick;
    const wall0 = performance.now();
    for (let f = 0; f < frames; f++) {
      const t0 = performance.now();
      events += g.advance(1 / FPS, 2).length;
      const t1 = performance.now();
      g.view();
      const t2 = performance.now();
      advanceMs.push(t1 - t0);
      viewMs.push(t2 - t1);
      maxAlive = Math.max(maxAlive, cs.enemies.length);
      run.afterAdvance();
      if (f % 600 === 0) heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed);
    }
    const wall = performance.now() - wall0;
    const ticks = cs.tick - tick0;

    // 2단계: 같은 장면을 틱 하나씩 재며 10분(2배속 = 시뮬레이션 SECONDS×2초) 더 진행
    const tickMs: number[] = [];
    const heapTickStart = process.memoryUsage().heapUsed;
    for (let i = 0; i < SECONDS * 2 * 20; i++) {
      const t0 = performance.now();
      g.advanceTicks(1);
      tickMs.push(performance.now() - t0);
      run.afterAdvance();
      if (i % 1200 === 0) heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed);
    }
    const result = {
      scene: { enemies: ENEMIES, towers: 20, towerMix: TOWER_CARDS, speed: 2, simulatedSeconds: SECONDS, fps: FPS },
      env: { node: process.version, platform: process.platform, arch: process.arch },
      frames, ticks, events, maxAliveObserved: maxAlive,
      advancePerFrame: stats(advanceMs),
      viewPerFrame: stats(viewMs),
      msPerTick: +(advanceMs.reduce((a, b) => a + b, 0) / ticks).toFixed(4),
      perTick: { count: tickMs.length, ...stats(tickMs), heapStartMB: +(heapTickStart / 2 ** 20).toFixed(1) },
      wallSeconds: +(wall / 1000).toFixed(2),
      heapMB: { start: +(heapStart / 2 ** 20).toFixed(1), peak: +(heapPeak / 2 ** 20).toFixed(1), end: +(process.memoryUsage().heapUsed / 2 ** 20).toFixed(1) },
      budget: { frameMs60fps: 16.67, coreShareNote: 'advance+view 합이 프레임 예산의 일부만 써야 렌더에 여유가 있다' },
    };
    console.log('QA-036 결과\n' + JSON.stringify(result, null, 2));
    if (process.env.PERF_OUT) {
      const fsModule = 'node:fs';
      const { writeFileSync } = await import(/* @vite-ignore */ fsModule);
      writeFileSync(process.env.PERF_OUT, JSON.stringify(result, null, 2) + '\n');
    }
    expect(ticks).toBe(Math.round(SECONDS * 2 * 20));
    expect(maxAlive).toBe(ENEMIES);
  }, 30 * 60 * 1000);
});
