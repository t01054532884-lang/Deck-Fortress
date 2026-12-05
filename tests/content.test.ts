import { describe, expect, it } from 'vitest';
import { checkDeck, ContentError, defaultContent, loadContent, RAW_DEFAULT_CONTENT } from '../src/content';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

describe('콘텐츠 로드·검증', () => {
  it('기본 데이터가 오류 없이 로드된다(8웨이브, 카드 19종 중 사용 가능 16종, 적 5종)', () => {
    const c = defaultContent();
    expect(c.waves).toHaveLength(8);
    expect(c.cards.size).toBe(19);
    expect(c.usableCardIds.size).toBe(16);
    expect(c.enemies.size).toBe(5);
    expect(c.board).toMatchObject({ width: 12, height: 8, spawn: [0, 3], core: [11, 3] });
    expect(c.cards.get('C02')!.rotatable).toBe(true);
    expect(c.cards.get('C05')!.tower!.impactDelay).toBe(0.4);
  });

  it('중복 카드 ID를 거절한다', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.cards as unknown[]).push(clone((raw.cards as unknown[])[0]));
    expect(() => loadContent(raw)).toThrow(/C01: 중복 ID/);
  });

  it('없는 적·카드 참조(미참조)를 거절한다', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.waves as { groups: unknown[][] }[])[0]!.groups[0]![0] = 'E99';
    (raw.starterDeck as { cards: { cardId: string }[] }).cards[0]!.cardId = 'C99';
    try {
      loadContent(raw);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError);
      const issues = (e as ContentError).issues.join('\n');
      expect(issues).toMatch(/없는 적 E99/);
      expect(issues).toMatch(/없는 카드 C99/);
    }
  });

  it('웨이브 count와 그룹 합 불일치를 거절한다', () => {
    const raw = clone(RAW_DEFAULT_CONTENT);
    (raw.waves as { count: number }[])[0]!.count = 9;
    expect(() => loadContent(raw)).toThrow(/count 9/);
  });
});

describe('출발 덱 규칙', () => {
  const c = defaultContent();

  it('QA-001 기본 덱: 12장, 공격6·건설4·전술2, 평균비용 2.0', () => {
    const r = checkDeck(c, c.starterDeck);
    expect(r.summary.total).toBe(12);
    expect(r.summary.byKind).toMatchObject({ tower: 6, construction: 4, tactic: 2 });
    expect(r.summary.averageCost).toBeCloseTo(2.0, 10);
    expect(r.canDepart).toBe(true);
  });

  it('QA-002 같은 ID 4장 / 11장이면 출발 불가, 위반 규칙 표시', () => {
    const four = c.starterDeck.map((e) => (e.cardId === 'C01' ? { ...e, count: 4 } : e));
    const r4 = checkDeck(c, four);
    expect(r4.canDepart).toBe(false);
    expect(r4.issues.map((i) => i.code)).toContain('too_many_copies');
    const eleven = c.starterDeck.map((e) => (e.cardId === 'C01' ? { ...e, count: 2 } : e));
    const r11 = checkDeck(c, eleven);
    expect(r11.canDepart).toBe(false);
    expect(r11.issues.map((i) => i.code)).toEqual(['deck_too_small']);
  });

  it('QA-003 전술5 / 공격3 / 건설1 각각 검출, 저장과 출발 분리', () => {
    const base = new Map(c.starterDeck.map((e) => [e.cardId, e.count]));
    const deck = (over: Record<string, number>) => [...new Map([...base, ...Object.entries(over)])].map(([cardId, count]) => ({ cardId, count })).filter((e) => e.count > 0);
    const tactics = checkDeck(c, deck({ C07: 3, C08: 2 }));
    expect(tactics.issues.map((i) => i.code)).toEqual(['too_many_tactics']);
    const attack = checkDeck(c, deck({ C03: 0, C01: 3, C07: 3, C08: 3 }));
    expect(attack.issues.map((i) => i.code)).toContain('too_few_attack');
    const build = checkDeck(c, deck({ C01: 0, C02: 1, C03: 3, C06: 3, C05: 3 }));
    expect(build.issues.map((i) => i.code)).toEqual(['too_few_construction']);
    for (const r of [tactics, attack, build]) {
      expect(r.canSave).toBe(true);
      expect(r.canDepart).toBe(false);
    }
  });
});
