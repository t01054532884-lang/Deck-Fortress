// 로그(telemetry) 저장 상한: 저장 키 크기를 maxBytes 안으로. 오래된 판(runId)부터 통째로 지우고,
// 가장 최근 판 하나만으로도 넘치면 그 판의 오래된 줄부터 지운다. 순서는 그대로 둔다.
// 크기는 실제 저장되는 형태로 잰다: 앱이 줄 묶음을 JSON 문자열로 감싸고, SaveStore가 그것을 다시
// 봉투(df-save)의 data 문자열로 감싸므로 이스케이프가 두 번 붙는다 + 봉투 머리(약 80바이트).

/** 관리자팀 결정(2026-12-07): 저장 키 최대 200KB */
export const LOG_STORE_MAX_BYTES = 200 * 1024;

const enc = new TextEncoder();
const ENVELOPE_BYTES = 128;
/** 저장소 키에 실제로 들어가는 바이트(근사: 봉투 머리 128바이트로 넉넉히) */
export const storedBytes = (lines: readonly string[]): number => enc.encode(JSON.stringify(JSON.stringify(lines.join('\n')))).length + ENVELOPE_BYTES;
const bytesOf = storedBytes;

function runIdOf(line: string): string {
  try {
    const o = JSON.parse(line) as { runId?: unknown };
    return typeof o.runId === 'string' ? o.runId : '';
  } catch { return ''; }
}

export function trimLogLines(lines: readonly string[], maxBytes = LOG_STORE_MAX_BYTES): string[] {
  if (bytesOf(lines) <= maxBytes) return [...lines];
  // 판 순서: 처음 나온 순서(오래된 판이 앞)
  const order: string[] = [];
  const seen = new Set<string>();
  for (const l of lines) { const r = runIdOf(l); if (!seen.has(r)) { seen.add(r); order.push(r); } }
  let keep = [...lines];
  for (const r of order.slice(0, -1)) {
    keep = keep.filter((l) => runIdOf(l) !== r);
    if (bytesOf(keep) <= maxBytes) return keep;
  }
  // 최근 판 하나도 넘침 → 앞줄부터(이분 탐색으로 남길 시작점)
  let lo = 0, hi = keep.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (bytesOf(keep.slice(mid)) <= maxBytes) hi = mid; else lo = mid + 1; }
  return keep.slice(lo);
}
