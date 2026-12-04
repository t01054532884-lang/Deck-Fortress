// 시드 PRNG(mulberry32). 상태는 32비트 정수 하나라 저장·실행 취소에 그대로 들어간다.
export interface RngHolder { rng: number }

export const seedToState = (seed: number): number => (Math.trunc(seed) ^ 0x9e3779b9) >>> 0;

/** [0,1) 실수. holder.rng를 전진시킨다. */
export function rngFloat(h: RngHolder): number {
  const t = (h.rng + 0x6d2b79f5) >>> 0;
  h.rng = t;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
}

/** 0 ≤ n < max 정수. */
export const rngInt = (h: RngHolder, max: number): number => Math.floor(rngFloat(h) * max);

/** Fisher–Yates 제자리 섞기. */
export function shuffleInPlace<T>(h: RngHolder, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rngInt(h, i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}
