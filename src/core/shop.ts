// M2 상점 코어(1-E1·1-E3). 수치는 모두 economy.json(Content.economy.shop)에서 온다.
// 확률 보기 화면은 packOdds 계산값만 그린다(2팀 m2-화면-계획 §2.3·§2.8).
import type { Content, ShopConfig } from '../content/types';
import type { AdRewardKind, AdRewardResult, AdRewardStatus, BuySingleResult, CardGrantOutcome, CraftCheck, CraftResult, DailySingle, EnhanceInfo, EnhanceResult, PackCardResult, PackOdds, PackOpenResult, PackSource, ProfileData } from './api';
import { rngFloat, rngInt, seedToState, type RngHolder } from './prng';
import { enhanceEffect } from './enhance';

export type ShopErrorCode = 'noShop' | 'noGold' | 'adLimit' | 'needToday' | 'notV2' | 'noShards' | 'notInPool' | 'cardMaxed' | 'alreadyBought' | 'badSlot' | 'maxLevel' | 'notOwned' | 'noMaterial' | 'badKind';
/** 상점 동작 실패(골드 부족·광고 한도 등). 프로필은 바뀌지 않는다. */
export class ShopError extends Error {
  constructor(public readonly code: ShopErrorCode, detail = '') {
    super(`상점: ${code}${detail ? ` (${detail})` : ''}`);
    this.name = 'ShopError';
  }
}
/** 2팀 계약 제안 이름(§2.8 PackError) */
export { ShopError as PackError };

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** 상점 설정. 데이터에 없으면 오류(M1 데이터로 상점을 부르면 안 됨). */
export function shopConfig(content: Content): ShopConfig {
  const s = content.economy?.shop;
  if (!s) throw new ShopError('noShop', 'economy.json에 상점(pack) 설정이 없습니다');
  return s;
}

/** 카드의 상점 등급(카드 데이터 등급에 rarityAlias 적용, 예: 기본 → 일반). */
export function shopRarity(content: Content, cardId: string): string | undefined {
  const c = content.cards.get(cardId);
  if (!c) return undefined;
  const s = shopConfig(content);
  return s.rarityAlias[c.rarity] ?? c.rarity;
}

/**
 * 팩 확률표(%). 칸 1·2는 같은 표라 하나로 묶고(pSlot12), 3번째 칸은 pSlot3.
 * 카드 확률 = 등급 확률 ÷ 그 등급 풀 종 수. 등급 순서는 rarities, 같은 등급 안은 풀 순서.
 */
export function packOdds(content: Content): PackOdds {
  const s = shopConfig(content);
  const order = (t: Readonly<Record<string, number>>) => s.rarities.filter((r) => t[r] !== undefined).map((r) => ({ rarity: r, p: t[r]! }));
  const slots = s.pack.slots.map(order);
  const last = s.pack.slots[s.pack.slots.length - 1] ?? {};
  const early = s.pack.slots[0] ?? {};
  const cards: PackOdds['cards'] = [];
  for (const r of s.rarities) {
    const ids = s.pack.pool[r] ?? [];
    for (const id of ids) {
      cards.push({
        cardId: id, name: content.cards.get(id)?.name ?? id, rarity: r,
        pSlot12: (early[r] ?? 0) / ids.length,
        pSlot3: (last[r] ?? 0) / ids.length,
      });
    }
  }
  return { slots, cards, pity: { hero: s.pack.pity.heroPacks, legend: s.pack.pity.legendPacks } };
}

/** 하루 횟수: 날짜(앱이 넘긴 'YYYY-MM-DD')가 바뀌면 0으로. p는 v2(직접 고침) */
export function rollDaily(p: ProfileData, today: string): void {
  if (p.daily!.date !== today) p.daily = { date: today, adGold: 0, adPack: 0, retryGold: 0, singles: [] };
}

/** 천장 등급: 마지막 = 전설, 그 앞 = 영웅(rarities 순서) */
const pityRarities = (s: ShopConfig) => ({ legend: s.rarities[s.rarities.length - 1]!, hero: s.rarities[s.rarities.length - 2]! });

