// docs/gdd/data JSON → 검증된 Content. 잘못된 데이터는 ContentError로 모아서 한 번에 알린다.
import type { Cell } from '../core/api';
import type {
  BalanceConfig, BoardDef, CardDef, CardKind, Content, ContentPhase, DamageType,
  AdjacentEffect, DeckEntry, EnemyDef, RawContent, TacticEffect, WaveDef, WaveGroup,
  MapDef, StageDef, RegionDef, ShopConfig,
} from './types';
import { distanceField, distAt, makeBlocked, UNREACHABLE } from '../core/grid';
import { checkDeck } from './deckRules';

export class ContentError extends Error {
  constructor(public readonly issues: string[]) {
    super(`콘텐츠 검증 실패 (${issues.length}건)\n- ` + issues.join('\n- '));
    this.name = 'ContentError';
  }
}

/**
 * cards.json에 수치 필드가 없어 기획서 7·10장 본문 값을 쓰는 항목.
 * 데이터에 필드(heal/draw/impactDelay)가 추가되면 그 값이 우선한다.
 */
const TEXT_ONLY_DEFAULTS = { repairHeal: 4, redrawDraw: 2, mortarImpactDelay: 0.4 } as const;

const KIND_BY_TYPE: Record<string, CardKind> = { 건설: 'construction', 타워: 'tower', 전술: 'tactic', 지원: 'support', 덫: 'trap' };
const PHASES: ContentPhase[] = ['P0', 'P1', 'P2', 'M1', 'M2'];
const DAMAGE_TYPES: DamageType[] = ['physical', 'fire', 'cold', 'poison', 'lightning', 'burn'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);
const isCell = (v: unknown): v is Cell => Array.isArray(v) && v.length === 2 && isInt(v[0]) && isInt(v[1]);

