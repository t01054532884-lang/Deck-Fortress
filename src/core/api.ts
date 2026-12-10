// 개발 1팀(코어) ↔ 개발 2팀(화면·플랫폼) 경계 계약.
// 바꿀 때는 관리자팀에 먼저 알리고 1팀이 수정한다. UI는 이 파일의 타입·함수만 쓴다.

export type Cell = readonly [x: number, y: number];
/**
 * 회전(도). 화면 좌표(x 오른쪽, y 아래) 기준 시계 방향.
 * - ㄴ자 방벽: 면적 회전 (x,y)→(−y,x) 후 minX/minY=0 정규화.
 * - 관통탑(방향 카드): 공격 방향 0=+x(오른쪽) · 90=+y(아래) · 180=−x(왼쪽) · 270=−y(위).
 */
export type Rotation = 0 | 90 | 180 | 270;
export type Phase = 'prep' | 'combat' | 'paused' | 'waveWon' | 'encounterWon' | 'defeat';

/** UI가 보내는 명령. commandId로 중복 적용을 막는다(기획서 8장). */
export type Command =
  /** targetEntityId: 대상 건물(C11 과부하 — 내 공격탑) */
  | { kind: 'playCard'; commandId: string; cardInstanceId: string; cell?: Cell; rotation?: Rotation; targetCardInstanceId?: string; targetEntityId?: string }
  | { kind: 'demolish'; commandId: string; entityId: string }
  | { kind: 'undo'; commandId: string }
  | { kind: 'mulligan'; commandId: string; cardInstanceIds: string[] }
  | { kind: 'startCombat'; commandId: string };

/** blockedSpawn: BLOCKS_PATH 거절일 때 길이 끊기는 입구 번호(0부터, 입구 2개 맵에서만) */
export type CommandResult = { ok: true; events: DomainEvent[] } | { ok: false; reason: string; blockedSpawn?: number[] };

/** R-12 거절 사유 코드(CommandResult.reason / PlacementPreview.reason / hand[].reason 값). 한국어 문구는 core/reasons.ts REASON_TEXT. */
export type RejectReason =
  | 'NOT_PREP' | 'DUPLICATE_COMMAND' | 'INVALID_COMMAND' | 'CARD_NOT_IN_HAND' | 'CARD_UNAVAILABLE' | 'NO_SUPPLY'
  | 'OUT_OF_BOUNDS' | 'ON_SPAWN' | 'ON_CORE' | 'OCCUPIED' | 'BLOCKS_PATH' | 'TOWER_CAP' | 'CORE_FULL_HP'
  | 'REDRAW_USED' | 'REDRAW_NO_OTHER_CARD' | 'REDRAW_NOTHING_TO_DRAW' | 'MULLIGAN_KEEPS_LAST_ATTACK' | 'MULLIGAN_UNAVAILABLE'
  | 'USE_UNDO_INSTEAD' | 'NOTHING_TO_UNDO' | 'INVALID_TARGET' | 'NO_PATH_CORRUPT'
  | 'TRAP_NEAR_SPAWN_CORE' | 'SUPPORT_CAP' | 'LIMIT_REACHED' | 'NO_TARGET_TOWER';

/** 설치 미리보기(상태 변경 없음). */
export interface PlacementPreview {
  valid: boolean;
  reason?: string;
  cells: Cell[];
  path: Cell[]; // 설치 후 예상 경로(입구 1)
  /** 입구별 설치 후 예상 경로(입구 2개 맵에서만 있음) */
  paths?: Cell[][];
  range?: number;
  /** 관통탑: 이 회전 방향으로 공격하는 칸(0=+x 오른쪽, 90=+y 아래, 180=−x 왼쪽, 270=−y 위). 보드 안 칸만 */
  line?: Cell[];
  /** 지원·보강 성벽: 놓으면 인접 효과를 새로 받거나 바뀌는 공격탑 entityId */
  buffTargets?: string[];
  /** BLOCKS_PATH일 때 길이 끊기는 입구 번호(paths·nextWave[].spawn과 같은 0부터 번호, 입구 2개 맵에서만) */
  blockedSpawn?: number[];
}

