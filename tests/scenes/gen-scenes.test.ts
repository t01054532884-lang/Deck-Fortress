// VIS-09 부하 재현 장면 만들기: src/content/scenes/*.json. 콘텐츠 버전이 바뀌면 다시 만든다.
// 실행: npm run scenes   (= vitest run tests/scenes --mode scenes)
import { describe, expect, it } from 'vitest';
import { DeckFortressGame } from '../../src/core/game';
import { makeSave } from '../../src/core/save';
import { contentForStage } from '../../src/core/stage';
import { LOAD_SCENE_FORMAT, type LoadSceneFile } from '../../src/core/loadScene';
import type { Cell } from '../../src/core/api';
import { botPrep } from '../../src/sim/bots';
import { content } from '../helpers';
import { M2_STAGE_DECKS } from '../balance/m1-decks';

const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const RUN = import.meta.env.MODE === 'scenes' || !!env.SCENES;
const OUT = 'src/content/scenes';

/** QA-036: 기본 맵(시드 36), 경로(3행) 양옆 2·4행 x=1..10에 공격 타워 20기(화살·화염·박격·서리 5기씩), 적 60 유지, 2배속 */
export function qa036Scene(): LoadSceneFile {
  const TOWERS = ['C03', 'C04', 'C05', 'C06'];
  const s = DeckFortressGame.create(content, 36).debugState();
  const cells: Cell[] = [];
  for (let x = 1; x <= 10; x++) cells.push([x, 2], [x, 4]);
  s.structures = cells.map((cell, i) => ({
    entityId: `tower-${String(i + 1).padStart(3, '0')}`, cardId: TOWERS[i % 4]!, anchor: cell, rotation: 0, cells: [cell],
    level: 1, originalBuildCost: content.cards.get(TOWERS[i % 4]!)!.cost, placedWave: 1,
  }));
  s.entitySeq = 20;
  s.coreHp = 1e9;
  s.coreMaxHp = 1e9;
  return {
    format: LOAD_SCENE_FORMAT, version: 1, id: 'qa036', title: 'QA-036 적 60·타워 20·2배속',
    note: '기본 맵 seed 36. 공격 타워 20기(C03·C04·C05·C06 5기씩)가 길 양옆에 있고, 적 60마리(P0 적 순환, 체력 1e9)를 계속 유지한다. 기지 HP 1e9라 끝나지 않는다. 목표: 아이폰 60초 p95 프레임 간격 20ms 이하',
    contentVersion: content.contentVersion, speed: 2, measureSeconds: 60,
    save: makeSave(content, 'PrepCheckpoint', s, [], []),
    keepAlive: { count: 60, enemyIds: [...content.balance.scope.P0EnemyIds], hp: 1e9, warmupTicks: 400 },
  };
}

/** M2 보스: 2-9 기준 덱, 미로 봇(첫 웨이브 탑 먼저)으로 W1~W7을 실제로 깬 뒤 W8(E07 균열 군주) 준비 상태 */
export function bossScene(): LoadSceneFile {
  const c = contentForStage(content, '2-9');
  for (let seed = 1; seed <= 200; seed++) {
    const g = DeckFortressGame.create(c, seed, M2_STAGE_DECKS['2-9']!, { skipDeckRules: true });
    for (let w = 0; w < c.waves.length - 1 && g.view().phase === 'prep'; w++) {
      botPrep(g, c, 'maze', { towersFirstUntilWave: 1 });
      g.execute({ kind: 'startCombat', commandId: `s${w}` });
      for (let n = 0; n < 200_000 && g.view().phase === 'combat'; n++) g.advanceTicks(1);
    }
    const v = g.view();
    if (v.phase !== 'prep' || v.wave !== c.waves.length) continue;
    botPrep(g, c, 'maze', { towersFirstUntilWave: 1 });
    // 보스전이 끝까지 가는지(중간에 지지 않는지)는 열어서 확인 — 여기선 W8 준비 상태만 저장
    return {
      format: LOAD_SCENE_FORMAT, version: 1, id: 'm2-boss-2-9', title: 'M2 보스 2-9 W8 균열 군주',
      note: `2-9(입구 2개) 기준 덱, 미로 봇이 W1~W7을 실제로 깬 판(seed ${seed})의 W8 준비 완료 상태. 열면 바로 보스 웨이브가 시작된다(도약·소환·잡몹 포함). 2배속 60초`,
      contentVersion: content.contentVersion, speed: 2, measureSeconds: 60,
      save: g.snapshot(),
    };
  }
  throw new Error('W8까지 간 판 없음');
}

describe.skipIf(!RUN)('VIS-09 부하 장면 만들기', () => {
  it('qa036·m2-boss-2-9', async () => {
    const fsName = 'node:fs';
    const fs = await import(/* @vite-ignore */ fsName);
    fs.mkdirSync(OUT, { recursive: true });
    for (const sc of [qa036Scene(), bossScene()]) {
      fs.writeFileSync(`${OUT}/${sc.id}.json`, JSON.stringify(sc, null, 1) + '\n');
      console.log('장면', sc.id, sc.contentVersion);
    }
    expect(true).toBe(true);
  }, 600_000);
});