export function loadContent(raw: RawContent): Content {
  const issues: string[] = [];
  const warnings: string[] = [];
  const err = (m: string) => issues.push(m);

  // ── balance ──
  const b = isObj(raw.balance) ? raw.balance : (err('balance-config: 객체가 아님'), {} as Obj);
  const get = (path: string): unknown => path.split('.').reduce<unknown>((o, k) => (isObj(o) ? o[k] : undefined), b);
  const num = (path: string, int = false): number => {
    const v = get(path);
    if (!isNum(v) || (int && !isInt(v))) { err(`balance-config: ${path} 숫자 아님`); return 0; }
    return v;
  };
  const bool = (path: string): boolean => {
    const v = get(path);
    if (typeof v !== 'boolean') { err(`balance-config: ${path} 불리언 아님`); return false; }
    return v;
  };
  const strArr = (path: string): string[] => {
    const v = get(path);
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) { err(`balance-config: ${path} 문자열 배열 아님`); return []; }
    return v as string[];
  };
  const contentVersion = typeof b.contentVersion === 'string' ? b.contentVersion : (err('balance-config: contentVersion 없음'), '');
  const balance: BalanceConfig = {
    contentVersion,
    core: { maxHp: num('core.maxHp', true), startHp: num('core.startHp', true) },
    deck: {
      min: num('deck.min', true), max: num('deck.max', true), maxCopies: num('deck.maxCopies', true),
      minAttackCards: num('deck.minAttackCards', true), minConstructionCards: num('deck.minConstructionCards', true),
      maxTactics: num('deck.maxTactics', true), handSize: num('deck.handSize', true), handLimit: num('deck.handLimit', true),
      openingAttackGuarantee: bool('deck.openingAttackGuarantee'), openingMulliganLimit: num('deck.openingMulliganLimit', true),
      keepOpeningLastAttack: bool('deck.keepOpeningLastAttack'), redrawUsesPerWave: num('deck.redrawUsesPerWave', true),
    },
    economy: { carryMax: num('economy.carryMax', true), totalCap: num('economy.totalCap', true), demolitionRefundRatio: num('economy.demolitionRefundRatio') },
    construction: { attackTowerCap: num('construction.attackTowerCap', true), supportCap: num('construction.supportCap', true) },
    combat: { tickHz: num('combat.tickHz', true), firstSpawnDelay: num('combat.firstSpawnDelay'), firstSpawnDelayTicks: 0, groupGapSeconds: num('combat.groupGapSeconds'), slowStacks: bool('combat.slowStacks') },
    scope: {
      P0CardIds: strArr('scope.P0CardIds'), P0EnemyIds: strArr('scope.P0EnemyIds'),
      playtestCardIds: Array.isArray(get('scope.playtestCardIds')) ? strArr('scope.playtestCardIds') : [],
      M1EnemyIds: Array.isArray(get('scope.M1EnemyIds')) ? strArr('scope.M1EnemyIds') : [],
      M2EnemyIds: Array.isArray(get('scope.M2EnemyIds')) ? strArr('scope.M2EnemyIds') : [],
      M2CardIds: Array.isArray(get('scope.M2CardIds')) ? strArr('scope.M2CardIds') : [],
    },
    storyDeck: {
      slotsStart: num('storyDeck.slotsStart', true), maxCopies: num('storyDeck.maxCopies', true), maxLegendary: num('storyDeck.maxLegendary', true),
      legendaryRarity: typeof get('storyDeck.legendaryRarity') === 'string' ? (get('storyDeck.legendaryRarity') as string) : '전설',
      exactSize: bool('storyDeck.exactSize'), minAttackCards: num('storyDeck.minAttackCards', true), minConstructionCards: num('storyDeck.minConstructionCards', true),
      maxTactics: num('storyDeck.maxTactics', true), savedDecks: num('storyDeck.savedDecks', true),
    },
    stars: { hpRatioForTwo: num('stars.hpRatioForTwo'), leaksForThree: num('stars.leaksForThree', true) },
    buffCaps: { damageMultiplierMax: num('buffCaps.damageMultiplierMax'), intervalMultiplierMin: num('buffCaps.intervalMultiplierMin'), rangeAddMax: num('buffCaps.rangeAddMax') },
  };
  if (balance.core.startHp > balance.core.maxHp) err('balance-config: core.startHp > maxHp');
  if (balance.combat.tickHz <= 0) err('balance-config: combat.tickHz ≤ 0');
  /** R-08: 초 → 틱 정수. 나눠떨어지지 않으면 로드 오류. */
  const toTicks = (sec: number, where: string): number => {
    const exact = sec * balance.combat.tickHz;
    const ticks = Math.round(exact);
    if (Math.abs(exact - ticks) > 1e-6) err(`${where}: ${sec}초가 ${balance.combat.tickHz}Hz 틱으로 나눠떨어지지 않음`);
    return ticks;
  };
  balance.combat.firstSpawnDelayTicks = toTicks(balance.combat.firstSpawnDelay, 'balance-config: combat.firstSpawnDelay');
  const supplyFormula = parseSupplyFormula(get('economy.supplyFormula'));
  if (!supplyFormula) err('balance-config: economy.supplyFormula 형식을 해석할 수 없음(min(A,B+floor((wave-1)/C)) 형태만 지원)');
  if (balance.combat.slowStacks) warnings.push('balance-config: slowStacks=true는 P0에서 지원하지 않음(비중첩으로 처리)');

  const boardRaw = get('board');
  const order = isObj(boardRaw) && Array.isArray(boardRaw.neighborOrder) ? boardRaw.neighborOrder : [];
  if (order.length !== 4 || !order.every(isCell)) err('balance-config: board.neighborOrder는 4방향 좌표 4개여야 함');

  // ── map ──
  const m = isObj(raw.map) ? raw.map : (err('map-prototype: 객체가 아님'), {} as Obj);
  const spawns = Array.isArray(m.spawns) ? m.spawns : [];
  if (spawns.length !== 1 || !isCell(spawns[0])) err('map-prototype: P0는 입구 1개만 지원');
  const board: BoardDef = {
    width: isInt(m.width) ? m.width : (err('map-prototype: width'), 0),
    height: isInt(m.height) ? m.height : (err('map-prototype: height'), 0),
    spawn: (isCell(spawns[0]) ? spawns[0] : [0, 0]) as Cell,
    spawns: [(isCell(spawns[0]) ? spawns[0] : [0, 0]) as Cell],
    core: isCell(m.core) ? m.core : (err('map-prototype: core'), [0, 0] as Cell),
    obstacles: Array.isArray(m.obstacles) ? (m.obstacles.filter(isCell) as Cell[]) : [],
    neighborOrder: order.filter(isCell) as Cell[],
  };
  const inBoard = (c: Cell) => c[0] >= 0 && c[1] >= 0 && c[0] < board.width && c[1] < board.height;
  if (isObj(boardRaw)) {
    if (boardRaw.width !== board.width || boardRaw.height !== board.height) err('map-prototype와 balance-config.board 크기 불일치');
    if (!isCell(boardRaw.spawn) || boardRaw.spawn[0] !== board.spawn[0] || boardRaw.spawn[1] !== board.spawn[1]) err('map-prototype와 balance-config.board 입구 불일치');
    if (!isCell(boardRaw.core) || boardRaw.core[0] !== board.core[0] || boardRaw.core[1] !== board.core[1]) err('map-prototype와 balance-config.board 기지 불일치');
  }
  if (!inBoard(board.spawn)) err('map-prototype: 입구가 보드 밖');
  if (!inBoard(board.core)) err('map-prototype: 기지가 보드 밖');
  if (board.spawn[0] === board.core[0] && board.spawn[1] === board.core[1]) err('map-prototype: 입구와 기지가 같은 칸');
  for (const o of board.obstacles) if (!inBoard(o)) err(`map-prototype: 장애물 ${o} 보드 밖`);
  const encounterId = typeof m.id === 'string' ? m.id : (err('map-prototype: id 없음'), '');

  /** 맵 하나 검증: 크기·입구 1개·기지·장애물 보드 안·입구/기지 위 장애물 금지·입구→기지 길 존재 */
  const parseMap = (rm: unknown, label: string): MapDef | null => {
    if (!isObj(rm) || typeof rm.id !== 'string') { err(`${label}: id 없음`); return null; }
    const where = `${label} ${rm.id}`;
    const sp = Array.isArray(rm.spawns) ? rm.spawns : [];
    if (!isInt(rm.width) || !isInt(rm.height) || rm.width <= 0 || rm.height <= 0) { err(`${where}: width/height`); return null; }
    if (sp.length < 1 || sp.length > 2 || !sp.every(isCell)) { err(`${where}: 입구는 1~2개`); return null; }
    if (!isCell(rm.core)) { err(`${where}: core`); return null; }
    const obs = Array.isArray(rm.obstacles) ? rm.obstacles : [];
    if (!obs.every(isCell)) err(`${where}: obstacles 형식`);
    const bd: BoardDef = { width: rm.width, height: rm.height, spawn: sp[0] as Cell, spawns: sp as Cell[], core: rm.core, obstacles: obs.filter(isCell) as Cell[], neighborOrder: order.filter(isCell) as Cell[] };
    const inB = (c: Cell) => c[0] >= 0 && c[1] >= 0 && c[0] < bd.width && c[1] < bd.height;
    let ok = true;
    for (const s of bd.spawns) if (!inB(s)) { err(`${where}: 입구 ${s} 보드 밖`); ok = false; }
    if (bd.spawns.length === 2 && bd.spawns[0]![0] === bd.spawns[1]![0] && bd.spawns[0]![1] === bd.spawns[1]![1]) { err(`${where}: 두 입구가 같은 칸`); ok = false; }
    for (const s of bd.spawns) if (s[0] === bd.core[0] && s[1] === bd.core[1]) { err(`${where}: 입구와 기지가 같은 칸`); ok = false; }
    if (!inB(bd.core)) { err(`${where}: 기지가 보드 밖`); ok = false; }
    for (const o of bd.obstacles) {
      if (!inB(o)) { err(`${where}: 장애물 ${o} 보드 밖`); ok = false; }
      if (bd.spawns.some((s) => o[0] === s[0] && o[1] === s[1]) || (o[0] === bd.core[0] && o[1] === bd.core[1])) { err(`${where}: 장애물 ${o}이 입구/기지 위`); ok = false; }
    }
    if (ok && bd.neighborOrder.length === 4) {
      const df = distanceField(bd, makeBlocked(bd, []));
      bd.spawns.forEach((s, i) => { if (distAt(bd, df, s) === UNREACHABLE) err(`${where}: 입구 ${i + 1}에서 기지까지 길이 없음`); });
    }
    return { id: rm.id, name: typeof rm.name === 'string' ? rm.name : rm.id, board: bd };
  };
  const maps = new Map<string, MapDef>();
  const baseMap = parseMap(raw.map, 'map-prototype');
  if (baseMap) maps.set(baseMap.id, { ...baseMap, board });
  if (raw.maps !== undefined) {
    if (!Array.isArray(raw.maps)) err('maps: 배열 아님');
    for (const [i, rm] of (Array.isArray(raw.maps) ? raw.maps : []).entries()) {
      const md = parseMap(rm, `maps[${i}]`);
      if (!md) continue;
      if (maps.has(md.id)) err(`maps ${md.id}: 중복 id`);
      else maps.set(md.id, md);
    }
  }

  // ── cards ──
  const cards = new Map<string, CardDef>();
  if (!Array.isArray(raw.cards)) err('cards: 배열 아님');
  for (const [i, c] of (Array.isArray(raw.cards) ? raw.cards : []).entries()) {
    if (!isObj(c) || typeof c.id !== 'string') { err(`cards[${i}]: id 없음`); continue; }
    const where = `cards ${c.id}`;
    if (cards.has(c.id)) { err(`${where}: 중복 ID`); continue; }
    const kind = KIND_BY_TYPE[String(c.type)];
    if (!kind) err(`${where}: 알 수 없는 type ${String(c.type)}`);
    if (!isInt(c.cost) || c.cost < 0) err(`${where}: cost`);
    const phase = PHASES.includes(c.phase as ContentPhase) ? (c.phase as ContentPhase) : (err(`${where}: phase`), 'P2' as const);
    const footprint = Array.isArray(c.footprint) && c.footprint.every(isCell) ? (c.footprint as Cell[]) : (err(`${where}: footprint`), []);
    const tags = Array.isArray(c.tags) ? c.tags.map(String) : [];
    const def: CardDef = {
      id: c.id, name: String(c.name ?? c.id), kind: kind ?? 'tactic', cost: isInt(c.cost) ? c.cost : 0, phase, footprint,
      rotatable: tags.includes('rotate'), directional: tags.includes('direction'), tags,
      rarity: String(c.rarity ?? ''), effect: String(c.effect ?? ''), selfAdjacentEffects: [],
    };
    const parseAdj = (raw: unknown, label: string): AdjacentEffect | undefined => {
      if (raw === undefined) return undefined;
      if (!isObj(raw) || typeof raw.name !== 'string' || (raw.stat !== 'damage' && raw.stat !== 'interval' && raw.stat !== 'range')) { err(`${where}: ${label} 형식(name, stat=damage|interval|range)`); return undefined; }
      const eff: AdjacentEffect = { name: raw.name, stat: raw.stat };
      if (isNum(raw.add)) eff.add = raw.add;
      if (Array.isArray(raw.targetCardIds)) eff.targetCardIds = raw.targetCardIds.map(String);
      if (isInt(raw.minCount)) eff.minCount = raw.minCount;
      if (raw.burn !== undefined) {
        const bn = raw.burn;
        if (!isObj(bn) || !isNum(bn.damagePerTick) || !isNum(bn.tickSeconds) || !isNum(bn.durationSeconds)) err(`${where}: ${label}.burn 형식`);
        else eff.burn = { damagePerTick: bn.damagePerTick, tickTicks: toTicks(bn.tickSeconds, `${where}: burn.tickSeconds`), durationTicks: toTicks(bn.durationSeconds, `${where}: burn.durationSeconds`), targetCardIds: Array.isArray(bn.targetCardIds) ? bn.targetCardIds.map(String) : [] };
      }
      if (typeof raw.label === 'string') eff.label = raw.label;
      if (isNum(raw.multiplier) && raw.multiplier > 0) eff.multiplier = raw.multiplier;
      if (isObj(raw.byDistinctTowerKinds)) {
        eff.byDistinctTowerKinds = {};
        for (const [k, v] of Object.entries(raw.byDistinctTowerKinds)) {
          if (!isInt(Number(k)) || !isNum(v) || v <= 0) err(`${where}: ${label}.byDistinctTowerKinds 값 오류`);
          else eff.byDistinctTowerKinds[Number(k)] = v;
        }
      }
      if (raw.condition !== undefined) {
        if (raw.condition !== 'differentAttackTower' && raw.condition !== 'adjacentWalls') err(`${where}: ${label}.condition 알 수 없음`);
        else eff.condition = raw.condition;
      }
      if (eff.stat === 'range' ? eff.add === undefined : eff.multiplier === undefined && eff.byDistinctTowerKinds === undefined) err(`${where}: ${label}에 ${eff.stat === 'range' ? 'add' : 'multiplier 또는 byDistinctTowerKinds'} 필요`);
      return eff;
    };
    const adj = parseAdj(c.adjacentEffect, 'adjacentEffect');
    if (adj) def.adjacentEffect = adj;
    // 자기 조건 효과: 객체 하나 또는 배열(성벽 포대처럼 효과 여러 개)
    for (const [i, raw] of (Array.isArray(c.selfAdjacentEffect) ? c.selfAdjacentEffect : c.selfAdjacentEffect === undefined ? [] : [c.selfAdjacentEffect]).entries()) {
      const e = parseAdj(raw, `selfAdjacentEffect[${i}]`);
      if (e) def.selfAdjacentEffects.push(e);
    }
    if (c.pulseEffect !== undefined) {
      const pe = c.pulseEffect;
      if (!isObj(pe) || typeof pe.name !== 'string' || !isNum(pe.radius) || !isNum(pe.periodSeconds) || !isNum(pe.onSeconds) || !isNum(pe.damageMultiplier) || !isNum(pe.offIntervalMultiplier)) err(`${where}: pulseEffect 형식`);
      else def.pulseEffect = { name: pe.name, label: typeof pe.label === 'string' ? pe.label : pe.name, radius: pe.radius, periodTicks: toTicks(pe.periodSeconds, `${where}: pulseEffect.periodSeconds`), onTicks: toTicks(pe.onSeconds, `${where}: pulseEffect.onSeconds`), damageMultiplier: pe.damageMultiplier, offIntervalMultiplier: pe.offIntervalMultiplier };
    }
    if (kind === 'trap') {
      const tr = c.trap;
      if (!isObj(tr) || !isNum(tr.damage) || !DAMAGE_TYPES.includes(tr.damageType as DamageType) || !isNum(tr.hitCooldownSeconds)) err(`${where}: trap(damage, damageType, hitCooldownSeconds) 필요`);
      else def.trap = { damage: tr.damage, damageType: tr.damageType as DamageType, hitCooldownTicks: toTicks(tr.hitCooldownSeconds, `${where}: trap.hitCooldownSeconds`), forbidAdjacentToSpawnCore: tr.forbidAdjacentToSpawnCore === true };
    }
    if ((kind === 'construction' || kind === 'tower' || kind === 'support' || kind === 'trap') && footprint.length === 0) err(`${where}: 건물 카드인데 footprint가 비어 있음`);
    if (kind === 'tower') {
      const dt = c.damageType as DamageType;
      if (!isNum(c.damage) || !isNum(c.interval) || c.interval <= 0 || !isNum(c.range) || !DAMAGE_TYPES.includes(dt)) {
        err(`${where}: 타워 수치(damage/interval/range/damageType) 누락`);
      } else {
        def.tower = { damage: c.damage, interval: c.interval, range: c.range, damageType: dt, intervalTicks: toTicks(c.interval, `${where}: interval`) };
        if (def.tower.intervalTicks < 1) err(`${where}: interval이 1틱보다 짧음`);
        if (isNum(c.coneDegrees)) def.tower.coneDegrees = c.coneDegrees;
        if (isNum(c.aoeRadius)) {
          def.tower.aoeRadius = c.aoeRadius;
          if (isNum(c.impactDelay)) def.tower.impactDelay = c.impactDelay;
          else { def.tower.impactDelay = TEXT_ONLY_DEFAULTS.mortarImpactDelay; warnings.push(`${where}: impactDelay 필드 없음 → 기획서 값 ${TEXT_ONLY_DEFAULTS.mortarImpactDelay}초 사용`); }
          def.tower.impactDelayTicks = toTicks(def.tower.impactDelay, `${where}: impactDelay`);
        }
        if (isObj(c.line)) {
          if (!isNum(c.line.length) || !isNum(c.line.width)) err(`${where}: line(length, width) 숫자 아님`);
          else def.tower.line = { length: c.line.length, width: c.line.width };
          if (!def.directional) err(`${where}: line 타워는 direction 태그가 필요`);
        }
        if (isObj(c.poison)) {
          const p = c.poison;
          if (!isNum(p.damagePerTick) || !isNum(p.tickSeconds) || !isNum(p.durationSeconds)) err(`${where}: poison(damagePerTick, tickSeconds, durationSeconds) 필요`);
          else def.tower.poison = { damagePerTick: p.damagePerTick, tickTicks: toTicks(p.tickSeconds, `${where}: poison.tickSeconds`), durationTicks: toTicks(p.durationSeconds, `${where}: poison.durationSeconds`) };
        }
        if (isObj(c.chain)) {
          const ch = c.chain;
          if (!isNum(ch.radius) || !isInt(ch.count) || !isNum(ch.damageRatio)) err(`${where}: chain(radius, count, damageRatio) 형식`);
          else def.tower.chain = { radius: ch.radius, count: ch.count, damageRatio: ch.damageRatio };
        }
        if (isNum(c.slow)) {
          def.tower.slow = c.slow;
          if (isNum(c.slowSeconds)) { def.tower.slowSeconds = c.slowSeconds; def.tower.slowTicks = toTicks(c.slowSeconds, `${where}: slowSeconds`); }
          else err(`${where}: slow는 있는데 slowSeconds 없음`);
        }
      }
    }
    if (kind === 'tactic') {
      let t: TacticEffect = { kind: 'unsupported' };
      if (tags.includes('heal')) {
        const heal = isNum(c.heal) ? c.heal : TEXT_ONLY_DEFAULTS.repairHeal;
        if (!isNum(c.heal)) warnings.push(`${where}: heal 필드 없음 → 기획서 값 ${heal} 사용`);
        t = { kind: 'repair', heal };
      } else if (tags.includes('draw')) {
        const draw = isInt(c.draw) ? c.draw : TEXT_ONLY_DEFAULTS.redrawDraw;
        if (!isInt(c.draw)) warnings.push(`${where}: draw 필드 없음 → 기획서 값 ${draw} 사용`);
        t = { kind: 'redraw', draw };
      } else if (isObj(c.overload)) {
        const o = c.overload;
        if (!isNum(o.damageMultiplier) || !isNum(o.durationSeconds)) err(`${where}: overload 형식`);
        else t = { kind: 'overload', damageMultiplier: o.damageMultiplier, durationTicks: toTicks(o.durationSeconds, `${where}: overload.durationSeconds`) };
      } else if (isObj(c.coreModify)) {
        const o = c.coreModify;
        if (!isInt(o.maxHpAdd) || !isInt(o.hpAdd) || !isInt(o.perCombatLimit)) err(`${where}: coreModify 형식`);
        else t = { kind: 'coreModify', maxHpAdd: o.maxHpAdd, hpAdd: o.hpAdd, perCombatLimit: o.perCombatLimit };
      } else if (isObj(c.supplyGain)) {
        const o = c.supplyGain;
        if (!isInt(o.amount) || !isInt(o.perWave)) err(`${where}: supplyGain 형식`);
        else t = { kind: 'supply', amount: o.amount, perWave: o.perWave };
      } else if (phase === 'P0') {
        err(`${where}: P0 전술인데 효과(heal/draw 태그)를 알 수 없음`);
      }
      def.tactic = t;
    }
    cards.set(c.id, def);
  }

  // ── enemies ──
  const enemies = new Map<string, EnemyDef>();
  if (!Array.isArray(raw.enemies)) err('enemies: 배열 아님');
  for (const [i, e] of (Array.isArray(raw.enemies) ? raw.enemies : []).entries()) {
    if (!isObj(e) || typeof e.id !== 'string') { err(`enemies[${i}]: id 없음`); continue; }
    const where = `enemies ${e.id}`;
    if (enemies.has(e.id)) { err(`${where}: 중복 ID`); continue; }
    if (!isNum(e.hp) || e.hp <= 0 || !isNum(e.speed) || e.speed <= 0 || !isNum(e.armor) || !isInt(e.leak) || !isNum(e.slowMultiplier)) {
      err(`${where}: hp/speed/armor/leak/slowMultiplier 형식 오류`);
      continue;
    }
    const ed: EnemyDef = {
      id: e.id, name: String(e.name ?? e.id), phase: PHASES.includes(e.phase as ContentPhase) ? (e.phase as ContentPhase) : 'P2',
      hp: e.hp, speed: e.speed, armor: e.armor, leak: e.leak, slowMultiplier: e.slowMultiplier, boss: e.boss === true,
    };
    if (e.frontShield !== undefined) {
      const fs = e.frontShield;
      if (!isObj(fs) || !isNum(fs.damageMultiplier) || fs.damageMultiplier < 0) err(`${where}: frontShield.damageMultiplier`);
      else ed.frontShield = { damageMultiplier: fs.damageMultiplier };
    }
    if (e.bossPatterns !== undefined) {
      const bp = isObj(e.bossPatterns) ? e.bossPatterns : (err(`${where}: bossPatterns 형식`), {} as Obj);
      ed.bossPatterns = {};
      if (bp.siegeRam !== undefined) {
        const r = bp.siegeRam;
        if (!isObj(r) || !isNum(r.firstDelaySeconds) || !isNum(r.intervalSeconds) || !isNum(r.warnSeconds) || !isNum(r.radius) || !isNum(r.stunSeconds)) err(`${where}: bossPatterns.siegeRam 형식`);
        else ed.bossPatterns.siegeRam = { firstDelayTicks: toTicks(r.firstDelaySeconds, `${where}: siegeRam.firstDelaySeconds`), intervalTicks: toTicks(r.intervalSeconds, `${where}: siegeRam.intervalSeconds`), warnTicks: toTicks(r.warnSeconds, `${where}: siegeRam.warnSeconds`), radius: r.radius, stunTicks: toTicks(r.stunSeconds, `${where}: siegeRam.stunSeconds`) };
      }
      if (bp.aura !== undefined) {
        const r = bp.aura;
        if (!isObj(r) || !isNum(r.radius) || !isNum(r.armorBonus)) err(`${where}: bossPatterns.aura 형식`);
        else ed.bossPatterns.aura = { radius: r.radius, armorBonus: r.armorBonus };
      }
      if (bp.oppositeSpawn !== undefined) {
        const r = bp.oppositeSpawn;
        if (!isObj(r) || !isNum(r.firstDelaySeconds) || !isNum(r.intervalSeconds) || typeof r.enemyId !== 'string' || !isInt(r.count) || !isNum(r.gapSeconds) || !isNum(r.warnSeconds)) err(`${where}: bossPatterns.oppositeSpawn 형식`);
        else ed.bossPatterns.oppositeSpawn = { firstDelayTicks: toTicks(r.firstDelaySeconds, `${where}: oppositeSpawn.firstDelaySeconds`), intervalTicks: toTicks(r.intervalSeconds, `${where}: oppositeSpawn.intervalSeconds`), enemyId: r.enemyId, count: r.count, gapTicks: toTicks(r.gapSeconds, `${where}: oppositeSpawn.gapSeconds`), warnTicks: toTicks(r.warnSeconds, `${where}: oppositeSpawn.warnSeconds`), spawnAt: 'entrance', minDistToCore: 0 };
        if (isObj(r) && ed.bossPatterns.oppositeSpawn) {
          if (r.spawnAt !== undefined && r.spawnAt !== 'entrance' && r.spawnAt !== 'midPath') err(`${where}: oppositeSpawn.spawnAt은 entrance 또는 midPath`);
          else if (r.spawnAt !== undefined) ed.bossPatterns.oppositeSpawn.spawnAt = r.spawnAt;
          if (r.minDistToCore !== undefined && (!isInt(r.minDistToCore) || (r.minDistToCore as number) < 1)) err(`${where}: oppositeSpawn.minDistToCore 1 이상 정수 아님`);
          else if (r.minDistToCore !== undefined) ed.bossPatterns.oppositeSpawn.minDistToCore = r.minDistToCore as number;
        }
      }
      if (bp.riftLeap !== undefined) {
        const r = bp.riftLeap;
        const th = isObj(r) ? r.hpThresholds : undefined;
        const okTh = Array.isArray(th) && th.length > 0 && th.every((x, i) => isNum(x) && x > 0 && x < 1 && (i === 0 || x < (th[i - 1] as number)));
        if (!isObj(r) || !okTh || !isInt(r.cells) || (r.cells as number) < 1 || !isNum(r.windup) || (r.windup as number) <= 0 || !isInt(r.minDistToCore) || (r.minDistToCore as number) < 1) err(`${where}: bossPatterns.riftLeap 형식(hpThresholds 0~1 내림차순, cells·minDistToCore 1 이상 정수, windup 초)`);
        else ed.bossPatterns.riftLeap = { hpThresholds: th as number[], cells: r.cells as number, windupTicks: toTicks(r.windup, `${where}: riftLeap.windup`), minDistToCore: r.minDistToCore as number, triggerSkippedTraps: r.triggerSkippedTraps === true };
        if (isObj(r) && r.triggerSkippedTraps !== undefined && typeof r.triggerSkippedTraps !== 'boolean') err(`${where}: riftLeap.triggerSkippedTraps 참/거짓 아님`);
      }
      if (bp.summon !== undefined) {
        const r = bp.summon;
        if (!isObj(r) || !isNum(r.belowHpRatio) || typeof r.enemyId !== 'string' || !isInt(r.count) || !isNum(r.intervalSeconds)) err(`${where}: bossPatterns.summon 형식`);
        else ed.bossPatterns.summon = { belowHpRatio: r.belowHpRatio, enemyId: r.enemyId, count: r.count, intervalTicks: toTicks(r.intervalSeconds, `${where}: summon.intervalSeconds`) };
      }
    }
    if (e.onDeathSpawn !== undefined) {
      const r = e.onDeathSpawn;
      if (!isObj(r) || typeof r.enemyId !== 'string' || !isInt(r.count) || r.count < 1 || !isNum(r.intervalSeconds)) err(`${where}: onDeathSpawn 형식`);
      else ed.onDeathSpawn = { enemyId: r.enemyId, count: r.count, intervalTicks: toTicks(r.intervalSeconds, `${where}: onDeathSpawn.intervalSeconds`) };
    }
    enemies.set(e.id, ed);
  }

  for (const e of enemies.values()) {
    for (const sid of [e.bossPatterns?.summon?.enemyId, e.bossPatterns?.oppositeSpawn?.enemyId, e.onDeathSpawn?.enemyId]) {
      if (sid !== undefined && !enemies.has(sid)) err(`enemies ${e.id}: 소환할 적 ${sid} 없음`);
    }
  }

  // ── waves ──
  /** 웨이브 목록 검증. numbered = waves.json처럼 wave 번호·supplyIncome이 있는 형식, 아니면 순서대로 번호·보급은 공식 값 */
  const parseWaves = (list: unknown, label: string, allowed: readonly string[], numbered: boolean, spawnCount = 1): WaveDef[] => {
    const out: WaveDef[] = [];
    if (!Array.isArray(list)) { err(`${label}: 배열 아님`); return out; }
    for (const [i, w] of list.entries()) {
      const n = numbered && isObj(w) && isInt(w.wave) ? w.wave : i + 1;
      if (!isObj(w) || (numbered && !isInt(w.wave))) { err(`${label}[${i}]: wave 번호 없음`); continue; }
      const where = `${label} ${n}`;
      if (n !== i + 1) err(`${where}: 웨이브 번호는 1부터 연속이어야 함(위치 ${i + 1})`);
      const groups: WaveGroup[] = [];
      for (const g of Array.isArray(w.groups) ? w.groups : []) {
        if (!Array.isArray(g) || typeof g[0] !== 'string' || !isInt(g[1]) || g[1] <= 0 || !isNum(g[2]) || g[2] < 0) { err(`${where}: 그룹 형식 [enemyId,count,interval(,spawn)] 오류`); continue; }
        // 입구 2개 맵은 모든 묶음에 입구 번호 필수(M2 §9.2), 1개 맵은 생략 = 0
        let spawnIdx = 0;
        if (g[3] !== undefined) {
          if (!isInt(g[3]) || g[3] < 0 || g[3] >= spawnCount) err(`${where}: 입구 번호 ${String(g[3])} 범위 밖(입구 ${spawnCount}개)`);
          else spawnIdx = g[3];
        } else if (spawnCount > 1) err(`${where}: 입구 2개 맵은 묶음마다 입구 번호가 필요`);
        if (!enemies.has(g[0])) err(`${where}: 없는 적 ${g[0]} 참조`);
        else if (!allowed.includes(g[0])) err(`${where}: 범위 밖 적 ${g[0]}`);
        groups.push({ enemyId: g[0], count: g[1], interval: g[2], intervalTicks: toTicks(g[2], `${where}: 그룹 간격`), spawn: spawnIdx });
      }
      if (groups.length === 0) err(`${where}: 그룹 없음`);
      const sum = groups.reduce((s, g) => s + g.count, 0);
      if (isInt(w.count) && w.count !== sum) err(`${where}: count ${w.count} ≠ 그룹 합 ${sum}`);
      let supply = supplyFormula ? supplyFormula(n) : 0;
      if (numbered || w.supplyIncome !== undefined) {
        if (!isInt(w.supplyIncome) || w.supplyIncome < 0) err(`${where}: supplyIncome`);
        else if (supplyFormula && supplyFormula(n) !== w.supplyIncome) err(`${where}: supplyIncome ${w.supplyIncome} ≠ 공식 값 ${supplyFormula(n)} (R-03)`);
        else supply = w.supplyIncome;
      }
      const groupGapSeconds = isNum(w.groupGapSeconds) ? w.groupGapSeconds : balance.combat.groupGapSeconds;
      out.push({ wave: n, groups, supplyIncome: supply, groupGapSeconds, groupGapTicks: toTicks(groupGapSeconds, `${where}: groupGapSeconds`), count: sum });
    }
    if (out.length === 0) err(`${label}: 웨이브가 없음`);
    return out;
  };
  const waves = parseWaves(raw.waves, 'waves', balance.scope.P0EnemyIds, true);

  // ── scope 참조 ──
  for (const id of balance.scope.playtestCardIds) if (!cards.has(id)) err(`balance-config.scope.playtestCardIds: 없는 카드 ${id} 참조`);
  const m1Cards = Array.isArray(get('scope.M1CardIds')) ? strArr('scope.M1CardIds') : [];
  for (const id of m1Cards) if (!cards.has(id)) err(`balance-config.scope.M1CardIds: 없는 카드 ${id} 참조`);
  for (const id of balance.scope.M2CardIds) if (!cards.has(id)) err(`balance-config.scope.M2CardIds: 없는 카드 ${id} 참조`);
  const usableCardIds = new Set([...balance.scope.P0CardIds, ...balance.scope.playtestCardIds, ...m1Cards, ...balance.scope.M2CardIds]);
  for (const id of balance.scope.P0CardIds) {
    const c = cards.get(id);
    if (!c) err(`balance-config.scope: 없는 카드 ${id} 참조`);
    else if (c.phase !== 'P0') err(`balance-config.scope: ${id}는 P0 카드가 아님`);
  }
  for (const id of balance.scope.P0EnemyIds) if (!enemies.has(id)) err(`balance-config.scope: 없는 적 ${id} 참조`);

  // ── starter decks ──
  const starterDecks = new Map<string, { name: string; description: string; cards: DeckEntry[]; deckRule: 'prototype' | 'story' }>();
  const parseDeck = (rawDeck: unknown, label: string): string | undefined => {
    const sd = isObj(rawDeck) ? rawDeck : (err(`${label}: 객체가 아님`), {} as Obj);
    const id = typeof sd.id === 'string' ? sd.id : (err(`${label}: id 없음`), undefined);
    const cardsOut: DeckEntry[] = [];
    const seen = new Set<string>();
    for (const e of Array.isArray(sd.cards) ? sd.cards : (err(`${label}: cards 배열 없음`), [])) {
      if (!isObj(e) || typeof e.cardId !== 'string' || !isInt(e.count) || e.count <= 0) { err(`${label}: 항목 형식 오류`); continue; }
      if (!cards.has(e.cardId)) err(`${label}: 없는 카드 ${e.cardId} 참조`);
      else if (!usableCardIds.has(e.cardId)) err(`${label}: 쓸 수 있는 카드 범위 밖 ${e.cardId}`);
      if (seen.has(e.cardId)) err(`${label}: ${e.cardId} 중복 항목`);
      seen.add(e.cardId);
      cardsOut.push({ cardId: e.cardId, count: e.count });
    }
    if (id === undefined) return undefined;
    if (starterDecks.has(id)) err(`${label}: 덱 id ${id} 중복`);
    if (sd.deckRule !== undefined && sd.deckRule !== 'story' && sd.deckRule !== 'prototype') err(`${label}: deckRule은 story 또는 prototype`);
    starterDecks.set(id, { name: String(sd.name ?? id), description: typeof sd.description === 'string' ? sd.description : '', cards: cardsOut, deckRule: sd.deckRule === 'story' ? 'story' : 'prototype' });
    return id;
  };
  const defaultDeckId = parseDeck(raw.starterDeck, 'starter-deck') ?? '';
  (raw.extraDecks ?? []).forEach((d, i) => parseDeck(d, `extraDecks[${i}]`));
  const starterDeck = starterDecks.get(defaultDeckId)?.cards ?? [];
  const seenDeck = new Set([...starterDecks.values()].flatMap((d) => d.cards.map((e) => e.cardId)));

  // ── stages ──
  const stages = new Map<string, StageDef>();
  const regions: RegionDef[] = [];
  const stageEnemies = [...new Set([...balance.scope.P0EnemyIds, ...balance.scope.M1EnemyIds, ...balance.scope.M2EnemyIds])];
  const parseStage = (rs: unknown, label: string, regionId: string | null, idx: number): StageDef | null => {
    if (!isObj(rs) || typeof rs.id !== 'string') { err(`${label}: id 없음`); return null; }
    const where = `stages ${rs.id}`;
    if (stages.has(rs.id)) { err(`${where}: 중복 id`); return null; }
    const md = typeof rs.mapId === 'string' ? maps.get(rs.mapId) : undefined;
    if (!md) { err(`${where}: 없는 맵 ${String(rs.mapId)}`); return null; }
    const deckRule = rs.deckRule === 'prototype' ? 'prototype' : rs.deckRule === 'story' ? 'story' : (err(`${where}: deckRule`), 'story' as const);
    const sw = rs.waves === 'default' ? waves : parseWaves(rs.waves, `${where} waves`, stageEnemies, false, md.board.spawns.length);
    const rewardCards: DeckEntry[] = [];
    const rr = isObj(rs.firstClearReward) ? rs.firstClearReward : {};
    for (const e of Array.isArray(rr.cards) ? rr.cards : []) {
      if (!isObj(e) || typeof e.cardId !== 'string' || !isInt(e.count) || e.count <= 0) { err(`${where}: 보상 카드 형식`); continue; }
      if (!cards.has(e.cardId)) err(`${where}: 보상에 없는 카드 ${e.cardId}`);
      rewardCards.push({ cardId: e.cardId, count: e.count });
    }
    const reward: StageDef['reward'] = { cards: rewardCards };
    if (rr.deckSlots !== undefined) {
      if (!isInt(rr.deckSlots) || rr.deckSlots <= 0) err(`${where}: deckSlots`);
      else reward.deckSlots = rr.deckSlots;
    }
    if (rr.pick !== undefined) {
      const pk = isObj(rr.pick) ? rr.pick : {};
      const ids = Array.isArray(pk.cardIds) ? pk.cardIds.filter((x): x is string => typeof x === 'string') : [];
      if (ids.length < 2 || new Set(ids).size !== ids.length) err(`${where}: pick.cardIds는 서로 다른 카드 2장 이상`);
      for (const id of ids) if (!cards.has(id)) err(`${where}: pick에 없는 카드 ${id}`);
      if (!isInt(pk.count) || pk.count < 1 || pk.count >= ids.length) err(`${where}: pick.count`);
      else reward.pick = { cardIds: ids, count: pk.count };
    }
    const def: StageDef = { id: rs.id, name: typeof rs.name === 'string' ? rs.name : rs.id, regionId, order: idx, mapId: md.id, board: md.board, deckRule, waves: sw, reward, tutorial: rs.tutorial === true };
    stages.set(def.id, def);
    return def;
  };
  if (raw.stages !== undefined) {
    const rst = isObj(raw.stages) ? raw.stages : (err('stages: 객체가 아님'), {} as Obj);
    for (const [ri, rg] of (Array.isArray(rst.regions) ? rst.regions : []).entries()) {
      if (!isObj(rg) || typeof rg.id !== 'string') { err(`stages.regions[${ri}]: id 없음`); continue; }
      const ids: string[] = [];
      for (const [si, rs] of (Array.isArray(rg.stages) ? rg.stages : []).entries()) {
        const sd = parseStage(rs, `stages.regions[${ri}].stages[${si}]`, rg.id, si);
        if (sd) ids.push(sd.id);
      }
      if (!ids.length) err(`stages ${rg.id}: 스테이지 없음`);
      regions.push({ id: rg.id, name: typeof rg.name === 'string' ? rg.name : rg.id, stageIds: ids });
    }
    for (const [ti, rs] of (Array.isArray(rst.testStages) ? rst.testStages : []).entries()) parseStage(rs, `stages.testStages[${ti}]`, null, ti);
  }

  // ── 미참조(정의만 있고 아무 데서도 쓰지 않음) → 경고 ──
  const usedEnemies = new Set([...waves, ...[...stages.values()].flatMap((s) => s.waves)].flatMap((w) => w.groups.map((g) => g.enemyId)));
  for (const id of enemies.keys()) if (!usedEnemies.has(id)) warnings.push(`enemies ${id}: 어떤 웨이브에서도 쓰지 않음`);
  for (const [id, c] of cards) if (c.phase === 'P0' && !seenDeck.has(id)) warnings.push(`cards ${id}: P0 카드인데 시작 덱에 없음`);

  if (issues.length) throw new ContentError(issues);
  // ── economy ──
  let economy: Content['economy'] = null;
  if (raw.economy !== undefined) {
    const eg = isObj(raw.economy) && isObj(raw.economy.gold) ? raw.economy.gold : (err('economy: gold 없음'), {} as Obj);
    const keys = ['firstClear', 'firstClearBoss', 'retryWin', 'retryWinDailyLimit', 'starTwo', 'starThree', 'bossStarMultiplier', 'adGold', 'adGoldDailyLimit'] as const;
    const gold = {} as Record<(typeof keys)[number], number>;
    for (const k of keys) {
      const v = eg[k];
      if (!isInt(v) || (v as number) < 0) err(`economy: gold.${k} 0 이상 정수 아님`);
      gold[k] = isInt(v) ? (v as number) : 0;
    }
    const re = raw.economy as Obj;
    economy = { gold, shop: re.pack === undefined ? null : loadShop(re, cards, err) };
  }
  const content: Content = { contentVersion, economy, balance, board, encounterId, cards, enemies, waves, starterDeck, starterDecks, defaultDeckId, warnings, usableCardIds, maps, stages, regions };
  // 시작 덱은 자기 규칙(prototype = 기획서 6장, story = M1 §2, 덱 칸 시작값)을 통과해야 한다
  for (const [id, d] of starterDecks) {
    const r = checkDeck(content, d.cards, { rule: d.deckRule });
    if (!r.canDepart) issues.push(`시작 덱 ${id}: ${r.issues.map((i) => i.message).join(', ')}`);
  }
  if (issues.length) throw new ContentError(issues);
  return content;
}