/** 칸 확률표에서 등급 하나(% 누적). */
function rollRarity(s: ShopConfig, table: Readonly<Record<string, number>>, h: RngHolder): string {
  const x = rngFloat(h) * 100;
  let acc = 0;
  let last = '';
  for (const r of s.rarities) {
    const p = table[r];
    if (p === undefined) continue;
    acc += p;
    last = r;
    if (x < acc) return r;
  }
  return last; // 부동소수 합이 100에 살짝 못 미칠 때
}

/**
 * 팩 3장의 등급·카드를 굴린다(프로필과 무관한 순수 계산, 10만 팩 비율 테스트용으로도 씀).
 * pity = 지금까지 이어진 수(열기 전). 전설 천장(29개 뒤 30번째)이 영웅 천장보다 먼저.
 * 천장 칸은 원래 굴린 등급이 모자랄 때만 바꾼다(전설이 나왔는데 영웅으로 낮추지 않음).
 */
export function rollPack(s: ShopConfig, h: RngHolder, pity: { hero: number; legend: number }): { cards: { cardId: string; rarity: string }[]; pityHit?: 'hero' | 'legend' } {
  const { hero, legend } = pityRarities(s);
  const rank = (r: string) => s.rarities.indexOf(r);
  const legendDue = pity.legend >= s.pack.pity.legendPacks - 1;
  const heroDue = pity.hero >= s.pack.pity.heroPacks - 1;
  let pityHit: 'hero' | 'legend' | undefined;
  const cards = s.pack.slots.map((table, i) => {
    let r = rollRarity(s, table, h);
    if (i === s.pack.slots.length - 1) {
      if (legendDue && r !== legend) { r = legend; pityHit = 'legend'; }
      else if (heroDue && rank(r) < rank(hero)) { r = hero; pityHit = 'hero'; }
    }
    const pool = s.pack.pool[r]!;
    return { cardId: pool[rngInt(h, pool.length)]!, rarity: r };
  });
  return pityHit ? { cards, pityHit } : { cards };
}

/**
 * 새 카드 1장 넣기(명세 §3, 팩·낱장·보상 공통). p는 v2(직접 고침).
 * 가진 장수 < 덱 제한(전설 maxLegendary, 나머지 maxCopies) → +1 / 차 있고 강화 단계 < maxLevel → 강화 재료 +1 / 강화 끝 → 조각.
 */
export function grantCard(content: Content, p: ProfileData, cardId: string): { outcome: CardGrantOutcome; shards?: number; amount?: number } {
  const s = shopConfig(content);
  const card = content.cards.get(cardId);
  if (!card) throw new Error(`없는 카드 ${cardId}`);
  const story = content.balance.storyDeck;
  const limit = card.rarity === story.legendaryRarity ? story.maxLegendary : story.maxCopies;
  const owned = p.collection[cardId] ?? 0;
  if (owned < limit) {
    p.collection[cardId] = owned + 1;
    return { outcome: owned === 0 ? 'new' : 'copy' };
  }
  const e = p.enhance![cardId] ?? { level: 0, material: 0 };
  if (e.level < s.enhance.maxLevel) {
    p.enhance![cardId] = { level: e.level, material: e.material + 1 };
    return { outcome: 'material' };
  }
  const n = s.shards.fromDuplicate[shopRarity(content, cardId)!]!;
  p.shards = (p.shards ?? 0) + n;
  return { outcome: 'shards', shards: n, amount: n };
}

