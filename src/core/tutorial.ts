// 첫 플레이 안내(기획서 13장): 첫 준비에서 카드 선택 → 칸 선택 → 미리보기 → 확정 → 되돌리기 → 전투 시작,
// 웨이브 2에서 방벽이 경로를 바꾸는 사례, 웨이브 3에서 처음 나오는 적 예고. 건너뛸 수 있다.
// 안내는 관찰자일 뿐이다: 명령을 대신 실행하거나 검증 규칙을 바꾸지 않는다. 팝업은 한 번에 최대 2개.
import type { Cell, Command, CommandResult, DomainEvent, GameView, PlacementPreview, Rotation, TutorialInput, TutorialPopup, TutorialStep, TutorialView } from './api';
import type { Content } from '../content/types';

export const MAX_TUTORIAL_POPUPS = 2;

/** 저장에 들어가는 안내 상태(JSON). 실행 취소와 무관하게 앞으로만 진행한다. */
export interface TutorialState {
  version: 1;
  step: TutorialStep;
  /** UI에서 고른 카드·칸(미리보기·확정 단계 안내용) */
  selectedCard?: string;
  selectedCell?: Cell;
  /** 직전 행동이 거절된 사유(힌트 팝업 1개) */
  hint?: { reason: string };
  /** 처음 본 적(새 적 예고용) */
  seenEnemies: string[];
  /** 이번 단계에서 닫은 팝업 */
  dismissed: string[];
}

/** 안내가 읽는 게임 기능(DeckFortressGame이 만족). */
export interface TutorialHost {
  view(): GameView;
  preview(cardInstanceId: string, cell: Cell, rotation?: Rotation): PlacementPreview;
}

const STEP_ORDER: TutorialStep[] = ['selectCard', 'selectCell', 'preview', 'confirm', 'undo', 'startCombat', 'wave2Walls', 'newEnemyWarning', 'done'];
/** 단계가 화면에 나오는 웨이브 */
const STEP_WAVE: Partial<Record<TutorialStep, number>> = { wave2Walls: 2, newEnemyWarning: 3 };

const TEXT: Record<string, string> = {
  'tutorial.selectCard': '손패에서 공격 타워 카드를 눌러 고르세요.',
  'tutorial.selectCard.notBuilding': '이번에는 공격 타워 카드를 골라 보세요.',
  'tutorial.selectCell': '적이 지나는 길(흙길) 옆의 빈 칸을 누르세요. 표시한 칸은 사거리 안에 길이 많이 들어옵니다.',
  'tutorial.preview': '초록 칸이면 설치할 수 있어요. 원은 사거리, 하늘색 점선은 설치 뒤 바뀔 길입니다.',
  'tutorial.confirm': '확정 버튼을 누르면 보급을 쓰고 타워가 지어집니다.',
  'tutorial.undo': '잘못 놓았다면 되돌리기로 카드와 보급까지 원래대로 돌아갑니다. 한 번 눌러 보세요.',
  'tutorial.startCombat': '타워를 다시 놓고 전투 시작을 누르세요. 남은 손패는 다음 웨이브에 다시 섞입니다.',
  'tutorial.startCombat.needTower': '전투 전에 공격 타워를 하나 이상 다시 지어 두세요.',
  'tutorial.wave2Walls': '방벽은 적의 길을 바꿉니다. 길이 길어지면 타워가 더 오래 공격할 수 있어요.',
  'tutorial.newEnemyWarning': '다음 웨이브에 새 적이 나옵니다: {enemies}. "다음 적" 칸에서 미리 확인하세요.',
  'tutorial.hint': '설치할 수 없는 칸이에요: {reason}',
};

const popup = (id: string, textKey: string, dismissible: boolean, vars: Record<string, string> = {}): TutorialPopup => ({
  id, textKey, dismissible, text: Object.entries(vars).reduce((s, [k, v]) => s.replace(`{${k}}`, v), TEXT[textKey] ?? textKey),
});

export class TutorialController {
  constructor(private readonly content: Content, private st: TutorialState) {}

  static start(content: Content, view: GameView): TutorialController {
    return new TutorialController(content, { version: 1, step: 'selectCard', seenEnemies: firstWaveEnemies(view), dismissed: [] });
  }
  static fromState(content: Content, raw: unknown): TutorialController | null {
    if (!raw || typeof raw !== 'object') return null;
    const st = raw as TutorialState;
    if (st.version !== 1 || !STEP_ORDER.includes(st.step)) return null;
    return new TutorialController(content, { ...st, seenEnemies: [...(st.seenEnemies ?? [])], dismissed: [...(st.dismissed ?? [])] });
  }
  state(): TutorialState {
    return JSON.parse(JSON.stringify(this.st)) as TutorialState;
  }
  get step(): TutorialStep {
    return this.st.step;
  }

