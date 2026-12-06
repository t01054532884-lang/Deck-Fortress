// M1 1-C 프로필 모델·덱 편집·스테이지 전투 시작
import { describe, expect, it } from 'vitest';
import { storyService as S, ProfileError, gameFactory } from '../src/core';
import type { ProfileData, SaveData } from '../src/core/api';
import { content } from './helpers';

const code = (fn: () => unknown) => { try { fn(); return 'none'; } catch (e) { return e instanceof ProfileError ? e.code : 'other'; } };

describe('1-C 프로필', () => {
  it('새 프로필: 튜토리얼 10장이 컬렉션·덱 1번, 저장 덱 3개, 덱 칸 10', () => {
    const p = S.newProfile();
    expect(p.collection).toEqual({ C01: 2, C02: 2, C03: 2, C04: 2, C06: 2 });
    expect(p.decks.map((d) => d.name)).toEqual(['덱 1', '덱 2', '덱 3']);
    expect(p.decks[0]!.cards.reduce((a, e) => a + e.count, 0)).toBe(10);
    expect(p.decks[1]!.cards).toEqual([]);
    expect(p).toMatchObject({ activeDeck: 0, deckSlots: 10, stages: {}, tutorialDone: false, schemaVersion: 2 });
    expect(S.checkDeck(p, p.decks[0]!.cards).canStart).toBe(true);
  });
  it('직렬화 → 읽기 왕복', () => {
    const p = S.renameDeck(S.newProfile(), 1, '  미로 덱 ');
    const back = S.parseProfile(S.serializeProfile(p));
    expect(back).toEqual(p);
    expect(back.decks[1]!.name).toBe('미로 덱');
  });
  it('깨진 데이터: JSON 깨짐·스키마·체크섬·형식 오류를 코드로 구분', () => {
    const text = S.serializeProfile(S.newProfile());
    expect(code(() => S.parseProfile(text.slice(0, 30)))).toBe('malformed');
    expect(code(() => S.parseProfile({ ...JSON.parse(text), schemaVersion: 9 }))).toBe('schema_version');
    expect(code(() => S.parseProfile(text.replace('"C01":2', '"C01":9')))).toBe('checksum');
    const noSum = (mut: (p: ProfileData) => void) => { const o = JSON.parse(text); delete o.checksum; mut(o); return o; };
    expect(code(() => S.parseProfile(noSum((p) => { p.collection.Z99 = 1; })))).toBe('invalid');
    expect(code(() => S.parseProfile(noSum((p) => { p.decks.pop(); })))).toBe('invalid');
    expect(code(() => S.parseProfile(noSum((p) => { p.stages['1-1'] = { clears: 1, bestStars: 5 }; })))).toBe('invalid');
    expect(code(() => S.parseProfile(noSum(() => {})))).toBe('none'); // 체크섬 없는 손편집 프로필도 형식만 맞으면 읽음
  });
  it('덱 편집: 칸 수·가진 장수 검사, 저장은 위반 덱도 가능(시작만 막음)', () => {
    let p = S.newProfile();
    p = S.setDeck(p, 1, [{ cardId: 'C01', count: 2 }, { cardId: 'C03', count: 2 }]);
    const r = S.checkDeck(p, p.decks[1]!.cards);
    expect(r).toMatchObject({ canStart: false, total: 4, slots: 10 });
    expect(r.issues.map((i) => i.code)).toContain('deck_size_mismatch');
    const notOwned = S.checkDeck(p, [...p.decks[0]!.cards.filter((e) => e.cardId !== 'C04'), { cardId: 'C05', count: 2 }]);
    expect(notOwned.issues.map((i) => i.code)).toEqual(['not_owned']);
    expect(S.setDeck(p, 0, [{ cardId: 'C01', count: 1 }, { cardId: 'C01', count: 1 }]).decks[0]!.cards).toEqual([{ cardId: 'C01', count: 2 }]);
    expect(() => S.setDeck(p, 3, [])).toThrow();
    expect(S.setActiveDeck(p, 2).activeDeck).toBe(2);
    expect(p.activeDeck).toBe(0); // 원본 불변
  });
});

