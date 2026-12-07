// M2 1-E6: 강화 3단계 — 필요량(재료·조각 대신·골드), 효과 배율(공격탑·지원·덫·전설), 체크포인트 저장
import { describe, expect, it } from 'vitest';
import { storyService as S, ShopError, contentWithEnhance, gameFactory } from '../src/core';
import type { ProfileData, ResultSummary } from '../src/core/api';
import { createCombat, stepTick, type EnemyRt } from '../src/sim/combat';
import type { DomainEvent } from '../src/core/api';
import type { StructureState } from '../src/core/state';
import type { Content } from '../src/content';
import { content, newGame } from './helpers';
import { makeSave, parseSave, SaveError } from '../src/core/save';
const err2 = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof SaveError ? e.code : String(e); } return null; };

const EP = content.economy!.shop!.enhance.effectPerLevel;
const [K1, K2, K3] = EP.map((e) => 1 + e) as [number, number, number];
const err = (f: () => unknown) => { try { f(); } catch (e) { return e instanceof ShopError ? e.code : String(e); } return null; };
const owner = (over: (p: ProfileData) => void = () => {}): ProfileData => { const p = S.newProfile(); p.wallet!.gold = 10_000; p.shards = 0; over(p); return p; };

describe('강화 필요량 (§5.1)', () => {
  it('희귀 0→1→2→3: 재료 1·2·3, 골드 100·200·300', () => {
    const p = owner((q) => { q.collection.C09 = 2; q.enhance!.C09 = { level: 0, material: 6 }; });
    const seen: [number, number, number][] = [];
    let q = p;
    for (let i = 0; i < 3; i++) {
      const info = S.enhanceInfo!(q, 'C09');
      seen.push([info.level, info.materialNeed, info.gold]);
      q = S.enhance!(q, 'C09').profile;
    }
    expect(seen).toEqual([[0, 1, 100], [1, 2, 200], [2, 3, 300]]);
    expect(q.enhance!.C09).toEqual({ level: 3, material: 0 });
    expect(q.wallet!.gold).toBe(10_000 - 600);
    expect(S.enhanceInfo!(q, 'C09')).toMatchObject({ level: 3, canEnhance: false, reason: 'maxLevel', effect: EP[2], nextEffect: null });
    expect(err(() => S.enhance!(q, 'C09'))).toBe('maxLevel');
  });
  it('전설 재료 1·1·2, 골드 400·800·1200, 일반(기본) 골드 50', () => {
    const p = owner((q) => { q.collection.L04 = 1; q.enhance!.L04 = { level: 2, material: 0 }; });
    expect(S.enhanceInfo!(p, 'L04')).toMatchObject({ materialNeed: 2, gold: 1200 });
    p.enhance!.L04 = { level: 1, material: 0 };
    expect(S.enhanceInfo!(p, 'L04')).toMatchObject({ materialNeed: 1, gold: 800 });
    const c = owner((q) => { q.collection.C03 = 2; });
    expect(S.enhanceInfo!(c, 'C03')).toMatchObject({ rarity: '일반', materialNeed: 1, gold: 50, shardsPerMaterial: 40 });
  });
  it('재료가 모자라면 1장 = 제작값 조각으로 채움(재료 먼저 씀)', () => {
    const p = owner((q) => { q.collection.C09 = 2; q.enhance!.C09 = { level: 1, material: 1 }; q.shards = 150; });
    const info = S.enhanceInfo!(p, 'C09');
    expect(info).toMatchObject({ materialNeed: 2, materialHave: 1, shardsPerMaterial: 100, shardsNeeded: 100, canEnhance: true });
    const r = S.enhance!(p, 'C09');
    expect(r).toMatchObject({ level: 2, usedMaterial: 1, usedShards: 100, gold: 200 });
    expect(r.profile.shards).toBe(50);
    expect(r.profile.enhance!.C09).toEqual({ level: 2, material: 0 });
    expect(S.validateProfile(r.profile)).toEqual([]);
  });
  it('안 가짐·재료(조각 포함) 부족·골드 부족은 거부, 원본 그대로', () => {
    expect(S.enhanceInfo!(owner((q) => { delete q.collection.H01; }), 'H01').reason).toBe('notOwned');
    const p = owner((q) => { q.collection.C09 = 2; q.shards = 99; });
    expect(err(() => S.enhance!(p, 'C09'))).toBe('noMaterial');
    const g = owner((q) => { q.collection.C09 = 2; q.enhance!.C09 = { level: 0, material: 1 }; q.wallet!.gold = 99; });
    expect(err(() => S.enhance!(g, 'C09'))).toBe('noGold');
    expect(g.enhance!.C09).toEqual({ level: 0, material: 1 });
  });
});

