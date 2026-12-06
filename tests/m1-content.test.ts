// M1 1-A(스테이지·맵 로더)·1-B(story 덱 규칙)
import { describe, expect, it } from 'vitest';
import { applyContentOverride, checkDeck, ContentError, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';
import { content } from './helpers';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('1-A 스테이지·맵', () => {
  it('지역 1·2 스테이지 9개씩, 맵 18개 + 기본 M01, 테스트 스테이지 G1', () => {
    expect(content.regions.map((r) => [r.id, r.stageIds.length])).toEqual([['R1', 9], ['R2', 9]]);
    expect(content.regions[0]!.stageIds).toEqual(['1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9']);
    expect(content.maps.size).toBe(19);
    const g1 = content.stages.get('G1')!;
    expect(g1).toMatchObject({ regionId: null, mapId: 'M01', deckRule: 'prototype' });
    expect(g1.waves).toBe(content.waves); // 기존 8웨이브 그대로
  });
  it('스테이지 웨이브 수·보급·보상(표 §3.2)', () => {
    const counts = content.regions[0]!.stageIds.map((id) => content.stages.get(id)!.waves.length);
    expect(counts).toEqual([4, 5, 5, 6, 6, 7, 7, 8, 8]);
    const s9 = content.stages.get('1-9')!;
    // 마지막 웨이브: 보스 1마리가 먼저, 그 뒤 호위 중갑·그림자(마릿수는 밸런스로 조정 — m1-002 B+2c+28a)
    expect(s9.waves[7]!.groups.map((g) => g.enemyId)).toEqual(['E05', 'E03', 'E01']);
    expect(s9.waves[7]!.groups[0]!.count).toBe(1);
    expect(s9.reward).toEqual({ cards: [{ cardId: 'R01', count: 1 }, { cardId: 'R03', count: 1 }], deckSlots: 12 });
    expect(content.stages.get('1-6')!.reward.cards).toEqual([{ cardId: 'N02', count: 1 }]);
    // 보급은 기존 공식(웨이브 번호 기준)
    expect(s9.waves.map((w) => w.supplyIncome)).toEqual([6, 6, 6, 7, 7, 7, 8, 8]);
    expect(content.stages.get('1-1')!.tutorial).toBe(true);
    // 방패체는 1-5부터
    const firstD = content.regions[0]!.stageIds.find((id) => content.stages.get(id)!.waves.some((w) => w.groups.some((g) => g.enemyId === 'E04')));
    expect(firstD).toBe('1-5');
  });
  it('맵 좌표·장애물(표 §3.1)', () => {
    const b = content.stages.get('1-7')!.board;
    expect(b).toMatchObject({ width: 12, height: 8, spawn: [0, 6], core: [11, 1] });
    expect(b.obstacles).toHaveLength(9);
  });
  it('잘못된 맵: 길 없음·보드 밖 장애물·입구 위 장애물은 오류', () => {
    const bad = (mut: (m: { obstacles: number[][]; spawns: number[][] }) => void, msg: RegExp) => {
      const raw = clone(RAW_DEFAULT_CONTENT);
      mut((raw.maps as { obstacles: number[][]; spawns: number[][] }[])[0]!);
      expect(() => loadContent(raw)).toThrow(msg);
    };
    bad((m) => { m.obstacles = Array.from({ length: 8 }, (_, y) => [6, y]); }, /길이 없음/);
    bad((m) => { m.obstacles = [[12, 0]]; }, /보드 밖/);
    bad((m) => { m.obstacles = [m.spawns[0]!]; }, /입구\/기지 위/);
  });
  it('없는 맵·없는 보상 카드·없는 적은 오류', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    const st = (raw.stages as { regions: { stages: { mapId: string; firstClearReward: { cards: { cardId: string }[] }; waves: { groups: unknown[][] }[] }[] }[] }).regions[0]!.stages;
    st[0]!.mapId = 'R9-9';
    st[1]!.firstClearReward.cards[0]!.cardId = 'Z99';
    st[2]!.waves[0]!.groups[0]![0] = 'E77';
    try { loadContent(raw); expect.unreachable(); } catch (e) {
      const all = (e as ContentError).issues.join('\n');
      expect(all).toMatch(/없는 맵 R9-9/);
      expect(all).toMatch(/보상에 없는 카드 Z99/);
      expect(all).toMatch(/없는 적 E77/);
    }
  });
  it('override로 스테이지 수치를 바꿀 수 없어도 기존 G1 콘텐츠는 그대로(회귀)', () => {
    expect(loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, {})).waves).toEqual(content.waves);
  });
});

