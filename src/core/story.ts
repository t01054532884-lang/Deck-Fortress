// M1 이야기 모드(1-C): 프로필 모델·검증·직렬화, 지역·스테이지 목록, 덱 편집, 스테이지 전투 시작.
// 순수 TS. 저장소 읽기·쓰기는 플랫폼(2팀)이 하고, 여기서는 텍스트 ↔ 검증된 객체만 다룬다.
import type { AdRewardKind, PackOpenResult, PackSource } from './api';
import type { Cell, CollectionCard, DeckCardEntry, DeckCheckView, ProfileData, RegionInfo, ResultSummary, StageCompletion, StageInfo, StoryService } from './api';
import type { Content } from '../content/types';
import { checkDeck } from '../content/deckRules';
import { DeckFortressGame } from './game';
import { contentForStage } from './stage';
import { ackPack, adRewardStatus, buySingle, grantAdReward, craftCard, craftCheck, craftCost, dailySingles, enhance, enhanceInfo, grantCard, openPack, packOdds, rollDaily as rollDailyShop } from './shop';

export const PROFILE_SCHEMA_VERSION = 2;
export const TUTORIAL_DECK_ID = 'starter-tutorial';

export type ProfileErrorCode = 'malformed' | 'schema_version' | 'checksum' | 'invalid';