describe('1-A·1-C 지역 목록·스테이지 전투', () => {
  it('지역 목록: 1-1만 열림, 새 적 표시(1-5 방패체, 1-9 보스), 보상', () => {
    const regions = S.listRegions(S.newProfile());
    const st = regions[0]!.stages;
    expect(st.map((s) => s.unlocked)).toEqual([true, false, false, false, false, false, false, false, false]);
    expect(st[0]).toMatchObject({ id: '1-1', tutorial: true, waves: 4, newEnemies: ['E01', 'E02'] });
    expect(st[4]!.newEnemies).toEqual(['E04']);
    expect(st[8]!.newEnemies).toEqual(['E05']);
    expect(st[8]!.boss).toBe(true);
    expect(st.slice(0, 8).some((s) => s.boss)).toBe(false);
    expect(st[1]!.board).toEqual({ width: 12, height: 8, spawn: [0, 1], core: [11, 6], obstacles: [[5, 0], [5, 1], [6, 6], [6, 7]], spawns: [[0, 1]] });
    expect(st[3]!.waveGroups[5]).toEqual([{ enemyId: 'E03', count: 8 }, { enemyId: 'E01', count: 15 }]);
    expect(st[8]!.reward).toEqual({ cards: [{ cardId: 'R01', name: '관통탑', count: 1 }, { cardId: 'R03', name: '독탑', count: 1 }], deckSlots: 12 });
  });
  it('앞 스테이지를 깨면 다음이 열림', () => {
    const p = S.newProfile();
    p.stages['1-1'] = { clears: 1, bestStars: 2 };
    const st = S.listRegions(p)[0]!.stages;
    expect(st[1]!.unlocked).toBe(true);
    expect(st[2]!.unlocked).toBe(false);
    expect(st[0]).toMatchObject({ cleared: true, bestStars: 2 });
  });
  it('컬렉션 목록: 가진 카드 장수, 없는 카드는 보상 스테이지', () => {
    const c = S.listCollection(S.newProfile());
    expect(c.find((x) => x.cardId === 'C03')).toMatchObject({ owned: 2, rewardFrom: null });
    expect(c.find((x) => x.cardId === 'N02')).toMatchObject({ owned: 0, rewardFrom: '1-6', name: 'I자 방벽' });
    expect(c.find((x) => x.cardId === 'R03')).toMatchObject({ owned: 0, rewardFrom: '1-9' });
  });
  it('스테이지 전투: 그 맵·웨이브로 시작, 1-1은 튜토리얼, 잠긴 스테이지·위반 덱은 오류', () => {
    const p = S.newProfile();
    const g = S.newStageGame(7, p, '1-1');
    expect(g.view()).toMatchObject({ totalWaves: 4, board: { spawn: [0, 3], core: [11, 3] } });
    expect(g.view().tutorial?.step).toBe('selectCard');
    expect(g.view().hand).toHaveLength(5);
    expect(() => S.newStageGame(7, p, '1-2')).toThrow(/잠긴/);
    const bad = S.setDeck(p, 0, [{ cardId: 'C01', count: 2 }]);
    expect(() => S.newStageGame(7, bad, '1-1')).toThrow(/출발할 수 없는 덱/);
  });
  it('스테이지 전투 저장 → 복원하면 같은 스테이지 맵·웨이브', () => {
    const p = S.newProfile();
    p.stages['1-6'] = { clears: 1, bestStars: 1 };
    const g = S.newStageGame(3, p, '1-7');
    const r = gameFactory.restore(JSON.parse(JSON.stringify(g.snapshot())) as SaveData);
    expect(r.view().board).toEqual(g.view().board);
    expect(r.view().totalWaves).toBe(7);
    expect(r.view().nextWave).toEqual(g.view().nextWave);
    expect(content.stages.get('1-7')!.board.obstacles).toHaveLength(9);
  });
  it('기존 G1(기본 덱·8웨이브)은 그대로', () => {
    const g = gameFactory.newGame(1);
    expect(g.view().totalWaves).toBe(8);
    expect(gameFactory.listStarterDecks().map((d) => d.id)).not.toContain('starter-tutorial');
  });
});

