import { describe, expect, it } from 'vitest';
import { applyContentOverride, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';

describe('콘텐츠 override(밸런스 시험용)', () => {
  it('카드·적 수치 덮어쓰기, 원본 RAW는 그대로', () => {
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { C05: { damage: 12 } }, enemies: { E03: { hp: 150 } } }));
    expect(c.cards.get('C05')!.tower!.damage).toBe(12);
    expect(c.enemies.get('E03')!.hp).toBe(150);
    expect(loadContent(RAW_DEFAULT_CONTENT).cards.get('C05')!.tower!.damage).toBe(16);
  });
  it('웨이브 마릿수 배율(내림)은 fromWave부터, count 자동 재계산', () => {
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { waveCountMultiplier: { k: 1.5, fromWave: 4 } }));
    expect(c.waves[2]!.count).toBe(10);
    expect(c.waves[3]!.groups.map((g) => g.count)).toEqual([4, 12]);
    expect(c.waves[6]!.groups.map((g) => g.count)).toEqual([10, 18]);
    expect(c.waves[7]!.count).toBe(48);
  });
  it('웨이브 그룹 교체·없는 ID는 오류', () => {
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { waves: { 5: { groups: [['E01', 30, 0.4]] } } }));
    expect(c.waves[4]!.count).toBe(30);
    expect(() => applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { C99: { damage: 1 } } })).toThrow(/없는 카드 C99/);
  });
  it('틱으로 안 나눠떨어지는 값은 로더가 거절(R-08 유지)', () => {
    expect(() => loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { C05: { interval: 2.33 } } }))).toThrow(/나눠떨어지지 않음/);
  });
});