/** "min(A,B+floor((wave-1)/C))" 형태만 해석한다(임의 코드 실행 없음). */
export function parseSupplyFormula(f: unknown): ((wave: number) => number) | null {
  if (typeof f !== 'string') return null;
  const m = /^min\((\d+),(\d+)\+floor\(\(wave-1\)\/(\d+)\)\)$/.exec(f.replace(/\s+/g, ''));
  if (!m) return null;
  const [cap, base, step] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (step <= 0) return null;
  return (wave) => Math.min(cap, base + Math.floor((wave - 1) / step));
}

/**
 * economy.json 상점 부분(M2 1-E1) 검증. 확률은 % 단위로 칸마다 합 100,
 * 풀 카드는 cards.json에 있고 등급이 맞아야 하며(rarityAlias 적용), 강화 표는 maxLevel 길이여야 한다.
 */
function loadShop(e: Obj, cards: ReadonlyMap<string, CardDef>, err: (m: string) => void): ShopConfig {
  const rarities = Array.isArray(e.rarities) && e.rarities.every((r) => typeof r === 'string' && r) ? (e.rarities as string[]) : (err('economy: rarities 문자열 목록 아님'), [] as string[]);
  if (new Set(rarities).size !== rarities.length) err('economy: rarities 중복');
  const known = new Set(rarities);
  const alias: Record<string, string> = {};
  if (e.rarityAlias !== undefined) {
    if (!isObj(e.rarityAlias)) err('economy: rarityAlias 객체 아님');
    else for (const [k, v] of Object.entries(e.rarityAlias)) {
      if (typeof v !== 'string' || !known.has(v)) err(`economy: rarityAlias.${k} → 알 수 없는 등급 ${String(v)}`);
      else alias[k] = v;
    }
  }
  const shopRarity = (c: CardDef) => alias[c.rarity] ?? c.rarity;

  /** 등급마다 값 하나. all이면 모든 등급이 있어야 한다. */
  const table = <T>(v: unknown, where: string, ok: (x: unknown) => boolean, all = true): Record<string, T> => {
    const out: Record<string, T> = {};
    if (!isObj(v)) { err(`economy: ${where} 객체 아님`); return out; }
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith('_')) continue;
      if (!known.has(k)) err(`economy: ${where}.${k} 알 수 없는 등급`);
      else if (!ok(x)) err(`economy: ${where}.${k} 값이 잘못됨`);
      else out[k] = x as T;
    }
    if (all) for (const r of rarities) if (!(r in out)) err(`economy: ${where}에 ${r} 없음`);
    return out;
  };
  const posInt = (x: unknown) => isInt(x) && (x as number) > 0;
  const nonNegInt = (x: unknown) => isInt(x) && (x as number) >= 0;
  /** 칸 목록: 칸마다 등급 → %(0 초과), 합 100 */
  const slotList = (v: unknown, where: string): Record<string, number>[] => {
    if (!Array.isArray(v) || v.length === 0) { err(`economy: ${where} 빈 목록`); return []; }
    return v.map((slot, i) => {
      const t = table<number>(slot, `${where}[${i}]`, (x) => isNum(x) && (x as number) > 0, false);
      const sum = Object.values(t).reduce((a, b) => a + b, 0);
      if (Math.abs(sum - 100) > 1e-9) err(`economy: ${where}[${i}] 확률 합 ${sum} ≠ 100`);
      return t;
    });
  };

  const p = isObj(e.pack) ? e.pack : (err('economy: pack 없음'), {} as Obj);
  const pool: Record<string, string[]> = {};
  const inPool = new Set<string>();
  if (!isObj(p.pool)) err('economy: pack.pool 객체 아님');
  else for (const [r, ids] of Object.entries(p.pool)) {
    if (r.startsWith('_')) continue;
    if (!known.has(r)) { err(`economy: pack.pool.${r} 알 수 없는 등급`); continue; }
    if (!Array.isArray(ids)) { err(`economy: pack.pool.${r} 목록 아님`); continue; }
    pool[r] = [];
    for (const id of ids) {
      const c = typeof id === 'string' ? cards.get(id) : undefined;
      if (!c) { err(`economy: pack.pool.${r} 카드 ${String(id)} 없음`); continue; }
      if (shopRarity(c) !== r) err(`economy: pack.pool.${r} 카드 ${id} 등급은 ${c.rarity}`);
      if (inPool.has(id as string)) err(`economy: pack.pool 카드 ${id} 중복`);
      inPool.add(id as string);
      pool[r].push(id as string);
    }
  }
  const slots = slotList(p.slots, 'pack.slots');
  const dsRaw = isObj(e.dailySingles) ? e.dailySingles : (err('economy: dailySingles 없음'), {} as Obj);
  const dsSlots = slotList(dsRaw.slots, 'dailySingles.slots');
  // 확률이 있는 등급은 뽑을 카드가 있어야 한다
  for (const [where, list] of [['pack.slots', slots], ['dailySingles.slots', dsSlots]] as const)
    list.forEach((t, i) => { for (const r of Object.keys(t)) if (!pool[r]?.length) err(`economy: ${where}[${i}] ${r} 확률이 있는데 풀이 비었음`); });
  const pity = isObj(p.pity) ? p.pity : (err('economy: pack.pity 없음'), {} as Obj);
  if (!posInt(pity.heroPacks) || !posInt(pity.legendPacks)) err('economy: pack.pity 양의 정수 아님');
  if (!posInt(p.price)) err('economy: pack.price 양의 정수 아님');
  if (!nonNegInt(p.adPackDailyLimit)) err('economy: pack.adPackDailyLimit 0 이상 정수 아님');

  const sh = isObj(e.shards) ? e.shards : (err('economy: shards 없음'), {} as Obj);
  const en = isObj(e.enhance) ? e.enhance : (err('economy: enhance 없음'), {} as Obj);
  const maxLevel = posInt(en.maxLevel) ? (en.maxLevel as number) : (err('economy: enhance.maxLevel 양의 정수 아님'), 0);
  const levelList = (x: unknown, ok: (y: unknown) => boolean) => Array.isArray(x) && x.length === maxLevel && x.every(ok);
  const goldStep = en.goldStep, effect = en.effectPerLevel;
  if (!levelList(goldStep, posInt)) err(`economy: enhance.goldStep 길이 ${maxLevel} 양의 정수 목록 아님`);
  if (!levelList(effect, (y) => isNum(y) && (y as number) >= 0)) err(`economy: enhance.effectPerLevel 길이 ${maxLevel} 목록 아님`);

  return {
    rarities, rarityAlias: alias,
    pack: {
      price: isInt(p.price) ? p.price : 0, pool, slots,
      pity: { heroPacks: isInt(pity.heroPacks) ? pity.heroPacks : 0, legendPacks: isInt(pity.legendPacks) ? pity.legendPacks : 0 },
      adPackDailyLimit: isInt(p.adPackDailyLimit) ? p.adPackDailyLimit : 0,
    },
    shards: {
      fromDuplicate: table<number>(sh.fromDuplicate, 'shards.fromDuplicate', posInt),
      craft: table<number>(sh.craft, 'shards.craft', posInt),
    },
    dailySingles: { slots: dsSlots, price: table<number>(dsRaw.price, 'dailySingles.price', posInt) },
    enhance: {
      maxLevel,
      materials: table<number[]>(en.materials, 'enhance.materials', (y) => levelList(y, posInt)),
      goldBase: table<number>(en.goldBase, 'enhance.goldBase', posInt),
      goldStep: Array.isArray(goldStep) ? (goldStep as number[]) : [],
      effectPerLevel: Array.isArray(effect) ? (effect as number[]) : [],
    },
  };
}
