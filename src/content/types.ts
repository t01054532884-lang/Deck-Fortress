// 콘텐츠 정의(검증 후 런타임 DTO). 원본은 docs/gdd/data/*.json.
import type { Cell } from '../core/api';

export type CardKind = 'construction' | 'tower' | 'tactic' | 'support' | 'trap';
/** poison = 방어 무시 지속 피해(독탑), lightning = 방어 무시 번개(번개탑), burn = 화상 지속 피해(용광로) */
export type DamageType = 'physical' | 'fire' | 'cold' | 'poison' | 'lightning' | 'burn';

/** 상하좌우 인접 효과. 같은 name은 겹치지 않고 가장 좋은 값 하나만. */
export interface AdjacentEffect {
  name: string;
  /** 화면 표시 이름(예: 동력·보강·공명·연계). 없으면 name */
  label?: string;
  stat: 'damage' | 'interval' | 'range';
  /** 고정 배율(damage는 >1이 좋음, interval은 <1이 좋음) */
  multiplier?: number;
  /** range: 더하는 값(칸). 같은 이름은 큰 값 하나, 다른 이름은 더함(상한 buffCaps.rangeAddMax) */
  add?: number;
  /** 공명로: 인접 공격탑의 서로 다른 종류 수 → 배율 */
  byDistinctTowerKinds?: Record<number, number>;
  /**
   * 자기 효과 조건: differentAttackTower = 다른 종류 공격탑과 인접,
   * adjacentWalls = 상하좌우 방벽(종류 construction) minCount개 이상
   */
  condition?: 'differentAttackTower' | 'adjacentWalls';
  minCount?: number;
  /** 이 카드들에만 효과(용광로: 화염·박격) */
  targetCardIds?: string[];
  /** 용광로: 인접 targetCardIds 탑이 맞힌 적에 화상(지속 피해, 갱신형) */
  burn?: { damagePerTick: number; tickTicks: number; durationTicks: number; targetCardIds: string[] };
}

/** L04: 반경 안 공격탑에 주기 효과(켜짐 피해 ×, 냉각 간격 ×) */
export interface PulseEffect { name: string; label: string; radius: number; periodTicks: number; onTicks: number; damageMultiplier: number; offIntervalMultiplier: number }

export interface TrapStats { damage: number; damageType: DamageType; hitCooldownTicks: number; forbidAdjacentToSpawnCore: boolean }
export type ContentPhase = 'P0' | 'P1' | 'P2' | 'M1' | 'M2';

export interface TowerStats {
  damage: number;
  interval: number; // 초
  range: number; // 칸
  damageType: DamageType;
  coneDegrees?: number; // 화염
  aoeRadius?: number; // 박격
  impactDelay?: number; // 박격 착탄 지연(초)
  slow?: number; // 서리 감속 비율
  slowSeconds?: number;
  /** R-08: 20Hz 틱으로 정수화한 시간 값(로더가 계산·검증). */
  intervalTicks: number;
  impactDelayTicks?: number;
  slowTicks?: number;
  /** 관통탑: 설치 방향 직선 length칸·폭 width칸 안 모든 적 */
  line?: { length: number; width: number };
  /** 번개탑: 맞힌 적에서 radius 안 다른 적 count마리에 damageRatio 연쇄(같은 피해 종류) */
  chain?: { radius: number; count: number; damageRatio: number };
  /** 독탑: tickTicks마다 damagePerTick(방어 무시), durationTicks 동안. 재적중 시 갱신 */
  poison?: { damagePerTick: number; tickTicks: number; durationTicks: number };
}

export type TacticEffect =
  | { kind: 'repair'; heal: number }
  | { kind: 'redraw'; draw: number }
  /** C11: 내 공격탑 1기, 다음 전투 첫 durationTicks 동안 피해 ×(버프 이름 "과부하"), 같은 탑 웨이브당 1회 */
  | { kind: 'overload'; damageMultiplier: number; durationTicks: number }
  /** C12: 기지 최대 체력 +maxHpAdd, 현재 +hpAdd, 한 전투 perCombatLimit회 */
  | { kind: 'coreModify'; maxHpAdd: number; hpAdd: number; perCombatLimit: number }
  /** N06: 이번 준비 보급 +amount, 웨이브당 perWave회 */
  | { kind: 'supply'; amount: number; perWave: number }
  | { kind: 'unsupported' };

