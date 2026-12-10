import { describe, expect, it } from 'vitest';
import { ParticlePool } from './fxParticles';

describe('ParticlePool(VIS-08 뼈대)', () => {
  const p = (x = 0) => ({ kind: 0 as const, x, y: 0, vx: 1, vy: 0, life: 100, size: 0.2 });
  it('수명이 지나면 사라진다', () => {
    const pool = new ParticlePool(8);
    pool.spawn(p(), 0);
    expect(pool.alive(50)).toBe(1);
    expect(pool.alive(100)).toBe(0);
  });
  it('상한을 넘으면 가장 오래된 것을 덮어쓴다', () => {
    const pool = new ParticlePool(4);
    for (let i = 0; i < 10; i++) pool.spawn(p(i), 0);
    expect(pool.alive(1)).toBe(4);
    const xs: number[] = [];
    pool.each(0, (_k, x) => xs.push(x));
    expect(xs.sort((a, b) => a - b)).toEqual([6, 7, 8, 9]);
  });
  it('위치는 속도×경과 시간', () => {
    const pool = new ParticlePool(2);
    pool.spawn(p(), 0);
    let at = -1, rest = -1;
    pool.each(50, (_k, x, _y, _s, r) => { at = x; rest = r; });
    expect(at).toBeCloseTo(0.05);
    expect(rest).toBeCloseTo(0.5);
  });
  it('품질 배수는 생성 수만 줄인다', () => {
    const pool = new ParticlePool();
    pool.quality = 0.5;
    expect(pool.count(10)).toBe(5);
    expect(pool.count(1)).toBe(1);
  });
});