export interface DomainEvent { type: string; [k: string]: unknown }
/**
 * E07 균열 도약 이벤트(명세 5.5, 2팀 표시용). 적은 다른 적 이벤트처럼 spawnId로 가리킨다.
 * - riftLeapWindup: 준비 시작 틱에 1번. to = 착지 칸(여기서 확정, 바뀌지 않음), seconds = 준비 시간
 * - riftLeap: 순간이동한 틱에 1번(착지 칸이 그 사이 벽으로 막히면 도약 취소 — 이벤트 없음)
 * 반대편 균열: bossSummonWarning·bossSummon에 cell(소환 칸)이 붙는다(midPath면 길 가운데 칸).
 * 이어하기·그리기용 상태는 GameView.enemies[].leap { to, secondsLeft }.
 */
export interface RiftLeapWindupEvent { type: 'riftLeapWindup'; spawnId: number; from: Cell; to: Cell; seconds: number }
/** skippedTraps: triggerSkippedTraps일 때 지나치며 발동한 덫 entityId(길 순서). 덫마다 trapTriggered { byLeap: true, order }도 같은 틱에 먼저 나옴 */
export interface RiftLeapEvent { type: 'riftLeap'; spawnId: number; from: Cell; to: Cell; skippedTraps?: string[] }

/** 화면이 그리는 데 필요한 읽기 전용 상태. */
export interface GameView {
  wave: number;
  totalWaves: number;
  phase: Phase;
  coreHp: number;
  coreMaxHp: number;
  supply: number;
  /** obstacles: 장애물 칸(바위 — 건설 불가·통행 불가). 장애물 없는 맵은 빈 배열 */
  /** spawns: 입구 목록(M2 입구 2개 맵). spawn = spawns[0] */
  board: { width: number; height: number; spawn: Cell; core: Cell; obstacles?: Cell[]; spawns?: Cell[] };
  /**
   * rotation: 관통탑 방향(0=오른쪽 90=아래 180=왼쪽 270=위)·ㄴ자 회전. passable: 덫(적이 지나감).
   * buffs: 인접 효과(공격탑만, 준비 단계에서도 계산). 같은 name은 하나만.
   */
  structures: { entityId: string; cardId: string; cells: Cell[]; level: number; rotation?: Rotation; passable?: boolean; buffs?: { name: string; stat: 'damage' | 'interval' | 'range'; multiplier: number; add?: number; label?: string; text?: string }[]; stunned?: boolean; warned?: boolean; pulse?: { on: boolean; secondsLeft: number } }[];
  /**
   * boss: 보스(화면 위 HP 막대). heading: 지금 이동 방향 단위 벡터(앞 방패 반원 방향).
   * frontShield: 앞 방패 배율(E04) — 진행 방향 앞쪽 탑에게 받는 피해 ×값.
   * auraArmor: 균열 갑옷(E07 오라)으로 오른 방어(오른 적에게 작은 방패 아이콘).
   */
  enemies: { spawnId: number; enemyId: string; x: number; y: number; hp: number; maxHp: number; slowed: boolean; poisoned?: boolean; boss?: boolean; heading?: [number, number]; frontShield?: number; auraArmor?: number; leap?: { to: Cell; secondsLeft: number };
    /** VIS-08: 감속 중일 때만(slowed = true와 같은 조건). amount = 실제 감속 비율(보스 감속 배율 반영, 0.4 = 40% 느림), secondsLeft = 남은 시간(1배속 기준 초) */
    slow?: { amount: number; secondsLeft: number } }[];
  path: Cell[];
  /** 입구별 경로(입구 2개 맵에서만 있음). path = paths[0] */
  paths?: Cell[][];
  /** 전투 중에만: 지금까지 처리한 틱 수(전투 시작 = 0, 20Hz). structures[].pulse는 다음 틱(combatTick + 1) 기준 */
  combatTick?: number;
  /** drawCount: 재정비 카드일 때 지금 쓰면 뽑게 될 장수(R-06). 1이면 UI가 확인 창을 띄운다. */
  hand: { instanceId: string; cardId: string; playable: boolean; reason?: string; drawCount?: number }[];
  pileCounts: { draw: number; discard: number; pending: number };
  /** spawn: 나오는 입구 번호(입구 2개 맵에서만 있음) */
  nextWave: { enemyId: string; count: number; spawn?: number }[];
  /**
   * VIS-02 V2-b: 전투 중(phase combat·paused)에만, 지금 웨이브 다음에 올 웨이브(wave = 지금 + 1) 구성. 묶음 모양은 nextWave와 같음.
   * 마지막 웨이브(wave = totalWaves) 전투 중이거나 준비·결과 단계면 없음. 준비 단계에서는 nextWave를 쓴다.
   */
  upcomingWave?: { wave: number; groups: { enemyId: string; count: number; spawn?: number }[] };
  canUndo: boolean;
  /** 첫 플레이 안내(기획서 13장). 안내를 켜고 시작한 게임에서 진행 중일 때만 있음. */
  tutorial?: TutorialView;
}

