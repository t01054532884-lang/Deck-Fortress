// VIS-05 B1 길 미리보기(+n칸)를 그리기와 떼어 낸 순수 계산. 3D(board3dPath)가 쓴다. 2D(boardRenderer)와 같은 규칙:
// - 미리보기 경로(설치 후 예상)가 지금 경로와 다를 때만 띠를 그린다. 입구 2개면 입구마다, 입구 2 띠는 입구 1 길과 만나는 칸까지.
// - +n칸 = 미리보기 길이 − 지금 길이(코어 계산 그대로). 길 끝(기지) 3칸 앞에 표시. 입구 1개에서 0이면 표시 없음.
// - 놓을 수 없고 이유가 BLOCKS_PATH면 고른 칸에 빨강 '길 막힘'.
import type { Cell, PlacementPreview } from '../core/api';

export const PREVIEW_BAND_COLORS = ['#6ec8ff', '#aae6ff'] as const;
export const PILL_COLOR = { longer: '#6ec8ff', shorter: '#ffb36e', same: '#b3a690', blocked: '#ff5a5a' } as const;

export interface PreviewBand { path: Cell[]; color: string; spawn: number }
export interface PreviewPill { cell: Cell; text: string; color: string; /** 같은 자리 여러 개일 때 위로 쌓는 순서 */ stack: number }

const same = (a: Cell[], b: Cell[]): boolean => a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);

/** p를 base와 처음 만나는 칸까지 자른다(입구 2 경로가 입구 1 길에 합류) */
function clip(p: Cell[], base: Cell[] | undefined): Cell[] {
  if (!base) return p;
  const on = new Set(base.map((q) => `${q[0]},${q[1]}`));
  const k = p.findIndex((q) => on.has(`${q[0]},${q[1]}`));
  return k < 0 ? p : p.slice(0, k + 1);
}

export function pathPreview(paths: Cell[][], ghost: PlacementPreview | null): { bands: PreviewBand[]; pills: PreviewPill[] } {
  const bands: PreviewBand[] = [], pills: PreviewPill[] = [];
  if (!ghost) return { bands, pills };
  const multi = paths.length > 1;
  if (ghost.valid) {
    const prev = ghost.paths ?? [ghost.path];
    paths.forEach((cur, i) => {
      const pv = prev[i];
      if (pv && !same(pv, cur)) bands.push({ path: i ? clip(pv, prev[0] ?? paths[0]) : pv, color: PREVIEW_BAND_COLORS[i] ?? PREVIEW_BAND_COLORS[0], spawn: i });
    });
    const ds = paths.map((cur, i) => (prev[i] ? prev[i]!.length - cur.length : 0));
    if (ds.some((d) => d !== 0)) ds.forEach((d, i) => {
      if (!multi && d === 0) return;
      const pv = prev[i] ?? paths[i]!;
      const at = pv[Math.max(0, pv.length - 3)] ?? pv[pv.length - 1]!;
      pills.push({ cell: [at[0], at[1]], text: (multi ? `입구${i + 1} ` : '') + (d > 0 ? `+${d}칸` : d < 0 ? `−${-d}칸` : '+0'), color: d > 0 ? PILL_COLOR.longer : d < 0 ? PILL_COLOR.shorter : PILL_COLOR.same, stack: i });
    });
  } else if (ghost.reason === 'BLOCKS_PATH' && ghost.cells[0]) {
    const f = ghost.cells[0], b = ghost.blockedSpawn;
    pills.push({ cell: [f[0], f[1]], text: b?.length ? `길 막힘 · 입구 ${b.map((i) => i + 1).join('·')}` : '길 막힘 · 기지까지 길이 없어요', color: PILL_COLOR.blocked, stack: 0 });
  }
  return { bands, pills };
}
