// 밸런스 점검용 규칙 기반 자동 플레이 봇(헤드리스). Game 인터페이스(view/preview/execute)만 쓴다.
// - maze(미로형): 방벽으로 경로를 최대한 길게 만든 뒤, 경로를 가장 많이 덮는 칸에 타워.
// - focus(집중형): 경로 중간의 한 지점(킬존)에 타워를 몰아 짓고, 방벽은 킬존 안 경로 칸 수를 늘릴 때만.
// 결정적: 같은 seed·덱·봇이면 같은 결과.
// 입구 2개 맵(M2): 경로를 입구마다 보고, 미로 이득은 두 길 합, 탑은 아직 덜 덮인 길에 가중치(나눠 짓기).
// 입구 1개 맵에서는 M1과 똑같이 동작한다(지역 1 결과 불변).
import type { Cell, Game, Rotation } from '../core/api';
import type { CardDef, Content } from '../content/types';

export type BotKind = 'maze' | 'focus';
export const BOT_KINDS: readonly BotKind[] = ['maze', 'focus'];

type BotGame = Pick<Game, 'view' | 'preview' | 'execute'>;

const KILLZONE_RADIUS = 2.5;

let botSeq = 0;
const cmdId = () => `bot-${++botSeq}`;
const dist = (a: Cell, b: Cell) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function coverage(cell: Cell, range: number, path: readonly Cell[]): number {
  let n = 0;
  for (const p of path) if (dist(cell, p) <= range + 1e-9) n++;
  return n;
}
/**
 * M-3: 화염탑 배치 점수 = 사거리 안 경로 칸 중, 타워에서 본 방향이 부채꼴(coneDegrees) 하나에 함께 들어가는 칸 수의 최댓값.
 */
export function coneCoverage(cell: Cell, range: number, coneDegrees: number, path: readonly Cell[]): number {
  const angles: number[] = [];
  let overlap = 0;
  for (const p of path) {
    const d = dist(cell, p);
    if (d > range + 1e-9) continue;
    if (d < 1e-3) { overlap++; continue; }
    angles.push(Math.atan2(p[1] - cell[1], p[0] - cell[0]));
  }
  const half = (coneDegrees / 2) * (Math.PI / 180);
  let best = 0;
  for (const a of angles) {
    let n = 0;
    for (const b of angles) {
      let diff = Math.abs(a - b);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff <= half + 1e-9) n++;
    }
    best = Math.max(best, n);
  }
  return best + overlap;
}

export interface BotOptions {
  /** M-3 화염탑 부채꼴 배치 규칙(기본 true). false면 001과 같은 단순 덮는 칸 수. */
  fireCone?: boolean;
  /** 이 웨이브까지는 공격 타워를 먼저 짓고, 남는 보급으로만 방벽(기본 0 = 항상 방벽 먼저). */
  towersFirstUntilWave?: number;
}

const inZone = (path: readonly Cell[], center: Cell) => path.filter((p) => dist(p, center) <= KILLZONE_RADIUS + 1e-9).length;

interface Option { instanceId: string; cell: Cell; rotation: Rotation; score: number }