export interface CardDef {
  id: string;
  name: string;
  kind: CardKind;
  cost: number;
  phase: ContentPhase;
  footprint: Cell[];
  rotatable: boolean;
  /** 등급·설명 문구(화면 표시용) */
  rarity: string;
  effect: string;
  /** 회전 값이 방향을 뜻함(관통탑) */
  directional: boolean;
  tags: string[];
  adjacentEffect?: AdjacentEffect;
  /** 자기 조건 효과(여러 개 가능, 연사탑·장궁탑·성벽 포대) */
  selfAdjacentEffects: AdjacentEffect[];
  pulseEffect?: PulseEffect;
  trap?: TrapStats;
  tower?: TowerStats;
  tactic?: TacticEffect;
}

export interface EnemyDef {
  id: string;
  name: string;
  phase: ContentPhase;
  hp: number;
  speed: number; // 칸/초
  armor: number;
  leak: number;
  slowMultiplier: number;
  /** 보스(보스 HP 막대·패턴 대상) */
  boss: boolean;
  /** E04 앞 방패: 진행 방향 앞쪽 탑에게 받는 피해 × damageMultiplier */
  frontShield?: { damageMultiplier: number };
  /** E05 보스 패턴(틱 정수) */
  bossPatterns?: {
    siegeRam?: { firstDelayTicks: number; intervalTicks: number; warnTicks: number; radius: number; stunTicks: number };
    summon?: { belowHpRatio: number; enemyId: string; count: number; intervalTicks: number };
    /** E07 균열 갑옷: 반경 안 다른 적 방어 +armorBonus(겹쳐도 한 번) */
    aura?: { radius: number; armorBonus: number };
    /** E07 반대편 균열: 보스가 나온 입구가 아닌 입구에서 소환 */
    oppositeSpawn?: {
      firstDelayTicks: number; intervalTicks: number; enemyId: string; count: number; gapTicks: number; warnTicks: number;
      /** entrance = 반대 입구(기본), midPath = 반대 입구→기지 길의 가운데 칸(기지에서 minDistToCore칸 이상) */
      spawnAt: 'entrance' | 'midPath'; minDistToCore: number;
    };
    /** E07 균열 도약: HP가 처음 hpThresholds[i] 아래로 갈 때 각 1번, windupTicks 멈춘 뒤 길을 따라 cells칸 앞으로(기지 거리 minDistToCore 이상) */
    riftLeap?: { hpThresholds: number[]; cells: number; windupTicks: number; minDistToCore: number; triggerSkippedTraps: boolean };
  };
  /** E06 분열: 죽으면(누출 제외) 그 자리에서 count마리를 interval 간격으로 */
  onDeathSpawn?: { enemyId: string; count: number; intervalTicks: number };
}

export interface WaveGroup {
  enemyId: string;
  count: number;
  interval: number; // 그룹 안 개체 간격(초)
  intervalTicks: number;
  /** 나오는 입구 번호(0부터). 입구 1개 맵은 0 */
  spawn: number;
}

export interface WaveDef {
  wave: number;
  groups: WaveGroup[];
  supplyIncome: number;
  groupGapSeconds: number;
  groupGapTicks: number;
  count: number;
}

export interface BoardDef {
  width: number;
  height: number;
  /** 첫 입구(= spawns[0], 하위 호환) */
  spawn: Cell;
  /** 입구 목록(1~2개). M2 입구 2개 맵 */
  spawns: Cell[];
  core: Cell;
  obstacles: Cell[];
  neighborOrder: Cell[];
}

export interface BalanceConfig {
  contentVersion: string;
  core: { maxHp: number; startHp: number };
  deck: {
    min: number;
    max: number;
    maxCopies: number;
    minAttackCards: number;
    minConstructionCards: number;
    maxTactics: number;
    handSize: number;
    handLimit: number;
    openingAttackGuarantee: boolean;
    openingMulliganLimit: number;
    keepOpeningLastAttack: boolean;
    redrawUsesPerWave: number;
  };
  economy: { carryMax: number; totalCap: number; demolitionRefundRatio: number };
  construction: { attackTowerCap: number; supportCap: number };
  combat: { tickHz: number; firstSpawnDelay: number; firstSpawnDelayTicks: number; groupGapSeconds: number; slowStacks: boolean };
  scope: { P0CardIds: string[]; P0EnemyIds: string[]; playtestCardIds: string[]; M1EnemyIds: string[]; M2EnemyIds: string[]; M2CardIds: string[] };
  /** M1 이야기 모드 덱 규칙(M1-착수-준비 §2) */
  storyDeck: { slotsStart: number; maxCopies: number; maxLegendary: number; legendaryRarity: string; exactSize: boolean; minAttackCards: number; minConstructionCards: number; maxTactics: number; savedDecks: number };
  /** 별 조건: ★2 = 기지 HP 비율 이상, ★3 = 누출 이하 */
  stars: { hpRatioForTwo: number; leaksForThree: number };
  /** 버프 상한(M2 §9.1): 피해 배율 최대, 간격 배율 최소, 사거리 더하기 최대 */
  buffCaps: { damageMultiplierMax: number; intervalMultiplierMin: number; rangeAddMax: number };
}