describe('강화 효과 (§5.2)', () => {
  const c3 = contentWithEnhance(content, { C03: 3, R04: 2, C09: 1, C10: 3, H02: 3, H03: 1, L04: 3, C01: 3, C11: 3 });
  const card = (c: Content, id: string) => c.cards.get(id)!;
  it('공격탑 피해 +단계3·덫 +단계2(데이터 effectPerLevel), 방벽·전술은 그대로', () => {
    expect(card(c3, 'C03').tower!.damage).toBeCloseTo(card(content, 'C03').tower!.damage * K3, 9);
    expect(card(c3, 'C03').tower!.interval).toBe(card(content, 'C03').tower!.interval);
    expect(card(c3, 'R04').trap!.damage).toBeCloseTo(card(content, 'R04').trap!.damage * K2, 9);
    expect(card(c3, 'C01')).toEqual(card(content, 'C01'));
    expect(card(c3, 'C11')).toEqual(card(content, 'C11'));
  });
  it('지원은 효과 크기 상대값: 동력 간격 0.85 → 1−0.15×1.05, 증폭 +0.5 → ×1.15, 공명 1.3 → 1+0.3×1.15, 용광로 피해·화상', () => {
    expect(card(c3, 'C09').adjacentEffect!.multiplier).toBeCloseTo(1 - 0.15 * K1, 9);
    expect(card(c3, 'C10').adjacentEffect!.add).toBeCloseTo(0.5 * K3, 9);
    expect(card(c3, 'H02').adjacentEffect!.byDistinctTowerKinds![4]).toBeCloseTo(1 + 0.3 * K3, 9);
    expect(card(c3, 'H03').adjacentEffect!.multiplier).toBeCloseTo(1 + 0.25 * K1, 9);
    expect(card(c3, 'H03').adjacentEffect!.burn!.damagePerTick).toBeCloseTo(card(content, 'H03').adjacentEffect!.burn!.damagePerTick * K1, 9);
  });
  it('전설 L04: 켜짐 피해만 +단계3(상대값), 대가(냉각 간격)는 그대로', () => {
    const b = card(content, 'L04').pulseEffect!;
    const e = card(c3, 'L04').pulseEffect!;
    expect(e.damageMultiplier).toBeCloseTo(1 + (b.damageMultiplier - 1) * K3, 9);
    expect(e.offIntervalMultiplier).toBe(b.offIntervalMultiplier);
  });
  it('시뮬레이션: 강화 3 화살탑의 한 방 피해 = 기본 × (1+단계3) (방어 0 적)', () => {
    const hitOnce = (c: Content) => {
      const s = newGame(1).debugState();
      const t: StructureState = { entityId: 'tower-001', cardId: 'C03', anchor: [5, 2], rotation: 0, cells: [[5, 2]], level: 1, originalBuildCost: 2, placedWave: 1 };
      s.structures = [t]; s.coreHp = 1000; s.phase = 'combat';
      const cs = createCombat(c, s);
      cs.schedule = [{ tick: 1e9, enemyId: 'E01' }];
      const d = c.enemies.get('E01')!;
      const e: EnemyRt = { spawnId: 1, enemyId: 'E01', hp: 1e6, maxHp: 1e6, speed: 0, armor: 0, leak: d.leak, slowMultiplier: 1, cell: [5, 3], next: [6, 3], progress: 0, slowAmount: 0, slowUntilTick: 0, spawnIndex: 0 };
      cs.enemies.push(e);
      const ev: DomainEvent[] = [];
      stepTick(c, s, cs, ev);
      return 1e6 - e.hp;
    };
    const base = hitOnce(content);
    expect(base).toBeGreaterThan(0);
    expect(hitOnce(c3)).toBeCloseTo(base * K3, 9);
  });
});

describe('강화 단계는 게임 상태·체크포인트에 저장', () => {
  const sum = (): ResultSummary => ({ result: 'won', reachedWave: 8, maxWave: 8, coreHp: 20, coreMaxHp: 20, totalLeaks: 0, leaksPerWave: [], totalKills: 0, towers: [], byCard: [], slowAssistTotal: 0, deck: { deckId: null, cards: [] }, seed: 1 });
  it('이야기 게임: 덱 카드의 단계만 state.enhance에, 저장 → 복원해도 같은 수치', () => {
    let p = S.newProfile();
    p = S.completeStage(p, '1-1', sum()).profile;
    const deck = p.decks[p.activeDeck]!.cards;
    const inDeck = deck.find((e) => content.cards.get(e.cardId)!.kind === 'tower')!.cardId;
    p.enhance![inDeck] = { level: 2, material: 0 };
    p.enhance!.H01 = { level: 3, material: 0 }; // 덱에 없음
    const g = S.newStageGame(7, p, '1-2');
    expect(g.debugState().enhance).toEqual({ [inDeck]: 2 });
    const save = JSON.stringify(g.snapshot());
    const r = gameFactory.restore(save);
    expect(r.debugState().enhance).toEqual({ [inDeck]: 2 });
    const cOf = (x: unknown) => (x as { content: Content }).content;
    expect(cOf(r).cards.get(inDeck)!.tower!.damage).toBeCloseTo(content.cards.get(inDeck)!.tower!.damage * K2, 9);
    expect(cOf(r).cards.get('H01')).toEqual(content.cards.get('H01'));
  });
  it('잘못된 강화 단계 저장은 invalid_state', () => {
    const st = newGame(1).debugState();
    for (const bad of [{ C03: 9 }, { C03: 0 }, { ZZ9: 1 }] as Record<string, number>[]) {
      const save = makeSave(content, 'PrepCheckpoint', { ...st, enhance: bad }, [], []);
      expect(() => parseSave(content, save)).toThrow(SaveError);
      expect(err2(() => parseSave(content, save))).toBe('invalid_state');
    }
    expect(parseSave(content, makeSave(content, 'PrepCheckpoint', { ...st, enhance: { C03: 3 } }, [], [])).state.enhance).toEqual({ C03: 3 });
  });
});
