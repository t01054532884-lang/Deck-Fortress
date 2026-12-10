import { describe, expect, it } from 'vitest';
import { ParticlePool, PK } from './fxParticles';

describe('ParticlePool(VIS-08 공통 장치)', () => {
  const p = (x = 0, owner = 0) => ({ kind: PK.Flame, x, y: 0, vx: 1, vy: 0, life: 100, size: 0.2, owner });
  it('수명이 지나면 사라진다', () => {
    const pool = new ParticlePool(8);
    pool.spawn(p(), 0);
    expect(pool.alive(50)).toBe(1);
    expect(pool.alive(100)).toBe(0);
  });
  it('전체 상한을 넘으면 가장 오래된 것을 덮어쓴다', () => {
    const pool = new ParticlePool(4);
    for (let i = 0; i < 10; i++) pool.spawn(p(i), 0);
    expect(pool.alive(1)).toBe(4);
    const xs: number[] = [];
    pool.each(0, (_k, x) => xs.push(x));
    expect(xs.sort((a, b) => a - b)).toEqual([6, 7, 8, 9]);
  });
  it('주인별 상한: 같은 주인의 가장 오래된 입자를 덮어쓰고 다른 주인은 그대로', () => {
    const pool = new ParticlePool(50);
    pool.spawn(p(100, 2), 0);
    for (let i = 0; i < 10; i++) pool.spawn(p(i, 1), i, 3);
    expect(pool.alive(10, 1)).toBe(3);
    expect(pool.alive(10, 2)).toBe(1);
  });
  it('위치는 속도×경과 + 가속, 크기는 grow로 변한다', () => {
    const pool = new ParticlePool(2);
    pool.spawn({ ...p(), vy: 0, ay: 2, grow: 3 }, 0);
    let at = -1, ay = -1, sz = -1, rest = -1;
    pool.each(50, (_k, x, y, s, r) => { at = x; ay = y; sz = s; rest = r; });
    expect(at).toBeCloseTo(0.05);
    expect(ay).toBeCloseTo(0.5 * 2 * 0.05 * 0.05);
    expect(sz).toBeCloseTo(0.2 * 2);
    expect(rest).toBeCloseTo(0.5);
  });
  it('품질 배수는 생성 수만 줄인다', () => {
    const pool = new ParticlePool();
    pool.quality = 0.5;
    expect(pool.count(10)).toBe(5);
    expect(pool.count(1)).toBe(1);
  });
});