export interface DeckEntry {
  cardId: string;
  count: number;
}

export interface Content {
  contentVersion: string;
  /** economy.json(없으면 null) */
  economy: EconomyConfig | null;
  balance: BalanceConfig;
  board: BoardDef;
  encounterId: string;
  cards: ReadonlyMap<string, CardDef>;
  enemies: ReadonlyMap<string, EnemyDef>;
  waves: WaveDef[];
  starterDeck: DeckEntry[];
  /** 모든 시작 덱(id → 카드 목록). 기본 덱 + G1 비교용 밀집형 덱 등. */
  starterDecks: ReadonlyMap<string, { name: string; description: string; cards: DeckEntry[]; deckRule: 'prototype' | 'story' }>;
  /** 맵(id → 보드). 기본 맵(map-prototype, M01) 포함 */
  maps: ReadonlyMap<string, MapDef>;
  /** 스테이지(id → 정의). 지역 스테이지 + 테스트 스테이지(G1) */
  stages: ReadonlyMap<string, StageDef>;
  regions: RegionDef[];
  defaultDeckId: string;
  /** 데이터에 없어 기획서 본문 값으로 보충한 항목 등 경고. */
  warnings: string[];
  /** 지금 빌드에서 쓸 수 있는 카드(P0 + 1차 플레이테스트 세트) */
  usableCardIds: ReadonlySet<string>;
}

export interface MapDef { id: string; name: string; board: BoardDef }

/** pick: 첫 클리어 때 cardIds 중 count장을 골라 받음(2-9 보스, 1번만) */
export interface StageReward { cards: DeckEntry[]; deckSlots?: number; pick?: { cardIds: string[]; count: number } }

export interface StageDef {
  id: string;
  name: string;
  /** 지역 스테이지면 지역 id, 테스트 스테이지면 null */
  regionId: string | null;
  /** 지역 안 순서(0부터). 앞 스테이지를 깨면 열린다 */
  order: number;
  mapId: string;
  board: BoardDef;
  deckRule: 'story' | 'prototype';
  waves: WaveDef[];
  reward: StageReward;
  tutorial: boolean;
}

export interface RegionDef { id: string; name: string; stageIds: string[] }

export interface RawContent {
  cards: unknown;
  enemies: unknown;
  waves: unknown;
  balance: unknown;
  starterDeck: unknown;
  /** 추가 시작 덱(선택). */
  extraDecks?: unknown[];
  map: unknown;
  /** M1: 맵 목록·스테이지(선택) */
  maps?: unknown;
  stages?: unknown;
  /** M2: 골드·상점 수치(선택, 없으면 골드 지급 없음) */
  economy?: unknown;
}

/** M2 골드 수치(economy.json gold) */
export interface GoldConfig {
  firstClear: number; firstClearBoss: number; retryWin: number; retryWinDailyLimit: number;
  starTwo: number; starThree: number; bossStarMultiplier: number; adGold: number; adGoldDailyLimit: number;
}
/** 등급별 값(상점 등급 = rarities). */
export type RarityTable<T> = Readonly<Record<string, T>>;
export interface PackConfig {
  price: number;
  /** 등급 → 카드 ID(같은 등급 안은 같은 확률) */
  pool: RarityTable<readonly string[]>;
  /** 칸마다 등급 → % (합 100) */
  slots: readonly RarityTable<number>[];
  pity: { heroPacks: number; legendPacks: number };
  adPackDailyLimit: number;
}
export interface ShardConfig { fromDuplicate: RarityTable<number>; craft: RarityTable<number> }
export interface DailySinglesConfig { slots: readonly RarityTable<number>[]; price: RarityTable<number> }
export interface EnhanceConfig {
  maxLevel: number;
  /** 등급 → 단계마다 재료 장수(길이 maxLevel) */
  materials: RarityTable<readonly number[]>;
  goldBase: RarityTable<number>;
  goldStep: readonly number[];
  effectPerLevel: readonly number[];
}
/** M2 상점(1-E1). 데이터에 없으면 null(M1 데이터 호환). */
export interface ShopConfig {
  rarities: readonly string[];
  /** 카드 데이터 등급 → 상점 등급(예: 기본 → 일반) */
  rarityAlias: RarityTable<string>;
  pack: PackConfig;
  shards: ShardConfig;
  dailySingles: DailySinglesConfig;
  enhance: EnhanceConfig;
}
export interface EconomyConfig { gold: GoldConfig; shop: ShopConfig | null }
