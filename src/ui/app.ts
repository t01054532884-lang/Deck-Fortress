// 준비/전투 화면(기획서 13장). 상태는 Game.view()/이벤트로만 그리고, 변경은 Game.execute로만 한다.
import type { Cell, DomainEvent, GameView, PlacementPreview, ResultSummary, Rotation, SaveData, StarterDeckInfo, TutorialInput } from '../core/api';
import {
  SaveError, TelemetryRecorder, defaultContent, instrumentGame, reasonText,
  type DeckFortressFactory, type InstrumentedGame,
} from '../core';
import type { Platform } from '../platform';
import { BoardRenderer, BUFF_NAME, buffText, STRUCT_STYLE, type Fx } from './boardRenderer';
import { canRotate, cardInfo, cardTags, DIR_NAME, dirStep, enemyName, enemyRole, isDirectional, needsCell, needsHandTarget } from './cardInfo';
import { cardArtUrl, iconUrl } from './art';
import { MOCK_STAGES, mockClear, newMockProfile, parseMockProfile, serializeMockProfile, type ProfileView } from './m1/mock';
import { renderRegionMap } from './m1/regionMap';
import { renderDeckEdit, storyDeckIssues } from './m1/deckEdit';

const SAVE_KEY = 'run';
const LOG_KEY = 'telemetry';
const PREFS_KEY = 'prefs';
const MUL_LIMIT = defaultContent().balance.deck.openingMulliganLimit;
const LOG_MAX_LINES = 20000;
/** 웹(Safari localStorage 약 5MB, 저장 백업 사본 포함)에는 마지막 이만큼만 저장해 게임 저장 공간을 지킨다. */
const LOG_WEB_STORE_LINES = 2500;
export const VERSION = `0.0.6-p0${import.meta.env.VITE_MAX_WAVE ? `-w${import.meta.env.VITE_MAX_WAVE}` : ''}`;
let cmdSeq = 0;
const newId = () => `${Date.now().toString(36)}-${(cmdSeq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const R = (code: string | undefined) => (code ? reasonText(code) : '');

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

// 텔레메트리 래퍼가 Game 전체(tutorialInput·summary 포함)와 undoStepsToRemove·advanceTicks를 그대로 전달한다(1팀 d998d24).
type Wrapped = InstrumentedGame;

export class GameApp {
  private game: Wrapped | null = null;
  private view: GameView | null = null;
  private renderer = new BoardRenderer();
  private sel: { inst: string; cardId: string } | null = null;
  private cand: Cell | null = null;
  /** 보드 누른 위치(관통탑 방향 끌기용) */
  private downAt: { x: number; y: number } | null = null;
  private rot: Rotation = 0;
  private handTarget: string | null = null;
  private ghost: PlacementPreview | null = null;
  private speed: 1 | 2 = 1;
  private userPaused = false;
  private fx: Fx[] = [];
  private lastFrame = performance.now();
  private savedAt = '';
  private hudKey = '';
  private overlay: HTMLElement | null = null;
  /** M1 전체 화면(지도·덱 편집·컬렉션·결과). 전투 화면 위에 덮는다. */
  private m1: HTMLElement | null = null;
  private notice = '';
  private log: TelemetryRecorder | null = null;
  private logLines: string[] = [];
  private logDirty = false;
  private enemyPos = new Map<number, [number, number]>();
  /** 첫 손패 교체(R-04): mulOpen = 아직 제안 중, mulSel = 교체 고르는 중이면 고른 카드 */
  private mulOpen = false;
  private mulSel: string[] | null = null;
  /** tutorialDone: true면 다음 새 게임에 안내 끔. shapeMode: true면 도형 모드(G1 비교용). deckId: 마지막으로 고른 시작 덱(없으면 기본 덱). */
  private prefs: { tutorialDone: boolean; shapeMode: boolean; deckId?: string } = { tutorialDone: false, shapeMode: false };
  private tutBox = h('div', { cls: 'tutbox' });
  private tutKey = '';
  private hadTutorial = false;
  // 성능 측정(A-5): 최근 프레임 시간, 동시 적 최대
  private frameTimes: number[] = [];
  readonly perf = { maxEnemies: 0, frames: 0, worstMs: 0 };

  // DOM
  private root = h('div', { cls: 'root' });
  private top = h('div', { cls: 'top' });
  private boardWrap = h('div', { cls: 'boardWrap' });
  private side = h('div', { cls: 'side' });
  private handbar = h('div', { cls: 'handbar' });

  constructor(private host: HTMLElement, private platform: Platform, private factory: DeckFortressFactory, private tutorialFactory: DeckFortressFactory) {
    this.boardWrap.append(this.renderer.canvas);
    this.root.append(this.top, this.boardWrap, this.side, this.handbar);
    this.boardWrap.append(this.tutBox);
    host.append(this.root);
    new ResizeObserver(() => this.layout()).observe(this.boardWrap);
    this.renderer.canvas.addEventListener('pointerdown', (e) => { this.downAt = { x: e.clientX, y: e.clientY }; });
    this.renderer.canvas.addEventListener('pointerup', (e) => this.onBoardTap(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    platform.onPause(() => this.onAppPause());
    platform.onResume(() => { if (this.game && this.log) this.log.appResume(this.game.inner); });
    platform.onBack(() => this.onBack());
    requestAnimationFrame((t) => this.frame(t));
    (window as unknown as { __df: unknown }).__df = this; // 자동 검증용
    void this.boot();
  }

  private async boot(): Promise<void> {
    try { const pr = await this.platform.loadText(PREFS_KEY); if (pr) this.prefs = { ...this.prefs, ...(JSON.parse(pr) as object) }; } catch { /* 기본값 */ }
    const prev = await this.platform.loadText(LOG_KEY);
    // 저장 형식: JSON 문자열 하나(= JSON Lines 전체). 객체로 읽히는 줄만 남긴다(깨진 줄 버림).
    if (prev) {
      try {
        const s: unknown = JSON.parse(prev);
        if (typeof s === 'string')
          this.logLines = s.split('\n').filter((l) => { try { const o: unknown = JSON.parse(l); return !!o && typeof o === 'object'; } catch { return false; } });
      } catch { this.logLines = []; }
    }
    this.renderer.artMode = !this.prefs.shapeMode;
    await this.showTitle();
  }

  // ───────── 타이틀·저장 ─────────
  private async showTitle(): Promise<void> {
    const r = await this.platform.loadChecked(SAVE_KEY);
    const where = await this.platform.describeStorage();
    if (r.status === 'corrupt') return this.showCorrupt(r.error, r.backup);
    const has = r.status === 'ok';
    const cont = h('button', { cls: 'primary', textContent: '이어하기', disabled: !has, onclick: () => r.status === 'ok' && this.continueFrom(r.text) });
    const fresh = h('button', {
      textContent: '새 게임',
      onclick: () => { const go = () => (this.prefs.tutorialDone && this.deckList().length > 1 ? this.pickDeck() : this.newGame()); if (has) this.confirm('새 게임을 시작하면 현재 진행이 사라집니다.', '새 게임 시작', go); else go(); },
    });
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h1', { textContent: 'DECK FORTRESS' }),
      h('p', { textContent: '덱 구성 × 공간 설계 × 자동 전투 — P0 시제품' }),
      cont, fresh,
      h('button', { textContent: '첫 플레이 안내로 새 게임', onclick: () => has ? this.confirm('안내를 켜고 새 게임을 시작합니다. 현재 진행이 사라집니다.', '새 게임 시작', () => this.newGame(true)) : this.newGame(true) }),
      h('button', { textContent: '지역 1 지도 (M1 미리보기)', onclick: () => void this.showRegion() }),
      h('div', { cls: 'btnrow2' },
        h('button', { textContent: `로그 내보내기 (${this.logLines.length}줄)`, onclick: () => this.exportLog() }),
        h('button', { textContent: '설정', onclick: () => this.showSettings() })),
      h('div', { cls: 'meta', textContent: `버전 ${VERSION} · 콘텐츠 ${defaultContent().contentVersion} · ${this.platform.kind} · 저장: ${where}` }),
    ));
  }

  /** 설정: 그림/도형 모드, 첫 플레이 안내 켜기·끄기. 바로 저장. */
  private showSettings(): void {
    const row = (label: string, on: boolean, a: string, b: string, set: (v: boolean) => void) => {
      const ba = h('button', { cls: on ? 'primary' : '', textContent: a, onclick: () => { set(true); this.savePrefs(); this.showSettings(); } });
      const bb = h('button', { cls: on ? '' : 'primary', textContent: b, onclick: () => { set(false); this.savePrefs(); this.showSettings(); } });
      return h('div', { cls: 'setrow' }, h('span', { textContent: label }), h('div', { cls: 'btnrow2' }, ba, bb));
    };
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: '설정' }),
      row('전장 표시', !this.prefs.shapeMode, '그림 모드', '도형 모드', (v) => { this.prefs.shapeMode = !v; this.renderer.artMode = v; }),
      row('첫 플레이 안내(다음 새 게임)', !this.prefs.tutorialDone, '켜기', '끄기', (v) => { this.prefs.tutorialDone = !v; }),
      h('div', { cls: 'meta', textContent: 'PC: 게임 중 G 키로 그림/도형 모드 전환' }),
      h('button', { textContent: '닫기', onclick: () => void this.showTitle() })));
  }

  private savePrefs(): void {
    void this.platform.saveText(PREFS_KEY, JSON.stringify(this.prefs)).catch(() => undefined);
  }

  private showCorrupt(code: string, backup: string | null): void {
    const kids: (Node | string)[] = [
      h('h2', { textContent: '저장 파일이 손상되었습니다' }),
      h('p', { textContent: backup ? '최근 정상 백업으로 복구할 수 있습니다.' : '사용할 수 있는 백업이 없습니다.' }),
    ];
    if (backup)
      kids.push(h('button', {
        cls: 'primary', textContent: '최근 백업으로 복구',
        onclick: async () => { await this.platform.store.restoreBackup(SAVE_KEY, backup); this.toast('백업에서 복구했습니다'); this.continueFrom(backup, true); },
      }));
    kids.push(h('button', { textContent: '새 게임(손상본 버림)', onclick: () => this.confirm('손상된 저장을 버리고 새 게임을 시작합니다.', '새 게임', () => this.newGame()) }));
    kids.push(h('div', { cls: 'meta', textContent: `오류 코드 ${code} · 버전 ${VERSION}` }));
    this.showOverlay(h('div', { cls: 'dialog' }, ...kids));
  }

  private confirm(msg: string, ok: string, fn: () => void): void {
    const back = this.overlay?.firstElementChild ?? null;
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: '확인' }), h('p', { textContent: msg }),
      h('div', { cls: 'btnrow2' },
        h('button', { textContent: '취소', onclick: () => back ? this.showOverlay(back as HTMLElement) : this.hideOverlay() }),
        h('button', { cls: 'primary', textContent: ok, onclick: fn }))));
  }

  private newLog(): TelemetryRecorder {
    const platform = this.platform.kind === 'electron' ? 'windows' : this.platform.kind;
    const runId = newId();
    return new TelemetryRecorder(defaultContent(), { runId, build: VERSION, platform, now: () => new Date().toISOString() });
  }

  private continueFrom(text: string, fromBackup = false): void {
    let save: SaveData;
    try {
      save = JSON.parse(text) as SaveData;
      const inner = this.factory.restore(save);
      this.log = this.newLog();
      this.game = instrumentGame(inner, this.log, { seed: 0, resumedFrom: save });
    } catch (e) {
      if (e instanceof SaveError && e.code === 'content_version') {
        // 규칙·수치가 바뀐 이전 버전 저장: 이어할 수 없음을 안내하고 새 게임(손상 아님)
        this.showOverlay(h('div', { cls: 'dialog' },
          h('h2', { textContent: '이전 버전의 저장입니다' }),
          h('p', { textContent: `게임 규칙·수치가 바뀌어(콘텐츠 ${defaultContent().contentVersion}) 이 저장은 이어할 수 없습니다. 새 게임을 시작해 주세요.` }),
          h('button', { cls: 'primary', textContent: '새 게임', onclick: () => this.newGame() }),
          h('div', { cls: 'meta', textContent: e.message })));
        return;
      }
      const code = e instanceof SaveError ? `E_RESTORE_${e.code}` : `E_RESTORE ${(e as Error).message}`;
      if (fromBackup) { this.showCorrupt(code, null); return; }
      void this.platform.store.load(`${SAVE_KEY}.bak`).then((b) =>
        this.showCorrupt(code, b.status === 'ok' ? b.text : null));
      return;
    }
    this.mulOpen = !/"openingMulliganUsed":true/.test(text); // 저장에 사용 기록이 있으면 제안 안 함
    this.afterLoad(save.checkpointType === 'CombatStartCheckpoint');
  }

  /** 시작 덱 목록: 코어 listStarterDecks()(기본 덱 포함, 데이터 순서). id '' = 기본 덱(deckId 생략 = starter-default). */
  private deckList(): StarterDeckInfo[] {
    return (this.factory.listStarterDecks?.() ?? []).map((d) => ({ ...d, id: d.isDefault ? '' : d.id }));
  }

  /** 시작 덱 고르기(첫 플레이 안내가 꺼진 새 게임). 덱 구성은 docs/gdd/data/starter-deck-*.json에서 읽는다. */
  private pickDeck(): void {
    const decks = this.deckList();
    const cur = this.prefs.deckId ?? '';
    const list = (cs: StarterDeckInfo['cards']) => cs.map((c) => `${c.name}×${c.count}`).join(' · ');
    this.showOverlay(h('div', { cls: 'dialog decks' },
      h('h2', { textContent: '시작 덱 고르기' }),
      ...decks.map((d) => h('button', { cls: 'deckbtn' + (d.id === cur ? ' primary' : ''), onclick: () => { this.prefs.deckId = d.id || undefined; this.savePrefs(); this.newGame(false); } },
        h('b', { textContent: d.name }),
        ...(d.description ? [h('span', { cls: 'deckdesc', textContent: d.description })] : []),
        h('span', { cls: 'deckcards', textContent: `${d.total}장 — ${list(d.cards)}` }))),
      h('button', { textContent: '뒤로', onclick: () => void this.showTitle() })));
  }

  private newGame(tutorial = !this.prefs.tutorialDone): void {
    const seed = (Date.now() & 0x7fffffff) >>> 0;
    this.log = this.newLog();
    const deckId = tutorial ? undefined : this.prefs.deckId;
    this.game = instrumentGame((tutorial ? this.tutorialFactory : this.factory).newGame(seed, deckId), this.log, { seed });
    this.mulOpen = true;
    void this.save();
    this.afterLoad(false);
  }

  private afterLoad(combatCheckpoint: boolean): void {
    this.mulSel = null;
    this.hideOverlay();
    this.clearSel();
    this.fx = [];
    this.speed = 1;
    this.refresh();
    if (combatCheckpoint) {
      this.game!.setPaused(true);
      this.userPaused = true;
      this.notice = '전투 중 종료되어 이번 웨이브 시작 시점부터 다시 진행합니다.';
      this.showResume('전투 재시작 지점', this.notice);
    } else this.userPaused = false;
  }

  private async save(): Promise<void> {
    if (!this.game) return;
    try {
      await this.platform.saveText(SAVE_KEY, JSON.stringify(this.game.snapshot()));
      this.savedAt = new Date().toLocaleTimeString();
    } catch (e) {
      const first = !this.savedAt.startsWith('저장 실패');
      this.savedAt = `저장 실패(${(e as Error).message})`;
      // 모바일은 상단 저장 표시가 숨겨져 있어 처음 실패할 때 토스트로 알림
      if (first) this.toast('저장하지 못했습니다. 브라우저 저장 공간(개인정보 보호 모드·용량)을 확인해 주세요.');
    }
    await this.flushLog();
    this.hudKey = '';
  }

  // ───────── 플레이테스트 로그 ─────────
  private pullLog(): void {
    if (!this.log) return;
    const recs = this.log.drain();
    if (!recs.length) return;
    for (const r of recs) this.logLines.push(JSON.stringify(r));
    if (this.logLines.length > LOG_MAX_LINES) this.logLines.splice(0, this.logLines.length - LOG_MAX_LINES);
    this.logDirty = true;
  }
  private async flushLog(): Promise<void> {
    this.pullLog();
    if (!this.logDirty) return;
    this.logDirty = false;
    const lines = this.platform.kind === 'web' ? this.logLines.slice(-LOG_WEB_STORE_LINES) : this.logLines;
    try { await this.platform.saveText(LOG_KEY, JSON.stringify(lines.join('\n'))); } catch { /* 로그 저장 실패는 게임 진행을 막지 않음 */ }
  }
  /** JSON Lines(한 줄 = 한 이벤트) 파일로 내보내기. */
  exportLog(): void {
    this.pullLog();
    const text = this.logLines.join('\n') + '\n';
    const name = `deckfortress-log-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`;
    void this.platform.exportFile(name, text).then((where) => this.toast(`로그 ${this.logLines.length}줄 내보냄${where ? `: ${where}` : ''}`));
  }

  // ───────── 입력 ─────────
  private onKey(e: KeyboardEvent): void {
    if (this.overlay) return;
    const k = e.key.toLowerCase();
    if (k === 'r' && !e.ctrlKey) this.rotate();
    else if (k === 'escape') this.clearSel();
    else if (k === 'z' && (e.ctrlKey || e.metaKey)) this.undo();
    else if (k === ' ') { e.preventDefault(); this.spaceAction(); }
    else if (k === 'enter') this.confirmPlay();
    else if (k === 'g' && !e.ctrlKey) { this.prefs.shapeMode = !this.prefs.shapeMode; this.renderer.artMode = !this.prefs.shapeMode; this.savePrefs(); this.toast(this.prefs.shapeMode ? '도형 모드' : '그림 모드'); }
    else return;
    e.preventDefault();
  }

  private onBack(): void {
    if (this.overlay) return;
    if (this.sel) this.clearSel();
    else if (this.view?.phase === 'combat') this.togglePause();
  }

  private onAppPause(): void {
    if (this.game && this.log) { this.log.appPause(this.game.inner); void this.flushLog(); }
    // 중단: 전투면 시뮬레이션을 멈추고 복귀 때 자동 진행하지 않는다(기획서 18장)
    if (this.game && this.view && this.view.phase === 'combat' && !this.overlay) {
      this.game.setPaused(true);
      this.userPaused = true;
      this.refresh();
      this.showResume('일시정지됨', '앱이 백그라운드로 전환되어 전투를 멈췄습니다.');
    }
  }

  private spaceAction(): void {
    const p = this.view?.phase;
    if (p === 'prep') this.startCombat();
    else if (p === 'combat' || p === 'paused') this.togglePause();
  }

  private onBoardTap(e: PointerEvent): void {
    if (!this.view || this.overlay) return;
    const { width, height, core } = this.view.board;
    const cell = this.renderer.cellAt(e.clientX, e.clientY, width, height);
    if (!cell || this.view.phase !== 'prep' || this.mulSel) return;
    if (!this.sel) { this.inspect(cell); return; }
    if (!needsCell(this.sel.cardId)) {
      if (this.sel.cardId === 'C07' && cell[0] === core[0] && cell[1] === core[1]) this.cand = cell;
      this.hudKey = '';
      return;
    }
    // 관통탑: 칸에서 손가락을 0.5칸 이상 끌면 그 방향으로(누른 칸 기준)
    const down = this.downAt; this.downAt = null;
    if (down && isDirectional(this.sel.cardId)) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (Math.hypot(dx, dy) >= this.renderer.cell * 0.5) {
        const from = this.renderer.cellAt(down.x, down.y, width, height);
        if (from) {
          this.cand = from;
          this.rot = (Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 180) : (dy > 0 ? 90 : 270)) as Rotation;
          this.updateGhost();
          return;
        }
      }
    }
    const same = !!this.cand && this.cand[0] === cell[0] && this.cand[1] === cell[1];
    // 마우스는 같은 칸 두 번 클릭으로도 확정(터치는 반드시 확정 버튼)
    if (e.pointerType === 'mouse' && same && this.ghost?.valid) {
      this.confirmPlay();
      return;
    }
    // 터치: 회전 카드(ㄴ자·관통탑)는 같은 칸을 다시 탭하면 90° 회전
    if (same && canRotate(this.sel.cardId)) { this.rotate(); return; }
    this.cand = cell;
    if (isDirectional(this.sel.cardId)) this.rot = this.bestDir(cell);
    this.updateGhost();
    if (this.ghost && !this.ghost.valid && this.log && this.game) this.log.previewRejected(this.game.inner, this.sel.inst, cell, this.ghost.reason);
  }

  private inspect(cell: Cell): void {
    const st = this.view!.structures.find((s) => s.cells.some((c) => c[0] === cell[0] && c[1] === cell[1]));
    if (st) {
      const steps = this.game?.undoStepsToRemove(st.entityId) ?? null;
      const hint = steps === null ? '' : steps === 1 ? ' · 되돌리기로 없앨 수 있음' : ` · 없애려면 되돌리기 ${steps}번(이후 행동 ${steps - 1}개도 취소)`;
      const sx = st as unknown as { rotation?: number; buffs?: { name: string; label?: string; text?: string; stat: string; multiplier: number }[] };
      const dir = sx.rotation !== undefined && isDirectional(st.cardId) ? ` · 방향 ${DIR_NAME[sx.rotation]}` : '';
      const buffs = sx.buffs?.length ? ` · 인접 효과: ${sx.buffs.map((b) => `${b.label ?? BUFF_NAME[b.name] ?? b.name} ${b.text ?? buffText(b)}`).join(', ')}` : '';
      this.notice = `${cardInfo(st.cardId).name}${dir}${buffs} · ${cardInfo(st.cardId).effect}${hint}`;
    } else this.notice = `칸 (${cell[0]},${cell[1]})`;
    this.hudKey = '';
  }

  private selectCard(inst: string, cardId: string): void {
    if (this.view?.phase !== 'prep') return;
    if (this.mulSel) { // 교체할 카드 고르기
      const i = this.mulSel.indexOf(inst);
      if (i >= 0) this.mulSel.splice(i, 1);
      else if (this.mulSel.length < MUL_LIMIT) this.mulSel.push(inst);
      else this.toast(`최대 ${MUL_LIMIT}장까지 고를 수 있습니다`);
      this.hudKey = '';
      return;
    }
    // 재정비 대상 선택 중이면 다른 카드를 대상으로
    if (this.sel && needsHandTarget(this.sel.cardId) && inst !== this.sel.inst) {
      this.handTarget = this.handTarget === inst ? null : inst;
      this.hudKey = '';
      return;
    }
    if (this.sel?.inst === inst) { this.clearSel(); return; }
    this.sel = { inst, cardId };
    this.tut({ kind: 'cardSelected', cardInstanceId: inst });
    this.cand = null;
    this.rot = 0;
    this.handTarget = null;
    this.ghost = null;
    this.notice = '';
    this.hudKey = '';
  }

  private tut(input: TutorialInput): void {
    if (!this.view?.tutorial || !this.game) return;
    this.game.tutorialInput(input);
    this.view = this.game.view(); // 안내 단계만 바뀜(refresh는 선택 해제를 부를 수 있어 쓰지 않음)
    this.hudKey = '';
  }

  private clearSel(): void {
    if (this.sel) this.tut({ kind: 'cardDeselected' });
    this.sel = null; this.cand = null; this.ghost = null; this.handTarget = null; this.rot = 0; this.hudKey = '';
  }

  private rotate(): void {
    if (!this.sel || !canRotate(this.sel.cardId)) return;
    this.rot = ((this.rot + 90) % 360) as Rotation;
    this.updateGhost();
  }

  /** 관통탑 처음 방향: 직선 4칸 안에 지금 경로 칸이 가장 많은 쪽(같으면 입구 쪽) */
  private bestDir(cell: Cell): Rotation {
    const v = this.view!;
    const onPath = new Set(v.path.map((p) => `${p[0]},${p[1]}`));
    const len = 4;
    let best: Rotation = 0, bestN = -1, bestD = Infinity;
    for (const r of [0, 90, 180, 270] as Rotation[]) {
      const [dx, dy] = dirStep(r);
      let n = 0;
      for (let i = 1; i <= len; i++) if (onPath.has(`${cell[0] + dx * i},${cell[1] + dy * i}`)) n++;
      const sp = v.board.spawn, d = Math.abs(cell[0] + dx - sp[0]) + Math.abs(cell[1] + dy - sp[1]);
      if (n > bestN || (n === bestN && d < bestD)) { best = r; bestN = n; bestD = d; }
    }
    return best;
  }

  private updateGhost(): void {
    this.ghost = this.sel && this.cand && this.game && needsCell(this.sel.cardId)
      ? this.game.preview(this.sel.inst, this.cand, this.rot) : null;
    if (this.ghost && this.cand) this.tut({ kind: 'cellSelected', cell: this.cand, rotation: this.rot });
    this.hudKey = '';
  }

  private canConfirm(): boolean {
    if (!this.sel || !this.view) return false;
    const hc = this.view.hand.find((c) => c.instanceId === this.sel!.inst);
    if (!hc?.playable) return false;
    if (needsCell(this.sel.cardId)) return !!this.ghost?.valid;
    if (needsHandTarget(this.sel.cardId)) return !!this.handTarget;
    return true;
  }

  private confirmPlay(skipDrawCheck = false): void {
    if (!this.game || !this.sel || !this.canConfirm()) return;
    const hc = this.view?.hand.find((c) => c.instanceId === this.sel!.inst);
    if (!skipDrawCheck && needsHandTarget(this.sel.cardId) && hc?.drawCount === 1) {
      this.confirm('뽑을 수 있는 카드가 1장뿐이라 1장만 뽑습니다.', '사용', () => { this.hideOverlay(); this.confirmPlay(true); });
      return;
    }
    const res = this.game.execute({
      kind: 'playCard', commandId: newId(), cardInstanceId: this.sel.inst,
      ...(this.cand && needsCell(this.sel.cardId) ? { cell: this.cand, rotation: this.rot } : {}),
      ...(this.handTarget ? { targetCardInstanceId: this.handTarget } : {}),
    });
    if (!res.ok) { this.toast(`사용 실패: ${R(res.reason)}`); this.updateGhost(); return; }
    this.mulOpen = false; // 다른 명령 뒤에는 교체 불가(R-04)
    // 성공 이벤트를 받은 뒤에만 설치 연출(이벤트 이름에 의존하지 않고 결과 view의 새 건물로 판단)
    const before = new Set(this.view?.structures.map((s) => s.entityId));
    this.handleEvents(res.events);
    this.clearSel();
    this.refresh();
    const now = performance.now();
    for (const st of this.view!.structures) if (!before.has(st.entityId))
      for (const c of st.cells) this.fx.push({ kind: 'place', a: [c[0], c[1]], t: now, dur: 450, color: STRUCT_STYLE[st.cardId]?.color ?? '#fff' });
    void this.save();
  }

  /** 교체 버튼을 보일지: 웨이브 1 준비, 다른 행동 전, 안내 중이 아닐 때 */
  private mulOffered(): boolean {
    const v = this.view;
    return !!v && this.mulOpen && v.phase === 'prep' && v.wave === 1 && !v.tutorial && v.structures.length === 0 && !v.canUndo;
  }

  private startMulligan(): void {
    this.clearSel();
    this.mulSel = [];
    this.hudKey = '';
  }

  private doMulligan(): void {
    if (!this.game || !this.mulSel?.length) return;
    const ids = [...this.mulSel];
    const res = this.game.execute({ kind: 'mulligan', commandId: newId(), cardInstanceIds: ids });
    if (!res.ok) {
      this.toast(`교체 불가: ${R(res.reason)}`);
      if (res.reason === 'MULLIGAN_UNAVAILABLE') { this.mulOpen = false; this.mulSel = null; }
      this.hudKey = '';
      return;
    }
    this.mulOpen = false;
    this.mulSel = null;
    this.handleEvents(res.events);
    this.refresh();
    this.toast(`${ids.length}장 교체했습니다`);
    void this.save();
  }

  private undo(): void {
    if (!this.game || !this.view?.canUndo) return;
    const res = this.game.execute({ kind: 'undo', commandId: newId() });
    if (!res.ok) { this.toast(R(res.reason)); return; }
    this.clearSel();
    this.refresh();
    void this.save();
  }

  private startCombat(): void {
    if (!this.game || this.view?.phase !== 'prep') return;
    const res = this.game.execute({ kind: 'startCombat', commandId: newId() });
    if (!res.ok) { this.toast(`시작 불가: ${R(res.reason)}`); return; }
    this.mulOpen = false;
    this.mulSel = null;
    this.clearSel();
    this.userPaused = false;
    this.refresh();
    void this.save(); // 전투 시작 체크포인트
  }

  private togglePause(): void {
    if (!this.game) return;
    this.userPaused = !this.userPaused;
    this.game.setPaused(this.userPaused);
    this.refresh();
  }

  private showResume(title: string, msg: string): void {
    this.showOverlay(h('div', { cls: 'dialog' }, h('h2', { textContent: title }), h('p', { textContent: msg }),
      h('button', { cls: 'primary', textContent: '계속', onclick: () => { this.hideOverlay(); this.userPaused = false; this.game?.setPaused(false); this.notice = ''; this.refresh(); } })));
  }

  setSpeed(s: 1 | 2): void { this.speed = s; this.hudKey = ''; }

  // ───────── 진행 ─────────
  private frame(t: number): void {
    const dt = (t - this.lastFrame) / 1000;
    this.lastFrame = t;
    if (this.game && this.view && this.view.phase === 'combat' && !this.overlay) {
      this.enemyPos.clear();
      for (const e of this.view.enemies) this.enemyPos.set(e.spawnId, [e.x, e.y]);
      const ev = this.game.advance(dt, this.speed);
      this.refresh();
      if (ev.length) this.handleEvents(ev);
      this.pullLog();
      // A-5 측정
      this.frameTimes.push(dt * 1000);
      if (this.frameTimes.length > 600) this.frameTimes.shift();
      this.perf.frames++;
      if (this.perf.frames > 5) this.perf.worstMs = Math.max(this.perf.worstMs, dt * 1000);
      this.perf.maxEnemies = Math.max(this.perf.maxEnemies, this.view?.enemies.length ?? 0);
    }
    this.fx = this.fx.filter((f) => t - f.t < f.dur);
    if (this.view) this.renderHud(); // 키 캐시로 바뀐 경우에만 다시 그림
    if (this.view) this.renderer.draw(this.view, this.ghost, this.fx, t, this.sel?.cardId === 'C07', this.view.tutorial?.highlight.cells ?? [], this.sel && this.cand && needsCell(this.sel.cardId) ? this.cand : null, this.sel?.cardId ?? null);
    requestAnimationFrame((n) => this.frame(n));
  }

  /** 최근 프레임 통계(ms). A-5 측정용. */
  perfStats(): { fps: number; p95ms: number; worstMs: number; maxEnemies: number; samples: number } {
    const a = [...this.frameTimes].sort((x, y) => x - y);
    const avg = a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    return { fps: Math.round(1000 / Math.max(avg, 0.001)), p95ms: +(a[Math.floor(a.length * 0.95)] ?? 0).toFixed(1), worstMs: +this.perf.worstMs.toFixed(1), maxEnemies: this.perf.maxEnemies, samples: a.length };
  }
  /**
   * A-5 측정 전용(W8 빌드에서만): 1팀 봇(maze)으로 준비를 자동 진행하고 전투는 화면 없이 빠르게 돌려
   * 지정 웨이브 준비 단계까지 이동한다. 마지막 웨이브 준비도 봇이 채운다. 일반 빌드에서는 동작하지 않는다.
   */
  async debugFastForward(toWave: number): Promise<{ wave: number; phase: string }> {
    if (!import.meta.env.VITE_MAX_WAVE || !this.game) throw new Error('W8 측정 빌드 전용');
    const { botPrep } = await import('../sim/bots');
    const g = this.game;
    const content = defaultContent();
    for (let guard = 0; guard < 20; guard++) {
      const v = g.view();
      if (v.phase !== 'prep') break;
      botPrep(g, content, 'maze', { towersFirstUntilWave: 2 });
      if (v.wave >= toWave) break;
      g.execute({ kind: 'startCombat', commandId: newId() });
      while (g.view().phase === 'combat') this.handleEvents(g.advanceTicks(2000).filter((e) => e.type !== 'towerFired' && e.type !== 'waveWon'));
    }
    this.fx = [];
    this.refresh();
    await this.save();
    const v = g.view();
    return { wave: v.wave, phase: v.phase };
  }
  resetPerf(): void { this.frameTimes = []; this.perf.maxEnemies = 0; this.perf.frames = 0; this.perf.worstMs = 0; }

  private towerCell(entityId: unknown): [number, number] | null {
    const st = this.view?.structures.find((s) => s.entityId === entityId);
    return st ? [st.cells[0]![0], st.cells[0]![1]] : null;
  }

  private handleEvents(ev: DomainEvent[]): void {
    const now = performance.now();
    let shots = 0;
    for (const e of ev) {
      switch (e.type) {
        case 'towerFired': {
          if (++shots > 40) break; // 연출 상한(가독성·성능)
          const from = this.towerCell(e.entityId);
          if (from) this.fx.push({ kind: 'shot', a: from, b: [e.x as number, e.y as number], t: now, dur: 120, color: STRUCT_STYLE[e.cardId as string]?.color ?? '#fff' });
          break;
        }
        case 'shellImpact':
          this.fx.push({ kind: 'boom', a: [e.x as number, e.y as number], r: (e.radius as number) ?? 1, t: now, dur: 350, color: '#e6c84a' });
          break;
        case 'enemyKilled': {
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.fx.push({ kind: 'die', a: p, t: now, dur: 400, color: '#c46bff' });
          break;
        }
        case 'trapTriggered': {
          const c = this.towerCell(e.entityId);
          if (c) this.fx.push({ kind: 'trap', a: c, t: now, dur: 180, color: 'rgba(255,220,150,0.55)' });
          break;
        }
        case 'poisonApplied': {
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.fx.push({ kind: 'poison', a: p, t: now, dur: 300, color: '#7ddc4a' });
          break;
        }
        case 'enemyLeaked':
          if (this.view) this.fx.push({ kind: 'leak', a: [this.view.board.core[0], this.view.board.core[1]], t: now, dur: 300, color: 'rgba(255,90,90,.6)' });
          break;
        case 'waveWon':
          this.toast(`웨이브 ${e.wave as number} 방어 성공! (처치 ${e.killed as number}, 누출 ${e.leaked as number})`);
          break;
        case 'prepStarted':
          this.speed = 1;
          queueMicrotask(() => { this.refresh(); void this.save(); });
          break;
        case 'defeat':
          void this.platform.store.clear(SAVE_KEY);
          void this.flushLog();
          this.showEnd('패배', `웨이브 ${e.wave as number}에서 기지가 무너졌습니다. (처치 ${e.killed as number}, 누출 ${e.leaked as number})`);
          break;
        case 'encounterWon':
          void this.platform.store.clear(SAVE_KEY);
          void this.flushLog();
          this.showEnd('승리', `모든 웨이브를 막아냈습니다. 기지 체력 ${Math.ceil(e.coreHp as number)}`);
          break;
      }
    }
  }

  private markTutorialDone(): void {
    if (this.prefs.tutorialDone) return;
    this.prefs.tutorialDone = true;
    this.savePrefs();
  }

  /** 첫 플레이 안내: 전장 위 비차단 상자(팝업 최대 2개, 알겠어요·건너뛰기). */
  private renderTutorial(v: GameView): void {
    const tv = v.tutorial;
    const key = JSON.stringify(tv ?? null);
    if (key === this.tutKey) return;
    this.tutKey = key;
    this.tutBox.replaceChildren();
    this.tutBox.hidden = !tv || (tv.popups.length === 0 && !tv.canSkip);
    if (!tv) return;
    for (const p of tv.popups) {
      const text = p.text.replace(/\b[A-Z][A-Z_]{3,}\b/g, (code) => reasonText(code));
      const box = h('div', { cls: 'tutpop' }, h('span', { textContent: text }));
      if (p.dismissible) box.append(h('button', { cls: 'small', textContent: '알겠어요', onclick: () => this.tut({ kind: 'dismiss', popupId: p.id }) }));
      this.tutBox.append(box);
    }
    if (tv.canSkip) this.tutBox.append(h('button', { cls: 'small tutskip', textContent: '안내 건너뛰기', onclick: () => { this.tut({ kind: 'skip' }); this.refresh(); } }));
  }

  /** 결과 화면(기획서 13장): 성공/실패, 도달 웨이브, 누출, 카드·타워별 유효 피해, 감속 기여, 덱, seed. */
  private showEnd(title: string, msg: string): void {
    document.querySelectorAll('.toast').forEach((t) => t.remove()); // 마지막 웨이브 토스트가 결과 제목을 가리지 않게
    let detail: HTMLElement | null = null;
    let sum: ResultSummary | null = null;
    try { sum = this.game?.summary() ?? null; } catch { sum = null; }
    if (sum) {
      const pct = (x: number) => `${Math.round(x * 100)}%`;
      const rows = sum.byCard.map((b) => h('tr', {},
        h('td', { cls: 'rc' }, ...(this.renderer.artMode && cardArtUrl(b.cardId) ? [h('img', { cls: 'rthumb', src: cardArtUrl(b.cardId)!, alt: '' })] : []), h('span', { textContent: cardInfo(b.cardId).name }), tagRow(b.cardId, true)), h('td', { textContent: String(b.towers) }),
        h('td', { textContent: String(Math.round(b.damage)) }), h('td', { textContent: pct(b.share) }),
        h('td', { textContent: b.slowAssist ? String(Math.round(b.slowAssist)) : '-' })));
      const best = sum.towers[0];
      detail = h('div', { cls: 'result' },
        h('div', { cls: 'kv' },
          h('span', { textContent: `도달 웨이브 ${sum.reachedWave}/${sum.maxWave}` }),
          h('span', { textContent: `기지 ${Math.ceil(sum.coreHp)}/${sum.coreMaxHp}` }),
          h('span', { textContent: `처치 ${sum.totalKills}` }),
          h('span', { textContent: `누출 ${sum.totalLeaks}${sum.leaksPerWave.length > 1 ? ` (웨이브별 ${sum.leaksPerWave.join('·')})` : ''}` })),
        h('table', {}, h('thead', {}, h('tr', {}, ...['카드', '기', '유효 피해', '비중', '감속 기여'].map((x) => h('th', { textContent: x })))), h('tbody', {}, ...rows)),
        h('div', { cls: 'hint', textContent: [
          best ? `최고 타워: ${cardInfo(best.cardId).name} ${Math.round(best.damage)}` : '',
          sum.slowAssistTotal ? `감속된 적에게 준 피해 ${Math.round(sum.slowAssistTotal)}` : '',
          `덱 ${sum.deck.cards.reduce((a, c) => a + c.count, 0)}장 · seed ${sum.seed}`,
        ].filter(Boolean).join(' · ') }));
    }
    this.showOverlay(h('div', { cls: 'dialog wide' }, h('h2', { textContent: title }), h('p', { textContent: msg }), ...(detail ? [detail] : []),
      h('div', { cls: 'endrow' },
        h('button', { cls: 'primary', textContent: '재도전(같은 덱·새 seed)', onclick: () => this.newGame(false) }),
        h('button', { textContent: '로그 내보내기', onclick: () => this.exportLog() }),
        h('button', { textContent: '타이틀', onclick: () => { this.game = null; this.view = null; void this.showTitle(); } }))));
  }

  private refresh(): void {
    if (!this.game) return;
    this.view = this.game.view();
    if (this.view.tutorial) this.hadTutorial = true;
    else if (this.hadTutorial) { this.hadTutorial = false; this.markTutorialDone(); }
    if (this.sel && !this.view.hand.some((c) => c.instanceId === this.sel!.inst)) this.clearSel();
    this.renderHud();
  }

  // ───────── HUD ─────────
  private layout(): void {
    if (!this.view) return;
    const r = this.boardWrap.getBoundingClientRect();
    this.renderer.resize(r.width, r.height, this.view.board.width, this.view.board.height);
  }

  private renderHud(): void {
    const v = this.view!;
    const key = JSON.stringify([v.phase, v.wave, Math.ceil(v.coreHp), v.supply, v.pileCounts, v.hand, v.canUndo, v.nextWave, v.tutorial, this.sel, this.cand, this.rot, this.handTarget, this.ghost?.valid, this.ghost?.reason, this.speed, this.userPaused, this.savedAt, this.notice, v.enemies.length, this.mulSel, this.mulOpen, this.renderer.artMode]);
    if (key === this.hudKey) return;
    const first = this.hudKey === '';
    this.hudKey = key;
    if (first || this.renderer.canvas.width === 0) this.layout();
    this.renderTutorial(v);
    const hl = v.tutorial?.highlight;
    const hlBtn = (b: 'confirm' | 'undo' | 'startCombat') => (hl?.buttons.includes(b) ? ' tut-hl' : '');
    const prep = v.phase === 'prep';
    const fighting = v.phase === 'combat' || v.phase === 'paused';
    const phaseName = ({ prep: '준비 단계', paused: '일시정지', combat: '전투 중', waveWon: '웨이브 승리', encounterWon: '승리', defeat: '패배' } as Record<string, string>)[v.phase] ?? v.phase;

    this.top.replaceChildren(
      h('span', { cls: 'phase', textContent: phaseName }),
      h('span', { cls: 'stat', innerHTML: `웨이브 <b>${v.wave}</b>/${v.totalWaves}` }),
      h('span', { cls: 'stat', innerHTML: `기지 <b>${Math.ceil(v.coreHp)}</b>/${v.coreMaxHp}` }),
      h('span', { cls: 'stat', innerHTML: `보급 <b>${v.supply}</b>` }),
      h('span', { cls: 'stat', textContent: `덱 ${v.pileCounts.draw} · 버림 ${v.pileCounts.discard} · 보류 ${v.pileCounts.pending}` }),
      h('span', { cls: 'spacer' }),
      h('span', { cls: 'saved', textContent: this.savedAt ? `저장 ${this.savedAt}` : '' }),
      h('button', { cls: 'small', textContent: '로그', title: '플레이테스트 로그 내보내기', onclick: () => this.exportLog() }),
    );

    const next = h('div', { cls: prep ? 'next' : 'next combat' });
    if (prep) for (const n of v.nextWave) next.append(h('div', { textContent: `${enemyName(n.enemyId)} ×${n.count} · ${enemyRole(n.enemyId)}` }));
    else next.append(h('div', { textContent: `전장의 적 ${v.enemies.length}` }));

    const selBox = h('div', { cls: this.mulSel || (!this.sel && this.mulOffered()) ? 'sel mul' : 'sel' });
    if (this.mulSel) {
      selBox.append(h('div', { cls: 'name', textContent: '첫 손패 교체 (무료, 한 번)' }),
        h('div', { cls: 'hint', textContent: `바꿀 카드를 1~${MUL_LIMIT}장 탭하세요. 공격 타워 1장은 남겨야 합니다.` }),
        h('div', { cls: 'btnrow2' },
          h('button', { textContent: '그만두기', onclick: () => { this.mulSel = null; this.hudKey = ''; } }),
          h('button', { cls: 'primary', textContent: `교체 (${this.mulSel.length}장)`, disabled: !this.mulSel.length, onclick: () => this.doMulligan() })));
    } else if (this.sel) {
      const ci = cardInfo(this.sel.cardId);
      selBox.append(h('div', { cls: 'name', textContent: `${ci.name} · 보급 ${ci.cost}` }), h('div', { textContent: ci.effect }));
      if (ci.damage) selBox.append(h('div', { cls: 'hint', textContent: `피해 ${ci.damage} / ${ci.interval}초 · 사거리 ${ci.range}칸` }));
      let why: [string, boolean] | null = null;
      if (needsCell(this.sel.cardId)) {
        if (!this.cand) why = ['② 전장 칸을 탭하세요', true];
        else if (this.ghost) why = this.ghost.valid ? ['✓ 설치 가능 — ③ 확정', true] : [`⊘ ${R(this.ghost.reason) || '설치 불가'}`, false];
        if (this.cand && this.ghost && isDirectional(this.sel.cardId)) {
          const line = (this.ghost as { line?: Cell[] }).line ?? [];
          const onPath = line.filter((q) => v.path.some((p) => p[0] === q[0] && p[1] === q[1])).length;
          selBox.append(h('div', { cls: 'hint', textContent: `방향: ${DIR_NAME[this.rot]} · 경로 ${onPath}칸 — 같은 칸 다시 탭·끌기·회전으로 바꾸기` }));
        }
        const bt = (this.ghost as { buffTargets?: string[] } | null)?.buffTargets;
        if (bt?.length) selBox.append(h('div', { cls: 'hint', textContent: `인접 효과: 탑 ${bt.length}기(청록 테두리)` }));
      } else if (needsHandTarget(this.sel.cardId)) {
        why = this.handTarget ? [`✓ 보낼 카드: ${cardInfo(v.hand.find((c) => c.instanceId === this.handTarget)?.cardId ?? '').name} — 확정`, true] : ['② 보류로 보낼 손패 카드를 탭하세요', true];
      } else why = ['대상: 기지 — 확정', true];
      const hc = v.hand.find((c) => c.instanceId === this.sel!.inst);
      if (hc && !hc.playable) why = [`⊘ ${R(hc.reason) || '사용 불가'}`, false];
      if (why) selBox.append(h('div', { cls: `why ${why[1] ? 'ok' : 'bad'}`, textContent: why[0] }));
    } else {
      selBox.append(h('div', { cls: 'hint', textContent: prep ? '① 카드 탭 → ② 칸 탭 → ③ 확정' : '전투 중에는 건설할 수 없습니다.' }));
      if (this.notice) selBox.append(h('div', { textContent: this.notice }));
      if (this.mulOffered()) selBox.append(h('button', { cls: 'small mulbtn', textContent: `첫 손패 교체 (최대 ${MUL_LIMIT}장)`, onclick: () => this.startMulligan() }));
    }

    const rotBtn = h('button', { textContent: this.sel && isDirectional(this.sel.cardId) ? '방향 (R)' : '회전 (R)', disabled: !this.sel || !canRotate(this.sel.cardId), onclick: () => this.rotate() });
    const cancelBtn = h('button', { textContent: '취소 (Esc)', disabled: !this.sel, onclick: () => this.clearSel() });
    const okBtn = h('button', { cls: 'ok' + hlBtn('confirm'), textContent: this.sel && v.hand.find((c) => c.instanceId === this.sel!.inst)?.playable === false ? '확정 불가' : '확정', disabled: !this.canConfirm(), onclick: () => this.confirmPlay() });
    const undoBtn = h('button', { cls: 'undoWide' + hlBtn('undo'), textContent: '↶ 되돌리기 (Ctrl+Z)', disabled: !v.canUndo, onclick: () => this.undo() });
    const undoSmall = h('button', { cls: 'undoInRow' + hlBtn('undo'), textContent: '↶ 되돌리기', title: '되돌리기 (Ctrl+Z)', disabled: !v.canUndo, onclick: () => this.undo() });
    this.side.replaceChildren(
      h('h3', { cls: 'nextH', textContent: prep ? '다음 적' : '적' }), next,
      h('h3', { textContent: '선택' }), selBox,
      ...(prep && !this.mulSel ? [h('div', { cls: 'btnrow' }, cancelBtn, rotBtn, undoSmall, okBtn), undoBtn] : []),
      h('div', { cls: 'hint', textContent: 'PC: R 회전 · Esc 취소 · Ctrl+Z 되돌리기 · Space 시작/일시정지 · Enter 확정' }),
    );

    const hand = h('div', { cls: 'hand' });
    if (prep)
      for (const c of v.hand) {
        const ci = cardInfo(c.cardId);
        const cls = ['card'];
        if (this.sel?.inst === c.instanceId) cls.push('sel-card');
        if (this.handTarget === c.instanceId) cls.push('target-card');
        if (this.mulSel?.includes(c.instanceId)) cls.push('mul-card');
        if (!c.playable) cls.push('unplayable');
        if (hl?.cardInstanceIds.includes(c.instanceId)) cls.push('tut-hl');
        const art = this.renderer.artMode ? cardArtUrl(c.cardId) : undefined;
        if (art) cls.push('art');
        const b = art
          ? h('button', { cls: cls.join(' '), onclick: () => this.selectCard(c.instanceId, c.cardId) },
            h('span', { cls: 'cost' }, ...iconImg('supply', '보급'), h('b', { textContent: String(ci.cost) })),
            h('span', { cls: 'cn', textContent: ci.name }), tagRow(c.cardId))
          : h('button', { cls: cls.join(' '), onclick: () => this.selectCard(c.instanceId, c.cardId) },
            h('span', { cls: 'cost', textContent: `◆${ci.cost}` }), h('span', { cls: 'cn', textContent: ci.name }), h('span', { cls: 'ct', textContent: ci.type }));
        if (art) b.style.backgroundImage = `url("${art}")`;
        if (c.reason) b.append(h('span', { cls: 'cr', textContent: R(c.reason) }));
        b.dataset.inst = c.instanceId;
        hand.append(b);
      }
    else hand.append(h('div', { cls: 'hint foldHint', textContent: '전투 중 — 카드 영역 접힘' }));

    const actions = h('div', { cls: 'actions' });
    if (prep) actions.append(h('button', { cls: 'primary big' + hlBtn('startCombat'), textContent: '전투 시작 (Space)', onclick: () => this.startCombat() }));
    else if (fighting) {
      actions.append(h('button', { cls: 'big', textContent: this.userPaused ? '▶ 계속 (Space)' : '⏸ 일시정지 (Space)', onclick: () => this.togglePause() }));
      actions.append(h('div', { cls: 'speedrow' },
        h('button', { cls: this.speed === 1 ? 'on' : '', textContent: '1x', onclick: () => this.setSpeed(1) }),
        h('button', { cls: this.speed === 2 ? 'on' : '', textContent: '2x', onclick: () => this.setSpeed(2) })));
    }
    this.handbar.replaceChildren(hand, actions);
    requestAnimationFrame(() => this.layout());
  }

  // ───────── M1 화면 (지금은 목업 데이터, 1팀 1-A·1-C 연결 전) ─────────
  private closeM1(): void {
    this.m1?.remove();
    this.m1 = null;
  }

  /** 프로필 읽기: 없거나 손상이면 기본값(손상은 안내). 형식 검증은 1팀 parseProfile로 바뀐다. */
  private async loadProfileView(): Promise<ProfileView> {
    const r = await this.platform.loadProfile();
    if (r.status === 'corrupt') this.toast('진행 기록이 손상되어 처음 상태로 엽니다.');
    return parseMockProfile(r.status === 'ok' ? r.text : null);
  }
  private async saveProfileView(p: ProfileView): Promise<void> {
    try { await this.platform.saveProfile(serializeMockProfile(p)); } catch { this.toast('진행 기록을 저장하지 못했습니다.'); }
  }

  /** 2-B 지역 1 지도. selected = 처음 고를 스테이지 인덱스. */
  private async showRegion(selected?: number): Promise<void> {
    const prof = await this.loadProfileView();
    const el = renderRegionMap(MOCK_STAGES, prof, {
      onStart: (s) => {
        // 출전 덱이 규칙에 안 맞으면 출전하지 않고 이유와 함께 덱 편집으로
        const d = prof.decks[prof.activeDeck]!;
        const issues = storyDeckIssues(d.cards, prof.collection, prof.deckSlots);
        if (issues.length) { this.toast(`출전 불가: ${issues[0]!.message}`); void this.showDeckEdit(); return; }
        if (s.id !== '1-1') { this.toast(`${s.id} 출전은 1팀 스테이지 데이터(1-A) 연결 뒤에 됩니다`); return; }
        this.closeM1();
        this.newGame(); // 1-1 = 지금 M01과 같은 판(스테이지 연결 전 임시)
      },
      onDeck: () => void this.showDeckEdit(),
      onCollection: () => this.toast('컬렉션(2-D)은 다음 단계에서 붙습니다'),
      onBack: () => { this.closeM1(); void this.showTitle(); },
      dev: [
        { label: '목업: 다음 스테이지 깨기', run: () => {
          const i = MOCK_STAGES.findIndex((s) => !((prof.stars[s.id] ?? 0) > 0));
          if (i < 0) return;
          const st = MOCK_STAGES[i]!;
          mockClear(prof, st, 1 + ((i * 2) % 3));
          void this.saveProfileView(prof).then(() => this.showRegion(Math.min(i + 1, MOCK_STAGES.length - 1)));
        } },
        { label: '목업: 초기화', run: () => void this.saveProfileView(newMockProfile()).then(() => this.showRegion(0)) },
      ],
    }, selected);
    this.hideOverlay();
    this.closeM1();
    this.m1 = el;
    document.body.append(el);
  }

  /** 2-C 덱 편집. 바뀔 때마다 프로필에 바로 저장. */
  private async showDeckEdit(): Promise<void> {
    const prof = await this.loadProfileView();
    const el = renderDeckEdit(prof, {
      onChange: (p) => void this.saveProfileView(p),
      onBack: () => void this.showRegion(),
      notify: (m) => this.toast(m),
    });
    this.hideOverlay();
    this.closeM1();
    this.m1 = el;
    document.body.append(el);
  }

  // ───────── 오버레이·토스트 ─────────
  private showOverlay(content: HTMLElement): void {
    this.hideOverlay();
    this.overlay = h('div', { cls: 'overlay' }, content);
    document.body.append(this.overlay);
  }
  private hideOverlay(): void {
    this.overlay?.remove();
    this.overlay = null;
  }
  private toast(msg: string): void {
    document.querySelectorAll('.toast').forEach((o) => o.remove()); // 겹치지 않게 최신 것만
    const t = h('div', { cls: 'toast', textContent: msg });
    document.body.append(t);
    setTimeout(() => t.remove(), 1800);
  }
}

/** 아이콘 img(없으면 빈 배열). 글자는 옆에 따로 둔다(색·그림만으로 구분 금지). */
function iconImg(name: string, alt: string): HTMLElement[] {
  const u = iconUrl(name);
  return u ? [h('img', { cls: 'ico', src: u, alt })] : [];
}

/** 카드 종류·속성·범위: 아이콘 + 글자. compact = 결과 표 등 좁은 곳(종류 생략). */
function tagRow(cardId: string, compact = false): HTMLElement {
  const row = h('span', { cls: 'tags' });
  const tags = cardTags(cardId);
  for (const t of tags) {
    if (compact && t.kind === 'kind') continue;
    // 모바일 좁은 카드: 타워는 종류(타워) 대신 속성·범위만(opt = 좁으면 숨김)
    row.append(h('span', { cls: `tag ${t.kind}${t.kind === 'kind' && tags.length > 1 ? ' opt' : ''}` }, ...iconImg(t.icon, ''), h('span', { textContent: t.label })));
  }
  return row;
}