describe('1-B story 덱 규칙', () => {
  const tut = content.starterDecks.get('starter-tutorial')!;
  const owned = Object.fromEntries(tut.cards.map((e) => [e.cardId, e.count]));
  it('튜토리얼 덱: 10장, story 규칙(칸 10) 통과, G1 덱 목록에는 없음', () => {
    expect(tut.deckRule).toBe('story');
    expect(checkDeck(content, tut.cards, { rule: 'story', slots: 10, owned }).canDepart).toBe(true);
  });
  it('정확한 크기: 9장·11장이면 deck_size_mismatch', () => {
    const nine = tut.cards.map((e) => (e.cardId === 'C01' ? { ...e, count: 1 } : e));
    const r = checkDeck(content, nine, { rule: 'story', slots: 10 });
    expect(r.issues.map((i) => i.code)).toEqual(['deck_size_mismatch']);
    expect(r.issues[0]!.message).toBe('덱은 정확히 10장이어야 해요 (지금 9장)');
    expect(checkDeck(content, tut.cards, { rule: 'story', slots: 12 }).issues.map((i) => i.code)).toEqual(['deck_size_mismatch']);
  });
  it('같은 카드 3장 → too_many_copies(story 최대 2)', () => {
    const d = [{ cardId: 'C01', count: 3 }, { cardId: 'C02', count: 1 }, { cardId: 'C03', count: 2 }, { cardId: 'C04', count: 2 }, { cardId: 'C06', count: 2 }];
    expect(checkDeck(content, d, { rule: 'story', slots: 10 }).issues.map((i) => i.code)).toEqual(['too_many_copies']);
  });
  it('가진 장수보다 많이 넣으면 not_owned', () => {
    const d = tut.cards.map((e) => (e.cardId === 'C04' ? { cardId: 'C05', count: 2 } : e));
    const r = checkDeck(content, d, { rule: 'story', slots: 10, owned: { ...owned, C05: 1 } });
    expect(r.issues).toEqual([{ code: 'not_owned', cardId: 'C05', message: '박격포: 가진 장수보다 많이 넣었어요 (가짐 1장)' }]);
  });
  it('전설 2장 → too_many_legendary(데이터 전설 등급 검사)', () => {
    // 카드 등급만 바꾸면 상점 풀(일반 C07·C08) 검사에 걸리므로 economy는 골드만 둔다
    const raw2 = applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { C07: { rarity: '전설' }, C08: { rarity: '전설' } } });
    const c2 = loadContent({ ...raw2, economy: { gold: (RAW_DEFAULT_CONTENT.economy as { gold: unknown }).gold } });
    const d = [...tut.cards.filter((e) => e.cardId !== 'C02'), { cardId: 'C07', count: 1 }, { cardId: 'C08', count: 1 }];
    expect(checkDeck(c2, d, { rule: 'story', slots: 10 }).issues.map((i) => i.code)).toEqual(['too_many_legendary']);
  });
  it('prototype 규칙은 그대로(12~18장, 같은 카드 3장)', () => {
    expect(checkDeck(content, content.starterDeck).canDepart).toBe(true);
    expect(checkDeck(content, tut.cards).issues.map((i) => i.code)).toEqual(['deck_too_small']);
  });
});
