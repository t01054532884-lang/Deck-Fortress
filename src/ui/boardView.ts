// 3D 1단계: 전장 렌더러 겉모양. 2D(BoardRenderer)와 3D(Board3D, 동적 import)가 둘 다 이것을 구현하고 app은 이것만 본다.
// 규칙·시뮬레이션·저장은 렌더러를 모른다. 렌더러는 core가 낸 GameView와 AttackFx(이벤트 연출)만 읽는다.
import type { Cell, GameView, PlacementPreview } from '../core/api';
import type { AttackFx } from './attackFx';
import type { Fx } from './boardRenderer';

/** 판 위 상태 표시(맥동 고리·과부하·대상 고르기) */
export interface BoardMarks {
  pulse: Map<string, 'on' | 'cool'>;
  pulseRings: { cell: Cell; r: number; state: 'on' | 'cool' | 'prep'; left?: number }[];
  overload: Set<string>;
  targetable: Set<string>;
  target: string | null;
}

export const newMarks = (): BoardMarks => ({ pulse: new Map(), pulseRings: [], overload: new Set(), targetable: new Set(), target: null });

/**
 * 탭 → 칸 규칙(3D-0 판정 2장).
 * - place: 손패에서 카드를 고른 상태. 물체는 무시하고 바닥 칸(놓을 곳은 늘 빈 바닥)
 * - view: 카드를 안 고른 상태. 보이는 물체(탑 꼭대기 등)를 먼저
 * 2D는 위에서 보므로 두 모드가 같다.
 */
export type PickMode = 'place' | 'view';

/** 측정 기록용 렌더 정보(QA-036 결과·캡처에 같이 남긴다) */
export interface RenderInfo { renderer: '2d' | '3d'; pixelRatio: number; quality?: string; shadows?: boolean; antialias?: boolean; drawCalls?: number; triangles?: number }

export interface BoardView {
  /** 'canvas2d' | 'webgl' — 측정·캡처 기록용 */
  readonly kind: '2d' | '3d';
  readonly canvas: HTMLCanvasElement;
  /** 판 칸 크기(CSS px, 끌기 거리 기준 등) */
  cell: number;
  /** 그림 모드(끄면 도형 모드) */
  artMode: boolean;
  readonly attack: AttackFx;
  readonly marks: BoardMarks;
  readonly shieldHit: Map<number, number>;
  readonly spawnWarn: Map<number, number>;
  readonly riftWarn: Map<string, { cell: Cell; until: number }>;
  resize(w: number, h: number, cols: number, rows: number): void;
  cellAt(clientX: number, clientY: number, cols: number, rows: number, mode?: PickMode): Cell | null;
  draw(v: GameView, ghost: PlacementPreview | null, fx: Fx[], now: number, coreSelected: boolean, hlCells?: readonly Cell[], focus?: Cell | null, ghostCard?: string | null): void;
  /**
   * 장면을 나가거나 렌더러를 바꿀 때 부른다. GPU 자원(버퍼·텍스처·셰이더)과 이벤트를 모두 놓는다.
   * 부른 뒤에는 그 렌더러를 다시 쓰지 않는다.
   */
  dispose(): void;
  renderInfo(): RenderInfo;
  /** 3D: 문맥을 잃고 되살리지 못했을 때 부름 → app이 2D로 바꾼다 */
  onFatal?: (reason: string) => void;
}