describe('1-D 결과 반영', () => {
  const sum = (over: Partial<import('../src/core/api').ResultSummary>): import('../src/core/api').ResultSummary => ({
    result: 'won', reachedWave: 4, maxWave: 4, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1, ...over,
  });
  it('별: ★1 클리어, ★2 HP 50% 이상, ★3 누출 0', () => {
    const p = S.newProfile();
    expect(S.completeStage(p, '1-1', sum({ coreHp: 20, totalLeaks: 0 })).stars).toBe(3);
    expect(S.completeStage(p, '1-1', sum({ coreHp: 10, totalLeaks: 3 })).stars).toBe(2);
    expect(S.completeStage(p, '1-1', sum({ coreHp: 9, totalLeaks: 0 })).stars).toBe(2);
    expect(S.completeStage(p, '1-1', sum({ coreHp: 9, totalLeaks: 1 })).stars).toBe(1);
    expect(S.completeStage(p, '1-1', sum({ result: 'lost', coreHp: 0 })).stars).toBe(0);
  });
  it('첫 클리어: 보상 카드가 컬렉션에, 다음 스테이지 열림, 튜토리얼 끝. 두 번째는 보상 없음', () => {
    const p0 = S.newProfile();
    const c1 = S.completeStage(p0, '1-1', sum({ coreHp: 12, totalLeaks: 2 }));
    expect(c1).toMatchObject({ won: true, firstClear: true, stars: 2, bestStars: 2, unlocked: ['1-2'], deckSlots: { before: 10, after: 10 } });
    expect(c1.rewardCards).toEqual([{ cardId: 'C05', name: '박격포', count: 1, outcomes: ['new'] }]);
    expect(c1.profile.collection.C05).toBe(1);
    expect(c1.profile.tutorialDone).toBe(true);
    expect(p0.collection.C05).toBeUndefined(); // 원본 불변
    const c2 = S.completeStage(c1.profile, '1-1', sum({}));
    expect(c2).toMatchObject({ firstClear: false, rewardCards: [], stars: 3, bestStars: 3, unlocked: [] });
    expect(c2.profile.collection.C05).toBe(1);
    expect(c2.profile.stages['1-1']).toEqual({ clears: 2, bestStars: 3 });
    // 최고 별은 낮아지지 않음
    expect(S.completeStage(c2.profile, '1-1', sum({ coreHp: 5, totalLeaks: 9 })).bestStars).toBe(3);
  });
  it('패배는 기록·보상 없음', () => {
    const p = S.newProfile();
    const r = S.completeStage(p, '1-1', sum({ result: 'lost', coreHp: 0 }));
    expect(r).toMatchObject({ won: false, firstClear: false, rewardCards: [], unlocked: [] });
    expect(r.profile).toEqual(p);
  });
  it('1-9 첫 클리어: 관통탑·독탑, 덱 칸 12 — 지역 1 전체 보상 합계(8 + 보스 2), 각 한 번만', () => {
    let p = S.newProfile();
    for (const id of content.regions[0]!.stageIds) {
      p = S.completeStage(p, id, sum({})).profile;
      p = S.completeStage(p, id, sum({})).profile; // 두 번째 클리어는 보상 없음
    }
    expect(p.deckSlots).toBe(12);
    const total = Object.values(p.collection).reduce((a, b) => a + b, 0);
    expect(total).toBe(10 + 8 + 2);
    expect(p.collection).toMatchObject({ C05: 1, C07: 1, N01: 1, N04: 2, C08: 1, N02: 1, N08: 1, R01: 1, R03: 1 });
  });
  it('실제 전투 결과로 반영(1-1 승리)', () => {
    const p = S.newProfile();
    const g = S.newStageGame(11, p, '1-1');
    g.tutorialInput!({ kind: 'skip' });
    for (let w = 0; w < 6 && g.view().phase === 'prep'; w++) {
      for (const h of g.view().hand) {
        if (!h.playable || content.cards.get(h.cardId)!.kind !== 'tower') continue;
        const c = ([[3, 2], [5, 4], [7, 2], [9, 4], [4, 2], [6, 4]] as [number, number][]).find((x) => g.preview(h.instanceId, x).valid);
        if (c) g.execute({ kind: 'playCard', commandId: `p${w}-${h.instanceId}`, cardInstanceId: h.instanceId, cell: c });
      }
      g.execute({ kind: 'startCombat', commandId: `s${w}` });
      while (g.view().phase === 'combat') g.advance(0.5, 2);
    }
    const s = g.summary!();
    const r = S.completeStage(p, '1-1', s);
    expect(r.won).toBe(s.result === 'won');
    if (r.won) expect(r.profile.collection.C05).toBe(1);
  });
});

describe('M1 기준 덱(밸런스용)', () => {
  it('각 스테이지 기준 덱은 그 시점 컬렉션으로 story 규칙을 통과', async () => {
    const { M1_STAGE_DECKS } = await import('./balance/m1-decks');
    let p = S.newProfile();
    const sumWin = { result: 'won' as const, reachedWave: 1, maxWave: 1, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1 };
    for (const id of content.regions[0]!.stageIds) {
      const r = S.checkDeck(p, M1_STAGE_DECKS[id]!);
      expect({ id, ok: r.canStart, issues: r.issues }).toEqual({ id, ok: true, issues: [] });
      p = S.completeStage(p, id, sumWin).profile;
    }
  });
});

describe('2팀 요청: 장애물 뷰·newStageGame 타입', () => {
  it('view().board.obstacles = 스테이지 장애물, instrumentGame에 형변환 없이 넘김', async () => {
    const { instrumentGame, TelemetryRecorder } = await import('../src/core/telemetry');
    const p = S.newProfile();
    p.stages['1-6'] = { clears: 1, bestStars: 1 };
    const g = S.newStageGame(1, p, '1-7');
    expect(g.view().board.obstacles).toEqual(content.stages.get('1-7')!.board.obstacles);
    const ig = instrumentGame(g, new TelemetryRecorder(content, { runId: 'r', build: 'b', platform: 'p', now: () => '' }), { seed: 1 });
    expect(ig.view().totalWaves).toBe(7);
    expect(gameFactory.newGame(1).view().board.obstacles).toEqual([]);
  });
});
