// docs/gdd/data JSON → 검증된 Content. 잘못된 데이터는 ContentError로 모아서 한 번에 알린다.
import type { Cell } from '../core/api';
import type {
  BalanceConfig, BoardDef, CardDef, CardKind, Content, ContentPhase, DamageType,
  AdjacentEffect, DeckEntry, EnemyDef, RawContent, TacticEffect, WaveDef, WaveGroup,
} from './types';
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
const PHASES: ContentPhase[] = ['P0', 'P1', 'P2'];
const DAMAGE_TYPES: DamageType[] = ['physical', 'fire', 'cold', 'poison'];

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
    scope: { P0CardIds: strArr('scope.P0CardIds'), P0EnemyIds: strArr('scope.P0EnemyIds'), playtestCardIds: Array.isArray(get('scope.playtestCardIds')) ? strArr('scope.playtestCardIds') : [] },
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
      rarity: String(c.rarity ?? ''), effect: String(c.effect ?? ''),
    };
    const parseAdj = (raw: unknown, label: string): AdjacentEffect | undefined => {
      if (raw === undefined) return undefined;
      if (!isObj(raw) || typeof raw.name !== 'string' || (raw.stat !== 'damage' && raw.stat !== 'interval')) { err(`${where}: ${label} 형식(name, stat=damage|interval)`); return undefined; }
      const eff: AdjacentEffect = { name: raw.name, stat: raw.stat };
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
        if (raw.condition !== 'differentAttackTower') err(`${where}: ${label}.condition 알 수 없음`);
        else eff.condition = raw.condition;
      }
      if (eff.multiplier === undefined && eff.byDistinctTowerKinds === undefined) err(`${where}: ${label}에 multiplier 또는 byDistinctTowerKinds 필요`);
      return eff;
    };
    const adj = parseAdj(c.adjacentEffect, 'adjacentEffect');
    if (adj) def.adjacentEffect = adj;
    const selfAdj = parseAdj(c.selfAdjacentEffect, 'selfAdjacentEffect');
    if (selfAdj) def.selfAdjacentEffect = selfAdj;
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
    enemies.set(e.id, {
      id: e.id, name: String(e.name ?? e.id), phase: PHASES.includes(e.phase as ContentPhase) ? (e.phase as ContentPhase) : 'P2',
      hp: e.hp, speed: e.speed, armor: e.armor, leak: e.leak, slowMultiplier: e.slowMultiplier,
    });
  }

  // ── waves ──
  const waves: WaveDef[] = [];
  if (!Array.isArray(raw.waves)) err('waves: 배열 아님');
  for (const [i, w] of (Array.isArray(raw.waves) ? raw.waves : []).entries()) {
    if (!isObj(w) || !isInt(w.wave)) { err(`waves[${i}]: wave 번호 없음`); continue; }
    const where = `waves ${w.wave}`;
    if (w.wave !== i + 1) err(`${where}: 웨이브 번호는 1부터 연속이어야 함(위치 ${i + 1})`);
    const groups: WaveGroup[] = [];
    for (const g of Array.isArray(w.groups) ? w.groups : []) {
      if (!Array.isArray(g) || typeof g[0] !== 'string' || !isInt(g[1]) || g[1] <= 0 || !isNum(g[2]) || g[2] < 0) { err(`${where}: 그룹 형식 [enemyId,count,interval] 오류`); continue; }
      if (!enemies.has(g[0])) err(`${where}: 없는 적 ${g[0]} 참조`);
      else if (!balance.scope.P0EnemyIds.includes(g[0])) err(`${where}: P0 범위 밖 적 ${g[0]}`);
      groups.push({ enemyId: g[0], count: g[1], interval: g[2], intervalTicks: toTicks(g[2], `${where}: 그룹 간격`) });
    }
    if (groups.length === 0) err(`${where}: 그룹 없음`);
    const sum = groups.reduce((s, g) => s + g.count, 0);
    if (isInt(w.count) && w.count !== sum) err(`${where}: count ${w.count} ≠ 그룹 합 ${sum}`);
    if (!isInt(w.supplyIncome) || w.supplyIncome < 0) err(`${where}: supplyIncome`);
    else if (supplyFormula && supplyFormula(w.wave) !== w.supplyIncome) err(`${where}: supplyIncome ${w.supplyIncome} ≠ 공식 값 ${supplyFormula(w.wave)} (R-03)`);
    const groupGapSeconds = isNum(w.groupGapSeconds) ? w.groupGapSeconds : balance.combat.groupGapSeconds;
    waves.push({
      wave: w.wave, groups, supplyIncome: isInt(w.supplyIncome) ? w.supplyIncome : 0,
      groupGapSeconds, groupGapTicks: toTicks(groupGapSeconds, `${where}: groupGapSeconds`), count: sum,
    });
  }
  if (waves.length === 0) err('waves: 웨이브가 없음');

  // ── scope 참조 ──
  for (const id of balance.scope.playtestCardIds) if (!cards.has(id)) err(`balance-config.scope.playtestCardIds: 없는 카드 ${id} 참조`);
  const usableCardIds = new Set([...balance.scope.P0CardIds, ...balance.scope.playtestCardIds]);
  for (const id of balance.scope.P0CardIds) {
    const c = cards.get(id);
    if (!c) err(`balance-config.scope: 없는 카드 ${id} 참조`);
    else if (c.phase !== 'P0') err(`balance-config.scope: ${id}는 P0 카드가 아님`);
  }
  for (const id of balance.scope.P0EnemyIds) if (!enemies.has(id)) err(`balance-config.scope: 없는 적 ${id} 참조`);

  // ── starter decks ──
  const starterDecks = new Map<string, { name: string; description: string; cards: DeckEntry[] }>();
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
    starterDecks.set(id, { name: String(sd.name ?? id), description: typeof sd.description === 'string' ? sd.description : '', cards: cardsOut });
    return id;
  };
  const defaultDeckId = parseDeck(raw.starterDeck, 'starter-deck') ?? '';
  (raw.extraDecks ?? []).forEach((d, i) => parseDeck(d, `extraDecks[${i}]`));
  const starterDeck = starterDecks.get(defaultDeckId)?.cards ?? [];
  const seenDeck = new Set([...starterDecks.values()].flatMap((d) => d.cards.map((e) => e.cardId)));

  // ── 미참조(정의만 있고 아무 데서도 쓰지 않음) → 경고 ──
  const usedEnemies = new Set(waves.flatMap((w) => w.groups.map((g) => g.enemyId)));
  for (const id of enemies.keys()) if (!usedEnemies.has(id)) warnings.push(`enemies ${id}: 어떤 웨이브에서도 쓰지 않음`);
  for (const [id, c] of cards) if (c.phase === 'P0' && !seenDeck.has(id)) warnings.push(`cards ${id}: P0 카드인데 시작 덱에 없음`);

  if (issues.length) throw new ContentError(issues);
  const content: Content = { contentVersion, balance, board, encounterId, cards, enemies, waves, starterDeck, starterDecks, defaultDeckId, warnings, usableCardIds };
  // 시작 덱은 출발 규칙(6장)을 통과해야 한다
  for (const [id, d] of starterDecks) {
    const r = checkDeck(content, d.cards);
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
