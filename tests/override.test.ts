import { describe, expect, it } from 'vitest';
import { applyContentOverride, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';

describe('콘텐츠 override(밸런스 시험용)', () => {
  it('카드·적 수치 덮어쓰기, 원본 RAW는 그대로', () => {
    const base = loadContent(RAW_DEFAULT_CONTENT);
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { cards: { C05: { damage: 7 } }, enemies: { E03: { hp: 99 } } }));
    expect(c.cards.get('C05')!.tower!.damage).toBe(7);
    expect(c.enemies.get('E03')!.hp).toBe(99);
    expect(loadContent(RAW_DEFAULT_CONTENT).cards.get('C05')!.tower!.damage).toBe(base.cards.get('C05')!.tower!.damage);
  });
  it('웨이브 마릿수 배율(내림)은 fromWave부터, count 자동 재계산', () => {
    const base = loadContent(RAW_DEFAULT_CONTENT);
    const c = loadContent(applyContentOverride(RAW_DEFAULT_CONTENT, { waveCountMultiplier: { k: 1.5, fromWave: 4 } }));
    expect(c.waves[2]!.count).toBe(base.waves[2]!.count);
    for (const i of [3, 6, 7]) expect(c.waves[i]!.groups.map((g) => g.count)).toEqual(base.waves[i]!.groups.map((g) => Math.max(1, Math.floor(g.count * 1.5))));
    expect(c.waves[7]!.count).toBe(c.waves[7]!.groups.reduce((s, g) => s + g.count, 0));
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
