// 저장 직렬화(기획서 18장). 준비 스냅샷 / 전투 시작 체크포인트 / 결과 상태.
// 원자적 쓰기·백업 파일 관리는 플랫폼(2팀) 몫이고, 여기서는 손상 검출과 거절만 한다.
import type { SaveData } from './api';
import type { Content } from '../content/types';
import { checkZoneInvariants, type DomainState } from './state';

export const SCHEMA_VERSION = 1;

export type CheckpointType = 'PrepCheckpoint' | 'CombatStartCheckpoint' | 'ResultCheckpoint';

export interface DeckFortressSave extends SaveData {
  schemaVersion: number;
  contentVersion: string;
  checkpointType: CheckpointType;
  state: DomainState;
  undoStack: DomainState[];
  committedCommandIds: string[];
  /** R-15: 승리·패배로 끝난 저장(타이틀 "이어하기" 비활성). */
  finished: boolean;
  /** 첫 플레이 안내 상태(안내를 켠 게임만) */
  tutorial?: unknown;
  /** R-16: PRNG 알고리즘·시드(상태는 state.rng). */
  rng: { algorithm: 'mulberry32'; seed: number };
  checksum: string;
}

export type SaveErrorCode = 'malformed' | 'schema_version' | 'content_version' | 'checksum' | 'invalid_state';

/** 저장 파일 손상·불일치. UI는 조용히 새 게임으로 덮어쓰지 말고 백업 복구를 제안한다(QA-034). */
export class SaveError extends Error {
  constructor(public readonly code: SaveErrorCode, detail: string) {
    super(`저장 불러오기 실패(${code}): ${detail}`);
    this.name = 'SaveError';
  }
}

/** FNV-1a 32비트. 부분 손상 검출용(보안 목적 아님). */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const payloadOf = (s: Pick<DeckFortressSave, 'checkpointType' | 'state' | 'undoStack' | 'committedCommandIds' | 'tutorial'>) =>
  JSON.stringify([s.checkpointType, s.state, s.undoStack, s.committedCommandIds, ...(s.tutorial !== undefined ? [s.tutorial] : [])]);

export function makeSave(content: Content, checkpointType: CheckpointType, state: DomainState, undoStack: DomainState[], committed: Iterable<string>, tutorial?: unknown): DeckFortressSave {
  const body = {
    checkpointType,
    state: JSON.parse(JSON.stringify(state)) as DomainState,
    undoStack: JSON.parse(JSON.stringify(undoStack)) as DomainState[],
    committedCommandIds: [...committed],
    ...(tutorial !== undefined ? { tutorial: JSON.parse(JSON.stringify(tutorial)) as unknown } : {}),
  };
  return {
    schemaVersion: SCHEMA_VERSION, contentVersion: content.contentVersion, ...body,
    finished: state.phase === 'encounterWon' || state.phase === 'defeat',
    rng: { algorithm: 'mulberry32', seed: state.seed },
    checksum: fnv1a(payloadOf(body)),
  };
}

function checkState(content: Content, s: DomainState, label: string): void {
  const bad = (d: string) => { throw new SaveError('invalid_state', `${label}: ${d}`); };
  if (typeof s !== 'object' || s === null) bad('상태 없음');
  if (!Number.isInteger(s.maxWave) || s.maxWave < 1 || s.maxWave > content.waves.length) bad(`maxWave ${s.maxWave}`);
  if (!Number.isInteger(s.wave) || s.wave < 1 || s.wave > s.maxWave) bad(`wave ${s.wave}`);
  if (!Number.isInteger(s.supply) || s.supply < 0 || s.supply > content.balance.economy.totalCap) bad(`supply ${s.supply}`);
  if (!Number.isInteger(s.rng)) bad('rng');
  if (!Array.isArray(s.cards) || !s.zones || !Array.isArray(s.structures)) bad('필드 누락');
  for (const c of s.cards) if (!content.cards.has(c.cardId)) bad(`없는 카드 ${c.cardId}`);
  for (const st of s.structures) if (!content.cards.has(st.cardId)) bad(`없는 건물 카드 ${st.cardId}`);
  if (s.enhance !== undefined) {
    const max = content.economy?.shop?.enhance.maxLevel ?? 0;
    if (typeof s.enhance !== 'object' || s.enhance === null) bad('enhance');
    else for (const [id, lv] of Object.entries(s.enhance)) if (!content.cards.has(id) || !Number.isInteger(lv) || lv < 1 || lv > max) bad(`enhance ${id}`);
  }
  const zone = checkZoneInvariants(s);
  if (zone.length) bad(zone.join('; '));
}

/** 형식·버전·체크섬·불변식을 검사해 통과한 저장만 돌려준다. 실패 시 SaveError. 모르는 추가 필드는 무시한다. */
export function parseSave(content: Content, raw: unknown): DeckFortressSave {
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { throw new SaveError('malformed', 'JSON 파싱 실패'); }
  }
  if (typeof raw !== 'object' || raw === null) throw new SaveError('malformed', '객체가 아님');
  const s = raw as Partial<DeckFortressSave>;
  if (s.schemaVersion !== SCHEMA_VERSION) throw new SaveError('schema_version', `지원하지 않는 스키마 ${String(s.schemaVersion)}`);
  if (s.contentVersion !== content.contentVersion) throw new SaveError('content_version', `저장 ${String(s.contentVersion)} ≠ 현재 ${content.contentVersion}`);
  if (!s.state || !Array.isArray(s.undoStack) || !Array.isArray(s.committedCommandIds) || typeof s.checksum !== 'string'
    || !['PrepCheckpoint', 'CombatStartCheckpoint', 'ResultCheckpoint'].includes(String(s.checkpointType))) {
    throw new SaveError('malformed', '필드 누락');
  }
  const full = s as DeckFortressSave;
  if (fnv1a(payloadOf(full)) !== full.checksum) throw new SaveError('checksum', '체크섬 불일치(파일 일부 손상)');
  checkState(content, full.state, 'state');
  full.undoStack.forEach((u, i) => checkState(content, u, `undoStack[${i}]`));
  return full;
}
