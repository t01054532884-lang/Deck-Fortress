// VIS-08 구조(본작업 전 뼈대): 공격 연출용 입자 풀. 화면 전용 — 판정·코어 상태를 바꾸지 않는다.
// 고정 크기 배열(Float32Array)이라 전투 중 객체를 새로 만들지 않는다(GC 끊김 방지, QA-036 예산).
// 상한을 넘으면 가장 오래된 입자를 덮어쓴다. 품질 단계(요청서 6장): 입자 수를 줄이는 것은 2단계.

export type ParticleKind = 0 /* 불꽃 */ | 1 /* 연기·먼지 */ | 2 /* 냉기 결정 */ | 3 /* 불티 */;

export interface ParticleSpawn {
  kind: ParticleKind;
  /** 판 좌표(칸 단위) */
  x: number; y: number;
  /** 속도(칸/초) */
  vx: number; vy: number;
  /** 수명(ms) */
  life: number;
  /** 시작 크기(칸 단위) */
  size: number;
}

const F = 9; // x y vx vy born life size kind alive

export class ParticlePool {
  readonly cap: number;
  private d: Float32Array;
  private head = 0;
  /** 품질 배수(1 = 기본, 0.5 = 저품질). 생성 수에만 곱한다 */
  quality = 1;

  constructor(cap = 400) {
    this.cap = cap;
    this.d = new Float32Array(cap * F);
  }

  /** 품질을 반영한 생성 수 */
  count(n: number): number {
    return Math.max(1, Math.round(n * this.quality));
  }

  spawn(p: ParticleSpawn, now: number): void {
    const o = this.head * F;
    const d = this.d;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.vx; d[o + 3] = p.vy;
    d[o + 4] = now; d[o + 5] = p.life; d[o + 6] = p.size; d[o + 7] = p.kind; d[o + 8] = 1;
    this.head = (this.head + 1) % this.cap;
  }

  /** 살아 있는 입자 수 */
  alive(now: number): number {
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      const o = i * F;
      if (this.d[o + 8] && now - this.d[o + 4]! < this.d[o + 5]!) n++;
    }
    return n;
  }

  /**
   * 살아 있는 입자마다 cb(종류, 판 x, 판 y, 크기, 남은 비율 0~1). 위치는 생성 시각 기준으로 계산(틱 없이 보간)
   * 2배속에서도 화면 시간 기준이라 연출 의미가 같다.
   */
  each(now: number, cb: (kind: ParticleKind, x: number, y: number, size: number, rest: number) => void): void {
    const d = this.d;
    for (let i = 0; i < this.cap; i++) {
      const o = i * F;
      if (!d[o + 8]) continue;
      const age = now - d[o + 4]!, life = d[o + 5]!;
      if (age >= life) { d[o + 8] = 0; continue; }
      const t = age / 1000;
      cb(d[o + 7] as ParticleKind, d[o]! + d[o + 2]! * t, d[o + 1]! + d[o + 3]! * t, d[o + 6]!, 1 - age / life);
    }
  }

  clear(): void { this.d.fill(0); this.head = 0; }
}
