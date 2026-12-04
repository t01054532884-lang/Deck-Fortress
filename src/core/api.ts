// 개발 1팀(코어) ↔ 개발 2팀(화면·플랫폼) 경계 계약.
// 바꿀 때는 관리자팀에 먼저 알리고 1팀이 수정한다. UI는 이 파일의 타입·함수만 쓴다.

export type Cell = readonly [x: number, y: number];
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

/** 설치 미리보기(상태 변경 없음). */
export interface PlacementPreview {
  valid: boolean;
  reason?: string;
  cells: Cell[];
  path: Cell[]; // 설치 후 예상 경로
  range?: number;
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
  structures: { entityId: string; cardId: string; cells: Cell[]; level: number }[];
  enemies: { spawnId: number; enemyId: string; x: number; y: number; hp: number; maxHp: number; slowed: boolean }[];
  path: Cell[];
  hand: { instanceId: string; cardId: string; playable: boolean; reason?: string }[];
  pileCounts: { draw: number; discard: number; pending: number };
  nextWave: { enemyId: string; count: number }[];
  canUndo: boolean;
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
}

export interface SaveData { schemaVersion: number; contentVersion: string; [k: string]: unknown }

export interface GameFactory {
  newGame(seed: number): Game;
  restore(save: SaveData): Game;
}

/** 플랫폼 경계(개발 2팀 구현). 게임 로직은 이 인터페이스만 본다. */
export interface IPlatformServices {
  saveText(key: string, text: string): Promise<void>;
  loadText(key: string): Promise<string | null>;
  onPause(cb: () => void): void;
  onResume(cb: () => void): void;
}
