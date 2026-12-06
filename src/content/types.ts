// 콘텐츠 정의(검증 후 런타임 DTO). 원본은 docs/gdd/data/*.json.
import type { Cell } from '../core/api';

export type CardKind = 'construction' | 'tower' | 'tactic' | 'support' | 'trap';
/** poison = 방어 무시 지속 피해(독탑) */
export type DamageType = 'physical' | 'fire' | 'cold' | 'poison';

/** 상하좌우 인접 효과. 같은 name은 겹치지 않고 가장 좋은 값 하나만. */
export interface AdjacentEffect {
  name: string;
  /** 화면 표시 이름(예: 동력·보강·공명·연계). 없으면 name */
  label?: string;
  stat: 'damage' | 'interval';
  /** 고정 배율(damage는 >1이 좋음, interval은 <1이 좋음) */
  multiplier?: number;
  /** 공명로: 인접 공격탑의 서로 다른 종류 수 → 배율 */
  byDistinctTowerKinds?: Record<number, number>;
  /** 자기 효과 조건: differentAttackTower = 다른 종류 공격탑과 인접 */
  condition?: 'differentAttackTower';
}

export interface TrapStats { damage: number; damageType: DamageType; hitCooldownTicks: number; forbidAdjacentToSpawnCore: boolean }
export type ContentPhase = 'P0' | 'P1' | 'P2';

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
  /** 독탑: tickTicks마다 damagePerTick(방어 무시), durationTicks 동안. 재적중 시 갱신 */
  poison?: { damagePerTick: number; tickTicks: number; durationTicks: number };
}

export type TacticEffect =
  | { kind: 'repair'; heal: number }
  | { kind: 'redraw'; draw: number }
  | { kind: 'unsupported' }; // P1 이후 전술(과부하·방어 개조)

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
  selfAdjacentEffect?: AdjacentEffect;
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
}

export interface WaveGroup {
  enemyId: string;
  count: number;
  interval: number; // 그룹 안 개체 간격(초)
  intervalTicks: number;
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
  spawn: Cell;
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
  scope: { P0CardIds: string[]; P0EnemyIds: string[]; playtestCardIds: string[] };
}

export interface DeckEntry {
  cardId: string;
  count: number;
}

export interface Content {
  contentVersion: string;
  balance: BalanceConfig;
  board: BoardDef;
  encounterId: string;
  cards: ReadonlyMap<string, CardDef>;
  enemies: ReadonlyMap<string, EnemyDef>;
  waves: WaveDef[];
  starterDeck: DeckEntry[];
  /** 모든 시작 덱(id → 카드 목록). 기본 덱 + G1 비교용 밀집형 덱 등. */
  starterDecks: ReadonlyMap<string, { name: string; description: string; cards: DeckEntry[] }>;
  defaultDeckId: string;
  /** 데이터에 없어 기획서 본문 값으로 보충한 항목 등 경고. */
  warnings: string[];
  /** 지금 빌드에서 쓸 수 있는 카드(P0 + 1차 플레이테스트 세트) */
  usableCardIds: ReadonlySet<string>;
}

export interface RawContent {
  cards: unknown;
  enemies: unknown;
  waves: unknown;
  balance: unknown;
  starterDeck: unknown;
  /** 추가 시작 덱(선택). */
  extraDecks?: unknown[];
  map: unknown;
}
