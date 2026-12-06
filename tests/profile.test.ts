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
    expect(p).toMatchObject({ activeDeck: 0, deckSlots: 10, stages: {}, tutorialDone: false, schemaVersion: 1 });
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
