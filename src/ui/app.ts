// 준비/전투 화면(기획서 13장). 상태는 Game.view()/이벤트로만 그리고, 변경은 Game.execute로만 한다.
import type { Cell, DomainEvent, GameView, PlacementPreview, ProfileData, ResultSummary, Rotation, SaveData, StageCompletion, StarterDeckInfo, TutorialInput } from '../core/api';
import {
  ProfileError, SaveError, ShopError, TelemetryRecorder, defaultContent, instrumentGame, reasonText, storyService,
  type DeckFortressFactory, type InstrumentedGame,
} from '../core';
import type { ShopConfig } from '../content/types';
import { PROFILE_KEY, type Platform } from '../platform';
import { trimLogLines } from '../platform/logTrim';
import { setFakeAds } from '../platform/ads';
import { DEV_MENU } from '../platform/buildFlags';
import { buildInfo, buildLine } from '../platform/buildInfo';
import { visFrameScene, visScene, visStageScene, VIS_SEED } from './devCapture';
import { openLoadScene, type LoadSceneFile, type LoadSceneRun } from '../core';
import type { Board3D } from './board3d';
import type { BoardView, PickMode } from './boardView';
import { BoardRenderer, BUFF_NAME, buffText, SPAWN_COLORS, spawnsOf, STRUCT_STYLE, type Fx } from './boardRenderer';
import { canRotate, cardInfo, cardTags, DIR_NAME, dirStep, enemyName, enemyRole, isDirectional, isAttackTower, isLegend, needsCell, needsHandTarget, needsTowerTarget } from './cardInfo';
import { cardArtUrl, iconUrl } from './art';
import { cardKind, gemEl } from './cardFrame';
import { renderRegionMap } from './m1/regionMap';
import { renderDeckEdit } from './m1/deckEdit';
import { renderCollection } from './m1/collection';
import { pityText, renderShop, type ShopTab } from './m2/shop';
import { renderPackOpen } from './m2/packOpen';
import { renderStageResult } from './m1/stageResult';
import { renderPickReward } from './m2/pickReward';