/** 프로필 손상·불일치. UI는 조용히 새 프로필로 덮지 말고 백업 복구를 제안한다. */
export class ProfileError extends Error {
  constructor(public readonly code: ProfileErrorCode, detail: string) {
    super(`프로필 불러오기 실패(${code}): ${detail}`);
    this.name = 'ProfileError';
  }
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 같은 카드 항목을 합치고 0장 항목을 뺀 정규형(카드 id 순서는 처음 나온 순) */
export function normalizeDeck(cards: readonly DeckCardEntry[]): DeckCardEntry[] {
  const m = new Map<string, number>();
  for (const e of cards) m.set(e.cardId, (m.get(e.cardId) ?? 0) + e.count);
  return [...m].filter(([, n]) => n > 0).map(([cardId, count]) => ({ cardId, count }));
}

/** storyService 구현형: newStageGame이 DeckFortressGame을 돌려줘 instrumentGame에 바로 넘길 수 있다 */
export type DeckFortressStoryService = Omit<StoryService, 'newStageGame'> & {
  newStageGame(seed: number, p: ProfileData, stageId: string): DeckFortressGame;
  validateProfile(p: ProfileData): string[];
  stageUnlocked(p: ProfileData, stageId: string): boolean;
};

export function createStoryService(content: Content): DeckFortressStoryService {
  const story = content.balance.storyDeck;
  const regionStages = content.regions.flatMap((r) => r.stageIds.map((id) => content.stages.get(id)!));

  const stageUnlocked = (p: ProfileData, stageId: string): boolean => {
    const st = content.stages.get(stageId);
    if (!st || st.regionId === null) return false;
    const ri = content.regions.findIndex((r) => r.id === st.regionId);
    const region = content.regions[ri]!;
    if (st.order === 0 && ri === 0) return true;
    // 지역 2 이후의 첫 스테이지는 앞 지역 마지막 스테이지(보스)를 깨면 열린다
    const prev = st.order === 0 ? content.regions[ri - 1]!.stageIds.at(-1)! : region.stageIds[st.order - 1]!;
    return (p.stages[prev]?.clears ?? 0) > 0;
  };

  const validateProfile = (p: ProfileData): string[] => {
    const bad: string[] = [];
    const isInt = (v: unknown, min = 0) => Number.isInteger(v) && (v as number) >= min;
    if (typeof p !== 'object' || p === null) return ['객체가 아님'];
    if (typeof p.collection !== 'object' || p.collection === null) bad.push('collection');
    else for (const [id, n] of Object.entries(p.collection)) {
      if (!content.cards.has(id)) bad.push(`collection: 없는 카드 ${id}`);
      if (!isInt(n)) bad.push(`collection ${id}: 장수`);
    }
    if (!Array.isArray(p.decks) || p.decks.length !== story.savedDecks) bad.push(`decks: ${story.savedDecks}개여야 함`);
    else p.decks.forEach((d, i) => {
      if (typeof d?.name !== 'string' || !Array.isArray(d.cards)) { bad.push(`decks[${i}] 형식`); return; }
      for (const e of d.cards) if (!content.cards.has(e?.cardId) || !isInt(e?.count, 1)) bad.push(`decks[${i}]: 카드 항목 ${JSON.stringify(e)}`);
    });
    if (!isInt(p.activeDeck) || p.activeDeck >= story.savedDecks) bad.push('activeDeck');
    if (!isInt(p.deckSlots, 1)) bad.push('deckSlots');
    if (typeof p.stages !== 'object' || p.stages === null) bad.push('stages');
    else for (const [id, r] of Object.entries(p.stages)) {
      if (!content.stages.has(id)) bad.push(`stages: 없는 스테이지 ${id}`);
      if (!isInt(r?.clears) || !isInt(r?.bestStars) || r.bestStars > 3) bad.push(`stages ${id}: 기록 형식`);
    }
    if (typeof p.tutorialDone !== 'boolean') bad.push('tutorialDone');
    if (p.schemaVersion === 2) {
      const n = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
      if (!p.wallet || !n(p.wallet.gold) || p.wallet.gems !== 0) bad.push('wallet');
      if (!n(p.shards)) bad.push('shards');
      if (typeof p.enhance !== 'object' || p.enhance === null) bad.push('enhance');
      else for (const [id, e] of Object.entries(p.enhance)) if (!content.cards.has(id) || !n(e?.level) || e.level > 3 || !n(e?.material)) bad.push(`enhance ${id}`);
      if (!p.pack || !n(p.pack.opened) || !n(p.pack.pityHero) || !n(p.pack.pityLegend) || !Number.isInteger(p.pack.rng)) bad.push('pack');
      else if (p.pack.pending !== undefined) {
        const pd = p.pack.pending;
        if (typeof pd !== 'object' || pd === null || !Array.isArray(pd.cards) || pd.cards.some((c) => !content.cards.has(c?.cardId))) bad.push('pack.pending');
      }
      const d = p.daily;
      if (!d || typeof d.date !== 'string' || !n(d.adGold) || !n(d.adPack) || !n(d.retryGold) || !Array.isArray(d.singles)) bad.push('daily');
      else if (d.singles.some((x) => !content.cards.has(x?.cardId) || typeof x.bought !== 'boolean')) bad.push('daily.singles');
      if (typeof p.starGold !== 'object' || p.starGold === null) bad.push('starGold');
      else for (const id of Object.keys(p.starGold)) if (!content.stages.has(id)) bad.push(`starGold: 없는 스테이지 ${id}`);
      if (typeof p.flags?.m1GoldBackfill !== 'boolean') bad.push('flags');
      if (!Array.isArray(p.purchases)) bad.push('purchases');
      if (typeof p.adFree !== 'boolean') bad.push('adFree');
      if (p.ownerKey !== undefined && typeof p.ownerKey !== 'string') bad.push('ownerKey');
    }
    if (p.picks !== undefined) {
      if (typeof p.picks !== 'object' || p.picks === null) bad.push('picks');
      else for (const [id, pk] of Object.entries(p.picks)) {
        const opts = content.stages.get(id)?.reward.pick?.cardIds;
        if (!opts) bad.push(`picks: 고르기 없는 스테이지 ${id}`);
        else if (pk?.chosen !== undefined && (!Array.isArray(pk.chosen) || pk.chosen.some((c) => !opts.includes(c)))) bad.push(`picks ${id}: 고른 카드`);
      }
    }
    return bad;
  };

  const checkProfileDeck = (p: ProfileData, cards: readonly DeckCardEntry[]): DeckCheckView => {
    const r = checkDeck(content, normalizeDeck(cards), { rule: 'story', slots: p.deckSlots, owned: p.collection });
    return { canStart: r.canDepart, total: r.summary.total, slots: p.deckSlots, issues: r.issues.map((i) => ({ ...i })) };
  };

  const isBossStage = (stageId: string): boolean => {
    const st = content.stages.get(stageId);
    return !!st && st.waves.some((w) => w.groups.some((g) => content.enemies.get(g.enemyId)?.boss === true));
  };
  const firstClearGold = (stageId: string): number => {
    const g = content.economy?.gold;
    return g ? (isBossStage(stageId) ? g.firstClearBoss : g.firstClear) : 0;
  };
  /** v2 기본 칸(빈 값). M4 자리는 0·빈 값 고정 */
  const v2Defaults = () => ({
    wallet: { gold: 0, gems: 0 }, shards: 0, enhance: {} as Record<string, { level: number; material: number }>,
    pack: { opened: 0, pityHero: 0, pityLegend: 0, rng: 0 },
    daily: { date: '', adGold: 0, adPack: 0, retryGold: 0, singles: [] as { cardId: string; bought: boolean }[] },
    starGold: {} as Record<string, { two?: boolean; three?: boolean }>,
    flags: { m1GoldBackfill: false }, purchases: [] as unknown[], adFree: false,
  });
  /** v1 → v2: 진행 기록은 그대로, v2 칸을 더하고 이미 깬 지역 스테이지의 첫 클리어 골드를 1번 소급(Q-R2-5) */
  const migrateV1 = (body: Record<string, unknown>): ProfileData => {
    const p = { ...(clone(body) as unknown as ProfileData), ...v2Defaults(), schemaVersion: PROFILE_SCHEMA_VERSION };
    return backfill(p);
  };
  const backfill = (p: ProfileData): ProfileData => {
    if (p.flags!.m1GoldBackfill) return p;
    for (const [id, r] of Object.entries(p.stages)) if (r.clears > 0 && content.stages.get(id)?.regionId) p.wallet!.gold += firstClearGold(id);
    p.flags!.m1GoldBackfill = true;
    return p;
  };
  const rollDaily = rollDailyShop;
  /** 상점 데이터가 있고 v2 프로필이면 새 카드는 §3 흐름 */
  const shopOn = (p: ProfileData) => !!content.economy?.shop && !!p.enhance;

  const withDeckIndex = (p: ProfileData, index: number): ProfileData => {
    if (!Number.isInteger(index) || index < 0 || index >= p.decks.length) throw new Error(`없는 덱 번호 ${index}`);
    return clone(p);
  };

  return {
    stageUnlocked,
    validateProfile,

    newProfile(): ProfileData {
      const tut = content.starterDecks.get(TUTORIAL_DECK_ID);
      if (!tut) throw new Error('튜토리얼 덱 데이터 없음');
      const decks = Array.from({ length: story.savedDecks }, (_, i) => ({ name: `덱 ${i + 1}`, cards: i === 0 ? clone(tut.cards) : [] }));
      return {
        schemaVersion: PROFILE_SCHEMA_VERSION,
        collection: Object.fromEntries(tut.cards.map((e) => [e.cardId, e.count])),
        decks, activeDeck: 0, deckSlots: story.slotsStart, stages: {}, tutorialDone: false,
        ...v2Defaults(), flags: { m1GoldBackfill: true }, // 새 프로필은 소급할 기록이 없음
      };
    },

    serializeProfile(p: ProfileData): string {
      const body = clone(p);
      return JSON.stringify({ ...body, checksum: fnv1a(JSON.stringify(body)) });
    },

    parseProfile(raw: unknown): ProfileData {
      let obj = raw;
      if (typeof raw === 'string') {
        try { obj = JSON.parse(raw); } catch { throw new ProfileError('malformed', 'JSON 파싱 실패'); }
      }
      if (typeof obj !== 'object' || obj === null) throw new ProfileError('malformed', '객체가 아님');
      const { checksum, ...body } = obj as ProfileData & { checksum?: unknown };
      if (body.schemaVersion !== 1 && body.schemaVersion !== PROFILE_SCHEMA_VERSION) throw new ProfileError('schema_version', `지원하지 않는 프로필 스키마 ${String(body.schemaVersion)}`);
      if (checksum !== undefined && checksum !== fnv1a(JSON.stringify(body))) throw new ProfileError('checksum', '체크섬 불일치(파일 일부 손상)');
      const base: ProfileData = {
        schemaVersion: body.schemaVersion, collection: body.collection, decks: body.decks, activeDeck: body.activeDeck,
        deckSlots: body.deckSlots, stages: body.stages, tutorialDone: body.tutorialDone,
        ...(body.picks !== undefined ? { picks: body.picks } : {}),
      };
      if (body.schemaVersion === 1) {
        // v1은 v1 칸만으로 먼저 검증한 뒤 v2로 옮긴다(소급 골드 1번)
        const bad1 = validateProfile(base);
        if (bad1.length) throw new ProfileError('invalid', bad1.join('; '));
        return migrateV1(base as unknown as Record<string, unknown>);
      }
      const p: ProfileData = {
        ...base,
        wallet: body.wallet, shards: body.shards, enhance: body.enhance, pack: body.pack, daily: body.daily,
        starGold: body.starGold, flags: body.flags, purchases: body.purchases, adFree: body.adFree,
        ...(body.ownerKey !== undefined ? { ownerKey: body.ownerKey } : {}),
      };
      const bad = validateProfile(p);
      if (bad.length) throw new ProfileError('invalid', bad.join('; '));
      return clone(p);
    },

    listRegions(p: ProfileData): RegionInfo[] {
      const seen = new Set<string>();
      return content.regions.map((r) => ({
        id: r.id, name: r.name,
        stages: r.stageIds.map((id): StageInfo => {
          const st = content.stages.get(id)!;
          const enemies = [...new Set(st.waves.flatMap((w) => w.groups.map((g) => g.enemyId)))];
          const newEnemies = enemies.filter((e) => !seen.has(e));
          for (const e of enemies) seen.add(e);
          const rec = p.stages[id];
          const info: StageInfo = {
            id, name: st.name, regionId: r.id, order: st.order, waves: st.waves.length, enemies, newEnemies,
            reward: { cards: st.reward.cards.map((e) => ({ cardId: e.cardId, name: content.cards.get(e.cardId)!.name, count: e.count })) },
            unlocked: stageUnlocked(p, id), cleared: (rec?.clears ?? 0) > 0, bestStars: rec?.bestStars ?? 0, tutorial: st.tutorial,
            boss: enemies.some((e) => content.enemies.get(e)?.boss === true),
            board: { width: st.board.width, height: st.board.height, spawn: st.board.spawn, core: st.board.core, obstacles: st.board.obstacles.map((c) => [c[0], c[1]] as Cell), spawns: st.board.spawns.map((c) => [c[0], c[1]] as Cell) },
            waveGroups: st.waves.map((w) => w.groups.map((g) => ({ enemyId: g.enemyId, count: g.count }))),
          };
          if (st.reward.deckSlots !== undefined) info.reward.deckSlots = st.reward.deckSlots;
          if (st.reward.pick) {
            info.reward.pick = { count: st.reward.pick.count, cards: st.reward.pick.cardIds.map((c) => ({ cardId: c, name: content.cards.get(c)!.name })) };
            const pk = p.picks?.[id];
            if (pk) info.pickPending = pk.chosen === undefined;
          }
          return info;
        }),
      }));
    },

    listCollection(p: ProfileData): CollectionCard[] {
      const tut = content.starterDecks.get(TUTORIAL_DECK_ID)?.cards ?? [];
      const from = new Map<string, string | null>();
      for (const e of tut) from.set(e.cardId, null);
      for (const st of regionStages) for (const e of st.reward.cards) if (!from.has(e.cardId)) from.set(e.cardId, st.id);
      for (const id of Object.keys(p.collection)) if (!from.has(id)) from.set(id, null);
      return [...from].map(([cardId, rewardFrom]) => {
        const c = content.cards.get(cardId)!;
        return { cardId, name: c.name, cost: c.cost, kind: c.kind, rarity: c.rarity, effect: c.effect, owned: p.collection[cardId] ?? 0, rewardFrom: (p.collection[cardId] ?? 0) > 0 ? null : rewardFrom };
      });
    },

    checkDeck: checkProfileDeck,

    setDeck(p: ProfileData, index: number, cards: DeckCardEntry[]): ProfileData {
      const q = withDeckIndex(p, index);
      for (const e of cards) if (!content.cards.has(e.cardId)) throw new Error(`없는 카드 ${e.cardId}`);
      q.decks[index]!.cards = normalizeDeck(cards);
      return q;
    },
    renameDeck(p: ProfileData, index: number, name: string): ProfileData {
      const q = withDeckIndex(p, index);
      q.decks[index]!.name = name.trim().slice(0, 20) || `덱 ${index + 1}`;
      return q;
    },
    setActiveDeck(p: ProfileData, index: number): ProfileData {
      const q = withDeckIndex(p, index);
      q.activeDeck = index;
      return q;
    },

    completeStage(p: ProfileData, stageId: string, summary: ResultSummary, today?: string): StageCompletion {
      const st = content.stages.get(stageId);
      if (!st || st.regionId === null) throw new Error(`없는 지역 스테이지 ${stageId}`);
      if (summary.result === 'inProgress') throw new Error('전투가 끝나지 않았음');
      const q = clone(p);
      const won = summary.result === 'won';
      const cfg = content.balance.stars;
      const stars = won ? 1 + (summary.coreHp >= summary.coreMaxHp * cfg.hpRatioForTwo ? 1 : 0) + (summary.totalLeaks <= cfg.leaksForThree ? 1 : 0) : 0;
      const before = q.stages[stageId] ?? { clears: 0, bestStars: 0 };
      const firstClear = won && before.clears === 0;
      const lockedBefore = new Set(content.regions.flatMap((r) => r.stageIds).filter((id) => !stageUnlocked(q, id)));
      const slotsBefore = q.deckSlots;
      const rewardCards: StageCompletion['rewardCards'] = [];
      if (won) {
        q.stages[stageId] = { clears: before.clears + 1, bestStars: Math.max(before.bestStars, stars) };
        if (st.tutorial) q.tutorialDone = true;
      }
      if (firstClear) {
        for (const e of st.reward.cards) {
          const entry: StageCompletion['rewardCards'][number] = { cardId: e.cardId, name: content.cards.get(e.cardId)!.name, count: e.count };
          // M2(상점 데이터 + v2 프로필): 보상 카드도 §3 흐름(덱 제한이 차 있으면 강화 재료). 아니면 M1처럼 장수만 더함
          if (shopOn(q)) entry.outcomes = Array.from({ length: e.count }, () => grantCard(content, q, e.cardId).outcome);
          else q.collection[e.cardId] = (q.collection[e.cardId] ?? 0) + e.count;
          rewardCards.push(entry);
        }
        if (st.reward.deckSlots !== undefined) q.deckSlots = Math.max(q.deckSlots, st.reward.deckSlots);
        if (st.reward.pick && !q.picks?.[stageId]) (q.picks ??= {})[stageId] = {};
      }
      // 골드(상점 명세 §1.1): 첫 클리어 100/보스 300, 별 ★2·★3 처음 1번(보스 ×2), 재도전 승리 하루 한도
      const gc = content.economy?.gold;
      let gold: StageCompletion['gold'];
      if (gc && q.wallet) {
        const g = { firstClear: firstClearGold(stageId) * (firstClear ? 1 : 0), stars: 0, retry: 0, total: 0 };
        if (won) {
          const mul = isBossStage(stageId) ? gc.bossStarMultiplier : 1;
          const sg = (q.starGold![stageId] ??= {});
          if (stars >= 2 && !sg.two) { g.stars += gc.starTwo * mul; sg.two = true; }
          if (stars >= 3 && !sg.three) { g.stars += gc.starThree * mul; sg.three = true; }
          if (!firstClear && today !== undefined) {
            rollDaily(q, today);
            if (q.daily!.retryGold < gc.retryWinDailyLimit) { g.retry = gc.retryWin; q.daily!.retryGold++; }
          }
        }
        g.total = g.firstClear + g.stars + g.retry;
        q.wallet.gold += g.total;
        gold = g;
      }
      const unlocked = [...lockedBefore].filter((id) => stageUnlocked(q, id));
      const out: StageCompletion = { profile: q, won, stars, bestStars: q.stages[stageId]?.bestStars ?? 0, firstClear, rewardCards, deckSlots: { before: slotsBefore, after: q.deckSlots }, unlocked };
      if (gold) out.gold = gold;
      if (firstClear && st.reward.pick) out.pick = { stageId, count: st.reward.pick.count, cards: st.reward.pick.cardIds.map((c) => ({ cardId: c, name: content.cards.get(c)!.name })) };
      return out;
    },

    packOdds() {
      return packOdds(content);
    },
    openPack(p: ProfileData, source: PackSource, today?: string): PackOpenResult {
      return openPack(content, p, source, today);
    },
    ackPack,
    craftCard(p: ProfileData, cardId: string) {
      return craftCard(content, p, cardId);
    },
    dailySingles(p: ProfileData, today: string, ownerKey?: string) {
      return dailySingles(content, p, today, ownerKey);
    },
    buySingle(p: ProfileData, slot: number, today: string, ownerKey?: string) {
      return buySingle(content, p, slot, today, ownerKey);
    },
    adRewardStatus(p: ProfileData, today: string) {
      return adRewardStatus(content, p, today);
    },
    grantAdReward(p: ProfileData, kind: AdRewardKind, today: string) {
      return grantAdReward(content, p, kind, today);
    },
    enhanceInfo(p: ProfileData, cardId: string) {
      return enhanceInfo(content, p, cardId);
    },
    enhance(p: ProfileData, cardId: string) {
      return enhance(content, p, cardId);
    },
    craftCheck(p: ProfileData, cardId: string) {
      return craftCheck(content, p, cardId);
    },
    craftCost(cardId: string) {
      return content.economy?.shop ? craftCost(content, cardId) : null;
    },
    choosePick(p: ProfileData, stageId: string, cardIds: string[]): ProfileData {
      const opts = content.stages.get(stageId)?.reward.pick;
      const pk = p.picks?.[stageId];
      if (!opts || !pk) throw new Error(`고를 보상이 없음 ${stageId}`);
      if (pk.chosen !== undefined) throw new Error(`이미 고름 ${stageId}`);
      if (cardIds.length !== opts.count || new Set(cardIds).size !== cardIds.length || cardIds.some((c) => !opts.cardIds.includes(c))) throw new Error(`고를 수 없는 카드 ${cardIds.join(',')}`);
      const q = clone(p);
      for (const c of cardIds) {
        if (shopOn(q)) grantCard(content, q, c);
        else q.collection[c] = (q.collection[c] ?? 0) + 1;
      }
      q.picks![stageId] = { chosen: [...cardIds] };
      return q;
    },

    newStageGame(seed: number, p: ProfileData, stageId: string): DeckFortressGame {
      const st = content.stages.get(stageId);
      if (!st || st.regionId === null) throw new Error(`없는 지역 스테이지 ${stageId}`);
      if (!stageUnlocked(p, stageId)) throw new Error(`잠긴 스테이지 ${stageId}`);
      const deck = p.decks[p.activeDeck]?.cards ?? [];
      const chk = checkProfileDeck(p, deck);
      if (!chk.canStart) throw new Error('출발할 수 없는 덱: ' + chk.issues.map((i) => i.message).join(', '));
      // story 규칙은 위에서 검사했으므로 게임 생성 때 prototype 규칙 검사는 건너뛴다
      // 1-E6: 덱에 든 카드의 강화 단계를 게임에 넘긴다(상태에 저장돼 이어하기도 같은 수치)
      const levels: Record<string, number> = {};
      for (const e of deck) { const lv = p.enhance?.[e.cardId]?.level ?? 0; if (lv > 0) levels[e.cardId] = lv; }
      return DeckFortressGame.create(contentForStage(content, stageId), seed, normalizeDeck(deck), { skipDeckRules: true, tutorial: st.tutorial && !p.tutorialDone, enhance: levels }, `profile-deck-${p.activeDeck + 1}`);
    },
  };
}