  private go(step: TutorialStep): void {
    this.st.step = step;
    this.st.dismissed = [];
    delete this.st.hint;
  }

  // ── 입력 ──
  input(host: TutorialHost, input: TutorialInput): void {
    if (this.st.step === 'done') return;
    const v = host.view();
    switch (input.kind) {
      case 'skip':
        this.go('done');
        return;
      case 'dismiss':
        if (!this.st.dismissed.includes(input.popupId)) this.st.dismissed.push(input.popupId);
        if (input.popupId === 'hint') delete this.st.hint;
        // 설명만 하는 단계는 닫으면 다음으로
        if (input.popupId === 'preview' && this.st.step === 'preview') this.go('confirm');
        if (input.popupId === 'wave2Walls' && this.st.step === 'wave2Walls') this.go('newEnemyWarning');
        if (input.popupId === 'newEnemyWarning' && this.st.step === 'newEnemyWarning') this.go('done');
        return;
      case 'cardDeselected':
        delete this.st.selectedCard;
        delete this.st.selectedCell;
        if (['selectCell', 'preview', 'confirm'].includes(this.st.step)) this.go('selectCard');
        return;
      case 'cardSelected': {
        this.st.selectedCard = input.cardInstanceId;
        delete this.st.selectedCell;
        if (!['selectCard', 'selectCell', 'preview', 'confirm'].includes(this.st.step)) return;
        const cardId = v.hand.find((h) => h.instanceId === input.cardInstanceId)?.cardId;
        const kind = cardId ? this.content.cards.get(cardId)?.kind : undefined;
        if (kind === 'tower' || kind === 'construction') this.go('selectCell');
        else {
          this.go('selectCard');
          this.st.hint = { reason: 'notBuilding' };
        }
        return;
      }
      case 'cellSelected': {
        this.st.selectedCell = [input.cell[0], input.cell[1]];
        if (!this.st.selectedCard || !['selectCell', 'preview', 'confirm'].includes(this.st.step)) return;
        const p = host.preview(this.st.selectedCard, input.cell, input.rotation);
        if (p.valid) this.go('preview');
        else {
          if (this.st.step !== 'selectCell') this.go('selectCell');
          this.st.hint = { reason: p.reason ?? 'INVALID_TARGET' };
        }
        return;
      }
    }
  }

  // ── 명령·이벤트 관찰 ──
  onCommand(host: TutorialHost, cmd: Command, result: CommandResult): void {
    if (this.st.step === 'done') return;
    if (!result.ok) {
      if (cmd.kind === 'playCard' && ['selectCell', 'preview', 'confirm'].includes(this.st.step)) this.st.hint = { reason: result.reason };
      return;
    }
    const placed = result.events.find((e) => e.type === 'structurePlaced');
    switch (cmd.kind) {
      case 'playCard':
        delete this.st.selectedCard;
        delete this.st.selectedCell;
        if (placed && STEP_ORDER.indexOf(this.st.step) <= STEP_ORDER.indexOf('confirm')) this.go('undo');
        else if (placed && this.st.step === 'wave2Walls' && this.content.cards.get(String(placed.cardId))?.kind === 'construction') this.go('newEnemyWarning');
        else delete this.st.hint;
        break;
      case 'undo':
        if (this.st.step === 'undo') this.go('startCombat');
        break;
      case 'startCombat':
        // 첫 웨이브 단계는 모두 끝난 것으로 보고, 웨이브 2 안내는 그 웨이브 준비에서 보여 준다
        if (STEP_ORDER.indexOf(this.st.step) <= STEP_ORDER.indexOf('startCombat')) this.go('wave2Walls');
        else if (this.st.step === 'wave2Walls' && host.view().wave >= 2) this.go('newEnemyWarning');
        else if (this.st.step === 'newEnemyWarning' && host.view().wave >= 3) this.go('done');
        break;
    }
  }

  onEvents(host: TutorialHost, events: readonly DomainEvent[]): void {
    for (const e of events) {
      if (e.type === 'enemySpawned' && !this.st.seenEnemies.includes(String(e.enemyId))) this.st.seenEnemies.push(String(e.enemyId));
      if ((e.type === 'defeat' || e.type === 'encounterWon') && this.st.step !== 'done') this.go('done');
    }
    void host;
  }

