import { describe, expect, it } from 'vitest';
import { storedBytes, trimLogLines } from './logTrim';

const line = (runId: string, i: number, pad = 80) => JSON.stringify({ event: 'x', runId, i, pad: 'p'.repeat(pad) });
const size = storedBytes;

describe('trimLogLines(로그 저장 상한)', () => {
  it('상한 안이면 그대로', () => {
    const ls = [line('a', 1), line('b', 2)];
    expect(trimLogLines(ls, 10_000)).toEqual(ls);
  });
  it('넘치면 오래된 판부터 통째로 지운다(최근 판은 남김)', () => {
    const ls = [...Array.from({ length: 20 }, (_, i) => line('old', i)), ...Array.from({ length: 20 }, (_, i) => line('mid', i)), ...Array.from({ length: 5 }, (_, i) => line('new', i))];
    const max = size(ls.slice(20)) + 10;
    const out = trimLogLines(ls, max);
    expect(out).toEqual(ls.slice(20));
    expect(size(out)).toBeLessThanOrEqual(max);
  });
  it('최근 판 하나도 넘치면 그 판의 오래된 줄부터', () => {
    const ls = Array.from({ length: 50 }, (_, i) => line('only', i));
    const max = 2000;
    const out = trimLogLines(ls, max);
    expect(size(out)).toBeLessThanOrEqual(max);
    expect(out.at(-1)).toBe(ls.at(-1));
    expect(size(ls.slice(ls.length - out.length - 1))).toBeGreaterThan(max);
  });
  it('한글도 UTF-8 바이트로 잰다', () => {
    const ls = Array.from({ length: 30 }, (_, i) => JSON.stringify({ runId: `r${i}`, msg: '가'.repeat(40) }));
    const out = trimLogLines(ls, 1500);
    expect(size(out)).toBeLessThanOrEqual(1500);
  });
});
