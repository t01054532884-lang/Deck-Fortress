// M1 화면 뼈대용 목업 데이터(1팀 1-A 스테이지·1-C 프로필이 오기 전까지 임시).
// 출처: docs/plan/M1-착수-준비.md §3(초안 수치). 1팀 stages.json·parseProfile이 오면 이 파일 대신 그쪽 뷰를 쓴다.
// 화면 코드는 아래 StageView / ProfileView 모양만 본다 → 연결 때 어댑터만 바꾸면 된다.

export interface StageView {
  id: string;            // '1-1'
  name: string;
  entry: [number, number];
  base: [number, number];
  obstacles: [number, number][];
  waves: string[];       // 초안 표기 '4c+12a' (a=E01 b=E02 c=E03 d=E04 B=E05)
  rewardCards: string[]; // 첫 클리어 카드
  rewardSlots?: number;  // 첫 클리어 뒤 덱 칸
  boss?: boolean;
}

export type CardCounts = Record<string, number>;
export interface SavedDeck { name: string; cards: CardCounts }

export interface ProfileView {
  /** 스테이지별 최고 별(0 = 아직 못 깸, 키 없음 = 기록 없음) */
  stars: Record<string, number>;
  deckSlots: number;
  /** 가진 카드 복사본 수 */
  collection: CardCounts;
  /** 저장 덱 3개 */
  decks: SavedDeck[];
  /** 사용 중인 저장 덱 번호(0~2) */
  activeDeck: number;
}

/** 명세 §2.1 튜토리얼 덱: 방벽·ㄴ자 방벽·화살탑·화염탑·서리탑 ×2 */
export const TUTORIAL_DECK: CardCounts = { C01: 2, C02: 2, C03: 2, C04: 2, C06: 2 };

export function newMockProfile(): ProfileView {
  return {
    stars: {}, deckSlots: 10, collection: { ...TUTORIAL_DECK },
    decks: [{ name: '튜토리얼 덱', cards: { ...TUTORIAL_DECK } }, { name: '덱 2', cards: {} }, { name: '덱 3', cards: {} }],
    activeDeck: 0,
  };
}

/** 목업 프로필 직렬화(1팀 makeProfile/parseProfile 전까지). 깨지거나 필드가 없으면 기본값으로 채운다. */
export function parseMockProfile(text: string | null): ProfileView {
  const d = newMockProfile();
  if (!text) return d;
  try {
    const o = JSON.parse(text) as Partial<ProfileView>;
    const decks = Array.isArray(o.decks) && o.decks.length === 3 ? o.decks.map((k) => ({ name: String(k.name ?? ''), cards: { ...(k.cards ?? {}) } })) : d.decks;
    return {
      stars: { ...(o.stars ?? {}) }, deckSlots: o.deckSlots ?? 10,
      collection: o.collection ? { ...o.collection } : d.collection,
      decks, activeDeck: o.activeDeck !== undefined && o.activeDeck >= 0 && o.activeDeck < 3 ? o.activeDeck : 0,
    };
  } catch {
    return d;
  }
}
export const serializeMockProfile = (p: ProfileView): string => JSON.stringify({ mock: true, schemaVersion: 0, ...p });

/** 목업 첫 클리어: 별 기록 + (처음이면) 보상 카드·덱 칸. 1팀 1-D 결과 계산으로 바뀐다. */
export function mockClear(p: ProfileView, s: StageView, starsGot: number): { first: boolean } {
  const first = !((p.stars[s.id] ?? 0) > 0);
  p.stars[s.id] = Math.max(p.stars[s.id] ?? 0, starsGot);
  if (first) {
    for (const c of s.rewardCards) p.collection[c] = (p.collection[c] ?? 0) + 1;
    if (s.rewardSlots) p.deckSlots = Math.max(p.deckSlots, s.rewardSlots);
  }
  return { first };
}

const ENEMY_OF: Record<string, string> = { a: 'E01', b: 'E02', c: 'E03', d: 'E04', B: 'E05' };

