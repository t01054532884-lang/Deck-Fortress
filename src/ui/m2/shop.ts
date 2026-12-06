// 2-E1 상점 화면(가로 844×390 기준). 탭 = 카드팩 · 오늘의 낱장 · 조각 (결제·보석 탭 없음, 명세 §8).
// 광고 버튼은 §6.4대로 숨긴다(2-E6·E7 광고 래퍼가 생기기 전까지 자리째 없음).
// 수치는 모두 economy.json(shopConfig)·프로필에서 읽는다. 사기·만들기는 1팀 1-E3~E5가 오면 앱이 연결한다.
import type { ProfileData } from '../../core/api';
import type { ShopConfig } from '../../content/types';
import { cardArtUrl } from '../art';
import { cardInfo } from '../cardInfo';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

export type ShopTab = 'pack' | 'singles' | 'shards';
export const SHOP_TABS: { id: ShopTab; name: string }[] = [
  { id: 'pack', name: '카드팩' }, { id: 'singles', name: '오늘의 낱장' }, { id: 'shards', name: '조각' },
];

export interface ShopActions {
  onBack(): void;
  onTab(tab: ShopTab): void;
  /** 확률 보기(사기 전에 열 수 있어야 함, §2.4). 없으면 버튼을 그리지 않는다 */
  onOdds?(): void;
  onBuyPack(): void;
  onBuySingle(slot: number): void;
  onCraft(cardId: string): void;
}

/** 화면 숫자(골드는 99,999까지 보임, §1) */
export const num = (n: number): string => (n > 99999 ? '99,999+' : n.toLocaleString('ko-KR'));

/** 천장까지 남은 팩 수. pityHero·pityLegend = 영웅(또는 전설)·전설 없이 이어서 연 팩 수 */
export function pityLeft(p: ProfileData, cfg: ShopConfig): { hero: number; legend: number } {
  const pk = p.pack ?? { opened: 0, pityHero: 0, pityLegend: 0, rng: 0 };
  return {
    hero: Math.max(1, cfg.pack.pity.heroPacks - pk.pityHero),
    legend: Math.max(1, cfg.pack.pity.legendPacks - pk.pityLegend),
  };
}

export function pityText(p: ProfileData, cfg: ShopConfig): string {
  const l = pityLeft(p, cfg);
  return `영웅 보장까지 ${l.hero}팩 · 전설 보장까지 ${l.legend}팩`;
}

/** 칸 확률표의 등급 이름(한 등급이면 그 이름, 여럿이면 "영웅 또는 전설") */
const slotRarity = (t: Readonly<Record<string, number>>, order: readonly string[]): string[] => order.filter((r) => (t[r] ?? 0) > 0);

export function renderShop(p: ProfileData, cfg: ShopConfig, today: string, tab: ShopTab, act: ShopActions): HTMLElement {
  const gold = p.wallet?.gold ?? 0;
  const shards = p.shards ?? 0;
  const root = h('div', { cls: 'm1screen shop' });

  const tabs = h('div', { cls: 'rtabs' }, ...SHOP_TABS.map((t) => {
    const b = h('button', { cls: t.id === tab ? 'on' : '', textContent: t.name, onclick: () => { if (t.id !== tab) act.onTab(t.id); } });
    b.setAttribute('aria-pressed', String(t.id === tab));
    return b;
  }));
  const wallet = h('div', { cls: 'swallet' },
    h('span', { cls: 'sgold', title: '골드' }, h('i', { cls: 'scoin' }), num(gold)),
    h('span', { cls: 'sshard', title: '조각' }, h('i', { cls: 'sgem' }), num(shards)));
  root.append(h('header', { cls: 'm1top' },
    h('button', { cls: 'm1back', textContent: '‹ 지도', onclick: () => act.onBack() }),
    h('b', { cls: 'm1title', textContent: '상점' }), tabs, h('span', { cls: 'm1grow' }), wallet));

  const body = h('div', { cls: 'sbody' });
  if (tab === 'pack') body.append(packTab(p, cfg, gold, act));
  else if (tab === 'singles') body.append(singlesTab(p, cfg, today, gold, act));
  else body.append(shardsTab(p, cfg, shards, act));
  root.append(body);
  return root;
}

function packTab(p: ProfileData, cfg: ShopConfig, gold: number, act: ShopActions): HTMLElement {
  const price = cfg.pack.price;
  const n = cfg.pack.slots.length;
  const last = cfg.pack.slots[n - 1] ?? {};
  const guard = slotRarity(last, cfg.rarities)[0] ?? '';
  const can = gold >= price;
  const backs = h('div', { cls: 'spackart' }, ...Array.from({ length: n }, (_, i) => h('span', { cls: `sback${i === n - 1 ? ' guard' : ''}` })));
  const buy = h('button', { cls: 'primary sbuy', disabled: !can, onclick: () => act.onBuyPack() },
    h('i', { cls: 'scoin' }), can ? `골드 ${num(price)}으로 열기` : `골드가 모자라요 (${num(gold)}/${num(price)})`);
  const box = h('section', { cls: 'spack' },
    backs,
    h('div', { cls: 'spackinfo' },
      h('b', { cls: 'sname', textContent: '골드 카드팩' }),
      h('span', { textContent: `카드 ${n}장 · ${n}번째 칸은 ${guard} 이상` }),
      h('span', { cls: 'spity', textContent: pityText(p, cfg) }),
      h('div', { cls: 'srow' },
        ...(act.onOdds ? [h('button', { cls: 'sodds', textContent: '확률 보기', onclick: () => act.onOdds!() })] : []),
        buy)));
  // 광고 무료 팩(AD-2) 자리: §6.4 숨김 — 2-E7에서 adsAvailable()일 때만 이 아래 줄에 붙인다
  return box;
}