// ── 첫 플레이 안내(튜토리얼) ──
/** 첫 준비: 카드 선택 → 칸 선택 → 미리보기 → 확정 → 되돌리기 → 전투 시작 / 웨이브 2: 방벽으로 경로 바꾸기 / 웨이브 3: 새 적 예고 */
export type TutorialStep =
  | 'selectCard' | 'selectCell' | 'preview' | 'confirm' | 'undo' | 'startCombat'
  | 'wave2Walls' | 'newEnemyWarning' | 'done';

export interface TutorialPopup {
  id: string;
  /** 번역 키. text는 한국어 기본 문구 */
  textKey: string;
  text: string;
  /** "알겠어요"로 닫을 수 있는지(닫으면 tutorialInput({kind:'dismiss'})) */
  dismissible: boolean;
}

export interface TutorialView {
  step: TutorialStep;
  /** 지금 화면에 보여 줄 안내(최대 2개 — 3개 이상 쌓지 않음) */
  popups: TutorialPopup[];
  /** 강조할 대상 */
  highlight: { cardInstanceIds: string[]; cells: Cell[]; buttons: ('confirm' | 'undo' | 'startCombat')[] };
  canSkip: boolean;
}

/** UI에서만 일어나는 행동(카드·칸 선택 등)을 안내에 알린다. 게임 상태·검증 규칙은 바뀌지 않는다. */
export type TutorialInput =
  | { kind: 'cardSelected'; cardInstanceId: string }
  | { kind: 'cardDeselected' }
  | { kind: 'cellSelected'; cell: Cell; rotation?: Rotation }
  | { kind: 'dismiss'; popupId: string }
  | { kind: 'skip' };

// ── 결과 화면 요약(기획서 13장 결과) ──
export interface ResultSummary {
  result: 'won' | 'lost' | 'inProgress';
  reachedWave: number;
  maxWave: number;
  coreHp: number;
  coreMaxHp: number;
  totalLeaks: number;
  /** [0] = 웨이브 1. 치른 웨이브까지만 */
  leaksPerWave: number[];
  totalKills: number;
  /** 유효 피해 큰 순. 철거된 타워도 포함(demolished) */
  towers: { entityId: string; cardId: string; damage: number; slowAssist: number; demolished: boolean }[];
  /** 카드 종류별 합계. share = 전체 유효 피해 대비 */
  byCard: { cardId: string; towers: number; damage: number; share: number; slowAssist: number }[];
  /** 서리 감속이 걸린 적에게 다른 타워가 준 유효 피해 합 */
  slowAssistTotal: number;
  deck: { deckId: string | null; cards: { cardId: string; count: number }[] };
  seed: number;
}

export interface Game {
  view(): GameView;
  preview(cardInstanceId: string, cell: Cell, rotation?: Rotation): PlacementPreview;
  execute(cmd: Command): CommandResult;
  /** 전투 중 시뮬레이션 진행(실시간 초). 내부는 20Hz 고정 틱. */
  advance(realSeconds: number, speed: 1 | 2): DomainEvent[];
  setPaused(paused: boolean): void;
  /** 저장용 스냅샷(준비 스냅샷 또는 전투 시작 체크포인트). JSON 직렬화 가능. */
  snapshot(): SaveData;
  /** 안내가 켜진 게임에서 UI 행동을 알린다(선택 구현). */
  tutorialInput?(input: TutorialInput): void;
  /** 결과 화면 요약(진행 중에도 호출 가능, 선택 구현). */
  summary?(): ResultSummary;
}

export interface SaveData { schemaVersion: number; contentVersion: string; [k: string]: unknown }

