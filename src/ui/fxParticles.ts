// VIS-08 공통 장치: 공격 연출용 입자 풀. 화면 전용 — 판정·코어 상태를 바꾸지 않는다.
// 고정 크기 배열(Float32Array)이라 전투 중 객체를 새로 만들지 않는다(GC 끊김 방지, QA-036 예산).
// 전체 상한(기본 400)을 넘으면 가장 오래된 입자를 덮어쓰고, 주인(탑 등)별 상한을 넘으면 그 주인의 가장 오래된 입자를 덮어쓴다.
// 품질 배수(저품질·감소 모션 = 0.5)는 생성 수에만 곱한다(요청서 6장 순서: 외곽 움직임 → 입자 수 → …).

/** 입자 종류 = 그리는 방식(색 변화·섞기). 그리기는 attackFx.ts */
export const PK = {
  Flame: 0, // 주황 → 빨강 → 어두운 연기, 위로 뜸
  Smoke: 1, // 회색 연기(박격 포구)
  Dust: 2, // 흙먼지 덩어리(가라앉음)
  Ice: 3, // 하늘색 서리·결정
  Spark: 4, // 밝은 점(섬광·화살 반짝임)
  Chip: 5, // 작은 파편(나무색·돌색, 중력)
  Shadow: 6, // 보라 그림자 연기(사망)
  Ember: 7, // 불씨(주황 작은 점, 중력)
  Scorch: 8, // 그을음 자국(땅, 옅어짐)
  Splinter: 9, // 밝은 나무 파편(화살 타격)
  Crystal: 10, // 얼음 결정 파편(각진 하늘색)
} as const;
export type PK = (typeof PK)[keyof typeof PK];

export interface ParticleSpawn {
  kind: PK;
  /** 판 좌표(칸 단위) */
  x: number; y: number;
  /** 속도(칸/초) */
  vx: number; vy: number;
  /** 가속(칸/초², 양수 = 아래로) */
  ay?: number;
  /** x 가속(감속 이동용, 칸/초²) */
  ax?: number;
  /** 수명(ms, 이미 배속으로 나눈 화면 시간) */
  life: number;
  /** 시작 크기(칸 단위) */
  size: number;
  /** 크기 변화(수명 끝까지 몇 배) */
  grow?: number;
  /** 주인 번호(0 = 공통). 주인별 상한에 쓴다 */
  owner?: number;
}

// x y vx vy ay born life size grow kind owner alive ax
const F = 13;

export class ParticlePool {
  readonly cap: number;
  private d: Float32Array;
  private head = 0;
  /** 품질 배수(1 = 기본, 0.5 = 저품질·감소 모션). 생성 수에만 곱한다 */
  quality = 1;

  constructor(cap = 400) {
    this.cap = cap;
    this.d = new Float32Array(cap * F);
  }

  /** 품질을 반영한 생성 수(최소 1) */
  count(n: number): number {
    return Math.max(1, Math.round(n * this.quality));
  }

  /** 입자 1개. ownerCap이 있으면 그 주인의 살아 있는 입자가 상한이면 가장 오래된 것을 덮어쓴다 */
  spawn(p: ParticleSpawn, now: number, ownerCap = 0): void {
    const d = this.d;
    let slot = -1;
    const owner = p.owner ?? 0;
    if (owner && ownerCap > 0) {
      let n = 0, oldest = -1, oldT = Infinity;
      for (let i = 0; i < this.cap; i++) {
        const o = i * F;
        if (!d[o + 11] || d[o + 10] !== owner || now - d[o + 5]! >= d[o + 6]!) continue;
        n++;
        if (d[o + 5]! < oldT) { oldT = d[o + 5]!; oldest = i; }
      }
      if (n >= ownerCap) slot = oldest;
    }
    if (slot < 0) { slot = this.head; this.head = (this.head + 1) % this.cap; }
    const o = slot * F;
    d[o] = p.x; d[o + 1] = p.y; d[o + 2] = p.vx; d[o + 3] = p.vy; d[o + 4] = p.ay ?? 0; d[o + 12] = p.ax ?? 0;
    d[o + 5] = now; d[o + 6] = p.life; d[o + 7] = p.size; d[o + 8] = p.grow ?? 1; d[o + 9] = p.kind; d[o + 10] = owner; d[o + 11] = 1;
  }

  /** 살아 있는 입자 수(owner를 주면 그 주인만) */
  alive(now: number, owner?: number): number {
    let n = 0;
    for (let i = 0; i < this.cap; i++) {
      const o = i * F;
      if (this.d[o + 11] && now - this.d[o + 5]! < this.d[o + 6]! && (owner === undefined || this.d[o + 10] === owner)) n++;
    }
    return n;
  }

  /**
   * 살아 있는 입자마다 cb(종류, 판 x, 판 y, 크기, 남은 비율 1→0).
   * 위치는 생성 시각·속도·가속으로 계산(틱 없이 화면 시간 기준 → 1배·2배속에서 의미가 같다)
   */
  each(now: number, cb: (kind: PK, x: number, y: number, size: number, rest: number) => void): void {
    const d = this.d;
    for (let i = 0; i < this.cap; i++) {
      const o = i * F;
      if (!d[o + 11]) continue;
      const age = now - d[o + 5]!, life = d[o + 6]!;
      if (age >= life || age < 0) { if (age >= life) d[o + 11] = 0; continue; }
      const t = age / 1000, k = age / life;
      cb(d[o + 9] as PK, d[o]! + d[o + 2]! * t + 0.5 * d[o + 12]! * t * t, d[o + 1]! + d[o + 3]! * t + 0.5 * d[o + 4]! * t * t, d[o + 7]! * (1 + (d[o + 8]! - 1) * k), 1 - k);
    }
  }

  clear(): void { this.d.fill(0); this.head = 0; }
}

/** 감소 모션 설정(브라우저·OS) */
export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
