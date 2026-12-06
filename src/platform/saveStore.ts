// 원자적 저장(기획서 18장): 임시 쓰기 → 직렬화 검증 → 기존 본 백업 → 교체.
// 플랫폼마다 RawStorage(문자열 키-값)만 다르게 구현한다.

export interface RawStorage {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type LoadResult =
  | { status: 'empty' }
  | { status: 'ok'; text: string }
  | { status: 'corrupt'; error: string; backup: string | null };

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function wrap(text: string): string {
  return JSON.stringify({ fmt: 'df-save', v: 1, len: text.length, sum: fnv1a(text), data: text });
}

/** 봉투를 풀고 무결성 검사. 실패하면 오류 코드 문자열을 throw. */
export function unwrap(raw: string): string {
  let env: { fmt?: string; len?: number; sum?: string; data?: unknown };
  try {
    env = JSON.parse(raw) as typeof env;
  } catch {
    throw new Error('E_SAVE_PARSE');
  }
  if (env.fmt !== 'df-save' || typeof env.data !== 'string') throw new Error('E_SAVE_FORMAT');
  if (env.len !== env.data.length || env.sum !== fnv1a(env.data)) throw new Error('E_SAVE_CHECKSUM');
  try {
    JSON.parse(env.data);
  } catch {
    throw new Error('E_SAVE_PAYLOAD');
  }
  return env.data;
}

export class SaveStore {
  constructor(private raw: RawStorage) {}

  /** 키별 저장 줄: 같은 키에 저장이 겹치면(한 프레임에 두 번 등) 임시본을 서로 덮어 검증이 깨지므로 차례로 처리한다. */
  private queue = new Map<string, Promise<void>>();

  save(key: string, text: string): Promise<void> {
    const prev = this.queue.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => this.saveNow(key, text));
    this.queue.set(key, next);
    void next.finally(() => { if (this.queue.get(key) === next) this.queue.delete(key); }).catch(() => undefined);
    return next;
  }

  private async saveNow(key: string, text: string): Promise<void> {
    JSON.parse(text); // 직렬화 검증(유효 JSON만 저장)
    const wrapped = wrap(text);
    const tmp = `${key}.tmp`;
    await this.raw.write(tmp, wrapped);
    const back = await this.raw.read(tmp);
    if (back === null || unwrap(back) !== text) throw new Error('E_SAVE_VERIFY');
    const cur = await this.raw.read(key);
    if (cur !== null) {
      // 정상인 현재 본만 백업으로 승격(손상본으로 백업을 덮지 않는다)
      try {
        unwrap(cur);
        await this.raw.write(`${key}.bak`, cur);
      } catch {
        /* 현재 본 손상 → 기존 백업 유지 */
      }
    }
    await this.raw.write(key, wrapped);
    await this.raw.remove(tmp);
  }

  async load(key: string): Promise<LoadResult> {
    const cur = await this.raw.read(key);
    if (cur === null) {
      // 교체 직전 중단된 경우: 검증된 임시본이 있으면 그것을 쓴다
      const tmp = await this.raw.read(`${key}.tmp`);
      if (tmp !== null) {
        try { return { status: 'ok', text: unwrap(tmp) }; } catch { /* 무시 */ }
      }
      return { status: 'empty' };
    }
    try {
      return { status: 'ok', text: unwrap(cur) };
    } catch (e) {
      let backup: string | null = null;
      const bak = await this.raw.read(`${key}.bak`);
      if (bak !== null) {
        try { backup = unwrap(bak); } catch { backup = null; }
      }
      return { status: 'corrupt', error: (e as Error).message, backup };
    }
  }

  /** 백업으로 복구: 백업 내용을 정상 경로로 다시 저장. 손상본은 .corrupt로 보관. */
  async restoreBackup(key: string, backupText: string): Promise<void> {
    const cur = await this.raw.read(key);
    if (cur !== null) await this.raw.write(`${key}.corrupt`, cur);
    await this.raw.write(key, wrap(backupText));
  }

  async clear(key: string): Promise<void> {
    for (const k of [key, `${key}.tmp`, `${key}.bak`]) await this.raw.remove(k);
  }

  /** 테스트용: 저장 본을 일부러 깨뜨린다. */
  async corruptForTest(key: string): Promise<void> {
    const cur = await this.raw.read(key);
    if (cur !== null) await this.raw.write(key, cur.slice(0, Math.floor(cur.length / 2)));
  }
}