function singlesTab(p: ProfileData, cfg: ShopConfig, today: string, gold: number, act: ShopActions): HTMLElement {
  const ds = cfg.dailySingles;
  const daily = p.daily && p.daily.date === today ? p.daily.singles : [];
  const wrap = h('section', { cls: 'ssingles' });
  ds.slots.forEach((t, i) => {
    const rs = slotRarity(t, cfg.rarities);
    const s = daily[i];
    const ci = s ? cardInfo(s.cardId) : null;
    const r = ci?.rarity === '기본' ? '일반' : ci?.rarity;
    const price = r ? ds.price[r] ?? 0 : 0;
    const priceLabel = r ? `골드 ${num(price)}` : rs.map((x) => `${num(ds.price[x] ?? 0)}`).join(' / ');
    const art = s ? cardArtUrl(s.cardId) : undefined;
    const tile = h('div', { cls: `ssingle${s ? '' : ' empty'}${r === '전설' ? ' legend' : ''}${s?.bought ? ' bought' : ''}` },
      h('span', { cls: 'srar', textContent: r ?? rs.join(' 또는 ') }),
      h('span', { cls: 'scard' }, s ? h('b', { textContent: ci!.name }) : h('span', { cls: 'smuted', textContent: '오늘의 카드 준비 중' })),
      h('button', {
        cls: 'primary', disabled: !s || s.bought || gold < price,
        onclick: () => act.onBuySingle(i),
      }, ...(s?.bought ? ['오늘 샀어요'] : [h('i', { cls: 'scoin' }), s ? `${priceLabel}` : `골드 ${priceLabel}`])));
    if (art) tile.style.setProperty('--art', `url("${art}")`);
    wrap.append(tile);
  });
  return h('div', { cls: 'scol' }, wrap,
    h('p', { cls: 'snote', textContent: '칸마다 하루 1장만 살 수 있어요. 자정에 바뀌어요.' }));
}

function shardsTab(p: ProfileData, cfg: ShopConfig, shards: number, act: ShopActions): HTMLElement {
  const craft = cfg.shards.craft;
  const ids = cfg.rarities.flatMap((r) => (cfg.pack.pool[r] ?? []).map((id) => ({ id, r })));
  let sel = '';
  const bar = h('div', { cls: 'scraft' });
  const grid = h('div', { cls: 'cgrid sgrid' });
  const tiles = ids.map(({ id, r }) => {
    const ci = cardInfo(id);
    const owned = p.collection[id] ?? 0;
    const art = cardArtUrl(id);
    const b = h('button', { cls: `ctile ${owned > 0 ? 'owned' : 'missing'}${r === '전설' ? ' legend' : ''}`, onclick: () => { sel = id; paint(); } },
      h('span', { cls: 'dcost', textContent: String(ci.cost) }),
      h('span', { cls: 'cname', textContent: ci.name }),
      h('span', { cls: 'cfoot', textContent: `${r} · 조각 ${num(craft[r] ?? 0)}` }));
    if (art) b.style.setProperty('--art', `url("${art}")`);
    b.dataset.card = id;
    return b;
  });
  grid.append(...tiles);
  const paint = (): void => {
    for (const t of tiles) t.classList.toggle('picked', t.dataset.card === sel);
    const hit = ids.find((x) => x.id === sel);
    bar.replaceChildren();
    if (!hit) {
      bar.append(h('span', { cls: 'smuted', textContent: `만들 카드를 골라 주세요 · ${cfg.rarities.map((r) => `${r} ${num(craft[r] ?? 0)}`).join(' · ')}` }));
      return;
    }
    const cost = craft[hit.r] ?? 0;
    bar.append(
      h('b', { textContent: cardInfo(hit.id).name }),
      h('span', { cls: 'smuted', textContent: `가진 장수 ${p.collection[hit.id] ?? 0}` }),
      h('span', { cls: 'm1grow' }),
      h('button', { cls: 'primary', disabled: shards < cost, onclick: () => act.onCraft(hit.id) },
        h('i', { cls: 'sgem' }), shards < cost ? `조각이 모자라요 (${num(shards)}/${num(cost)})` : `조각 ${num(cost)}으로 만들기`));
  };
  paint();
  return h('div', { cls: 'scol' }, bar, grid);
}
