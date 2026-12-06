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
  | { kind: 'playCard'; commandId: string; cardInstanceId: string; cell?: Cell; rotation?: Rotation; targetCardInstanceId?: string }
  | { kind: 'demolish'; commandId: string; entityId: string }
  | { kind: 'undo'; commandId: string }
  | { kind: 'mulligan'; commandId: string; cardInstanceIds: string[] }
  | { kind: 'startCombat'; commandId: string };

export type CommandResult = { ok: true; events: DomainEvent[] } | { ok: false; reason: string };

/** R-12 거절 사유 코드(CommandResult.reason / PlacementPreview.reason / hand[].reason 값). 한국어 문구는 core/reasons.ts REASON_TEXT. */
export type RejectReason =
  | 'NOT_PREP' | 'DUPLICATE_COMMAND' | 'INVALID_COMMAND' | 'CARD_NOT_IN_HAND' | 'CARD_UNAVAILABLE' | 'NO_SUPPLY'
  | 'OUT_OF_BOUNDS' | 'ON_SPAWN' | 'ON_CORE' | 'OCCUPIED' | 'BLOCKS_PATH' | 'TOWER_CAP' | 'CORE_FULL_HP'
  | 'REDRAW_USED' | 'REDRAW_NO_OTHER_CARD' | 'REDRAW_NOTHING_TO_DRAW' | 'MULLIGAN_KEEPS_LAST_ATTACK' | 'MULLIGAN_UNAVAILABLE'
  | 'USE_UNDO_INSTEAD' | 'NOTHING_TO_UNDO' | 'INVALID_TARGET' | 'NO_PATH_CORRUPT'
  | 'TRAP_NEAR_SPAWN_CORE' | 'SUPPORT_CAP';

/** 설치 미리보기(상태 변경 없음). */
export interface PlacementPreview {
  valid: boolean;
  reason?: string;
  cells: Cell[];
  path: Cell[]; // 설치 후 예상 경로
  range?: number;
  /** 관통탑: 이 회전 방향으로 공격하는 칸(0=+x 오른쪽, 90=+y 아래, 180=−x 왼쪽, 270=−y 위). 보드 안 칸만 */
  line?: Cell[];
  /** 지원·보강 성벽: 놓으면 인접 효과를 새로 받거나 바뀌는 공격탑 entityId */
  buffTargets?: string[];
}

export interface DomainEvent { type: string; [k: string]: unknown }

/** 화면이 그리는 데 필요한 읽기 전용 상태. */
export interface GameView {
  wave: number;
  totalWaves: number;
  phase: Phase;
  coreHp: number;
  coreMaxHp: number;
  supply: number;
  board: { width: number; height: number; spawn: Cell; core: Cell };
  /**
   * rotation: 관통탑 방향(0=오른쪽 90=아래 180=왼쪽 270=위)·ㄴ자 회전. passable: 덫(적이 지나감).
   * buffs: 인접 효과(공격탑만, 준비 단계에서도 계산). 같은 name은 하나만.
   */
  structures: { entityId: string; cardId: string; cells: Cell[]; level: number; rotation?: Rotation; passable?: boolean; buffs?: { name: string; stat: 'damage' | 'interval'; multiplier: number; label?: string; text?: string }[] }[];
  enemies: { spawnId: number; enemyId: string; x: number; y: number; hp: number; maxHp: number; slowed: boolean; poisoned?: boolean }[];
  path: Cell[];
  /** drawCount: 재정비 카드일 때 지금 쓰면 뽑게 될 장수(R-06). 1이면 UI가 확인 창을 띄운다. */
  hand: { instanceId: string; cardId: string; playable: boolean; reason?: string; drawCount?: number }[];
  pileCounts: { draw: number; discard: number; pending: number };
  nextWave: { enemyId: string; count: number }[];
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
