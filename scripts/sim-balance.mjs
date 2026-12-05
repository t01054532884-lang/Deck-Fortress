// npm run sim:balance -- [옵션] → 인자를 BALANCE_CONFIG로 바꿔 vitest(balance 모드)로 실행한다. 옵션은 tests/balance/balance.sim.test.ts 머리말 참고.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const cfg = {};
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const next = () => {
    const v = args[++i];
    if (v === undefined) throw new Error(`${a} 값이 없음`);
    return v;
  };
  switch (a) {
    case '--seeds': cfg.seeds = Number(next()); break;
    case '--label': cfg.label = next(); break;
    case '--out': cfg.out = next(); break;
    case '--json': cfg.json = next(); break;
    case '--override': {
      const v = next();
      const o = JSON.parse(v.trim().startsWith('{') ? v : readFileSync(v, 'utf8').replace(/^﻿/, ''));
      cfg.override = { ...(cfg.override ?? {}), ...o };
      break;
    }
    case '--wave-mult': cfg.override = { ...(cfg.override ?? {}), waveCountMultiplier: { k: Number(next()), fromWave: cfg.override?.waveCountMultiplier?.fromWave ?? 4 } }; break;
    case '--wave-mult-from': { const from = Number(next()); cfg.override ??= {}; cfg.override.waveCountMultiplier = { ...(cfg.override.waveCountMultiplier ?? { k: 1 }), fromWave: from }; break; }
    case '--replace': { const [from, to] = next().split('='); cfg.replace = { ...(cfg.replace ?? {}), [from]: to }; break; }
    case '--exclude': cfg.exclude = [...(cfg.exclude ?? []), next()]; break;
    case '--no-fire-cone': cfg.fireCone = false; break;
    case '--towers-first': cfg.towersFirstUntilWave = Number(next()); break;
    case '--opening': {
      const v = next();
      if (v !== 'tower-first' && v !== 'wall-first') throw new Error('--opening은 tower-first 또는 wall-first');
      cfg.towersFirstUntilWave = v === 'tower-first' ? 1 : 0;
      break;
    }
    case '--bots': cfg.bots = next().split(','); break;
    case '--decks': cfg.decks = next().split(','); break;
    default: throw new Error(`알 수 없는 옵션 ${a}`);
  }
}
const r = spawnSync('npx', ['vitest', 'run', 'tests/balance', '--mode', 'balance', '--reporter=dot'], {
  stdio: 'inherit', shell: true, env: { ...process.env, BALANCE_CONFIG: JSON.stringify(cfg) },
});
process.exit(r.status ?? 1);