export interface GameFactory {
  /** deckId: 시작 덱 id(예: 'starter-default', 'starter-dense'). 생략하면 기본 덱. */
  newGame(seed: number, deckId?: string): Game;
  restore(save: SaveData): Game;
  /** 덱 고르기 화면용 시작 덱 목록(선택 구현). UI는 content를 직접 읽지 않는다. */
  listStarterDecks?(): StarterDeckInfo[];
}

export interface StarterDeckInfo {
  id: string;
  name: string;
  description: string;
  isDefault: boolean;
  total: number;
  canDepart: boolean;
  /** 덱에 든 카드(데이터 순서) */
  cards: { cardId: string; name: string; count: number; cost: number; kind: 'tower' | 'construction' | 'tactic' | 'support' | 'trap'; rarity: string; effect: string }[];
}

/** 플랫폼 경계(개발 2팀 구현). 게임 로직은 이 인터페이스만 본다. */
export interface IPlatformServices {
  saveText(key: string, text: string): Promise<void>;
  loadText(key: string): Promise<string | null>;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;
}

// ── M1 이야기 모드: 프로필·지역·스테이지·덱 편집 (1-A~1-C) ──
// 프로필 저장·읽기(키 df.profile)는 플랫폼(2팀). 코어는 직렬화·검증·버전(profile schemaVersion)만 한다.

export interface DeckCardEntry { cardId: string; count: number }

/** 프로필(전투 세이브와 버전이 따로). JSON 직렬화 가능 */
export interface ProfileData {
  schemaVersion: number;
  /** 컬렉션: cardId → 가진 복사본 수 */
  collection: Record<string, number>;
  /** 저장 덱(개수는 데이터 storyDeck.savedDecks, M1 = 3) */
  decks: { name: string; cards: DeckCardEntry[] }[];
  /** 사용 중인 덱 번호(0부터) */
  activeDeck: number;
  /** 덱 칸(시작 10, 1-9 첫 클리어 뒤 12). 덱은 정확히 이 장수 */
  deckSlots: number;
  /** 스테이지 기록: 클리어 횟수·최고 별(0~3) */
  stages: Record<string, { clears: number; bestStars: number }>;
  tutorialDone: boolean;
  /** 보스 고르기 보상 기록(스테이지 id → 고른 카드). chosen이 없으면 아직 안 고름. 1번만 */
  picks?: Record<string, { chosen?: string[] }>;
  // ── 프로필 v2(M2, 상점 명세 §7.3). 코어가 만들거나 읽은 v2 프로필에는 늘 있다(타입만 선택) ──
  /** 사용자 식별키 hash(토스, 없으면 생략) */
  ownerKey?: string;
  /** gems는 M4 자리(0 고정) */
  wallet?: { gold: number; gems: number };
  /** 조각 */
  shards?: number;
  /** 강화(1-E6에서 사용) */
  enhance?: Record<string, { level: number; material: number }>;
  /** 골드 팩 기록·천장·뽑기 난수 상태(1-E3에서 사용) */
  pack?: { opened: number; pityHero: number; pityLegend: number; rng: number; pending?: PackPending };
  /** 하루 횟수(date = 앱이 넘긴 'YYYY-MM-DD', 바뀌면 0으로) */
  daily?: { date: string; adGold: number; adPack: number; retryGold: number; singles: { cardId: string; bought: boolean }[] };
  /** 별 골드를 받은 스테이지(★2·★3 각 1번) */
  starGold?: Record<string, { two?: boolean; three?: boolean }>;
  /** m1GoldBackfill: M1 클리어분 골드 소급을 끝냄 */
  flags?: { m1GoldBackfill: boolean };
  /** M4 자리(빈 배열·false 고정) */
  purchases?: unknown[];
  adFree?: boolean;
}

