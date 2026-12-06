// SaveStore 동시 저장(2팀, src/platform). 같은 키 저장이 겹치면 임시본을 서로 덮어 E_SAVE_VERIFY가 나던 문제(1-9 실제 판에서 발견, b3498a0)가 다시 생기지 않게.
import { describe, expect, it } from 'vitest';
import { SaveStore, type RawStorage } from './saveStore';

/** 메모리 저장소. 쓰기·읽기마다 실제로 한 번씩 양보해(await) 두 저장이 섞일 틈을 만든다. */
function memRaw(): RawStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  const tick = () => new Promise<void>((r) => setTimeout(r, 0));
  return {
    data,
    async read(k) { await tick(); return data.has(k) ? data.get(k)! : null; },
    async write(k, v) { await tick(); data.set(k, v); },
    async remove(k) { await tick(); data.delete(k); },
  };
}

describe('SaveStore 동시 저장', () => {
  it('같은 키에 저장 여러 번을 동시에 시작해도 모두 성공하고 마지막 값이 남는다', async () => {
    const raw = memRaw();
    const s = new SaveStore(raw);
    const texts = [1, 2, 3, 4, 5].map((n) => JSON.stringify({ n }));
    const res = await Promise.allSettled(texts.map((t) => s.save('run', t)));
    expect(res.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled']);
    const main = await s.load('run');
    expect(main).toEqual({ status: 'ok', text: texts[4] });
    // 백업은 바로 전 저장본(손상본 아님)
    const bak = await s.load('run.bak');
    expect(bak).toEqual({ status: 'ok', text: texts[3] });
    expect(raw.data.has('run.tmp')).toBe(false);
  });

  it('다른 키 저장은 서로 기다리지 않고 각각 남는다', async () => {
    const s = new SaveStore(memRaw());
    await Promise.all([s.save('run', '{"a":1}'), s.save('df.profile', '{"b":1}'), s.save('run', '{"a":2}')]);
    expect(await s.load('run')).toEqual({ status: 'ok', text: '{"a":2}' });
    expect(await s.load('df.profile')).toEqual({ status: 'ok', text: '{"b":1}' });
  });

  it('앞 저장이 실패해도(잘못된 JSON) 뒤 저장은 그대로 된다', async () => {
    const s = new SaveStore(memRaw());
    const bad = s.save('run', '{깨진');
    const good = s.save('run', '{"ok":true}');
    await expect(bad).rejects.toThrow();
    await expect(good).resolves.toBeUndefined();
    expect(await s.load('run')).toEqual({ status: 'ok', text: '{"ok":true}' });
  });
});