const SAVE_KEY = 'run';
/** 진행 중인 판이 지역 스테이지면 그 id(없으면 G1 테스트 판). 체크포인트 복원 때 스테이지 콘텐츠로 되살린다. */
const STAGE_KEY = 'runStage';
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
/** C11 과부하 수치(데이터) — 표시용 */
const OVERLOAD = cardInfo('C11').overload ?? { damageMultiplier: 1.5, durationSeconds: 10 };
/** 기기 날짜 'YYYY-MM-DD'(재도전 골드 하루 한도·오늘의 낱장 기준, 기기 자정) */
/** 상점 설정(economy.json). 없으면 null → 상점 버튼 없음 */
/** 더 만들 수 없는 카드인지: 코어 craftCheck(reason cardMaxed). 없으면 예전 방식(조각 넉넉한 복사본으로 craftCard) */
const craftMaxed = (p: ProfileData, cardId: string): boolean => {
  if (storyService.craftCheck) return storyService.craftCheck(p, cardId).reason === 'cardMaxed';
  if (!storyService.craftCard) return false;
  try { storyService.craftCard({ ...p, shards: Number.MAX_SAFE_INTEGER }, cardId); return false; } catch (e) { return e instanceof ShopError && e.code === 'cardMaxed'; }
};
const shopCfg = (): ShopConfig | null => defaultContent().economy?.shop ?? null;
const today = (): string => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
/** 입구 2개 맵에서 길이 끊기는 입구(1팀 blockedSpawn, 0부터) → ' — 입구 2 길이 끊겨요' */
const blockedText = (b: readonly number[] | undefined) => (b?.length ? `입구 ${b.map((i) => i + 1).join('·')} 길이 막혀요` : '');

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
  /** 3D 시험(dev2-3d-spike): 개발 메뉴에서 2D/3D를 고른다(df.render3d, 새로 고침). 둘 다 app이 쓰는 같은 겉모양 */
  /** 3D 1단계: 기본은 2D. 3D(개발 메뉴·?r3d=1)는 동적 import로 따로 받는다(2D 첫 화면 용량 그대로) */
  private renderer: BoardView = new BoardRenderer();
  private sel: { inst: string; cardId: string } | null = null;
  private cand: Cell | null = null;
  /** 보드 누른 위치(관통탑 방향 끌기용) */
  private downAt: { x: number; y: number } | null = null;
  private rot: Rotation = 0;
  private handTarget: string | null = null;
  /** C11 과부하 대상 탑 entityId */
  private towerTarget: string | null = null;
  /** 과부하 걸린 탑 → 웨이브(그 웨이브 준비~전투 첫 N초 표시) */
  private overloaded = new Map<string, number>();
  /** 이번 전투가 흐른 시뮬레이션 초(화면 근사 — L04 켜짐/냉각·과부하 시간 표시용) */
  simSec = 0;
  /** 탑별 마지막 사격 지점(번개 연쇄 선 시작점) */
  private lastShot = new Map<string, [number, number]>();
  /** VIS-08: 화살·얼음 조각 비행 시간(탑별 마지막 발사) — 같은 틱 enemyHit 번쩍을 도착 때로 */
  private boltDelay = new Map<string, number>();
  /** VIS-02: 전투 중 웨이브 진행(전체 = 예정 + 분열·소환, 끝남 = 처치 + 누출). 이벤트로만 센다 */
  private waveCount = { total: 0, done: 0 };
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
  /** 지금 판의 스테이지 id(G1 테스트 판이면 null) */
  private stageId: string | null = null;
  /** 지역 지도에서 보고 있는 지역(탭). null = 열린 지역 중 마지막 */
  private regionIdx: number | null = null;
  /** 결과를 프로필에 한 번만 반영하기 위한 표시 */
  private stageDone = false;
  /** 공성 망치 첫 경고 안내(판마다 한 번) */
  private bossTipShown = false;
  private oppTipShown = false;
  /** 반대편 균열 소환 칸이 입구가 아닌 길 가운데 칸이면 그 칸(데이터 spawnAt midPath). 입구 칸이면 undefined → 입구 경고 */
  private riftCellOf(e: DomainEvent): Cell | undefined {
    const rc = e.cell as Cell | undefined;
    if (!rc || !this.view) return undefined;
    const sp = spawnsOf(this.view)[e.spawn as number];
    return sp && sp[0] === rc[0] && sp[1] === rc[1] ? undefined : rc;
  }
  private leapFlashed = new Set<string>();
  private leapTrapTipShown = false;
  private leapTipShown = false;
  private notice = '';
  private log: TelemetryRecorder | null = null;
  private logLines: string[] = [];
  private logDirty = false;
  private enemyPos = new Map<number, [number, number]>();
  /** 첫 손패 교체(R-04): mulOpen = 아직 제안 중, mulSel = 교체 고르는 중이면 고른 카드 */
  private mulOpen = false;
  private mulSel: string[] | null = null;
  /** tutorialDone: true면 다음 새 게임에 안내 끔. shapeMode: true면 도형 모드(G1 비교용). deckId: 마지막으로 고른 시작 덱(없으면 기본 덱). */
  private prefs: { tutorialDone: boolean; shapeMode: boolean; deckId?: string; mazeTipSeen?: string[] } = { tutorialDone: false, shapeMode: false };
  private tutBox = h('div', { cls: 'tutbox' });
  /** VIS 캡처 판: 저장하지 않는다(새 판·스테이지·이어하기로 바뀌면 꺼짐) */
  private captureMode = false;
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
    // VIS-03: 안내는 판 밖 자리(가로 = 오른쪽 패널 위, 세로 = 판과 손패 사이)에 둔다 — 판을 가리지 않고, 닫아도 판이 안 움직임
    // VIS-06 C1: 판 밖 숲(판·안내·빈 자리 칸 뒤에 깔리는 배경). 기존 잔디 타일을 어둡게 — 묶음 F가 오면 교체
    this.root.append(h('div', { cls: 'forest', ariaHidden: 'true' }));
    this.root.append(this.tutBox);
    // VIS-01/02: 개발 빌드는 빌드 줄을 판 밖(패널 맨 아래)에. 캡처마다 어떤 빌드인지 남도록. 제출 빌드는 없음
    if (DEV_MENU) { const tag = this.buildMeta(); tag.classList.add('buildtag'); this.root.append(tag); }
    host.append(this.root);
    new ResizeObserver(() => this.layout()).observe(this.boardWrap);
    this.renderer.canvas.addEventListener('pointerdown', this.onCanvasDown);
    this.renderer.canvas.addEventListener('pointerup', this.onCanvasUp);
    if (use3d()) void this.load3d();
    window.addEventListener('keydown', (e) => this.onKey(e));
    // VIS-02: 단축키 글자 (Space)·(R)·(Esc)는 키보드가 있을 때만. 마우스 PC는 처음부터, 키를 누르면 켜고, 손가락으로 누르면 끈다
    const kbdRoot = document.documentElement;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) kbdRoot.classList.add('kbd-on');
    window.addEventListener('keydown', () => kbdRoot.classList.add('kbd-on'), { capture: true });
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') kbdRoot.classList.remove('kbd-on'); }, { capture: true });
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
    if (await this.firstRun().catch(() => false)) return;
    await this.showTitle();
  }

  // ───────── 타이틀·저장 ─────────
  /**
   * 타이틀(2-G): 이어하기(진행 중인 판) · 지역 지도 · 설정 · 테스트 메뉴.
   * 예전 G1 판(프로토타입 맵 M01·대표 덱 고르기·첫 플레이 안내 판)은 테스트 메뉴로 옮겼다.
   */
  private async showTitle(): Promise<void> {
    this.closeM1();
    const r = await this.platform.loadChecked(SAVE_KEY);
    const where = await this.platform.describeStorage();
    if (r.status === 'corrupt') return this.showCorrupt(r.error, r.backup);
    const has = r.status === 'ok';
    let runStage: string | null = null;
    if (has) { try { const t = await this.platform.loadText(STAGE_KEY); runStage = t ? ((JSON.parse(t) as { stageId?: string }).stageId ?? null) : null; } catch { runStage = null; } }
    const cont = h('button', { cls: 'primary', textContent: runStage ? `이어하기 (${runStage})` : '이어하기 (테스트 판)', onclick: () => r.status === 'ok' && this.continueFrom(r.text) });
    const map = h('button', { cls: has ? '' : 'primary', textContent: '지역 지도', onclick: () => void this.showRegion() });
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h1', { textContent: 'DECK FORTRESS' }),
      h('p', { textContent: '덱 구성 × 공간 설계 × 자동 전투' }),
      ...(has ? [cont] : []), map,
      // 테스트 메뉴는 개발 서버·TestFlight(VITE_DEV_MENU=1)만. 제출 빌드는 설정 버튼 하나
      ...(DEV_MENU
        ? [h('div', { cls: 'btnrow2' },
          h('button', { textContent: '설정', onclick: () => this.showSettings() }),
          h('button', { textContent: '테스트 메뉴', onclick: () => this.showTestMenu(has) }))]
        : [h('button', { textContent: '설정', onclick: () => this.showSettings() })]),
      h('div', { cls: 'meta', textContent: `버전 ${VERSION} · 콘텐츠 ${defaultContent().contentVersion} · ${this.platform.kind} · 저장: ${where}` }),
      ...(DEV_MENU ? [this.buildMeta()] : []),
    ));
  }

  /** 테스트 메뉴: G1 프로토타입 판(M01·8웨이브·대표 덱 고르기)과 로그 내보내기. 일반 흐름에서는 숨긴다. */
  private showTestMenu(has: boolean): void {
    const guard = (msg: string, fn: () => void) => (has ? this.confirm(msg, '새로 시작', fn) : fn());
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: '테스트 메뉴' }),
      this.buildMeta(),
      h('p', { textContent: '예전 G1 프로토타입 판(맵 M01)입니다. 지역 진행 기록과 상관없어요.' }),
      h('button', { textContent: 'G1 새 게임 (덱 고르기)', onclick: () => guard('진행 중인 판이 사라집니다.', () => (this.deckList().length > 1 ? this.pickDeck() : this.newGame(false))) }),
      h('button', { textContent: 'G1 첫 플레이 안내로 새 게임', onclick: () => guard('안내를 켜고 새 게임을 시작합니다. 진행 중인 판이 사라집니다.', () => this.newGame(true)) }),
      h('button', { textContent: `로그 내보내기 (${this.logLines.length}줄)`, onclick: () => this.exportLog() }),
      h('button', { textContent: 'VIS 대표 장면 (1-3 · seed 7 · 배치 덮어쓰기, 저장 안 함)', onclick: () => guard('진행 중인 판은 그대로 두고 캡처용 판을 띄웁니다(저장 안 함).', () => this.visScene()) }),
      h('button', { textContent: 'VIS 카드 프레임 5종 (손패 종류별, 저장 안 함)', onclick: () => guard('진행 중인 판은 그대로 두고 캡처용 판을 띄웁니다(저장 안 함).', () => this.visScene(true)) }),
      h('button', { textContent: '부하 장면: QA-036 (탑 20 · 적 60 · 2배속 60초)', onclick: () => void this.openLoad('qa036') }),
      h('button', { textContent: '부하 장면: 2-9 W8 보스 (2배속 60초)', onclick: () => void this.openLoad('boss29') }),
      h('div', { cls: 'btnrow' }, ...(['C03', 'C04', 'C05', 'C06'] as const).map((id) => h('button', { textContent: `연출 시험장: ${cardInfo(id).name}`, onclick: () => void this.openArena(id) }))),
      h('button', { textContent: this.rec ? '녹화 멈추고 저장(webm)' : '판 녹화 시작(webm, 개발 빌드만)', onclick: () => { this.toggleRecord(); this.hideOverlay(); } }),
      h('button', { textContent: this.renderer.attack.showCone ? '화염 부채꼴 외곽선 끄기' : '화염 부채꼴 외곽선 보기(개발)', onclick: () => { this.renderer.attack.showCone = !this.renderer.attack.showCone; this.hideOverlay(); } }),
      h('button', { textContent: this.renderer.kind === '3d' ? '전장: 3D(시험) → 2D로' : '전장: 2D → 3D 시험으로', onclick: () => { const to3d = this.renderer.kind !== '3d'; try { localStorage.setItem('df.render3d', to3d ? '1' : '0'); } catch { /* 저장소 없음 */ } if (to3d) void this.load3d(); else this.setRenderer(new BoardRenderer()); this.hideOverlay(); } }),
      ...(this.renderer.kind === '3d' ? [h('div', { cls: 'btnrow' },
        h('button', { textContent: `3D 품질: ${(this.renderer as Board3D).quality === 'low' ? '저품질(배율 1.25·그림자·AA 끔) → 기본(배율 2)' : '기본(배율 2·그림자·AA) → 저품질(배율 1.25)'}`, onclick: () => { const low = (this.renderer as Board3D).quality !== 'low'; try { localStorage.setItem('df.3d.quality', low ? 'low' : 'high'); } catch { /* 저장소 없음 */ } void this.load3d(); this.hideOverlay(); } }),
        h('button', { textContent: `3D 그림자(측정용, 저장 안 함): ${(this.renderer as Board3D).shadows ? '켬 → 끔' : '끔 → 켬'}`, onclick: () => { const r = this.renderer as Board3D; r.setShadows(!r.shadows); this.hideOverlay(); } }),
        h('button', { textContent: 'GLB 불러오기 시험(직접 만든 모델)', onclick: () => { void (this.renderer as Board3D).loadGlb('models/sample.glb', [5, 3]).then((r) => { (window as unknown as { __glb: unknown }).__glb = r; console.info('GLB', JSON.stringify(r)); }, (e: unknown) => { (window as unknown as { __glb: unknown }).__glb = String(e); console.warn('GLB 실패', e); }); this.hideOverlay(); } }))] : []),
      h('button', { textContent: this.renderer.attack.lowQuality ? '연출 품질: 낮음 → 기본으로' : '연출 품질: 기본 → 낮음으로', onclick: () => { this.renderer.attack.setLowQuality(!this.renderer.attack.lowQuality); this.toast(this.renderer.attack.lowQuality ? '연출 품질 낮음(입자 50%, 반동 끔)' : '연출 품질 기본'); } }),
      h('button', { textContent: '뒤로', onclick: () => void this.showTitle() })));
  }

  /** VIS 비교 캡처 전용 판(개발 메뉴). 보급·손패를 무시한 고정 배치라 저장하지 않는다. */
  private visScene(frames: boolean | string = false): void {
    let g;
    try { g = typeof frames === 'string' ? visStageScene(frames) : frames ? visFrameScene() : visScene(); } catch (e) { this.toast(`VIS 장면 실패: ${(e as Error).message}`); return; }
    this.closeM1();
    this.log = this.newLog();
    this.game = instrumentGame(g, this.log, { seed: VIS_SEED });
    this.stageId = null;
    this.captureMode = true;
    this.mulOpen = false;
    this.afterLoad(false);
  }

  /** 처음 실행(2-G): 진행 기록도 진행 중인 판도 없으면 튜토리얼 덱이 든 새 프로필을 만들고 1-1(튜토리얼)을 바로 시작한다. */
  private async firstRun(): Promise<boolean> {
    const [prof, run] = await Promise.all([this.platform.loadProfile(), this.platform.loadChecked(SAVE_KEY)]);
    if (prof.status !== 'empty' || run.status !== 'empty') return false;
    const p = storyService.newProfile();
    await this.saveProfile(p);
    const first = storyService.listRegions(p)[0]?.stages[0];
    if (!first) return false;
    await this.startStage(first.id);
    this.toast('튜토리얼 덱 10장을 받았어요');
    return !!this.game;
  }

  /** 전투 화면 메뉴: 계속 / 지도로 나가기(스테이지) / 타이틀 / 로그. 열면 전투를 멈추고, 닫으면 원래대로. */
  private showMenu(): void {
    if (!this.game || this.overlay) return;
    const wasPaused = this.userPaused;
    if (this.view?.phase === 'combat' && !wasPaused) { this.userPaused = true; this.game.setPaused(true); this.refresh(); }
    const resume = () => { this.hideOverlay(); if (!wasPaused) { this.userPaused = false; this.game?.setPaused(false); } this.refresh(); };
    const sid = this.stageId;
    const leave = async (to: 'map' | 'title') => {
      await this.save();
      void this.flushLog();
      this.game = null; this.view = null;
      if (to === 'map') await this.showRegion(sid ?? undefined); else await this.showTitle();
    };
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: sid ? `${sid} 메뉴` : '메뉴' }),
      h('p', { textContent: this.view?.phase === 'combat' ? '나가면 이번 웨이브 시작 시점부터 이어할 수 있어요.' : '나가도 지금 상태 그대로 이어할 수 있어요(타이틀 → 이어하기).' }),
      h('button', { cls: 'primary', textContent: '계속', onclick: resume }),
      ...(sid ? [h('button', { textContent: '지도로 나가기', onclick: () => void leave('map') })] : []),
      h('button', { textContent: '타이틀로', onclick: () => void leave('title') }),
      h('button', { textContent: `로그 내보내기 (${this.logLines.length}줄)`, onclick: () => this.exportLog() })));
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
      row('첫 플레이 안내(테스트 판 새 게임)', !this.prefs.tutorialDone, '켜기', '끄기', (v) => { this.prefs.tutorialDone = !v; }),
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

  /** VIS-01: 앱 버전·빌드·소스 SHA 한 줄(개발 빌드의 타이틀·테스트 메뉴·지도 개발 목록) */
  private buildMeta(): HTMLElement {
    const el = h('div', { cls: 'meta buildmeta', textContent: `v${VERSION} · 빌드 … · …` });
    void buildInfo(VERSION).then((b) => { el.textContent = buildLine(b); });
    return el;
  }

  private newLog(): TelemetryRecorder {
    const platform = this.platform.kind === 'electron' ? 'windows' : this.platform.kind;
    const runId = newId();
    return new TelemetryRecorder(defaultContent(), { runId, build: VERSION, platform, now: () => new Date().toISOString() });
  }

  private continueFrom(text: string, fromBackup = false): void {
    void this.platform.loadText(STAGE_KEY).then((t) => {
      let sid: string | null = null;
      try { sid = t ? ((JSON.parse(t) as { stageId?: string }).stageId ?? null) : null; } catch { sid = null; }
      this.continueWith(text, fromBackup, sid);
    }, () => this.continueWith(text, fromBackup, null));
  }

  private continueWith(text: string, fromBackup: boolean, stageId: string | null): void {
    let save: SaveData;
    try {
      save = JSON.parse(text) as SaveData;
      const inner = this.factory.restore(save); // 코어가 저장의 encounterId로 스테이지 보드·웨이브를 고른다
      // 남은 runStage 표시가 이 저장과 다른 판 것이면(중간에 꺼진 경우 등) 무시: 엉뚱한 스테이지에 결과를 기록하지 않게
      if (stageId && (save as { state?: { encounterId?: unknown } }).state?.encounterId !== stageId) stageId = null;
      this.stageId = stageId;
      this.stageDone = false;
      this.log = this.newLog();
      this.game = instrumentGame(inner, this.log, { seed: 0, resumedFrom: save });
      this.captureMode = false;
    } catch (e) {
      if (e instanceof SaveError && e.code === 'content_version') {
        // 규칙·수치가 바뀐 이전 버전 저장: 이어할 수 없음을 안내하고 새 게임(손상 아님)
        const sid = stageId;
        if (sid) {
          // 스테이지 판: 끊긴 건 그 전투 하나뿐. 별·카드·지역 진행(프로필)은 그대로 → 같은 스테이지 다시 / 지도
          const drop = () => { void this.platform.store.clear(SAVE_KEY); void this.platform.store.clear(STAGE_KEY); };
          this.showOverlay(h('div', { cls: 'dialog' },
            h('h2', { textContent: '이전 버전의 저장입니다' }),
            h('p', { textContent: `게임 수치가 바뀌어(콘텐츠 ${defaultContent().contentVersion}) 하던 ${sid} 전투는 이어할 수 없어요. 별·카드·지역 진행은 그대로예요.` }),
            h('div', { cls: 'btnrow2' },
              h('button', { textContent: '지역 지도', onclick: () => { drop(); this.hideOverlay(); this.showRegion(sid); } }),
              h('button', { cls: 'primary', textContent: `${sid} 처음부터`, onclick: () => { drop(); this.hideOverlay(); void this.startStage(sid); } })),
            h('div', { cls: 'meta', textContent: e.message })));
          return;
        }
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
    this.captureMode = false;
    this.stageId = null;
    void this.platform.store.clear(STAGE_KEY);
    this.mulOpen = true;
    void this.save();
    this.afterLoad(false);
  }

  private afterLoad(combatCheckpoint: boolean): void {
    this.load?.badge.remove();
    this.load = null; // 다른 판을 열면 부하 측정은 끝(openLoad는 이 뒤에 다시 켠다)
    this.bossTipShown = false;
    this.oppTipShown = false;
    this.leapTipShown = false;
    this.leapTrapTipShown = false;
    this.leapFlashed.clear();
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
    if (!this.game || this.captureMode) return;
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
    // 저장 키는 200KB 이하(오래된 판부터 지움, 관리자팀 12/7) — 내보내기는 메모리의 전체 줄 그대로
    const lines = trimLogLines(this.platform.kind === 'web' ? this.logLines.slice(-LOG_WEB_STORE_LINES) : this.logLines);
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
    else if (this.game && !this.m1) this.showMenu();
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

  private readonly onCanvasDown = (e: PointerEvent): void => { this.downAt = { x: e.clientX, y: e.clientY }; };
  private readonly onCanvasUp = (e: PointerEvent): void => this.onBoardTap(e);

  /**
   * 렌더러 바꿔 끼우기(2D ↔ 3D). 옛 렌더러는 dispose(GPU 자원·문맥 놓기), 캔버스 자리·입력·연출 설정은 이어받는다.
   * 3D가 문맥을 잃고 못 되살리면(onFatal) 2D로 돌아간다.
   */
  private setRenderer(next: BoardView): void {
    const old = this.renderer;
    if (old === next) return;
    old.canvas.removeEventListener('pointerdown', this.onCanvasDown);
    old.canvas.removeEventListener('pointerup', this.onCanvasUp);
    next.artMode = old.artMode;
    next.attack.speed = old.attack.speed;
    next.attack.setLowQuality(old.attack.lowQuality);
    if (old.canvas.parentElement) old.canvas.replaceWith(next.canvas); else this.boardWrap.prepend(next.canvas);
    this.root.classList.toggle('r3d', next.kind === '3d'); // 세로 3D: 판이 HUD~손패 사이를 채움(style.css)
    old.dispose();
    this.renderer = next;
    next.canvas.addEventListener('pointerdown', this.onCanvasDown);
    next.canvas.addEventListener('pointerup', this.onCanvasUp);
    next.onFatal = (reason) => {
      console.warn('3D 화면 중단 → 2D', reason);
      this.setRenderer(new BoardRenderer());
      this.toast('3D 화면을 계속 쓸 수 없어 2D 화면으로 바꿨어요');
    };
    this.hudKey = '';
    this.layout();
  }

  /** 3D 렌더러를 받아서(동적 import) 끼운다. WebGL이 없거나 실패하면 2D 그대로 */
  private async load3d(): Promise<boolean> {
    try {
      const m = await import('./board3d');
      this.setRenderer(new m.Board3D());
      return true;
    } catch (e) {
      console.warn('3D 화면 열기 실패', e);
      this.toast('3D 화면을 열 수 없어 2D 화면으로 해요');
      return false;
    }
  }

  private onBoardTap(e: PointerEvent): void {
    if (!this.view || this.overlay) return;
    const { width, height, core } = this.view.board;
    // 3D-0 판정 2장: 카드를 고른 상태(배치)는 바닥 칸, 아니면 보이는 물체 먼저
    const mode: PickMode = this.sel && needsCell(this.sel.cardId) ? 'place' : 'view';
    const cell = this.renderer.cellAt(e.clientX, e.clientY, width, height, mode);
    if (!cell || this.view.phase !== 'prep' || this.mulSel) return;
    if (!this.sel) { this.inspect(cell); return; }
    if (needsTowerTarget(this.sel.cardId)) {
      const st = this.view.structures.find((s) => s.cells.some((c) => c[0] === cell[0] && c[1] === cell[1]));
      if (st && isAttackTower(st.cardId)) this.towerTarget = this.towerTarget === st.entityId ? null : st.entityId;
      else this.toast('내 공격탑을 탭하세요(방벽·지원 건물은 안 돼요)');
      this.hudKey = '';
      return;
    }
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
        const from = this.renderer.cellAt(down.x, down.y, width, height, 'place');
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

  /**
   * 렌더러 표시 상태 채우기(매 프레임): L04 반경·켜짐/냉각, 과부하 탑, C11 대상 고르기.
   * L04 켜짐/냉각은 sim 규칙((tick-1) % 주기 < 켜짐)을 화면 시계(simSec)로 근사한다(시야에 틱이 들어오면 교체).
   */
  private updateMarks(): void {
    const v = this.view!, m = this.renderer.marks;
    m.pulse.clear(); m.pulseRings = []; m.overload.clear(); m.targetable.clear(); m.target = null;
    const fighting = v.phase === 'combat' || v.phase === 'paused';
    // 1팀 필드(combatTick·structures[].pulse)가 있으면 그 값, 없으면 화면 시계 근사. pulse = 다음에 처리할 틱의 단계
    type PulseV = { pulse?: { on: boolean; secondsLeft: number } };
    const done = (v as { combatTick?: number }).combatTick ?? Math.floor(this.simSec * 20);
    const official = v.structures.some((s) => (s as PulseV).pulse);
    const towers = v.structures.filter((s) => isAttackTower(s.cardId));
    const srcs = v.structures.filter((s) => cardInfo(s.cardId).pulseEffect).sort((a, b) => a.entityId.localeCompare(b.entityId));
    for (const src of srcs) {
      const pe = cardInfo(src.cardId).pulseEffect!;
      const per = Math.round(pe.periodSeconds * 20), onT = Math.round(pe.onSeconds * 20), ph = done % per;
      const sp = (src as PulseV).pulse;
      const on = sp ? sp.on : ph < onT;
      const left = sp ? sp.secondsLeft : (on ? onT - ph : per - ph) / 20;
      const state = fighting ? (on ? 'on' : 'cool') : 'prep';
      const c0 = src.cells[0]!;
      m.pulseRings.push({ cell: c0, r: pe.radius, state, ...(fighting ? { left } : {}) });
      if (!fighting) continue;
      m.pulse.set(src.entityId, state as 'on' | 'cool'); // 본체는 점 대신 아래 글자(drawMarks에서 본체 점은 건너뜀)
      for (const t of towers) {
        if (m.pulse.has(t.entityId)) continue;
        const tp = (t as PulseV).pulse;
        if (official) { if (tp) m.pulse.set(t.entityId, tp.on ? 'on' : 'cool'); continue; }
        const tc = t.cells[0]!;
        if (Math.hypot(tc[0] - c0[0], tc[1] - c0[1]) <= pe.radius + 1e-9) m.pulse.set(t.entityId, state as 'on' | 'cool');
      }
    }
    // L04 배치 미리보기: 반경 원
    if (this.sel && this.cand && this.ghost && cardInfo(this.sel.cardId).pulseEffect) m.pulseRings.push({ cell: this.cand, r: cardInfo(this.sel.cardId).pulseEffect!.radius, state: 'prep' });
    for (const [id, w] of this.overloaded) {
      if (w !== v.wave) { if (w < v.wave) this.overloaded.delete(id); continue; }
      if (v.phase === 'prep' || (fighting && done / 20 < OVERLOAD.durationSeconds)) m.overload.add(id);
    }
    if (this.sel && needsTowerTarget(this.sel.cardId) && v.phase === 'prep') {
      for (const t of towers) m.targetable.add(t.entityId);
      m.target = this.towerTarget;
    }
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
    this.towerTarget = null;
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
    this.sel = null; this.cand = null; this.ghost = null; this.handTarget = null; this.towerTarget = null; this.rot = 0; this.hudKey = '';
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
    if (needsTowerTarget(this.sel.cardId)) return !!this.towerTarget;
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
      ...(this.towerTarget && needsTowerTarget(this.sel.cardId) ? { targetEntityId: this.towerTarget } : {}),
    });
    if (!res.ok) { this.toast(`사용 실패: ${blockedText(res.blockedSpawn) || R(res.reason)}`); this.updateGhost(); return; }
    this.mulOpen = false; // 다른 명령 뒤에는 교체 불가(R-04)
    // 성공 이벤트를 받은 뒤에만 설치 연출(이벤트 이름에 의존하지 않고 결과 view의 새 건물로 판단)
    const before = new Set(this.view?.structures.map((s) => s.entityId));
    this.handleEvents(res.events);
    this.clearSel();
    this.refresh();
    const now = performance.now();
    for (const st of this.view!.structures) if (!before.has(st.entityId))
      for (const c of st.cells) this.renderer.attack.placeDust([c[0], c[1]], now); // VIS-08: 커지는 네모 대신 바닥 먼지 한 번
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

  /** 입구 2개 스테이지 첫 준비(웨이브 1)에서 1번만: 방벽 미로 안내(튜토리얼 팝업 한도와 별개) */
  private mazeTipOn(): boolean {
    const v = this.view, sid = this.stageId;
    return !!v && !!sid && v.phase === 'prep' && v.wave === 1 && !v.tutorial && spawnsOf(v).length > 1 && !(this.prefs.mazeTipSeen ?? []).includes(sid);
  }
  private markMazeTip(): void {
    const sid = this.stageId;
    if (!sid || (this.prefs.mazeTipSeen ?? []).includes(sid)) return;
    this.prefs.mazeTipSeen = [...(this.prefs.mazeTipSeen ?? []), sid];
    this.savePrefs();
    this.hudKey = '';
  }

  private startCombat(): void {
    if (!this.game || this.view?.phase !== 'prep') return;
    const res = this.game.execute({ kind: 'startCombat', commandId: newId() });
    if (!res.ok) { this.toast(`시작 불가: ${R(res.reason)}`); return; }
    this.mulOpen = false;
    this.mulSel = null;
    if (this.mazeTipOn()) this.markMazeTip(); // 첫 준비에서 봤으면 그 스테이지는 끝(다시 안 띄움)
    this.simSec = 0; this.lastShot.clear(); this.renderer.attack.clear(); this.notice = ''; // 전투 시작: 화면 시계·사격 위치·준비 중 설명 정리
    // VIS-02: 웨이브 진행(남은 적/전체)의 전체 = combatStarted.enemies(execute 결과라 handleEvents를 거치지 않음)
    const cs = res.events.find((e) => e.type === 'combatStarted') as { enemies?: number } | undefined;
    this.waveCount = { total: cs?.enemies ?? 0, done: 0 };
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
      this.load?.run.afterAdvance();
      this.simSec += Math.min(dt, 0.25) * this.speed;
      this.refresh();
      if (ev.length) this.handleEvents(ev);
      this.pullLog();
      // A-5 측정
      this.frameTimes.push(dt * 1000);
      if (this.frameTimes.length > 600) this.frameTimes.shift();
      this.perf.frames++;
      if (this.perf.frames > 5) this.perf.worstMs = Math.max(this.perf.worstMs, dt * 1000);
      this.perf.maxEnemies = Math.max(this.perf.maxEnemies, this.view?.enemies.length ?? 0);
      if (this.load) this.loadTick(t, dt * 1000);
    }
    this.fx = this.fx.filter((f) => t - f.t < f.dur);
    if (this.view) this.updateMarks();
    if (this.view) this.renderHud(); // 키 캐시로 바뀐 경우에만 다시 그림
    this.renderer.attack.speed = this.speed;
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

  // ───────── VIS-09 부하 장면(개발 메뉴 전용, 1팀 openLoadScene) ─────────
  /** 진행 중인 부하 측정. 프레임 간격을 전부 모아 끝에 p95를 낸다(목표 20ms) */
  private load: { run: LoadSceneRun; title: string; start: number; secs: number; times: number[]; maxEnemies: number; badge: HTMLElement; hidden: boolean } | null = null;

  private async openLoad(which: 'qa036' | 'boss29' | LoadSceneFile): Promise<void> {
    if (!__DEV_MENU_BUILD__) return; // 제출 빌드: 빌드 상수 false라 아래 동적 import(장면 JSON)가 번들에서 빠진다
    let run: LoadSceneRun, scene: LoadSceneFile;
    try {
      if (typeof which === 'object') scene = which;
      else {
        const mod = which === 'qa036' ? await import('../content/scenes/qa036.json') : await import('../content/scenes/m2-boss-2-9.json');
        scene = mod.default as unknown as LoadSceneFile;
      }
      run = openLoadScene(defaultContent(), scene);
    } catch (e) { this.toast(`부하 장면 열기 실패: ${(e as Error).message}`); return; }
    this.closeM1();
    this.log = this.newLog();
    this.game = instrumentGame(run.game, this.log, { seed: 0 });
    this.stageId = null;
    this.captureMode = true; // 저장하지 않음
    this.mulOpen = false;
    this.afterLoad(false);
    this.speed = scene.speed;
    this.load?.badge.remove();
    const badge = h('div', { cls: 'loadbadge', textContent: `${scene.title} · 측정 준비` });
    // VIS-08: 배지를 누르면 녹화 시작/저장(개발 빌드만). 연출 시험장에서 탑별 5초 영상용
    badge.title = '눌러서 녹화 시작/저장(webm)'; badge.onclick = () => this.toggleRecord();
    this.boardWrap.append(badge);
    this.load = { run, title: scene.title, start: -1, secs: scene.measureSeconds, times: [], maxEnemies: 0, badge, hidden: document.hidden };
    this.renderer.attack.clear();
  }

  /**
   * VIS-08 연출 시험장(개발 메뉴): QA-036 판에서 탑 1개만 남기고, 길 위에 체력이 아주 큰 기본 적 6마리. 1배속(배속 단추로 2배속).
   * 저장하지 않는다. 측정 시간이 길어 끝나지 않게 둔다(측정 배지는 무시).
   */
  private async openArena(cardId: 'C03' | 'C04' | 'C05' | 'C06'): Promise<void> {
    if (!__DEV_MENU_BUILD__) return;
    const base = (await import('../content/scenes/qa036.json')).default as unknown as LoadSceneFile & { save: { state: { structures: { cardId: string; anchor: number[] }[] } } };
    const at: Record<string, string> = { C03: '5,2', C04: '5,4', C05: '6,2', C06: '6,4' };
    const scene = structuredClone(base);
    scene.id = `arena-${cardId}`;
    scene.title = `연출 시험장 · ${cardInfo(cardId).name}`;
    scene.speed = 1;
    scene.measureSeconds = 3600;
    scene.save.state.structures = scene.save.state.structures.filter((st) => st.cardId === cardId && String(st.anchor) === at[cardId]);
    (scene as { keepAlive?: { count: number; enemyIds: string[]; hp: number; warmupTicks: number } }).keepAlive = { count: 6, enemyIds: ['E01'], hp: 1e9, warmupTicks: 60 };
    // 탑을 줄였으니 저장 체크섬을 코어 makeSave로 다시 만든다(개발 빌드 전용 동적 import, 규칙·상태 구조 그대로)
    const { makeSave } = await import('../core/save');
    scene.save = makeSave(defaultContent(), 'PrepCheckpoint', scene.save.state as never, [], []) as never;
    await this.openLoad(scene);
  }

  // VIS-08 녹화(개발 빌드만): 판 캔버스를 webm으로. canvas.captureStream + MediaRecorder
  private rec: MediaRecorder | null = null;
  private toggleRecord(): void {
    if (!__DEV_MENU_BUILD__) return;
    if (this.rec) { this.rec.stop(); return; }
    const cv = this.boardWrap.querySelector('canvas');
    if (!cv || !('captureStream' in cv)) { this.toast('이 환경은 녹화를 지원하지 않아요'); return; }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(cv.captureStream(60), { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm' });
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      this.rec = null;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
      a.download = `df-${this.load?.title.replace(/[^\w가-힣]+/g, '_') ?? 'board'}-${this.speed}x-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      this.toast('녹화 저장');
    };
    rec.start();
    this.rec = rec;
    this.toast('녹화 시작 — 메뉴에서 다시 누르면 저장');
  }

  private loadTick(t: number, ms: number): void {
    const L = this.load!;
    if (L.start < 0) { L.start = t; return; } // 첫 프레임 간격은 장면 여는 시간이라 뺀다
    L.times.push(ms);
    if (document.hidden) L.hidden = true; // 백그라운드면 브라우저가 프레임을 늦춰 측정이 무효
    L.maxEnemies = Math.max(L.maxEnemies, this.view?.enemies.length ?? 0);
    const el = (t - L.start) / 1000;
    if (L.times.length % 30 === 0) L.badge.textContent = `${L.title} · ${el.toFixed(0)}/${L.secs}초 · 적 ${this.view?.enemies.length ?? 0} · ${this.speed}x`;
    if (el < L.secs) return;
    const a = [...L.times].sort((x, y) => x - y);
    const pick = (q: number) => +(a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0).toFixed(1);
    const avg = a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
    const r = { scene: L.title, seconds: L.secs, frames: a.length, fps: Math.round(1000 / Math.max(avg, 0.001)), p50ms: pick(0.5), p95ms: pick(0.95), p99ms: pick(0.99), worstMs: pick(1), maxEnemies: L.maxEnemies, pass: pick(0.95) <= 20, valid: !L.hidden, render: this.renderer.renderInfo() };
    const ri = r.render;
    const renderLine = ri.renderer === '3d' ? `3D · 품질 ${ri.quality === 'low' ? '저품질' : '기본'} · 배율 ${ri.pixelRatio} · 그림자 ${ri.shadows ? '켬' : '끔'} · AA ${ri.antialias ? '켬' : '끔'} · 그리기 호출 ${ri.drawCalls}` : `2D · 배율 ${ri.pixelRatio}`;
    L.badge.remove();
    this.load = null;
    this.game!.setPaused(true);
    this.userPaused = true;
    const line = `${this.boardWrap.querySelector(".buildtag")?.textContent ?? ""} · ${navigator.userAgent.match(/iPhone OS [\d_]+|Android [\d.]+|Windows NT [\d.]+|Mac OS X [\d_]+/)?.[0] ?? ''} · ${innerWidth}×${innerHeight}@${devicePixelRatio}`;
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: `부하 측정 결과 ${!r.valid ? '⚠ 무효(측정 중 화면이 백그라운드)' : r.pass ? '✓ 통과' : '✗ 초과'}` }),
      h('p', { textContent: `${r.scene} · ${r.seconds}초 · 프레임 ${r.frames}` }),
      h('p', { innerHTML: `p95 <b>${r.p95ms}ms</b> (목표 20ms) · 평균 ${r.fps}fps<br>p50 ${r.p50ms} · p99 ${r.p99ms} · 최악 ${r.worstMs}ms · 최대 적 ${r.maxEnemies}` }),
      h('p', { cls: 'meta', textContent: renderLine }),
      h('p', { cls: 'meta', textContent: line }),
      h('button', { textContent: '결과 복사', onclick: () => void navigator.clipboard?.writeText(JSON.stringify({ ...r, env: line })).then(() => this.toast('복사했어요')) }),
      h('button', { cls: 'primary', textContent: '닫기', onclick: () => this.hideOverlay() })));
    console.info('[VIS-09 load]', JSON.stringify({ ...r, env: line }));
  }

  private towerCell(entityId: unknown): [number, number] | null {
    const st = this.view?.structures.find((s) => s.entityId === entityId);
    return st ? [st.cells[0]![0], st.cells[0]![1]] : null;
  }

  private towerCardOf(entityId: string): string | undefined {
    return this.view?.structures.find((s) => s.entityId === entityId)?.cardId;
  }

  private handleEvents(ev: DomainEvent[]): void {
    const now = performance.now();
    let shots = 0;
    for (const e of ev) {
      switch (e.type) {
        case 'towerFired': {
          if (++shots > 40) break; // 연출 상한(가독성·성능)
          const from = this.towerCell(e.entityId);
          const look = TOWER_LOOK[e.cardId as string];
          if (look && from) { // VIS-08: 탑별 발사·비행·타격(기준 2장). 판정은 코어 이벤트 그대로
            const ent = e.entityId as string, to: [number, number] = [e.x as number, e.y as number];
            const A = this.renderer.attack;
            if (look === 'shell') A.shellFired(ent, from, to, towerDef(e.cardId as string)?.impactDelay ?? 0.4, now); // 포물선은 towerFired → shellImpact
            else if (look === 'flame') A.flameFired(ent, from, to, towerDef(e.cardId as string)?.range ?? 2, now);
            else this.boltDelay.set(ent, look === 'arrow' ? A.arrowFired(ent, from, to, now) : A.frostFired(ent, from, to, now)); // 같은 틱 enemyHit 번쩍은 도착 때
            this.lastShot.set(ent, to);
            break;
          }
          if (from) this.fx.push({ kind: 'shot', a: from, b: [e.x as number, e.y as number], t: now, dur: 120, color: STRUCT_STYLE[e.cardId as string]?.color ?? '#fff' });
          this.lastShot.set(e.entityId as string, [e.x as number, e.y as number]);
          break;
        }
        case 'shellImpact': // VIS-08: 원 테두리(boom) 대신 흙먼지·파편·그을음
          this.renderer.attack.shellImpact(e.entityId as string, e.x as number, e.y as number, now);
          break;
        case 'enemyKilled': {
          this.waveCount.done++;
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.renderer.attack.death(p, now); // VIS-08: 네모 6개 대신 보라 그림자 연기
          break;
        }
        case 'trapTriggered': {
          const c = this.towerCell(e.entityId);
          if (c && e.byLeap) {
            // E07 균열 도약이 지나친 덫: 착지 틱에 길 순서(order)대로 하나씩 번쩍
            const delay = ((e.order as number | undefined) ?? 0) * 120 / Math.max(1, this.speed);
            this.fx.push({ kind: 'flash', a: c, t: now + delay, dur: 320, color: '#ffb347' });
            this.leapFlashed.add(e.entityId as string);
          } else if (c) this.fx.push({ kind: 'trap', a: c, t: now, dur: 180, color: 'rgba(255,220,150,0.55)' });
          break;
        }
        case 'enemyHit': {
          { // VIS-08 피격 번쩍(피해 유형 색) + 밀림. 탑이 아니면(덫·독) 밀림 없음
            const src = this.towerCell(e.entityId);
            const look = src ? TOWER_LOOK[this.towerCardOf(e.entityId as string) ?? ''] : undefined;
            const at = this.enemyPos.get(e.spawnId as number);
            const delay = look === 'arrow' || look === 'frost' ? this.boltDelay.get(e.entityId as string) ?? 0 : 0;
            this.renderer.attack.enemyHitFx(e.spawnId as number, String(e.damageType ?? 'physical'), at, src, look === 'shell', now, delay);
            if (look === 'flame' && at) this.renderer.attack.ember(e.entityId as string, at, now); // 주황 깜빡임 + 불씨(맞은 적마다)
          }
          if (e.chain) { // 번개 연쇄: 첫 대상 → 옆 적 지그재그
            const a = this.lastShot.get(e.entityId as string), b = this.enemyPos.get(e.spawnId as number);
            if (a && b && this.fx.length < 120) this.fx.push({ kind: 'chain', a, b, t: now, dur: 220, color: '#ffe14d' });
            break;
          }
          if (!e.shielded) break;
          const sid = e.spawnId as number;
          this.renderer.shieldHit.set(sid, now);
          const p = this.enemyPos.get(sid);
          if (p && this.fx.length < 120) this.fx.push({ kind: 'shield', a: p, t: now, dur: 600, color: '#a9b0bb', text: String(Math.round((e.amount as number) ?? 0)) });
          break;
        }
        case 'bossWarning':
          if (!this.bossTipShown) { this.bossTipShown = true; this.toast('공성 망치! 빨간 ! 표시 탑이 곧 3초 멈춰요'); }
          break;
        case 'towerStunned': {
          const c = this.towerCell(e.entityId);
          if (c) this.fx.push({ kind: 'stun', a: c, t: now, dur: 450, color: '#c9ced6' });
          break;
        }
        case 'bossSummon': {
          this.waveCount.total += (e.count as number) ?? 0;
          const rc = this.riftCellOf(e);
          if (rc) {
            // E07 반대편 균열(길 가운데 칸): 그 칸에 보라 고리
            this.fx.push({ kind: 'summon', a: [rc[0], rc[1]], t: now, dur: 700, color: '#b07bff' });
            this.renderer.riftWarn.delete(`${rc[0]},${rc[1]}`);
            this.toast(`균열이 열렸어요! ${enemyName(e.enemyId as string)} ${e.count as number}마리`);
            break;
          }
          if (typeof e.spawn === 'number') {
            // E07 반대편 균열: 다른 입구에서 나옴 → 그 입구에 고리
            const sp = this.view ? spawnsOf(this.view)[e.spawn] : undefined;
            if (sp) this.fx.push({ kind: 'summon', a: [sp[0], sp[1]], t: now, dur: 700, color: '#b07bff' });
            this.toast(`반대편 균열! 입구 ${e.spawn + 1}에서 ${enemyName(e.enemyId as string)} ${e.count as number}마리`);
            break;
          }
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.fx.push({ kind: 'summon', a: p, t: now, dur: 700, color: '#b07bff' });
          this.toast(`그림자 부르기! ${enemyName(e.enemyId as string)} ${e.count as number}마리`);
          break;
        }
        case 'bossSummonWarning': {
          const until = now + 2000 / Math.max(1, this.speed);
          const rc = this.riftCellOf(e);
          if (rc) {
            // 반대편 균열이 길 가운데 칸에서 열림: 입구 대신 그 칸에 보라 테두리
            this.renderer.riftWarn.set(`${rc[0]},${rc[1]}`, { cell: rc, until });
            if (!this.oppTipShown) { this.oppTipShown = true; this.toast('길 가운데 균열에서 곧 적이 나와요 — 보라 칸을 보세요'); }
            break;
          }
          // 소환 2초 전: 그 입구 깜빡(경고 시간은 데이터 warnSeconds = 이벤트 atTick까지)
          const i = e.spawn as number;
          this.renderer.spawnWarn.set(i, now + 2000 / Math.max(1, this.speed));
          if (!this.oppTipShown) { this.oppTipShown = true; this.toast(`반대편 균열! 곧 입구 ${i + 1}에서 적이 나와요 — 두 입구 모두 지키세요`); }
          break;
        }
        case 'riftLeap': {
          // E07 균열 도약: 출발·착지 칸 번쩍(준비 표시는 view.leap로 그림 — 취소되면 view에서 사라짐)
          const from = e.from as Cell, to = e.to as Cell;
          for (const cl of [from, to]) this.fx.push({ kind: 'flash', a: [cl[0], cl[1]], t: now, dur: 450, color: '#c9a2ff' });
          // 지나친 덫: trapTriggered(byLeap)로 이미 번쩍인 것 말고 남은 것만 길 순서대로(이벤트가 빠져도 보이게)
          const skipped = (e.skippedTraps as string[] | undefined) ?? [];
          skipped.forEach((id, i) => {
            if (this.leapFlashed.has(id)) return;
            const c = this.towerCell(id);
            if (c) this.fx.push({ kind: 'flash', a: c, t: now + i * 120 / Math.max(1, this.speed), dur: 320, color: '#ffb347' });
          });
          this.leapFlashed.clear();
          if (skipped.length && !this.leapTrapTipShown) { this.leapTrapTipShown = true; this.toast(`보스가 건너뛴 길의 덫 ${skipped.length}개가 한꺼번에 터졌어요`); }
          break;
        }
        case 'riftLeapWindup':
          if (!this.leapTipShown) { this.leapTipShown = true; this.toast('보스가 균열 도약을 준비해요! 빨간 칸으로 건너뛰어요'); }
          break;
        case 'combatStarted':
          this.waveCount = { total: (e.enemies as number) ?? 0, done: 0 };
          this.simSec = 0;
          this.lastShot.clear();
          this.notice = ''; // 준비 중 건물 설명이 전투 화면에 남지 않게
          this.hudKey = '';
          break;
        case 'overloadSet': {
          const id = e.entityId as string;
          this.overloaded.set(id, e.wave as number);
          const p = this.towerCell(id);
          if (p) this.fx.push({ kind: 'place', a: p, t: now, dur: 600, color: '#ff8c1a' });
          const st = this.view?.structures.find((s) => s.entityId === id);
          this.toast(`과부하: ${st ? cardInfo(st.cardId).name : '탑'} — 다음 전투 첫 ${OVERLOAD.durationSeconds}초 피해 ×${OVERLOAD.damageMultiplier}`);
          break;
        }
        case 'coreModified': {
          const core = this.view?.board.core;
          if (core) this.fx.push({ kind: 'place', a: [core[0], core[1]], t: now, dur: 600, color: '#7fe08a' });
          this.toast(`기지 최대 체력 ${e.coreMaxHp as number} (이번 전투 ${e.count as number}/3회)`);
          break;
        }
        case 'supplyGained':
          this.toast(`보급 +${e.amount as number} → ${e.supply as number}`);
          break;
        case 'enemySplit': {
          this.waveCount.total += (e.count as number) ?? 0;
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.fx.push({ kind: 'split', a: p, t: now, dur: 380, color: '#7fe6d8' });
          break;
        }
        case 'poisonApplied': {
          const p = this.enemyPos.get(e.spawnId as number);
          if (p) this.fx.push({ kind: 'poison', a: p, t: now, dur: 300, color: '#7ddc4a' });
          break;
        }
        case 'enemyLeaked':
          this.waveCount.done++;
          { const lp = this.enemyPos.get(e.spawnId as number); if (lp) this.renderer.attack.leakDust(lp, now); } // VIS-08: 빨간 네모 대신 그 자리 작은 먼지
          break;
        case 'coreDamaged': // VIS-08: 틱당 1번 — 기지 맥동 2회 + HP 숫자 튐(세기 ∝ amount)
          this.renderer.attack.coreHit((e.amount as number) ?? 1, now);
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
          { // killed·leaked는 이번 웨이브 값(코어 per-combat). 판 전체는 summary
            const sm = this.game?.summary?.();
            const all = sm ? ` · 전체 처치 ${sm.totalKills}, 누출 ${sm.totalLeaks}` : '';
            void this.endGame('패배', `웨이브 ${e.wave as number}에서 기지가 무너졌습니다. (이번 웨이브 처치 ${e.killed as number}, 누출 ${e.leaked as number}${all})`);
          }
          break;
        case 'encounterWon':
          void this.platform.store.clear(SAVE_KEY);
          void this.flushLog();
          void this.endGame('승리', `모든 웨이브를 막아냈습니다. 기지 체력 ${Math.ceil(e.coreHp as number)}`);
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
    const skip = tv.canSkip ? h('button', { cls: 'small tutskip', textContent: '건너뛰기', title: '안내 건너뛰기', ariaLabel: '안내 건너뛰기', onclick: () => { this.tut({ kind: 'skip' }); this.refresh(); } }) : null;
    for (const p of tv.popups) {
      const text = p.text.replace(/\b[A-Z][A-Z_]{3,}\b/g, (code) => reasonText(code));
      const box = h('div', { cls: 'tutpop' }, h('span', { cls: 'tuttext', textContent: text }));
      if (p.dismissible) box.append(h('button', { cls: 'small tutok', textContent: '확인', onclick: () => this.tut({ kind: 'dismiss', popupId: p.id }) }));
      this.tutBox.append(box);
    }
    // 건너뛰기는 따로 큰 칩으로 두지 않고 첫 안내 줄 끝에(안내가 없으면 혼자 작게)
    if (skip) (this.tutBox.firstElementChild ?? this.tutBox).append(skip);
  }


  /** 결과 화면(기획서 13장): 성공/실패, 도달 웨이브, 누출, 카드·타워별 유효 피해, 감속 기여, 덱, seed. */
  /** 전투 기록 표(도달 웨이브·기지·처치·누출·카드별 유효 피해). 요약을 못 만들면 null */
  private resultDetail(): HTMLElement | null {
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
          h('span', { textContent: `기지 ${Math.max(0, Math.ceil(sum.coreHp))}/${sum.coreMaxHp}` }),
          h('span', { textContent: `처치 ${sum.totalKills}` }),
          h('span', { textContent: `누출 ${sum.totalLeaks}${sum.leaksPerWave.length > 1 ? ` (웨이브별 ${sum.leaksPerWave.join('·')})` : ''}` })),
        h('table', {}, h('thead', {}, h('tr', {}, ...['카드', '기', '유효 피해', '비중', '감속 기여'].map((x) => h('th', { textContent: x })))), h('tbody', {}, ...rows)),
        h('div', { cls: 'hint', textContent: [
          best ? `최고 타워: ${cardInfo(best.cardId).name} ${Math.round(best.damage)}` : '',
          sum.slowAssistTotal ? `감속된 적에게 준 피해 ${Math.round(sum.slowAssistTotal)}` : '',
          `덱 ${sum.deck.cards.reduce((a, c) => a + c.count, 0)}장 · seed ${sum.seed}`,
        ].filter(Boolean).join(' · ') }));
    }
    return detail;
  }

  private showEnd(title: string, msg: string): void {
    document.querySelectorAll('.toast').forEach((t) => t.remove()); // 마지막 웨이브 토스트가 결과 제목을 가리지 않게
    const detail = this.resultDetail();
    const sid = this.stageId;
    const leave = () => { this.game = null; this.view = null; };
    const buttons = sid
      ? [
        h('button', { cls: 'primary', textContent: '지도', onclick: () => { leave(); void this.showRegion(sid); } }),
        h('button', { textContent: '다시 하기', onclick: () => void this.startStage(sid) }),
        h('button', { textContent: '덱 편집', onclick: () => { leave(); void this.showDeckEdit(); } }),
        h('button', { textContent: '로그 내보내기', onclick: () => this.exportLog() }),
      ]
      : [
        h('button', { cls: 'primary', textContent: '재도전(같은 덱·새 seed)', onclick: () => this.newGame(false) }),
        h('button', { textContent: '로그 내보내기', onclick: () => this.exportLog() }),
        h('button', { textContent: '타이틀', onclick: () => { leave(); void this.showTitle(); } }),
      ];
    this.showOverlay(h('div', { cls: 'dialog wide' }, h('h2', { textContent: sid ? `${sid} ${title}` : title }), h('p', { textContent: msg }),
      ...(detail ? [detail] : []),
      h('div', { cls: 'endrow' }, ...buttons)));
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
    const key = JSON.stringify([v.phase, v.wave, Math.ceil(v.coreHp), v.supply, v.pileCounts, v.hand, v.canUndo, v.nextWave, v.tutorial, this.sel, this.cand, this.rot, this.handTarget, this.ghost?.valid, this.ghost?.reason, this.speed, this.userPaused, this.savedAt, this.notice, v.enemies.length, this.mulSel, this.mulOpen, this.renderer.artMode, this.waveCount, v.upcomingWave?.wave]);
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

    // VIS-02: 상태는 최대 2줄. 1줄 = 단계·웨이브·메뉴, 2줄 = 기지·보급(+덱 더미는 작은 아이콘, 탭하면 자세히)
    const pc = v.pileCounts;
    const pileText = `덱 ${pc.draw}장 · 버림 ${pc.discard}장 · 보류 ${pc.pending}장`;
    const nSpawnsTop = spawnsOf(v).length;
    this.top.replaceChildren(
      h('div', { cls: 'toprow' },
        h('span', { cls: 'phase', textContent: phaseName }),
        h('span', { cls: 'stat', innerHTML: `웨이브 <b>${v.wave}</b>/${v.totalWaves}` }),
        h('span', { cls: 'spacer' }),
        h('span', { cls: 'saved', textContent: this.savedAt ? `저장 ${this.savedAt}` : '' }),
        h('button', { cls: 'small menu', textContent: '≡ 메뉴', title: '메뉴(지도로 나가기·로그)', ariaLabel: '메뉴', onclick: () => this.showMenu() })),
      h('div', { cls: 'toprow' },
        h('span', { cls: 'stat', innerHTML: `기지 <b>${Math.max(0, Math.ceil(v.coreHp))}</b>/${v.coreMaxHp}` }),
        h('span', { cls: 'stat', innerHTML: `보급 <b>${v.supply}</b>` }),
        h('span', { cls: 'spacer' }),
        // 3D 세로(판정 3D-1단계 세로카메라 2번): 다음 웨이브 한 줄을 손패 위 대신 HUD 둘째 줄 오른쪽에(style.css .root.r3d에서만 보임)
        // 준비 단계면 비어도 늘 만든다: 카드를 고른 동안 같은 자리·같은 높이에 상태 줄을 넣는다(⑥ 메모 교체형, 판 이동 0)
        ...(prep ? [h('span', { cls: 'topnext', textContent: v.nextWave.map((n) => `${nSpawnsTop > 1 ? `${(n.spawn ?? 0) + 1}·` : ''}${enemyName(n.enemyId)} ×${n.count}`).join(' · ') },
          ...(v.nextWave.length === 1 ? [h('span', { cls: 'role', textContent: ` · ${enemyRole(v.nextWave[0]!.enemyId).split(' / ')[0]}` })] : []))] : []),
        h('button', { cls: 'piles', title: pileText, ariaLabel: pileText, onclick: () => this.toast(pileText) },
          h('span', { textContent: `🂠${pc.draw}` }), h('span', { textContent: `↻${pc.discard}` }), h('span', { textContent: `⏸${pc.pending}` }))),
    );

    const next = h('div', { cls: prep ? (spawnsOf(v).length > 1 ? 'next sp2' : 'next') : 'next combat' });
    const nSpawns = spawnsOf(v).length;
    if (prep && nSpawns > 1) {
      // 입구 2개: 입구별 한 줄(판 위 경로 색과 같은 점 + 번호)
      for (let i = 0; i < nSpawns; i++) {
        const items = v.nextWave.filter((n) => (n.spawn ?? 0) === i);
        const dot = h('span', { cls: 'spdot', textContent: String(i + 1) });
        dot.style.background = SPAWN_COLORS[i] ?? SPAWN_COLORS[0];
        const row = h('div', { cls: 'sprow' + (items.length ? '' : ' none') }, dot,
          h('span', { textContent: items.length ? items.map((n) => `${enemyName(n.enemyId)} ×${n.count}`).join(' · ') : '이번 웨이브 없음' }));
        row.title = items.map((n) => `${enemyName(n.enemyId)} — ${enemyRole(n.enemyId)}`).join(' / ');
        next.append(row);
      }
    } else if (prep) for (const n of v.nextWave) next.append(h('div', { textContent: `${enemyName(n.enemyId)} ×${n.count} · ${enemyRole(n.enemyId)}` }));
    else {
      // VIS-02: 전투 중 패널 — 기지 HP(크게) · 웨이브 진행(남은 적/전체) · 전장 적 종류 · 다음 웨이브 한 줄. view·이벤트 값만 씀
      const hp = Math.max(0, Math.ceil(v.coreHp));
      const wc = this.waveCount;
      next.append(h('div', { cls: 'corebig' + (hp < v.coreMaxHp * 0.3 ? ' low' : ''), innerHTML: `기지 <b>${hp}</b>/${v.coreMaxHp}` }));
      next.append(h('div', { cls: 'enemies', textContent: wc.total ? `남은 적 ${Math.max(0, wc.total - wc.done)} / ${wc.total} · 전장 ${v.enemies.length}` : `전장의 적 ${v.enemies.length}` }));
      const byType = new Map<string, number>();
      for (const e of v.enemies) byType.set(e.enemyId, (byType.get(e.enemyId) ?? 0) + 1);
      for (const [id, n] of byType) next.append(h('div', { cls: 'etype', textContent: `${enemyName(id)} ×${n} · ${enemyRole(id)}` }));
      // V2-b: 전투 중 다음 웨이브 1줄(view().upcomingWave, 1팀 2aa8c56). 마지막 웨이브에는 없음 → 줄 숨김
      const up = v.upcomingWave;
      if (up?.groups.length) next.append(h('div', { cls: 'nextsum', textContent: `다음: W${up.wave} ${up.groups.map((n) => `${enemyName(n.enemyId)} ×${n.count}`).join(' · ')}` }));
      else if (v.wave >= v.totalWaves) next.append(h('div', { cls: 'nextsum last', textContent: '마지막 웨이브' }));
    }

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
        else if (this.ghost) why = this.ghost.valid ? ['✓ 설치 가능 — ③ 확정', true] : [`⊘ ${blockedText(this.ghost.blockedSpawn) || R(this.ghost.reason) || '설치 불가'}`, false];
        if (this.cand && this.ghost && isDirectional(this.sel.cardId)) {
          const line = (this.ghost as { line?: Cell[] }).line ?? [];
          const onPath = line.filter((q) => v.path.some((p) => p[0] === q[0] && p[1] === q[1])).length;
          selBox.append(h('div', { cls: 'hint', textContent: `방향: ${DIR_NAME[this.rot]} · 경로 ${onPath}칸 — 같은 칸 다시 탭·끌기·회전으로 바꾸기` }));
        }
        const bt = (this.ghost as { buffTargets?: string[] } | null)?.buffTargets;
        if (bt?.length) selBox.append(h('div', { cls: 'hint', textContent: `인접 효과: 탑 ${bt.length}기(청록 테두리)` }));
      } else if (needsHandTarget(this.sel.cardId)) {
        why = this.handTarget ? [`✓ 보낼 카드: ${cardInfo(v.hand.find((c) => c.instanceId === this.handTarget)?.cardId ?? '').name} — 확정`, true] : ['② 보류로 보낼 손패 카드를 탭하세요', true];
      } else if (needsTowerTarget(this.sel.cardId)) {
        const tt = this.towerTarget ? v.structures.find((s) => s.entityId === this.towerTarget) : undefined;
        const done = tt && this.overloaded.get(tt.entityId) === v.wave;
        why = !tt ? ['② 과부하를 걸 내 공격탑을 탭하세요(흰 점선)', true]
          : done ? [`⊘ ${cardInfo(tt.cardId).name}: 이번 웨이브에 이미 과부하`, false]
          : [`✓ 대상: ${cardInfo(tt.cardId).name} — 확정`, true];
        const ov = cardInfo(this.sel.cardId).overload;
        if (ov) selBox.append(h('div', { cls: 'hint', textContent: `다음 전투 첫 ${ov.durationSeconds}초 피해 ×${ov.damageMultiplier} · 탑당 웨이브 1회` }));
      } else why = ['대상: 기지 — 확정', true];
      const hc = v.hand.find((c) => c.instanceId === this.sel!.inst);
      if (hc && !hc.playable) why = [`⊘ ${R(hc.reason) || '사용 불가'}`, false];
      if (why) selBox.append(h('div', { cls: `why ${why[1] ? 'ok' : 'bad'}`, textContent: why[0] }));
      // 3D 세로: HUD 다음 웨이브 줄 자리를 상태 줄로(같은 높이). 예: "화염탑 · 보급 3 ✓ 설치 가능"
      const tn = this.top.querySelector<HTMLElement>('.topnext');
      if (tn) {
        tn.replaceChildren(h('b', { textContent: `${ci.name} · 보급 ${ci.cost}` }), ...(why ? [h('span', { cls: why[1] ? 'ok' : 'bad', textContent: ` ${why[0].replace(/ — ③ 확정$/, '')}` })] : []));
        tn.classList.add('status');
      }
    } else {
      selBox.append(h('div', { cls: 'hint idlehint', textContent: prep ? '① 카드 탭 → ② 칸 탭 → ③ 확정' : '전투 중에는 건설할 수 없습니다.' }));
      if (this.mazeTipOn()) selBox.append(h('div', { cls: 'mazetip' }, h('span', { textContent: '💡 방벽으로 길을 늘리면 탑이 더 오래 쏴요' }), h('button', { cls: 'small', textContent: '✕', title: '닫기', ariaLabel: '안내 닫기', onclick: () => this.markMazeTip() })));
      if (this.notice) selBox.append(h('div', { textContent: this.notice }));
      if (this.mulOffered()) selBox.append(h('button', { cls: 'small mulbtn', textContent: `첫 손패 교체 (최대 ${MUL_LIMIT}장)`, onclick: () => this.startMulligan() }));
    }

    // VIS-02: 단축키 글자는 키보드를 쓸 때만(html.kbd-on) 보인다
    const kb = (k: string) => h('span', { cls: 'kbd', textContent: ` (${k})` });
    const rotBtn = h('button', { disabled: !this.sel || !canRotate(this.sel.cardId), onclick: () => this.rotate() }, this.sel && isDirectional(this.sel.cardId) ? '방향' : '회전', kb('R'));
    const cancelBtn = h('button', { disabled: !this.sel, onclick: () => this.clearSel() }, '취소', kb('Esc'));
    const okBtn = h('button', { cls: 'ok' + hlBtn('confirm'), textContent: this.sel && v.hand.find((c) => c.instanceId === this.sel!.inst)?.playable === false ? '확정 불가' : '확정', disabled: !this.canConfirm(), onclick: () => this.confirmPlay() });
    const undoSmall = h('button', { cls: 'undoInRow' + hlBtn('undo'), title: '되돌리기 (Ctrl+Z)', disabled: !v.canUndo, onclick: () => this.undo() }, '↶ 되돌리기', kb('Ctrl+Z'));
    // VIS-02: 선택 설명 + 조작 버튼을 한 묶음(ctx)으로 — 가로 화면에서 손패 아래 '상황 조작' 자리에 놓는다
    // 상황별 조작 줄: 카드를 골랐을 때만 취소·회전(회전 가능한 카드만)·확정, 아니면 되돌리기 하나(할 게 있을 때만)
    const row: HTMLElement[] = this.sel ? [cancelBtn, ...(canRotate(this.sel.cardId) ? [rotBtn] : []), okBtn] : v.canUndo ? [undoSmall] : [];
    const idle = !this.sel && !this.mulSel;
    // extra: 쉬는 중에도 보여 줄 것(안내 팁·알림·첫 손패 교체)이 있음 → 3D 세로는 이것만 판 아래쪽에 띄운다
    const idleExtra = idle && !!selBox.querySelector(':scope > :not(.idlehint)');
    const ctx = h('div', { cls: 'ctx' + (prep ? '' : ' fight') + (idle ? ' idle' : '') + (idleExtra ? ' extra' : '') + (idle && !row.length && selBox.children.length <= 1 ? ' empty' : '') }, selBox,
      ...(prep && !this.mulSel && row.length ? [h('div', { cls: 'btnrow n' + row.length }, ...row)] : []));
    this.side.replaceChildren(
      h('h3', { cls: 'nextH', textContent: prep ? '다음 적' : '적' }), next,
      h('h3', { cls: 'selH', textContent: '선택' }), ctx,
      h('div', { cls: 'hint kbdonly keys' }, ...['R 회전', 'Esc 취소', 'Ctrl+Z 되돌리기', 'Space 시작/일시정지', 'Enter 확정'].map((t) => h('span', { textContent: t }))), // 항목 단위로만 줄바꿈(단어 중간 X)
    );

    const hand = h('div', { cls: 'hand' + (prep ? '' : ' fight') });
    // VIS-02: 전투 중에도 손패를 흐리게 보여 준다(누를 수 없음) — 다음 준비 계획용, 빈 패널 방지
    if (prep || fighting)
      for (const c of v.hand) {
        const ci = cardInfo(c.cardId);
        const cls = ['card', `k-${cardKind(c.cardId)}`];
        if (!prep) cls.push('peek');
        if (this.sel?.inst === c.instanceId) cls.push('sel-card');
        if (this.handTarget === c.instanceId) cls.push('target-card');
        if (this.mulSel?.includes(c.instanceId)) cls.push('mul-card');
        if (!c.playable) cls.push('unplayable');
        if (isLegend(c.cardId)) cls.push('legend');
        if (hl?.cardInstanceIds.includes(c.instanceId)) cls.push('tut-hl');
        const art = this.renderer.artMode ? cardArtUrl(c.cardId) : undefined;
        if (art) cls.push('art');
        const b = art
          ? h('button', { cls: cls.join(' '), disabled: !prep, onclick: () => this.selectCard(c.instanceId, c.cardId) },
            h('span', { cls: 'cost' }, ...iconImg('supply', '보급'), h('b', { textContent: String(ci.cost) })),
            gemEl(c.cardId),
            h('span', { cls: 'cn', textContent: ci.name }), tagRow(c.cardId))
          : h('button', { cls: cls.join(' '), disabled: !prep, onclick: () => this.selectCard(c.instanceId, c.cardId) },
            h('span', { cls: 'cost' }, ...iconImg('supply', '보급'), h('b', { textContent: String(ci.cost) })),
            gemEl(c.cardId),
            h('span', { cls: 'cn', textContent: ci.name }), h('span', { cls: 'ct', textContent: ci.type }));
        if (art) b.style.backgroundImage = `url("${art}")`;
        // A4: 보급이 모자라 못 쓰는 카드는 흑백 + '보급 −n'
        const short = ci.cost - v.supply;
        if (!c.playable && short > 0) { b.classList.add('poor'); b.append(h('span', { cls: 'cr short', textContent: `보급 −${short}` })); }
        else if (c.reason) b.append(h('span', { cls: 'cr', textContent: R(c.reason) }));
        b.dataset.inst = c.instanceId;
        hand.append(b);
      }


    const actions = h('div', { cls: 'actions' });
    if (prep) {
      // 3D 세로(⑥ 메모 교체형): 카드를 고르면 [전투 시작] 자리가 같은 높이의 [취소 | (회전) | 확정]으로 바뀐다. 확정은 금색, 엄지 쪽(오른쪽).
      // 되돌리기도 이 줄의 작은 단추로(선택 칸이 생겼다 없어지며 판이 움직이지 않게). 다른 화면에서는 CSS로 숨김
      if (v.canUndo && !this.sel) actions.append(h('button', { cls: 'big undomini' + hlBtn('undo'), title: '되돌리기 (Ctrl+Z)', ariaLabel: '되돌리기', onclick: () => this.undo() }, '↶'));
      actions.append(h('button', { cls: 'primary big startbtn' + hlBtn('startCombat'), onclick: () => this.startCombat() }, '전투 시작', kb('Space')));
      if (this.sel && !this.mulSel)
        actions.append(h('div', { cls: 'selswap' },
          h('button', { cls: 'big', onclick: () => this.clearSel() }, '취소'),
          ...(canRotate(this.sel.cardId) ? [h('button', { cls: 'big', onclick: () => this.rotate() }, isDirectional(this.sel.cardId) ? '방향' : '회전')] : []),
          h('button', { cls: 'big ok' + hlBtn('confirm'), disabled: !this.canConfirm(), onclick: () => this.confirmPlay() }, okBtn.textContent ?? '확정')));
    } else if (fighting) {
      actions.append(h('button', { cls: 'big', onclick: () => this.togglePause() }, this.userPaused ? '▶ 계속' : '⏸ 일시정지', kb('Space')));
      actions.append(h('div', { cls: 'speedrow' },
        h('button', { cls: this.speed === 1 ? 'on' : '', textContent: '1x', onclick: () => this.setSpeed(1) }),
        h('button', { cls: this.speed === 2 ? 'on' : '', textContent: '2x', onclick: () => this.setSpeed(2) })));
    }
    this.root.classList.toggle('selecting', prep && !!this.sel && !this.mulSel);
    this.handbar.replaceChildren(hand, actions);
    // VIS-02 V2-a: 안내가 가리키는 카드가 손패 스크롤 밖이면 그 카드로 스크롤(손패 칸 안에서만)
    const tgt = hand.querySelector<HTMLElement>('.card.tut-hl');
    if (tgt) {
      const hb = hand.getBoundingClientRect(), tb = tgt.getBoundingClientRect();
      if (tb.top < hb.top || tb.bottom > hb.bottom) hand.scrollTop += tb.top - hb.top - 8;
      if (tb.left < hb.left || tb.right > hb.right) hand.scrollLeft += tb.left - hb.left - 8;
    }
    requestAnimationFrame(() => this.layout());
  }

  // ───────── M1 화면 (데이터 = 코어 storyService, 프로필 = Platform.loadProfile/saveProfile) ─────────
  private closeM1(): void {
    this.m1?.remove();
    this.m1 = null;
  }

  private mountM1(el: HTMLElement): void {
    this.hideOverlay();
    this.closeM1();
    this.m1 = el;
    document.body.append(el);
  }

  /**
   * 프로필 읽기. 없으면 새 프로필(튜토리얼 덱). 손상이면 조용히 새로 만들지 않고 복구/새로 시작을 묻는다(null 반환).
   * 예외: 목업 시절(0.0.6 이전 개발판) 프로필은 형식이 달라 새 프로필로 바꾸고 알린다.
   */
  private async loadProfile(): Promise<ProfileData | null> {
    const r = await this.platform.loadProfile();
    if (r.status === 'empty') {
      const p = storyService.newProfile();
      await this.saveProfile(p);
      return p;
    }
    if (r.status === 'ok') {
      try {
        const p = storyService.parseProfile(r.text);
        // 옛 형식(v1)은 코어가 v2로 바꾸며 M1 골드를 1번 소급 → 바로 다시 저장(소급은 flags로 1번만)
        const rawVer = (JSON.parse(r.text) as { schemaVersion?: unknown }).schemaVersion;
        if (rawVer !== p.schemaVersion) {
          await this.saveProfile(p);
          const g = p.wallet?.gold ?? 0;
          if (g > 0) this.toast(`지난 클리어 보상으로 골드 ${g.toLocaleString()}을 받았어요`);
        }
        return p;
      } catch (e) {
        if (/"mock"\s*:\s*true/.test(r.text)) {
          const p = storyService.newProfile();
          await this.saveProfile(p);
          this.toast('미리보기용 진행 기록을 새 진행 기록으로 바꿨어요');
          return p;
        }
        const b = await this.platform.store.load(`${PROFILE_KEY}.bak`);
        this.showProfileBroken(e instanceof ProfileError ? `E_PROFILE_${e.code}` : `E_PROFILE ${(e as Error).message}`, b.status === 'ok' ? b.text : null);
        return null;
      }
    }
    this.showProfileBroken(`E_PROFILE_${r.error}`, r.backup);
    return null;
  }

  private async saveProfile(p: ProfileData): Promise<void> {
    try { await this.platform.saveProfile(storyService.serializeProfile(p)); } catch { this.toast('진행 기록을 저장하지 못했습니다.'); }
  }

  private showProfileBroken(code: string, backup: string | null): void {
    let restored: ProfileData | null = null;
    if (backup) { try { restored = storyService.parseProfile(backup); } catch { restored = null; } }
    this.closeM1();
    this.showOverlay(h('div', { cls: 'dialog' },
      h('h2', { textContent: '진행 기록을 읽을 수 없어요' }),
      h('p', { textContent: restored ? '직전 백업은 멀쩡합니다. 백업으로 복구할 수 있어요(마지막 변경 하나가 빠질 수 있음).' : '백업도 읽을 수 없습니다. 처음부터 시작하면 모은 카드·별 기록이 사라집니다.' }),
      ...(restored ? [h('button', { cls: 'primary', textContent: '백업으로 복구', onclick: () => void this.saveProfile(restored!).then(() => { this.toast('백업에서 복구했습니다'); return this.showRegion(); }) })] : []),
      h('button', { textContent: '처음부터 시작', onclick: () => this.confirm('진행 기록을 지우고 처음부터 시작합니다.', '처음부터', () => void this.saveProfile(storyService.newProfile()).then(() => this.showRegion())) }),
      h('button', { textContent: '타이틀', onclick: () => void this.showTitle() }),
      h('div', { cls: 'meta', textContent: code })));
  }

  /** 2-B 지역 지도. focus = 처음 고를 스테이지 id(없으면 다음 할 스테이지). */
  private async showRegion(focus?: string): Promise<void> {
    const p = await this.loadProfile();
    if (!p) return;
    // 팩 연출 중에 꺼졌으면 "열린 팩 결과"를 한 번(§2.5)
    if (p.pack?.pending) { this.showPackOpen(p, true, () => void this.showRegion(focus)); return; }
    const regions = storyService.listRegions(p);
    // 보여 줄 지역: focus 스테이지가 있는 지역 → 고른 탭 → 열린 지역 중 마지막
    const byFocus = focus ? regions.findIndex((r) => r.stages.some((s) => s.id === focus)) : -1;
    const lastOpen = Math.max(0, regions.map((r) => r.stages[0]?.unlocked ?? false).lastIndexOf(true));
    const ri = byFocus >= 0 ? byFocus : this.regionIdx !== null && regions[this.regionIdx] ? this.regionIdx : lastOpen;
    this.regionIdx = ri;
    const region = regions[ri];
    if (!region) { this.toast('지역 데이터가 없습니다'); return; }
    const idx = focus ? region.stages.findIndex((s) => s.id === focus) : -1;
    const el = renderRegionMap(region, p.deckSlots, {
      onStart: (s) => {
        // 출전 덱이 규칙에 안 맞으면 출전하지 않고 이유와 함께 덱 편집으로
        const chk = storyService.checkDeck(p, p.decks[p.activeDeck]?.cards ?? []);
        if (!chk.canStart) { this.toast(`출전 불가: ${chk.issues[0]?.message ?? '덱을 확인하세요'}`); void this.showDeckEdit(); return; }
        // 이어할 판이 있으면 덮어쓰기 전에 묻는다
        void this.platform.loadChecked(SAVE_KEY).then((r) => (r.status === 'ok' ? this.confirm('진행 중인 판이 있어요. 새로 출전하면 그 판은 사라집니다.', '출전', () => void this.startStage(s.id)) : this.startStage(s.id)));
      },
      onDeck: () => void this.showDeckEdit(),
      onCollection: () => void this.showCollection(),
      ...(shopCfg() ? { onShop: () => void this.showShop() } : {}),
      onBack: () => { this.closeM1(); void this.showTitle(); },
      onPick: (s) => { if (s.reward.pick) this.showPick({ stageId: s.id, stageName: s.name, ...s.reward.pick }, (ids) => void this.showDeckEdit(ids), () => void this.showRegion(s.id)); },
      // 스토어·앱인토스 제출 빌드(VITE_DEV_MENU 없음)에서는 목록째 없음
      ...(DEV_MENU ? { devInfo: this.buildMeta() } : {}),
      dev: !DEV_MENU ? [] : [
        { label: '개발: 다음 스테이지 ★3 클리어', run: () => {
          const s = region.stages.find((x) => x.unlocked && !x.cleared);
          if (!s) return this.toast('모두 클리어했어요');
          const fake = { result: 'won', coreHp: 20, coreMaxHp: 20, totalLeaks: 0 } as unknown as ResultSummary;
          const c = storyService.completeStage(p, s.id, fake);
          // 전투 없이 결과만 반영하고 2-E 결과 화면을 띄운다(실제 기록이 바뀐다 — 개발 확인용)
          void this.saveProfile(c.profile).then(() => this.showCompletion(c, s.id, s.name, '개발 버튼으로 클리어(전투 없음)', null, {
            onMap: () => void this.showRegion(c.unlocked[0] ?? s.id), onRetry: () => void this.startStage(s.id), onDeck: () => void this.showDeckEdit(),
            onAddToDeck: (ids) => void this.showDeckEdit(ids), onExportLog: () => this.toast('전투가 없어 로그가 없습니다'),
          }));
        } },
        { label: this.platform.ads.available() ? '개발: 가짜 광고 끄기' : '개발: 가짜 광고 켜기', run: () => { setFakeAds(!this.platform.ads.available()); this.toast(this.platform.ads.available() ? '가짜 광고를 켰어요(상점에 광고 버튼)' : '가짜 광고를 껐어요'); void this.showRegion(); } },
        { label: '개발: 진행 초기화', run: () => this.confirm('진행 기록(카드·별·덱)을 처음 상태로 되돌립니다.', '초기화', () => void this.saveProfile(storyService.newProfile()).then(() => this.showRegion())) },
      ],
    }, idx >= 0 ? idx : undefined, {
      regions: regions.map((r) => ({ id: r.id, name: r.name, locked: !(r.stages[0]?.unlocked ?? false) })),
      current: ri,
      onSwitch: (i) => {
        const r = regions[i];
        if (!r || i === ri) return;
        if (!(r.stages[0]?.unlocked ?? false)) { const prev = regions[i - 1]?.stages.at(-1); this.toast(prev ? `${prev.id} ${prev.name}을(를) 깨면 열려요` : '아직 잠겨 있어요'); return; }
        this.regionIdx = i;
        void this.showRegion();
      },
    });
    this.mountM1(el);
  }

  /** 2-C 덱 편집. 바뀔 때마다 프로필에 바로 저장. */
  private async showDeckEdit(fresh: string[] = [...this.freshCards]): Promise<void> {
    const p = await this.loadProfile();
    if (!p) return;
    this.mountM1(renderDeckEdit(p, storyService, {
      onChange: (np) => void this.saveProfile(np),
      onBack: () => void this.showRegion(),
      notify: (m) => this.toast(m),
    }, fresh));
  }

  /** 2-E1 상점(카드팩·오늘의 낱장·조각). 사기·만들기는 1팀 1-E3~E5가 오면 연결 */
  private shopTab: ShopTab = 'pack';
  /** 이번 실행에서 팩으로 처음 얻은 카드(컬렉션·덱 편집 NEW). 저장하지 않음 */
  private freshCards = new Set<string>();
  private async showShop(tab: ShopTab = this.shopTab, pick?: string): Promise<void> {
    const cfg = shopCfg();
    if (!cfg) { this.toast('상점 데이터가 없어요'); return; }
    const p = await this.loadProfile();
    if (!p) return;
    if (p.pack?.pending) { this.showPackOpen(p, true); return; }
    this.shopTab = tab;
    this.mountM1(renderShop(p, cfg, today(), tab, {
      onBack: () => void this.showRegion(),
      onTab: (t) => void this.showShop(t),
      onBuyPack: () => void this.buyPack(),
      onBuySingle: (slot) => void this.buySingle(slot),
      onCraft: (id) => void this.craft(id),
      onAd: (kind) => void this.watchAd(kind),
    }, {
      odds: storyService.packOdds?.(), isMaxed: (id) => craftMaxed(p, id), ...(pick ? { pick } : {}),
      ...(storyService.dailySingles ? { singles: storyService.dailySingles(p, today()) } : {}),
      // §6.4: 광고를 못 보여 주는 빌드(adsAvailable false)면 광고 버튼 자리째 없음
      ...(this.platform.ads.available() && storyService.adRewardStatus ? { ad: { status: storyService.adRewardStatus(p, today()), fake: this.platform.ads.fake } } : {}),
    }));
  }

  /** 2-E5 보상형 광고: 광고 끝(earned) 뒤에만 grantAdReward → 바로 저장 → 골드는 토스트, 팩은 기존 팩 열기(연출 → ackPack) */
  private adBusy = false;
  private async watchAd(kind: 'gold' | 'pack'): Promise<void> {
    if (this.adBusy || !storyService.grantAdReward) return;
    const before = await this.loadProfile();
    if (!before) return;
    const st = storyService.adRewardStatus?.(before, today());
    if (st && !st[kind].ok) { this.toast('오늘 광고 보상을 다 받았어요. 내일 다시 볼 수 있어요'); void this.showShop('pack'); return; }
    this.adBusy = true;
    this.showOverlay(h('div', { cls: 'dialog adwait' }, h('h2', { textContent: '광고 보는 중' }), h('p', { textContent: '끝까지 보면 보상을 받아요' })));
    let out: 'earned' | 'dismissed' | 'failed';
    try { out = await this.platform.ads.show(kind); } catch { out = 'failed'; }
    this.hideOverlay();
    this.adBusy = false;
    if (out !== 'earned') {
      this.toast(out === 'dismissed' ? '광고를 끝까지 보면 보상을 받아요' : '광고를 불러오지 못했어요. 잠시 뒤 다시 해 주세요');
      void this.showShop('pack');
      return;
    }
    // 광고를 보는 사이 프로필이 바뀌었을 수 있으니 다시 읽고 보상
    const p = (await this.loadProfile()) ?? before;
    let r;
    try { r = storyService.grantAdReward(p, kind, today()); } catch (e) {
      const code = e instanceof ShopError ? e.code : '';
      this.toast(code === 'adLimit' ? '오늘 광고 보상을 다 받았어요. 내일 다시 볼 수 있어요' : `보상을 받지 못했어요: ${(e as Error).message}`);
      void this.showShop('pack');
      return;
    }
    await this.saveProfile(r.profile);
    if (r.kind === 'gold') {
      this.toast(`골드 +${r.gold} (오늘 ${r.used}/${r.limit})`);
      void this.showShop('pack');
    } else this.showPackOpen(r.profile, false);
  }

  /** 2-E 오늘의 낱장 사기(확인 창 없음, 관리자팀 승인): buySingle → 바로 저장 → 1장 뒤집기 */
  private async buySingle(slot: number): Promise<void> {
    const p = await this.loadProfile();
    if (!p || !storyService.buySingle) return;
    let r;
    try { r = storyService.buySingle(p, slot, today()); } catch (e) {
      const code = e instanceof ShopError ? e.code : '';
      this.toast(code === 'noGold' ? '골드가 모자라요' : code === 'alreadyBought' ? '이 칸은 오늘 이미 샀어요. 자정에 바뀌어요' : `살 수 없어요: ${(e as Error).message}`);
      void this.showShop('singles');
      return;
    }
    await this.saveProfile(r.profile);
    if (r.outcome === 'new') this.freshCards.add(r.cardId);
    this.mountM1(renderPackOpen({
      cards: [{ cardId: r.cardId, rarity: r.rarity, outcome: r.outcome, ...(r.amount !== undefined ? { shards: r.amount } : {}) }],
      title: '오늘의 낱장', pityLine: `골드 -${r.price} · 남은 골드 ${(r.profile.wallet?.gold ?? 0).toLocaleString('ko-KR')}`,
    }, {
      onDone: () => void this.showShop('singles'),
      onDeck: () => void this.showDeckEdit(),
    }));
  }

  /** 2-E 조각으로 카드 만들기: craftCard(코어) → 바로 저장 → 결과 1장 뒤집기 */
  private async craft(cardId: string): Promise<void> {
    const p = await this.loadProfile();
    if (!p || !storyService.craftCard) return;
    let r;
    try { r = storyService.craftCard(p, cardId); } catch (e) {
      const code = e instanceof ShopError ? e.code : '';
      const cost = storyService.craftCost?.(cardId) ?? 0;
      this.toast(code === 'noShards' ? `조각이 모자라요 (${p.shards ?? 0}/${cost})`
        : code === 'cardMaxed' ? `${cardInfo(cardId).name}은(는) 강화 3단계에 최대 장수라 더 만들 수 없어요`
          : `만들 수 없어요: ${(e as Error).message}`);
      void this.showShop('shards', cardId);
      return;
    }
    await this.saveProfile(r.profile);
    if (r.outcome === 'new') this.freshCards.add(r.cardId);
    const card = { cardId: r.cardId, rarity: r.rarity, outcome: r.outcome, ...(r.amount !== undefined ? { shards: r.amount } : {}) };
    this.mountM1(renderPackOpen({
      cards: [card], title: '카드 만들기', pityLine: `조각 -${r.cost} · 남은 조각 ${r.profile.shards ?? 0}`,
    }, {
      onDone: () => void this.showShop('shards', r.cardId),
      onDeck: () => void this.showDeckEdit(),
    }));
  }

  /** 2-E3 골드 팩 사기: openPack(코어) → 바로 저장 → 연출 */
  private async buyPack(): Promise<void> {
    const p = await this.loadProfile();
    if (!p || !storyService.openPack) return;
    let r;
    try { r = storyService.openPack(p, 'gold', today()); } catch (e) {
      if (e instanceof ShopError && e.code === 'noGold') { this.toast('골드가 모자라요'); void this.showShop('pack'); return; }
      this.toast(`팩을 열 수 없어요: ${(e as Error).message}`);
      return;
    }
    // 명세 §2.5: 결과·골드·천장·난수를 연출 전에 바로 저장(꺼져도 결과 유지)
    await this.saveProfile(r.profile);
    this.showPackOpen(r.profile, false);
  }

  /** 팩 연출. p.pack.pending을 그린다(방금 연 팩 또는 다시 켰을 때 "열린 팩 결과"). 다 보면 ackPack → 저장 */
  private showPackOpen(p: ProfileData, replay: boolean, after?: () => void): void {
    const pend = p.pack?.pending;
    const cfg = shopCfg();
    if (!pend || !cfg) { (after ?? (() => void this.showShop('pack')))(); return; }
    for (const c of pend.cards) if (c.outcome === 'new') this.freshCards.add(c.cardId);
    const ack = async (): Promise<void> => {
      const q = (await this.loadProfile()) ?? p;
      if (q.pack?.pending && storyService.ackPack) await this.saveProfile(storyService.ackPack(q));
    };
    const gold = p.wallet?.gold ?? 0;
    const price = cfg.pack.price;
    this.mountM1(renderPackOpen({
      cards: pend.cards, pityLine: pityText(p, cfg), replay, ...(pend.pityHit ? { pityHit: pend.pityHit } : {}),
      ...(pend.source === 'ad' ? { title: '광고 카드팩' } : {}),
      ...(pend.source === 'gold' && gold >= price ? { againLabel: `한 팩 더 (골드 ${price})` } : {}),
    }, {
      onDone: () => void ack().then(() => (after ? after() : void this.showShop('pack'))),
      onAgain: () => void ack().then(() => this.buyPack()),
      onDeck: () => void ack().then(() => this.showDeckEdit()),
    }));
  }

  /** 2-D 컬렉션 */
  private async showCollection(sel?: string): Promise<void> {
    const p = await this.loadProfile();
    if (!p) return;
    const info = storyService.enhanceInfo ? (id: string) => storyService.enhanceInfo!(p, id) : undefined;
    this.mountM1(renderCollection(storyService.listCollection(p), {
      onBack: () => void this.showRegion(),
      onDeck: () => void this.showDeckEdit(),
      ...(storyService.enhance ? { onEnhance: (id: string) => this.enhanceCard(p, id) } : {}),
    }, [...this.freshCards], {
      level: (id) => p.enhance?.[id]?.level ?? 0,
      ...(info ? { enhanceInfo: info } : {}),
      wallet: { gold: p.wallet?.gold ?? 0, shards: p.shards ?? 0 },
      ...(sel ? { sel } : {}),
    }));
  }

  /** 1-E6 강화: 되돌릴 수 없으니 확인 창 1번(명세 §5.1) → 코어 enhance → 바로 저장 → 컬렉션 다시 */
  private enhanceCard(p: ProfileData, id: string): void {
    const info = storyService.enhanceInfo?.(p, id);
    if (!info?.canEnhance) return;
    const name = cardInfo(id).name;
    const mat = Math.min(info.materialHave, info.materialNeed);
    const uses = [`골드 ${info.gold}`, ...(mat ? [`같은 카드 ${mat}장`] : []), ...(info.shardsNeeded ? [`조각 ${info.shardsNeeded}`] : [])].join(' · ');
    const eff = info.nextEffect === null ? '' : ` (효과 +${Math.round(info.nextEffect * 100)}%)`;
    this.confirm(`${name}을(를) ${info.level + 1}단계로 강화해요${eff}. ${uses}을(를) 써요. 강화는 되돌릴 수 없어요.`, '강화', () => {
      try {
        const r = storyService.enhance!(p, id);
        void this.saveProfile(r.profile).then(() => { this.hideOverlay(); this.toast(`${name} 강화 ${r.level}단계!`); void this.showCollection(id); });
      } catch (e) {
        this.hideOverlay();
        this.toast(`강화할 수 없어요: ${(e as Error).message}`);
        void this.showCollection(id);
      }
    });
  }

  /** 지역 스테이지 전투 시작(사용 중인 덱). 1-1은 튜토리얼 미완료면 안내가 켜진다(코어가 판단). */
  private async startStage(stageId: string): Promise<void> {
    const p = await this.loadProfile();
    if (!p) return;
    const seed = (Date.now() & 0x7fffffff) >>> 0;
    let game;
    try { game = storyService.newStageGame(seed, p, stageId); } catch (e) {
      this.toast(`출전할 수 없어요: ${(e as Error).message}`);
      return;
    }
    this.closeM1();
    this.log = this.newLog();
    this.game = instrumentGame(game, this.log, { seed });
    this.captureMode = false;
    this.stageId = stageId;
    this.stageDone = false;
    await this.platform.saveText(STAGE_KEY, JSON.stringify({ stageId })).catch(() => undefined); // 저장소는 JSON만 받는다
    this.mulOpen = true;
    void this.save();
    this.afterLoad(false);
  }

  /** 판이 끝났을 때: 스테이지 판이면 프로필에 결과(별·보상·열림)를 한 번 반영한 뒤 결과 화면. */
  private async endGame(title: string, msg: string): Promise<void> {
    const sid = this.stageId;
    if (!sid || this.stageDone) { this.showEnd(title, msg); return; }
    this.stageDone = true;
    void this.platform.store.clear(STAGE_KEY);
    let done: StageCompletion | undefined;
    try {
      const sum = this.game!.summary();
      const p = await this.loadProfile();
      if (p) {
        done = storyService.completeStage(p, sid, sum, today());
        await this.saveProfile(done.profile);
      }
    } catch (e) {
      this.toast(`결과를 기록하지 못했습니다: ${(e as Error).message}`);
    }
    if (!done) { this.showEnd(title, msg); return; }
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const st = storyService.listRegions(done.profile).flatMap((r) => r.stages).find((x) => x.id === sid);
    const leave = () => { this.game = null; this.view = null; };
    this.showCompletion(done, sid, st?.name ?? '', msg, this.resultDetail(), {
      onMap: () => { leave(); void this.showRegion(done.unlocked[0] ?? sid); },
      onRetry: () => void this.startStage(sid),
      onDeck: () => { leave(); void this.showDeckEdit(); },
      onAddToDeck: (ids) => { leave(); void this.showDeckEdit(ids); },
      onExportLog: () => this.exportLog(),
    });
  }

  /** 결과 화면. 첫 클리어 고르기 보상(2-9)이 있으면 먼저 고르기 화면 → 고른 카드를 보상에 넣어 결과 화면 */
  private showCompletion(c: StageCompletion, sid: string, name: string, line: string, detail: HTMLElement | null, act: Parameters<typeof renderStageResult>[2]): void {
    const result = (cc: StageCompletion) => this.mountM1(renderStageResult(cc, { stageId: sid, stageName: name, line, detail }, act));
    if (!c.pick) { result(c); return; }
    const pick = c.pick;
    this.showPick({ stageId: sid, stageName: name, count: pick.count, cards: pick.cards }, (ids) => {
      const got = pick.cards.filter((x) => ids.includes(x.cardId)).map((x) => ({ cardId: x.cardId, name: x.name, count: 1 }));
      result({ ...c, rewardCards: [...c.rewardCards, ...got] });
    }, () => result(c));
  }

  /** 2-C2 고르기 화면: 고르면 choosePick → 프로필 저장 → after(ids). 나중에 → later(고르기 대기로 남음) */
  private showPick(info: { stageId: string; stageName: string; count: number; cards: { cardId: string; name: string }[] }, after: (ids: string[]) => void, later: () => void): void {
    this.mountM1(renderPickReward(info, {
      onChosen: (ids) => void (async () => {
        const p = await this.loadProfile();
        if (!p) return;
        try {
          const np = storyService.choosePick!(p, info.stageId, ids);
          await this.saveProfile(np);
          after(ids);
        } catch (e) {
          this.toast(`고르지 못했어요: ${(e as Error).message}`);
          later();
        }
      })(),
      onLater: () => { this.toast('지도에서 이 스테이지를 누르면 다시 고를 수 있어요'); later(); },
    }));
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

/** VIS-07(VIS-02에 합침): 카드 틀 색을 정하는 종류. 타워·건설(방벽·덫·지원)·전술 */
/** VIS-02 A4: 카드 프레임 5종(타워 청동·건설 돌·덫 녹슨 철·전술 보라 수정·지원 초록 나무) */
// cardKind·gemEl은 cardFrame.ts(덱·팩·결과 화면과 같은 프레임)

/** VIS-08: 탑 cardId → 연출 형태(기준 2장). M2 탑은 아직 기존 연출 */
/** 3D 시험 렌더 사용 여부(개발 메뉴 토글, 저장소 df.render3d = '1') */
function use3d(): boolean { try { const q = new URLSearchParams(location.search).get('r3d'); if (q) return q === '1'; return localStorage.getItem('df.render3d') === '1'; } catch { return false; } }

const TOWER_LOOK: Record<string, 'arrow' | 'flame' | 'shell' | 'frost'> = { C03: 'arrow', C04: 'flame', C05: 'shell', C06: 'frost' };
let towerDefs: ReturnType<typeof defaultContent> | null = null;
/** 탑 수치(데이터 그대로, 연출 시간용) */
function towerDef(cardId: string): { impactDelay?: number; range?: number } | undefined {
  towerDefs ??= defaultContent();
  return (towerDefs.cards.get(cardId) as { tower?: { impactDelay?: number; range?: number } } | undefined)?.tower;
}
