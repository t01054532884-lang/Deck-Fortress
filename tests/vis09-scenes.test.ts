// VIS-09 부하 재현 장면(src/content/scenes): 지금 콘텐츠로 열리는지, 장면이 약속한 부하가 나오는지, 두 번 열어도 같은지.
// 콘텐츠 버전이 바뀌어 실패하면: npm run scenes 로 다시 만든다.
import { describe, expect, it } from 'vitest';
import { openLoadScene, LoadSceneError, type LoadSceneFile } from '../src/core/loadScene';
import type { DomainEvent } from '../src/core/api';
import { content } from './helpers';
import qa036 from '../src/content/scenes/qa036.json';
import boss from '../src/content/scenes/m2-boss-2-9.json';

const QA = qa036 as unknown as LoadSceneFile;
const BOSS = boss as unknown as LoadSceneFile;

function run(scene: LoadSceneFile, seconds: number, fps = 60) {
  const r = openLoadScene(content, scene);
  const events: DomainEvent[] = [];
  let maxAlive = 0;
  for (let f = 0; f < seconds * fps && r.game.view().phase === 'combat'; f++) {
    events.push(...r.game.advance(1 / fps, scene.speed));
    r.afterAdvance();
    maxAlive = Math.max(maxAlive, r.game.view().enemies.length);
  }
  return { r, events, maxAlive };
}

describe('VIS-09 부하 장면', () => {
  it('두 장면 모두 지금 콘텐츠 버전(다르면 npm run scenes)', () => {
    expect(QA.contentVersion).toBe(content.contentVersion);
    expect(BOSS.contentVersion).toBe(content.contentVersion);
  });
  it('QA-036: 타워 20기, 적 60 유지, 2배속, 끝나지 않음', () => {
    const { r, maxAlive } = run(QA, 10);
    const v = r.game.view();
    expect(v.structures).toHaveLength(20);
    expect(v.phase).toBe('combat');
    expect(maxAlive).toBe(60);
    expect(v.enemies.length).toBe(60);
    expect(QA.speed).toBe(2);
  });
  it('M2 보스: 2-9 W8 보스 웨이브가 시작되고 보스가 나온다, 두 번 열면 같은 이벤트', () => {
    const a = run(BOSS, 40);
    expect(a.r.game.view().board.spawns).toHaveLength(2);
    expect(a.events.some((e) => e.type === 'enemySpawned' && e.enemyId === 'E07')).toBe(true);
    const b = run(BOSS, 40, 30);
    expect(b.events).toEqual(a.events);
  }, 60_000);
  it('형식·콘텐츠 버전이 다르면 열지 않음(LoadSceneError)', () => {
    const code = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof LoadSceneError ? e.code : String(e); } return null; };
    expect(code(() => openLoadScene(content, { ...QA, contentVersion: 'old' }))).toBe('content_version');
    expect(code(() => openLoadScene(content, { ...QA, format: 'x' } as unknown as LoadSceneFile))).toBe('format');
  });
});