export interface StageInfo {
  id: string;
  name: string;
  regionId: string;
  /** 지역 안 순서(0부터) */
  order: number;
  waves: number;
  /** 이 스테이지에 나오는 적 id(등장 순) */
  enemies: string[];
  /** 지역 안에서 이 스테이지에 처음 나오는 적 */
  newEnemies: string[];
  /** pick: 첫 클리어 때 cards 중 count장을 골라 받음(2-9 보스) */
  reward: { cards: { cardId: string; name: string; count: number }[]; deckSlots?: number; pick?: { count: number; cards: { cardId: string; name: string }[] } };
  /** 깼지만 고르기 보상을 아직 안 고름(true면 UI가 고르기 창을 다시 띄움) */
  pickPending?: boolean;
  unlocked: boolean;
  cleared: boolean;
  bestStars: number;
  /** 튜토리얼 스테이지(1-1) */
  tutorial: boolean;
  /** 보스가 나오는 스테이지 */
  boss: boolean;
  /** 맵(지도·스테이지 정보 미리보기용) */
  board: { width: number; height: number; spawn: Cell; core: Cell; obstacles: Cell[]; spawns: Cell[] };
  /** 웨이브별 묶음(등장 순). 예: [[{enemyId:'E03',count:4},{enemyId:'E01',count:12}], …] */
  waveGroups: { enemyId: string; count: number }[][];
}

export interface RegionInfo { id: string; name: string; stages: StageInfo[] }

/** 덱 검사 결과(덱 편집 화면). code는 deckRules의 issue 코드 */
export interface DeckCheckView {
  canStart: boolean;
  total: number;
  slots: number;
  issues: { code: string; message: string; cardId?: string }[];
}

/** 컬렉션 화면용 카드(이 지역에서 얻을 수 있는 카드 + 가진 카드) */
export interface CollectionCard {
  cardId: string;
  name: string;
  cost: number;
  kind: 'tower' | 'construction' | 'tactic' | 'support' | 'trap';
  rarity: string;
  effect: string;
  owned: number;
  /** 아직 없으면 어디서 얻는지(첫 클리어 보상 스테이지 id), 시작 카드면 null */
  rewardFrom: string | null;
}