  // ── 화면 ──
  view(host: TutorialHost): TutorialView | undefined {
    const step = this.st.step;
    if (step === 'done') return undefined;
    const v = host.view();
    const empty: TutorialView = { step, popups: [], highlight: { cardInstanceIds: [], cells: [], buttons: [] }, canSkip: true };
    if (v.phase !== 'prep' || (STEP_WAVE[step] ?? 1) !== v.wave) return empty; // 그 단계의 웨이브 준비가 아니면 조용히
    const towerCards = v.hand.filter((h) => h.playable && this.content.cards.get(h.cardId)?.kind === 'tower').map((h) => h.instanceId);
    const popups: TutorialPopup[] = [];
    const hl = empty.highlight;
    const sel = this.st.selectedCard;
    switch (step) {
      case 'selectCard':
        popups.push(popup('selectCard', 'tutorial.selectCard', false));
        hl.cardInstanceIds = towerCards;
        break;
      case 'selectCell':
        popups.push(popup('selectCell', 'tutorial.selectCell', false));
        if (sel) {
          hl.cardInstanceIds = [sel];
          hl.cells = suggestCells(this.content, host, v, sel, 3);
        }
        break;
      case 'preview':
        popups.push(popup('preview', 'tutorial.preview', true));
        if (this.st.selectedCell) hl.cells = [this.st.selectedCell];
        hl.buttons = ['confirm'];
        break;
      case 'confirm':
        popups.push(popup('confirm', 'tutorial.confirm', false));
        if (this.st.selectedCell) hl.cells = [this.st.selectedCell];
        hl.buttons = ['confirm'];
        break;
      case 'undo':
        popups.push(popup('undo', 'tutorial.undo', false));
        hl.buttons = ['undo'];
        break;
      case 'startCombat': {
        const hasTower = v.structures.some((s) => this.content.cards.get(s.cardId)?.kind === 'tower');
        popups.push(popup('startCombat', hasTower ? 'tutorial.startCombat' : 'tutorial.startCombat.needTower', false));
        hl.buttons = ['startCombat'];
        if (!hasTower) hl.cardInstanceIds = towerCards;
        break;
      }
      case 'wave2Walls': {
        popups.push(popup('wave2Walls', 'tutorial.wave2Walls', true));
        const walls = v.hand.filter((h) => h.playable && this.content.cards.get(h.cardId)?.kind === 'construction');
        hl.cardInstanceIds = walls.map((h) => h.instanceId);
        if (walls[0]) hl.cells = suggestCells(this.content, host, v, walls[0].instanceId, 2);
        break;
      }
      case 'newEnemyWarning': {
        const fresh = v.nextWave.map((g) => g.enemyId).filter((id) => !this.st.seenEnemies.includes(id));
        if (!fresh.length) return empty;
        const names = [...new Set(fresh)].map((id) => this.content.enemies.get(id)?.name ?? id).join(', ');
        popups.push(popup('newEnemyWarning', 'tutorial.newEnemyWarning', true, { enemies: names }));
        break;
      }
    }
    if (this.st.hint) {
      popups.push(this.st.hint.reason === 'notBuilding'
        ? popup('hint', 'tutorial.selectCard.notBuilding', true)
        : popup('hint', 'tutorial.hint', true, { reason: this.st.hint.reason }));
    }
    return { ...empty, popups: popups.filter((p) => !this.st.dismissed.includes(p.id)).slice(0, MAX_TUTORIAL_POPUPS) };
  }
}

function firstWaveEnemies(v: GameView): string[] {
  return [...new Set(v.nextWave.map((g) => g.enemyId))];
}

/** 추천 칸: 타워는 사거리 안 경로 칸 수, 방벽은 경로가 늘어나는 만큼. 상태를 바꾸지 않는 미리보기만 쓴다. */
function suggestCells(content: Content, host: TutorialHost, v: GameView, instanceId: string, n: number): Cell[] {
  const def = content.cards.get(v.hand.find((h) => h.instanceId === instanceId)?.cardId ?? '');
  if (!def) return [];
  const scored: { cell: Cell; score: number }[] = [];
  for (let y = 0; y < v.board.height; y++) {
    for (let x = 0; x < v.board.width; x++) {
      const p = host.preview(instanceId, [x, y]);
      if (!p.valid) continue;
      let score: number;
      if (def.tower) score = p.path.filter((c) => Math.hypot(c[0] - x, c[1] - y) <= def.tower!.range + 1e-9).length;
      else score = p.path.length - v.path.length;
      if (score > 0) scored.push({ cell: [x, y], score });
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.cell[1] - b.cell[1] || a.cell[0] - b.cell[0]).slice(0, n).map((s) => s.cell);
}
