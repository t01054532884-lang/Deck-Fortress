// 그림 모드용 스프라이트(묶음 A). 가공: scripts/art-process.mjs → public/art/.
// 크기 비율은 GPT 이미지 요청서 2장(1칸 = 1.0): 방벽 0.7 · 기지 1.3 · 타워 1.1~1.5 · 적 0.5~0.85.
import manifest from '../../public/art/manifest.json';

export interface Sprite { img: HTMLImageElement; pivotX: number; pivotY: number; objW: number; objH: number; size: number }

type Item = { file: string; kind: string; pivotX?: number; pivotY?: number; objW?: number; objH?: number };

/** 그림 이름 → 크기 기준. h = 물체 높이(칸), w = 물체 너비(칸). */
export const ART_SIZE: Record<string, { h?: number; w?: number }> = {
  tower_arrow: { h: 1.3 }, tower_fire: { h: 1.25 }, tower_mortar: { h: 1.1 }, tower_frost: { h: 1.45 },
  wall_block_a: { w: 0.98 }, wall_block_b: { w: 0.98 }, // 블록 그림이 정사각에 가까워 칸 너비에 맞춤(윗면 포함 시 높이 ≈ 1칸, 앞면 ≈ 0.7)
  core_beacon: { h: 1.3 }, spawn_gate: { w: 1.05 },
  enemy_shadow: { h: 0.55 }, enemy_runner: { h: 0.5 }, enemy_armored: { h: 0.85 },
};
export const CARD_ART: Record<string, string> = { C03: 'tower_arrow', C04: 'tower_fire', C05: 'tower_mortar', C06: 'tower_frost' };
export const ENEMY_ART: Record<string, string> = { E01: 'enemy_shadow', E02: 'enemy_runner', E03: 'enemy_armored' };

const M = manifest as { cards?: Record<string, string>; icons?: Record<string, string> };
/** 카드 일러스트 경로(묶음 B). 없으면 undefined → 글자 카드. */
export const cardArtUrl = (cardId: string): string | undefined => M.cards?.[cardId];
export const iconUrl = (name: string): string | undefined => M.icons?.[name];

export class ArtSet {
  private sprites = new Map<string, Sprite>();
  tiles: HTMLImageElement[] = [];
  private pending = 0;
  ready = false;

  constructor() {
    const items = (manifest as { sprite: number; items: Record<string, Item> }).items;
    for (const [name, it] of Object.entries(items)) {
      const img = new Image();
      this.pending++;
      img.onload = img.onerror = () => { if (--this.pending === 0) this.ready = true; };
      img.src = it.file; // base './' 상대 경로 → 웹·Electron(file://)·Capacitor 모두 동작
      if (it.kind === 'tiles') this.tiles.push(img);
      else this.sprites.set(name, { img, pivotX: it.pivotX!, pivotY: it.pivotY!, objW: it.objW!, objH: it.objH!, size: (manifest as { sprite: number }).sprite });
    }
  }

  get(name: string): Sprite | undefined { const s = this.sprites.get(name); return s && s.img.complete && s.img.naturalWidth ? s : undefined; }

  /** 피벗(물체 아래끝 가로 중앙)을 (px, py)에 맞춰 그린다. cell = 칸 픽셀. flip = 좌우 반전. */
  draw(c: CanvasRenderingContext2D, name: string, px: number, py: number, cell: number, flip = false, alpha = 1): { top: number } | null {
    const sp = this.get(name);
    if (!sp) return null;
    const sz = ART_SIZE[name] ?? { h: 1 };
    const k = sz.h ? (sz.h * cell) / sp.objH : ((sz.w ?? 1) * cell) / sp.objW; // 스프라이트 px → 화면 px
    const w = sp.size * k, hgt = sp.size * k;
    const x = px - sp.pivotX * k, y = py - sp.pivotY * k;
    c.save();
    if (alpha !== 1) c.globalAlpha = alpha;
    if (flip) { c.translate(px, 0); c.scale(-1, 1); c.translate(-px, 0); }
    c.drawImage(sp.img, x, y, w, hgt);
    c.restore();
    return { top: py - sp.objH * k };
  }
}