export interface StoryService {
  /** 처음 실행: 튜토리얼 덱이 컬렉션과 저장 덱 1번에 들어간 새 프로필 */
  newProfile(): ProfileData;
  /** 저장된 텍스트/객체 → 검증된 프로필. 손상 시 ProfileError(code) — 조용히 새로 만들지 말 것 */
  parseProfile(raw: unknown): ProfileData;
  /** 저장용 텍스트(체크섬 포함) */
  serializeProfile(p: ProfileData): string;
  listRegions(p: ProfileData): RegionInfo[];
  listCollection(p: ProfileData): CollectionCard[];
  /** 덱 편집 검사(정확한 장수·같은 카드 2·전설 1·가진 장수) */
  checkDeck(p: ProfileData, cards: DeckCardEntry[]): DeckCheckView;
  /** 아래 셋은 새 프로필을 돌려준다(원본은 그대로) */
  setDeck(p: ProfileData, index: number, cards: DeckCardEntry[]): ProfileData;
  renameDeck(p: ProfileData, index: number, name: string): ProfileData;
  setActiveDeck(p: ProfileData, index: number): ProfileData;
  /** 사용 중인 덱으로 스테이지 전투 시작. 잠긴 스테이지·규칙 위반 덱이면 오류 */
  newStageGame(seed: number, p: ProfileData, stageId: string): Game;
  /** 전투가 끝난 뒤(승리·패배) 결과 반영: 별·첫 클리어 보상·다음 스테이지 열기. 새 프로필을 저장할 것 */
  /** today: 앱이 넘기는 기기 날짜 'YYYY-MM-DD'(재도전 골드 하루 한도용). 없으면 재도전 골드 없음 */
  completeStage(p: ProfileData, stageId: string, summary: ResultSummary, today?: string): StageCompletion;
  /** 고르기 보상 받기(1번만). 고를 게 없거나 이미 골랐거나 후보 밖이면 Error */
  choosePick?(p: ProfileData, stageId: string, cardIds: string[]): ProfileData;
  /** M2 팩 확률표(economy.json에서 계산). 상점 데이터가 없으면 없음 */
  packOdds?(): PackOdds;
  /**
   * M2 1-E3 팩 열기(명세 §2.5): 골드(또는 광고 한도)를 쓰고 3장을 계산해 프로필에 바로 넣는다.
   * 돌려준 profile을 **연출 전에 바로 저장**하고, 연출이 끝나면 ackPack. source 'ad'는 today 필요(하루 한도).
   * 실패: ShopError(code 'noGold' | 'adLimit' | 'needToday' | 'noShop')
   */
  openPack?(p: ProfileData, source: PackSource, today?: string): PackOpenResult;
  /** 연출을 다 봤음: pack.pending을 지운 새 프로필 */
  ackPack?(p: ProfileData): ProfileData;
  /** M2 1-E4 카드 만들기(명세 §4.2): 조각으로 팩 풀 28종 중 아무 카드. 결과는 §3 흐름. 실패 ShopError(noShards | notInPool | cardMaxed) */
  craftCard?(p: ProfileData, cardId: string): CraftResult;
  /** 카드 만들기 값(조각) — 상점 데이터 없으면 null */
  craftCost?(cardId: string): number | null;
  /** 누르기 전에 만들 수 있는지(버튼 회색 표시용). craftCard와 같은 규칙 */
  craftCheck?(p: ProfileData, cardId: string): CraftCheck;
  /** M2 1-E6 강화 정보(명세 §5): 지금 단계·다음 단계 필요량·조각 대체·골드·가능 여부 */
  enhanceInfo?(p: ProfileData, cardId: string): EnhanceInfo;
  /** 강화 1단계 올리기(되돌릴 수 없음 — 화면이 확인 창 1번). 재료가 모자라면 조각으로 채움. 실패 ShopError(maxLevel | notOwned | noMaterial | noGold | notInPool) */
  enhance?(p: ProfileData, cardId: string): EnhanceResult;
  /** M2 1-E5 오늘의 낱장(명세 §4.1): 날짜 + 식별키로 정한 3장(같은 날 같은 3장). 프로필은 안 바꿈. ownerKey 생략 시 p.ownerKey ?? 'local' */
  dailySingles?(p: ProfileData, today: string, ownerKey?: string): DailySingle[];
  /** 낱장 사기(칸마다 하루 1장). 실패 ShopError(noGold | alreadyBought | badSlot) */
  buySingle?(p: ProfileData, slot: number, today: string, ownerKey?: string): BuySingleResult;
  /** M2 1-E7 광고 보상 오늘 횟수(버튼 "오늘 n/5" 표시용). 프로필은 안 바꿈 */
  adRewardStatus?(p: ProfileData, today: string): AdRewardStatus;
  /**
   * M2 1-E7 광고 보상 지급(명세 §6.1). 광고 SDK는 모름 — 2팀이 `userEarnedReward`를 받은 뒤에만 부른다.
   * 'gold' = 골드 +adGold(하루 adGoldDailyLimit번), 'pack' = 골드 팩 1개(천장 포함, 하루 adPackDailyLimit번, openPack(p,'ad')와 같음).
   * 돌려준 profile을 바로 저장. 실패 ShopError(adLimit | needToday | badKind | noShop | notV2) — 프로필 그대로
   */
  grantAdReward?(p: ProfileData, kind: AdRewardKind, today: string): AdRewardResult;
}

export interface StageCompletion {
  profile: ProfileData;
  won: boolean;
  /** 이번 판 별(0 = 패배). ★1 클리어, ★2 기지 HP 50% 이상, ★3 누출 0 */
  stars: number;
  /** 이번에 처음 얻은 별 수만큼 갱신된 최고 별 */
  bestStars: number;
  firstClear: boolean;
  /** 첫 클리어 보상(두 번째부터는 빈 배열) */
  rewardCards: { cardId: string; name: string; count: number; outcomes?: CardGrantOutcome[] }[];
  deckSlots: { before: number; after: number };
  /** 이번에 새로 열린 스테이지 id */
  unlocked: string[];
  /** 이번 판 골드(첫 클리어·별·재도전). 프로필 wallet.gold에 이미 더해짐 */
  gold?: { firstClear: number; stars: number; retry: number; total: number };
  /** 첫 클리어 고르기 보상: UI가 고르게 한 뒤 storyService.choosePick(profile, stageId, [cardId]) */
  pick?: { stageId: string; count: number; cards: { cardId: string; name: string }[] };
}