/** 첫 팩 난수 시작값: 식별키·날짜·진행 기록에서(코어는 시계를 안 본다). 모든 사람이 같은 순서로 뽑지 않게. */
function firstPackSeed(p: ProfileData, today: string | undefined): number {
  const text = JSON.stringify([p.ownerKey ?? 'local', today ?? '', p.collection, p.stages, p.wallet?.gold]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return seedToState(h >>> 0) || 1;
}

/**
 * 팩 열기(명세 §2.5): 값 치르기 → 3장 계산 → 카드·천장·난수·pending을 프로필에 넣고 돌려준다.
 * 앱은 돌려받은 profile을 연출 전에 바로 저장한다. 같은 프로필로 다시 부르면 같은 결과(다시 불러와 다시 뽑기 막기).
 */
export function openPack(content: Content, p: ProfileData, source: PackSource, today?: string): PackOpenResult {
  const s = shopConfig(content);
  if (!p.pack || !p.wallet || !p.daily || !p.enhance) throw new ShopError('notV2', '프로필 v2가 아님');
  const q = clone(p);
  const pack = q.pack!;
  if (source === 'gold') {
    if (q.wallet!.gold < s.pack.price) throw new ShopError('noGold', `골드 ${q.wallet!.gold} < ${s.pack.price}`);
    q.wallet!.gold -= s.pack.price;
  } else {
    if (!today) throw new ShopError('needToday', '광고 팩은 오늘 날짜가 필요');
    rollDaily(q, today);
    if (q.daily!.adPack >= s.pack.adPackDailyLimit) throw new ShopError('adLimit', `오늘 ${q.daily!.adPack}/${s.pack.adPackDailyLimit}`);
    q.daily!.adPack++;
  }
  if (pack.opened === 0 && pack.rng === 0) pack.rng = firstPackSeed(q, today);
  const h: RngHolder = { rng: pack.rng };
  const rolled = rollPack(s, h, { hero: pack.pityHero, legend: pack.pityLegend });
  const { hero, legend } = pityRarities(s);
  const rank = (r: string) => s.rarities.indexOf(r);
  pack.pityLegend = rolled.cards.some((c) => c.rarity === legend) ? 0 : pack.pityLegend + 1;
  pack.pityHero = rolled.cards.some((c) => rank(c.rarity) >= rank(hero)) ? 0 : pack.pityHero + 1;
  pack.opened++;
  pack.rng = h.rng;
  const cards: PackCardResult[] = rolled.cards.map((c) => ({ cardId: c.cardId, rarity: c.rarity, ...grantCard(content, q, c.cardId) }));
  pack.pending = rolled.pityHit ? { source, cards, pityHit: rolled.pityHit } : { source, cards };
  const out: PackOpenResult = { profile: q, cards, pity: { pityHero: pack.pityHero, pityLegend: pack.pityLegend } };
  if (rolled.pityHit) out.pityHit = rolled.pityHit;
  return out;
}

/** 연출을 다 봤음 → pending 지움 */
export function ackPack(p: ProfileData): ProfileData {
  const q = clone(p);
  if (q.pack) delete q.pack.pending;
  return q;
}

/** 카드 만들기 값(조각). 팩 풀(출시판 28종)에 없는 카드는 null */
export function craftCost(content: Content, cardId: string): number | null {
  const s = shopConfig(content);
  const r = shopRarity(content, cardId);
  if (!r || !(s.pack.pool[r] ?? []).includes(cardId)) return null;
  return s.shards.craft[r] ?? null;
}

/**
 * 카드 만들기(명세 §4.2): 조각을 제작값만큼 쓰고 §3 흐름으로 넣는다(가진 장수 < 제한 → +1, 차 있으면 강화 재료).
 * 강화 3단계 + 덱 제한까지 가진 카드는 조각으로 돌아오기만 하므로 거부(cardMaxed).
 */
/** 카드 만들기 가능 여부(버튼 표시용). 순서: 풀 밖 → 강화 끝 → 조각 부족 */
export function craftCheck(content: Content, p: ProfileData, cardId: string): CraftCheck {
  const s = shopConfig(content);
  const cost = craftCost(content, cardId);
  if (cost === null) return { cost, ok: false, reason: 'notInPool' };
  const card = content.cards.get(cardId)!;
  const story = content.balance.storyDeck;
  const limit = card.rarity === story.legendaryRarity ? story.maxLegendary : story.maxCopies;
  if ((p.collection[cardId] ?? 0) >= limit && (p.enhance?.[cardId]?.level ?? 0) >= s.enhance.maxLevel) return { cost, ok: false, reason: 'cardMaxed' };
  if ((p.shards ?? 0) < cost) return { cost, ok: false, reason: 'noShards' };
  return { cost, ok: true };
}

export function craftCard(content: Content, p: ProfileData, cardId: string): CraftResult {
  const s = shopConfig(content);
  if (!p.enhance || p.shards === undefined) throw new ShopError('notV2', '프로필 v2가 아님');
  const chk = craftCheck(content, p, cardId);
  if (!chk.ok) throw new ShopError(chk.reason!, `${cardId} 조각 ${p.shards}/${chk.cost ?? '-'}`);
  const cost = chk.cost!;
  const q = clone(p);
  q.shards! -= cost;
  const g = grantCard(content, q, cardId);
  const out: CraftResult = { profile: q, cardId, rarity: shopRarity(content, cardId)!, cost, outcome: g.outcome };
  if (g.amount !== undefined) out.amount = g.amount;
  return out;
}

/** 문자열 → 32비트 해시(FNV-1a) */
function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/**
 * 오늘의 낱장(명세 §4.1): 시드 = 날짜 + 식별키. 칸마다 등급표(dailySingles.slots)로 등급, 그 등급 팩 풀에서 1장.
 * 같은 날·같은 식별키면 늘 같은 3장. 산 표시는 p.daily(오늘 날짜, 같은 카드)에서 읽는다. 프로필은 바꾸지 않는다.
 */
export function dailySingles(content: Content, p: ProfileData, today: string, ownerKey?: string): DailySingle[] {
  const s = shopConfig(content);
  const h: RngHolder = { rng: seedToState(hash32(`singles|${today}|${ownerKey ?? p.ownerKey ?? 'local'}`)) };
  const saved = p.daily?.date === today ? p.daily.singles : [];
  return s.dailySingles.slots.map((table, slot) => {
    const rarity = rollRarity(s, table, h);
    const pool = s.pack.pool[rarity]!;
    const cardId = pool[rngInt(h, pool.length)]!;
    const bought = saved[slot]?.cardId === cardId && saved[slot]!.bought;
    return { slot, cardId, name: content.cards.get(cardId)?.name ?? cardId, rarity, price: s.dailySingles.price[rarity]!, bought };
  });
}

/** 낱장 사기: 골드를 내고 §3 흐름으로 넣는다. daily.singles에 오늘 3장과 산 표시를 저장. */
export function buySingle(content: Content, p: ProfileData, slot: number, today: string, ownerKey?: string): BuySingleResult {
  if (!p.wallet || !p.daily || !p.enhance) throw new ShopError('notV2', '프로필 v2가 아님');
  const list = dailySingles(content, p, today, ownerKey);
  const item = list[slot];
  if (!Number.isInteger(slot) || !item) throw new ShopError('badSlot', String(slot));
  if (item.bought) throw new ShopError('alreadyBought', `칸 ${slot}`);
  if (p.wallet.gold < item.price) throw new ShopError('noGold', `골드 ${p.wallet.gold} < ${item.price}`);
  const q = clone(p);
  rollDaily(q, today);
  q.wallet!.gold -= item.price;
  q.daily!.singles = list.map((x) => ({ cardId: x.cardId, bought: x.bought || x.slot === slot }));
  const g = grantCard(content, q, item.cardId);
  const out: BuySingleResult = { profile: q, slot, cardId: item.cardId, rarity: item.rarity, price: item.price, outcome: g.outcome };
  if (g.amount !== undefined) out.amount = g.amount;
  return out;
}

/**
 * 강화 정보(명세 §5.1). 재료 = 덱 제한을 채운 뒤 들어온 같은 카드(enhance[cardId].material), 모자라면 1장 = 제작값 조각.
 * 골드 = goldBase[등급] × goldStep[지금 단계]. 판정 순서: 풀 밖 → 안 가짐 → 최대 → 재료(+조각) → 골드
 */
export function enhanceInfo(content: Content, p: ProfileData, cardId: string): EnhanceInfo {
  const s = shopConfig(content);
  const rarity = shopRarity(content, cardId) ?? '';
  const cost = craftCost(content, cardId);
  const e = p.enhance?.[cardId] ?? { level: 0, material: 0 };
  const max = s.enhance.maxLevel;
  const base = { cardId, rarity, level: e.level, maxLevel: max, effect: enhanceEffect(content, e.level), materialHave: e.material, shardsPerMaterial: cost ?? 0 };
  if (cost === null) return { ...base, nextEffect: null, materialNeed: 0, shardsNeeded: 0, gold: 0, canEnhance: false, reason: 'notInPool' };
  if (e.level >= max) return { ...base, nextEffect: null, materialNeed: 0, shardsNeeded: 0, gold: 0, canEnhance: false, reason: 'maxLevel' };
  const need = s.enhance.materials[rarity]![e.level]!;
  const shardsNeeded = Math.max(0, need - e.material) * cost;
  const gold = s.enhance.goldBase[rarity]! * s.enhance.goldStep[e.level]!;
  const info: EnhanceInfo = { ...base, nextEffect: enhanceEffect(content, e.level + 1), materialNeed: need, shardsNeeded, gold, canEnhance: true };
  if ((p.collection[cardId] ?? 0) < 1) return { ...info, canEnhance: false, reason: 'notOwned' };
  if ((p.shards ?? 0) < shardsNeeded) return { ...info, canEnhance: false, reason: 'noMaterial' };
  if ((p.wallet?.gold ?? 0) < gold) return { ...info, canEnhance: false, reason: 'noGold' };
  return info;
}

/** 강화 1단계(되돌릴 수 없음). 재료를 먼저 쓰고 모자란 만큼 조각, 골드를 낸다. */
export function enhance(content: Content, p: ProfileData, cardId: string): EnhanceResult {
  if (!p.enhance || !p.wallet || p.shards === undefined) throw new ShopError('notV2', '프로필 v2가 아님');
  const info = enhanceInfo(content, p, cardId);
  if (!info.canEnhance) throw new ShopError(info.reason!, cardId);
  const q = clone(p);
  const usedMaterial = Math.min(info.materialHave, info.materialNeed);
  q.enhance![cardId] = { level: info.level + 1, material: info.materialHave - usedMaterial };
  q.shards! -= info.shardsNeeded;
  q.wallet!.gold -= info.gold;
  return { profile: q, cardId, level: info.level + 1, usedMaterial, usedShards: info.shardsNeeded, gold: info.gold };
}

// ── M2 1-E7 광고 보상(명세 §6.1). 광고 SDK는 모른다: 2팀이 userEarnedReward 뒤에만 부른다 ──

function goldConfig(content: Content) {
  const g = content.economy?.gold;
  if (!g) throw new ShopError('noShop', 'economy.json이 없습니다');
  return g;
}

/** 오늘 광고 보상 횟수(버튼 "오늘 n/한도"). 날짜가 바뀌었으면 0. 프로필은 안 바꿈 */
export function adRewardStatus(content: Content, p: ProfileData, today: string): AdRewardStatus {
  const g = goldConfig(content);
  const s = shopConfig(content);
  const same = p.daily?.date === today;
  const ga = same ? p.daily!.adGold : 0;
  const pa = same ? p.daily!.adPack : 0;
  return {
    gold: { used: ga, limit: g.adGoldDailyLimit, ok: ga < g.adGoldDailyLimit, amount: g.adGold },
    pack: { used: pa, limit: s.pack.adPackDailyLimit, ok: pa < s.pack.adPackDailyLimit },
  };
}

/** 광고 보상 주기: 'gold' = 골드 +adGold, 'pack' = 골드 팩 1개(openPack 'ad'). 한도 넘으면 adLimit, 프로필 그대로 */
export function grantAdReward(content: Content, p: ProfileData, kind: AdRewardKind, today: string): AdRewardResult {
  if (kind !== 'gold' && kind !== 'pack') throw new ShopError('badKind', String(kind));
  if (!today) throw new ShopError('needToday', '광고 보상은 오늘 날짜가 필요');
  if (!p.wallet || !p.daily || !p.pack || !p.enhance) throw new ShopError('notV2', '프로필 v2가 아님');
  if (kind === 'pack') {
    const pack = openPack(content, p, 'ad', today);
    return { kind, profile: pack.profile, pack, used: pack.profile.daily!.adPack, limit: shopConfig(content).pack.adPackDailyLimit };
  }
  const g = goldConfig(content);
  const q = clone(p);
  rollDaily(q, today);
  if (q.daily!.adGold >= g.adGoldDailyLimit) throw new ShopError('adLimit', `오늘 ${q.daily!.adGold}/${g.adGoldDailyLimit}`);
  q.daily!.adGold++;
  q.wallet!.gold += g.adGold;
  return { kind, profile: q, gold: g.adGold, used: q.daily!.adGold, limit: g.adGoldDailyLimit };
}
