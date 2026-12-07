// 밸런스 시험용 콘텐츠 덮어쓰기. docs/gdd/data 파일은 그대로 두고 메모리에서만 수치를 바꾼 뒤 loadContent로 다시 검증한다.
// 예) { "cards": { "C05": { "damage": 12 } }, "enemies": { "E03": { "hp": 150 } },
//       "waves": { "4": { "groups": [["E03",4,1.4],["E01",12,0.7]] } },
//       "waveCountMultiplier": { "k": 1.5, "fromWave": 4 }, "balance": { "economy": { "carryMax": 2 } } }
import type { RawContent } from './types';

export interface ContentOverride {
  label?: string;
  cards?: Record<string, Record<string, unknown>>;
  enemies?: Record<string, Record<string, unknown>>;
  /** 키 = 웨이브 번호. groups를 바꾸면 count는 자동으로 다시 계산. */
  waves?: Record<string, Record<string, unknown>>;
  balance?: Record<string, unknown>;
  /** M-1: fromWave 이후 각 그룹 마릿수 × k (내림, 최소 1). 그룹 안 간격은 그대로. */
  waveCountMultiplier?: { k: number; fromWave: number; toWave?: number };
  /** 지역 스테이지 웨이브 교체(키 = 스테이지 id, 값 = stages.json과 같은 waves 배열) */
  stageWaves?: Record<string, unknown[]>;
  /** economy.json 덮어쓰기(예: { "enhance": { "effectPerLevel": [0.03,0.06,0.09] } }) */
  economy?: Record<string, unknown>;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function deepMerge(target: Obj, patch: Obj): void {
  for (const [k, v] of Object.entries(patch)) {
    if (isObj(v) && isObj(target[k])) deepMerge(target[k] as Obj, v);
    else target[k] = clone(v);
  }
}

export function applyContentOverride(raw: RawContent, o: ContentOverride): RawContent {
  const out = clone(raw);
  const byId = (list: unknown, kind: string, patch: Record<string, Obj> | undefined) => {
    if (!patch) return;
    const arr = list as Obj[];
    for (const [id, p] of Object.entries(patch)) {
      const item = arr.find((x) => x.id === id);
      if (!item) throw new Error(`override: 없는 ${kind} ${id}`);
      deepMerge(item, p);
    }
  };
  byId(out.cards, '카드', o.cards as Record<string, Obj> | undefined);
  byId(out.enemies, '적', o.enemies as Record<string, Obj> | undefined);

  const waves = out.waves as Obj[];
  for (const [n, p] of Object.entries(o.waves ?? {})) {
    const w = waves.find((x) => x.wave === Number(n));
    if (!w) throw new Error(`override: 없는 웨이브 ${n}`);
    deepMerge(w, p as Obj);
    if ((p as Obj).groups && !('count' in (p as Obj))) delete w.count;
  }
  const m = o.waveCountMultiplier;
  if (m) {
    if (!(m.k > 0)) throw new Error('override: waveCountMultiplier.k > 0 이어야 함');
    for (const w of waves) {
      const n = Number(w.wave);
      if (n < m.fromWave || (m.toWave !== undefined && n > m.toWave)) continue;
      w.groups = (w.groups as [string, number, number][]).map(([id, c, gap]) => [id, Math.max(1, Math.floor(c * m.k)), gap]);
      delete w.count;
    }
  }
  if (o.balance) deepMerge(out.balance as Obj, o.balance);
  if (o.economy) {
    if (!isObj(out.economy)) throw new Error('override: economy.json 없음');
    deepMerge(out.economy, o.economy);
  }
  for (const [id, w] of Object.entries(o.stageWaves ?? {})) {
    const st = ((out.stages as { regions?: { stages: Obj[] }[] } | undefined)?.regions ?? []).flatMap((r) => r.stages).find((s) => s.id === id);
    if (!st) throw new Error(`override: 없는 스테이지 ${id}`);
    st.waves = clone(w);
  }
  return out;
}