/** 팩 확률표(%, 소수 그대로 — 표시 자릿수는 화면이 정함). 2팀 m2-화면-계획 §2.8 */
export interface PackOdds {
  /** 칸마다 등급 확률(칸 1·2·3) */
  slots: { rarity: string; p: number }[][];
  /** 카드별: 칸 1·2 확률, 칸 3 확률 (= 등급 확률 ÷ 등급 종 수) */
  cards: { cardId: string; name: string; rarity: string; pSlot12: number; pSlot3: number }[];
  /** 천장: 영웅 n팩째·전설 m팩째 */
  pity: { hero: number; legend: number };
}

export type PackSource = 'gold' | 'ad';
/** 새 카드가 들어간 결과(명세 §3): 처음 가짐 / +1장 / 강화 재료 / 조각 */
export type CardGrantOutcome = 'new' | 'copy' | 'material' | 'shards';
export interface PackCardResult {
  cardId: string;
  /** 상점 등급(일반·희귀·영웅·전설) */
  rarity: string;
  outcome: CardGrantOutcome;
  /** outcome이 shards일 때 받은 조각 */
  shards?: number;
  /** shards와 같은 값(2팀 어댑터 이름). outcome이 shards일 때만 */
  amount?: number;
}
/** 열었지만 연출을 아직 안 본 팩(앱을 다시 켜면 한 번 보여 줌) */
export interface PackPending { source: PackSource; cards: PackCardResult[]; pityHit?: 'hero' | 'legend' }
export interface PackOpenResult {
  /** 골드·카드·천장·난수·pending이 이미 바뀐 프로필 — 받는 즉시 저장 */
  profile: ProfileData;
  cards: PackCardResult[];
  /** 천장 때문에 3번째 칸이 바뀐 경우 */
  pityHit?: 'hero' | 'legend';
  /** 연 뒤의 천장 수(= profile.pack.pityHero / pityLegend) */
  pity: { pityHero: number; pityLegend: number };
}

/** 카드 만들기 결과. profile은 조각·카드가 이미 바뀐 것 — 받는 즉시 저장 */
export interface CraftResult { profile: ProfileData; cardId: string; rarity: string; cost: number; outcome: CardGrantOutcome; amount?: number }

/** 오늘의 낱장 한 칸 */
export interface DailySingle { slot: number; cardId: string; name: string; rarity: string; price: number; bought: boolean }
/** 낱장을 산 결과. profile은 골드·카드·daily.singles가 이미 바뀐 것 — 받는 즉시 저장 */
/** M2 1-E7 광고 보상 종류: AD-1 결과 화면 골드 / AD-2 상점 무료 팩 */
export type AdRewardKind = 'gold' | 'pack';
/** 광고 보상 하나의 오늘 상태. ok = 한도가 남음 */
export interface AdRewardSlot { used: number; limit: number; ok: boolean }
export interface AdRewardStatus { gold: AdRewardSlot & { amount: number }; pack: AdRewardSlot }
/** 광고 보상 결과. used = 이번 것을 포함한 오늘 횟수 */
export type AdRewardResult =
  | { kind: 'gold'; profile: ProfileData; gold: number; used: number; limit: number }
  | { kind: 'pack'; profile: ProfileData; pack: PackOpenResult; used: number; limit: number };

export interface BuySingleResult { profile: ProfileData; slot: number; cardId: string; rarity: string; price: number; outcome: CardGrantOutcome; amount?: number }

/** 카드 만들기 가능 여부. cost는 풀 밖이면 null */
export interface CraftCheck { cost: number | null; ok: boolean; reason?: 'noShards' | 'cardMaxed' | 'notInPool' }

/** 강화 정보. effect·nextEffect는 상대값(0.05 = +5%) */
export interface EnhanceInfo {
  cardId: string; rarity: string; level: number; maxLevel: number;
  effect: number; nextEffect: number | null;
  /** 다음 단계에 필요한 재료 장수 / 가진 재료 */
  materialNeed: number; materialHave: number;
  /** 재료 1장 대신 조각(= 제작값), 모자란 재료를 채울 조각 */
  shardsPerMaterial: number; shardsNeeded: number;
  gold: number;
  canEnhance: boolean;
  reason?: 'maxLevel' | 'notOwned' | 'noMaterial' | 'noGold' | 'notInPool';
}
/** 강화 결과. profile은 단계·재료·조각·골드가 이미 바뀐 것 — 받는 즉시 저장 */
export interface EnhanceResult { profile: ProfileData; cardId: string; level: number; usedMaterial: number; usedShards: number; gold: number }
