// VIS-09 (1팀): 같은 seed·같은 명령이면 렌더 스킨·품질·프레임 간격과 무관하게 시뮬레이션 결과가 같다.
// ① 코어(src/core·src/sim·src/content)가 UI·플랫폼·브라우저 전역을 참조하지 않는다(소스 검사).
// ② 같은 명령 기록을 프레임 간격(1/120·1/60·1/30초)·배속(1·2)·view() 호출 여부를 바꿔 다시 돌려도 이벤트·저장이 같다.
//    (렌더 품질을 낮추면 프레임 간격이 커지고, 스킨은 view()를 읽기만 한다 → 둘 다 이 경우에 들어간다)
import { describe, expect, it } from 'vitest';
import { DeckFortressGame } from '../src/core/game';
import { contentForStage } from '../src/core/stage';
import type { Command, DomainEvent, Game, SaveData } from '../src/core/api';
import { botPrep } from '../src/sim/bots';
import { content } from './helpers';
import { M2_STAGE_DECKS } from './balance/m1-decks';

const fsName = 'node:fs';
const pathName = 'node:path';

describe('VIS-09 ① 코어는 UI·플랫폼·브라우저를 모른다', () => {
  it('src/core·src/sim·src/content 소스에 ui/platform import, DOM·저장소·시계·난수 전역이 없다', async () => {
    const fs = await import(/* @vite-ignore */ fsName);
    const path = await import(/* @vite-ignore */ pathName);
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.ts$/.test(e.name)) files.push(p);
      }
    };
    for (const d of ['src/core', 'src/sim', 'src/content']) walk(d);
    expect(files.length).toBeGreaterThan(20);
    const banned: [RegExp, string][] = [
      [/from\s+['"][^'"]*\/(ui|platform)(\/|['"])/, 'ui/platform import'],
      [/\b(window|document|navigator|localStorage|sessionStorage|matchMedia|devicePixelRatio|requestAnimationFrame)\b/, '브라우저 전역'],
      [/Math\.random\s*\(/, 'Math.random'],
      [/Date\.now\s*\(|new Date\s*\(|performance\.now\s*\(/, '시계'],
    ];
    const bad: string[] = [];
    for (const f of files) {
      // 주석은 빼고 검사(사용 예시 주석의 Date.now 등)
      const code = (fs.readFileSync(f, 'utf8') as string).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
      for (const [re, what] of banned) if (re.test(code)) bad.push(`${f}: ${what}`);
    }
    expect(bad).toEqual([]);
  });
});

/** 한 판: 봇으로 준비하고, 명령을 기록하며 전투를 frame 간격·speed로 진행. replay가 있으면 그 명령을 그대로 넣는다 */
function playStage(stageId: string, seed: number, waves: number, frame: { dt: number; speed: 1 | 2; view: boolean }, replay?: Command[]) {
  const c = contentForStage(content, stageId);
  const g = DeckFortressGame.create(c, seed, M2_STAGE_DECKS[stageId]!, { skipDeckRules: true });
  const cmds: Command[] = [];
  const log: string[] = [];
  const exec: Game['execute'] = (cmd) => { cmds.push(cmd); const r = g.execute(cmd); log.push(JSON.stringify(r)); return r; };
  const events: DomainEvent[] = [];
  let ri = 0;
  for (let w = 0; w < waves && g.view().phase === 'prep'; w++) {
    if (replay) {
      // 다음 startCombat까지 기록된 명령을 그대로
      for (; ri < replay.length; ri++) { const cmd = replay[ri]!; exec(cmd); if (cmd.kind === 'startCombat') { ri++; break; } }
    } else {
      botPrep({ view: () => g.view(), preview: (...a) => g.preview(...a), execute: exec }, c, 'maze', { towersFirstUntilWave: 1 });
      exec({ kind: 'startCombat', commandId: `start-${w}` });
    }
    for (let n = 0; n < 200_000 && g.view().phase === 'combat'; n++) {
      events.push(...g.advance(frame.dt, frame.speed));
      if (frame.view) g.view();
    }
  }
  const save: SaveData = g.snapshot();
  return { cmds, log, events, save, view: g.view() };
}

describe('VIS-09 ② 프레임 간격·배속·view 호출과 무관한 결과', () => {
  const cases: [string, number, number][] = [['1-9', 3, 8], ['2-9', 7, 8], ['2-3', 11, 7]];
  for (const [stage, seed, waves] of cases) {
    it(`${stage} seed ${seed}: 1/60초·1배속·view 매 프레임 = 1/30초·2배속·view 없음 = 1/120초·2배속`, () => {
      const a = playStage(stage, seed, waves, { dt: 1 / 60, speed: 1, view: true });
      expect(a.events.length).toBeGreaterThan(100);
      const b = playStage(stage, seed, waves, { dt: 1 / 30, speed: 2, view: false }, a.cmds);
      const d = playStage(stage, seed, waves, { dt: 1 / 120, speed: 2, view: true }, a.cmds);
      for (const x of [b, d]) {
        expect(x.cmds).toEqual(a.cmds);
        expect(x.log).toEqual(a.log);
        expect(x.events).toEqual(a.events);
        expect(x.save).toEqual(a.save);
        expect(x.view).toEqual(a.view);
      }
    }, 120_000);
  }
  it('같은 seed에서 봇(=같은 입력)은 같은 명령을 낸다 — 기록을 다시 돌리지 않아도 같다(commandId 번호만 다름)', () => {
    const a = playStage('2-9', 7, 3, { dt: 1 / 60, speed: 1, view: true });
    const b = playStage('2-9', 7, 3, { dt: 1 / 45, speed: 2, view: false });
    const strip = (cs: Command[]) => cs.map(({ commandId: _id, ...rest }) => rest);
    expect(strip(b.cmds)).toEqual(strip(a.cmds));
    expect(b.events).toEqual(a.events);
    expect(b.view).toEqual(a.view);
  }, 60_000);
});