/** '4c+12a' → [{enemy:'E03',count:4},{enemy:'E01',count:12}] */
export function parseWave(w: string): { enemy: string; count: number }[] {
  return w.split('+').map((t) => {
    const m = /^(\d*)([a-zA-Z])$/.exec(t.trim());
    return m ? { enemy: ENEMY_OF[m[2]!] ?? m[2]!, count: m[1] ? Number(m[1]) : 1 } : { enemy: t, count: 0 };
  });
}

/** 스테이지에 나오는 적 종류(첫 등장 순서) */
export const stageEnemies = (s: StageView): string[] => [...new Set(s.waves.flatMap((w) => parseWave(w).map((p) => p.enemy)))];

const rng = (a: number, b: number, y: number): [number, number][] => Array.from({ length: b - a + 1 }, (_, i) => [a + i, y]);

export const MOCK_STAGES: StageView[] = [
  { id: '1-1', name: '첫 성벽', entry: [0, 3], base: [11, 3], obstacles: [], waves: ['6a', '8a', '6b', '12a'], rewardCards: ['C05'] },
  { id: '1-2', name: '비탈길', entry: [0, 1], base: [11, 6], obstacles: [[5, 0], [5, 1], [6, 6], [6, 7]], waves: ['6a', '10a', '8b', '2c+8a', '16a'], rewardCards: ['C07'] },
  { id: '1-3', name: '두 바위', entry: [0, 3], base: [11, 4], obstacles: [[4, 0], [4, 1], [4, 2], [7, 5], [7, 6], [7, 7]], waves: ['8a', '10b', '3c+10a', '20a', '12b+3c'], rewardCards: ['N01'] },
  { id: '1-4', name: '좁은 목', entry: [0, 4], base: [11, 3], obstacles: [[6, 0], [6, 1], [6, 2], [6, 5], [6, 6], [6, 7]], waves: ['8a', '12b', '4c+10a', '25a', '15b+5c', '8c+15a'], rewardCards: ['N04'] },
  { id: '1-5', name: '위에서 아래로', entry: [5, 0], base: [6, 7], obstacles: [[2, 3], [3, 3], [8, 4], [9, 4]], waves: ['8a', '4d+8a', '12b', '6d+15a', '4c+4d+12a', '20b+6d'], rewardCards: ['C08'] },
  { id: '1-6', name: '갈림 바위', entry: [0, 0], base: [11, 7], obstacles: [[5, 3], [6, 3], [5, 4], [6, 4]], waves: ['10a', '6d+10a', '15b', '5c+20a', '8d+20b', '8c+8d', '30a+10b'], rewardCards: ['N02'] },
  { id: '1-7', name: '긴 벽', entry: [0, 6], base: [11, 1], obstacles: rng(0, 8, 4), waves: ['10a', '15b', '6c+12a', '8d+20a', '30a', '20b+8c', '10c+10d+20a'], rewardCards: ['N08'] },
  { id: '1-8', name: '거꾸로', entry: [11, 0], base: [0, 7], obstacles: [[3, 2], [3, 3], [8, 4], [8, 5]], waves: ['6a', '11a', '10b', '4c+12a', '6d+30a', '25b+8c', '12c+8d+25a', '25b+15c+25a'], rewardCards: ['N04'] },
  { id: '1-9', name: '성문', entry: [0, 3], base: [11, 3], obstacles: [[5, 0], [5, 1], [6, 0], [6, 1], [5, 6], [5, 7], [6, 6], [6, 7]], waves: ['6a', '11a', '10b', '4c+12a', '6d+30a', '25b+8c', '12c+8d+25a', 'B+20a'], rewardCards: ['R01', 'R03'], rewardSlots: 12, boss: true },
];

/** 잠김 판정: 앞 스테이지를 깼으면 열림. 첫 스테이지는 항상 열림. */
export function stageState(stages: StageView[], p: ProfileView, i: number): 'locked' | 'open' | 'cleared' {
  const s = stages[i]!;
  if ((p.stars[s.id] ?? 0) > 0) return 'cleared';
  if (i === 0 || (p.stars[stages[i - 1]!.id] ?? 0) > 0) return 'open';
  return 'locked';
}