/** 준비 단계 한 번을 자동으로 진행(카드를 다 쓰거나 더 둘 곳이 없을 때까지). startCombat은 호출자가. */
export function botPrep(game: BotGame, content: Content, kind: BotKind, opts: BotOptions = {}): void {
  const fireCone = opts.fireCone ?? true;
  const v0 = game.view();
  const towersFirst = v0.wave <= (opts.towersFirstUntilWave ?? 0);
  const zoneCenter = v0.path[Math.floor(v0.path.length / 2)] ?? v0.board.core;

  for (let guard = 0; guard < 30; guard++) {
    const v = game.view();
    if (v.phase !== 'prep') return;
    const defOf = (cardId: string) => content.cards.get(cardId)!;

    // 전술: 수리(회복량을 다 쓸 수 있을 때), 재정비(지금 쓸 수 없는 카드를 보류로)
    const repair = v.hand.find((h) => h.playable && defOf(h.cardId).tactic?.kind === 'repair');
    const heal = repair ? (defOf(repair.cardId).tactic as { heal: number }).heal : 0;
    if (repair && v.coreMaxHp - v.coreHp >= heal) {
      if (game.execute({ kind: 'playCard', commandId: cmdId(), cardInstanceId: repair.instanceId }).ok) continue;
    }
    // M2 전술: 비상 보급·방어 개조는 쓸 수 있으면 바로, 과부하는 덮는 칸이 가장 많은 공격탑에
    const quick = v.hand.find((h) => h.playable && (defOf(h.cardId).tactic?.kind === 'supply' || defOf(h.cardId).tactic?.kind === 'coreModify'));
    if (quick && game.execute({ kind: 'playCard', commandId: cmdId(), cardInstanceId: quick.instanceId }).ok) continue;
    const over = v.hand.find((h) => h.playable && defOf(h.cardId).tactic?.kind === 'overload');
    if (over) {
      const allPaths = v.paths ?? [v.path];
      const towers = v.structures.filter((s) => defOf(s.cardId).kind === 'tower')
        .map((s) => ({ id: s.entityId, n: allPaths.reduce((a, p) => a + coverage(s.cells[0]!, defOf(s.cardId).tower!.range, p), 0) }))
        .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id));
      let used = false;
      for (const t of towers) if (game.execute({ kind: 'playCard', commandId: cmdId(), cardInstanceId: over.instanceId, targetEntityId: t.id }).ok) { used = true; break; }
      if (used) continue;
    }
    const redraw = v.hand.find((h) => h.playable && defOf(h.cardId).tactic?.kind === 'redraw');
    if (redraw && (redraw.drawCount ?? 0) >= 1) {
      const dead = v.hand.find((h) => h.instanceId !== redraw.instanceId && !h.playable);
      if (dead && game.execute({ kind: 'playCard', commandId: cmdId(), cardInstanceId: redraw.instanceId, targetCardInstanceId: dead.instanceId }).ok) continue;
    }

    // 건물: 모든 후보 칸·회전을 미리보기로 평가해 최고점 하나 설치
    const pathLen = v.path.length;
    const multi = (v.paths?.length ?? 1) > 1;
    const vPaths = v.paths ?? [v.path];
    const pathsLen = vPaths.reduce((a, p) => a + p.length, 0);
    // 길마다 이미 그 길을 덮는 공격탑 수(나눠 짓기 가중치)
    const covered = vPaths.map((path) => v.structures.filter((s) => { const d = defOf(s.cardId); return d.kind === 'tower' && coverage(s.cells[0]!, d.tower!.range, path) > 0; }).length);
    const zoneNow = inZone(v.path, zoneCenter);
    let best: Option | null = null;
    const seen = new Set<string>();
    for (const h of v.hand) {
      if (!h.playable || seen.has(h.cardId)) continue;
      const def: CardDef = defOf(h.cardId);
      if (def.kind !== 'tower' && def.kind !== 'construction' && def.kind !== 'support' && def.kind !== 'trap') continue;
      seen.add(h.cardId);
      const rotations: Rotation[] = def.rotatable || def.directional ? [0, 90, 180, 270] : [0];
      for (const rotation of rotations) {
        for (let y = 0; y < v.board.height; y++) {
          for (let x = 0; x < v.board.width; x++) {
            const cell: Cell = [x, y];
            if (kind === 'focus' && def.kind === 'tower' && dist(cell, zoneCenter) > KILLZONE_RADIUS + 1.5) continue;
            const p = game.preview(h.instanceId, cell, rotation);
            if (!p.valid) continue;
            let score: number;
            const pPaths = multi ? p.paths ?? [p.path] : [p.path];
            const onPath = (c: Cell) => pPaths.some((pp) => pp.some((q) => q[0] === c[0] && q[1] === c[1]));
            if (def.kind === 'support') {
              // 지원: 효과를 받는 공격탑 수(공명로는 종류가 섞일수록 커짐 — buffTargets가 반영)
              const n = p.buffTargets?.length ?? 0;
              if (n === 0) continue;
              score = n * 15 + def.cost;
            } else if (def.kind === 'trap') {
              // 덫: 경로 위에만. 기지에 가까울수록(적이 반드시 지나감) 조금 더
              if (!onPath(cell)) continue;
              score = 25 + p.path.findIndex((q) => q[0] === cell[0] && q[1] === cell[1]) * 0.1;
            } else if (def.kind === 'construction') {
              const gain = kind === 'maze' ? (multi ? pPaths.reduce((a, pp) => a + pp.length, 0) - pathsLen : p.path.length - pathLen) : inZone(p.path, zoneCenter) - zoneNow;
              if (gain <= 0) continue;
              score = (towersFirst ? -1000 : 1000) + gain * 10 - def.cost; // 경로 이득이 있을 때만. 기본은 타워보다 먼저, towersFirst면 타워 뒤
            } else {
              const tw = def.tower!;
              const coverOf = (path: readonly Cell[]) => tw.line ? (p.line ?? []).filter((c) => path.some((q) => q[0] === c[0] && q[1] === c[1])).length
                : fireCone && tw.coneDegrees !== undefined ? coneCoverage(cell, tw.range, tw.coneDegrees, path) : coverage(cell, tw.range, path);
              // 입구 2개: 길마다 덮는 칸 × 1/(1 + 0.5 × 그 길을 이미 덮는 탑 수)
              const cover = multi ? pPaths.reduce((a, pp, i) => a + coverOf(pp) / (1 + 0.5 * (covered[i] ?? 0)), 0) : coverOf(p.path);
              if (cover === 0) continue; // 경로를 하나도 못 덮는 칸에는 짓지 않음
              score = cover * 10 + def.cost + (p.buffTargets?.length ?? 0) * 3; // 인접 효과를 주고받는 자리 가산(P0 카드만이면 0)
              if (kind === 'focus') score += Math.max(0, 30 - dist(cell, zoneCenter) * 10);
              if (score <= 0) continue;
            }
            if (!best || score > best.score) best = { instanceId: h.instanceId, cell, rotation, score };
          }
        }
      }
    }
    if (!best) return;
    const r = game.execute({ kind: 'playCard', commandId: cmdId(), cardInstanceId: best.instanceId, cell: best.cell, rotation: best.rotation });
    if (!r.ok) return;
  }
}
