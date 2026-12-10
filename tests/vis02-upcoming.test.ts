// VIS-02 V2-b: 전투 중 다음 웨이브 1줄 — view().upcomingWave(추가 필드). 상태·저장·결정성은 그대로.
import { describe, expect, it } from 'vitest';
import { DeckFortressGame } from '../src/core/game';
import { contentForStage } from '../src/core/stage';
import { makeSave } from '../src/core/save';
import { content, gameFromState } from './helpers';
import { M2_STAGE_DECKS } from './balance/m1-decks';

const groups = (c: typeof content, wave: number) => c.waves[wave - 1]!.groups.map((g) => ({ enemyId: g.enemyId, count: g.count }));

describe('VIS-02 upcomingWave', () => {
  it('준비 단계에는 없고(nextWave 사용), 전투 중에는 다음 웨이브 번호·구성', () => {
    const g = DeckFortressGame.create(content, 3);
    expect(g.view().upcomingWave).toBeUndefined();
    expect(g.view().nextWave).toEqual(groups(content, 1));
    g.execute({ kind: 'startCombat', commandId: 's1' });
    g.advanceTicks(5);
    const v = g.view();
    expect(v.phase).toBe('combat');
    expect(v.nextWave).toEqual([]);
    expect(v.upcomingWave).toEqual({ wave: 2, groups: groups(content, 2) });
  });

  it('전투 중 저장 뒤 다시 열면(일시정지) 그대로 있음', () => {
    const g = DeckFortressGame.create(content, 3);
    g.execute({ kind: 'startCombat', commandId: 's1' });
    g.advanceTicks(5);
    const r = DeckFortressGame.restore(content, g.snapshot());
    expect(r.view().phase).toBe('paused');
    expect(r.view().upcomingWave).toEqual({ wave: 2, groups: groups(content, 2) });
  });

  it('마지막 웨이브 전투 중이면 없음(maxWave 옵션 포함)', () => {
    const last = content.waves.length;
    const g = gameFromState((s) => { s.wave = last; });
    g.execute({ kind: 'startCombat', commandId: 's1' });
    expect(g.view().phase).toBe('combat');
    expect(g.view().upcomingWave).toBeUndefined();
    const one = DeckFortressGame.create(content, 3, content.starterDeck, { maxWave: 1 });
    one.execute({ kind: 'startCombat', commandId: 's1' });
    expect(one.view().upcomingWave).toBeUndefined();
  });

  it('입구 2개 스테이지(2-9)는 묶음마다 spawn 번호, 결과 단계에는 없음', () => {
    const c = contentForStage(content, '2-9');
    const g = DeckFortressGame.create(c, 1, M2_STAGE_DECKS['2-9']!, { skipDeckRules: true });
    g.execute({ kind: 'startCombat', commandId: 's1' });
    const u = g.view().upcomingWave!;
    expect(u.wave).toBe(2);
    expect(u.groups).toEqual(c.waves[1]!.groups.map((x) => ({ enemyId: x.enemyId, count: x.count, spawn: x.spawn })));
    for (let n = 0; n < 200_000 && g.view().phase === 'combat'; n++) g.advanceTicks(1);
    expect(['prep', 'lost', 'won', 'encounterLost', 'encounterWon']).toContain(g.view().phase);
    if (g.view().phase !== 'combat' && g.view().phase !== 'paused') expect(g.view().upcomingWave).toBeUndefined();
  });

  it('읽기만 한다: 뷰를 읽어도 저장·이벤트가 같다', () => {
    const run = (read: boolean) => {
      const g = DeckFortressGame.create(content, 9);
      g.execute({ kind: 'startCombat', commandId: 's1' });
      const ev = [];
      for (let i = 0; i < 400; i++) { ev.push(...g.advanceTicks(1)); if (read) g.view().upcomingWave; }
      return { ev, save: g.snapshot() };
    };
    expect(run(true)).toEqual(run(false));
    // 저장(SaveData)에 새 필드가 들어가지 않는다
    expect(JSON.stringify(makeSave(content, 'PrepCheckpoint', DeckFortressGame.create(content, 9).debugState(), [], []))).not.toContain('upcomingWave');
  });
});
