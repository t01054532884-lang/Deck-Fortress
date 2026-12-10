// 2-C 덱 편집 화면(가로 844×390 기준). 왼쪽 = 지금 덱(탭하면 1장 빼기), 오른쪽 = 컬렉션(탭하면 1장 넣기).
// 저장 덱 전환·이름 바꾸기·"사용 중" 지정. 규칙 위반 이유는 코어 storyService.checkDeck의 issues[].message 그대로.
// 프로필은 코어가 새 객체로 돌려준다(setDeck/renameDeck/setActiveDeck) → 바뀔 때마다 onChange로 저장.
import type { CollectionCard, DeckCardEntry, ProfileData, StoryService } from '../../core/api';
import { cardArtUrl } from '../art';
import { applyCardFrame } from '../cardFrame';
import { cardInfo } from '../cardInfo';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

/** 같은 카드 최대 장수(story 규칙). 넣기 버튼을 미리 막는 데만 쓰고, 판정은 checkDeck이 한다. */
const MAX_COPIES = 2;
const KIND_NAME: Record<CollectionCard['kind'], string> = { tower: '타워', construction: '건설', tactic: '전술', support: '지원', trap: '덫' };

export interface DeckEditActions {
  /** 프로필이 바뀔 때마다(자동 저장) */
  onChange(p: ProfileData): void;
  onBack(): void;
  notify(msg: string): void;
}

const countOf = (cards: readonly DeckCardEntry[], id: string): number => cards.filter((e) => e.cardId === id).reduce((a, e) => a + e.count, 0);
const totalOf = (cards: readonly DeckCardEntry[]): number => cards.reduce((a, e) => a + e.count, 0);
const withDelta = (cards: readonly DeckCardEntry[], id: string, d: number): DeckCardEntry[] =>
  countOf(cards, id) ? cards.map((e) => (e.cardId === id ? { cardId: id, count: e.count + d } : e)).filter((e) => e.count > 0) : [...cards, { cardId: id, count: d }];

/** fresh = 방금 보상으로 받은 카드(오른쪽 컬렉션에서 "새 카드"로 표시하고 앞쪽에 둔다) */
export function renderDeckEdit(start: ProfileData, story: StoryService, act: DeckEditActions, fresh: readonly string[] = []): HTMLElement {
  let profile = start;
  let cur = profile.activeDeck;
  const root = h('div', { cls: 'm1screen deckedit' });
  const set = (p: ProfileData) => { profile = p; act.onChange(p); paint(); };

  const tile = (id: string, extra: string, onclick: () => void, cls = ''): HTMLButtonElement => {
    const ci = cardInfo(id);
    const art = cardArtUrl(id);
    const b = h('button', { cls: `dtile ${cls}${ci.rarity === '전설' ? ' legend' : ''}`, onclick },
      h('span', { cls: 'dcost', textContent: String(ci.cost) }),
      h('span', { cls: 'dname', textContent: ci.name }),
      h('span', { cls: 'dtype', textContent: ci.type }),
      h('span', { cls: 'dcount', textContent: extra }));
    applyCardFrame(b, id);
    const dots = levelDots(profile.enhance?.[id]?.level ?? 0);
    if (dots) b.append(dots);
    if (art) b.style.backgroundImage = `linear-gradient(180deg, rgba(14,18,24,.62), rgba(14,18,24,.9) 75%), url("${art}")`;
    b.dataset.card = id;
    return b;
  };

  function paint(): void {
    const d = profile.decks[cur]!;
    const check = story.checkDeck(profile, d.cards);
    const coll = story.listCollection(profile);

    const tabs = h('div', { cls: 'dtabs' }, ...profile.decks.map((k, i) => h('button', {
      cls: (i === cur ? 'on ' : '') + (i === profile.activeDeck ? 'active' : ''),
      textContent: `${i + 1}${i === profile.activeDeck ? ' ✓' : ''}`,
      title: k.name,
      onclick: () => { cur = i; paint(); },
    })));
    const name = h('input', { cls: 'dname-in', value: d.name, maxLength: 12, placeholder: `덱 ${cur + 1}`,
      onchange: () => set(story.renameDeck(profile, cur, name.value)) });
    const useBtn = h('button', {
      cls: cur === profile.activeDeck ? 'dinuse' : 'primary',
      textContent: cur === profile.activeDeck ? '사용 중' : '이 덱 사용',
      disabled: cur === profile.activeDeck,
      onclick: () => { set(story.setActiveDeck(profile, cur)); act.notify(`"${d.name}"을(를) 출전 덱으로 정했어요`); },
    });
    const top = h('header', { cls: 'm1top' },
      h('button', { cls: 'm1back', textContent: '‹ 지도', onclick: () => act.onBack() }),
      h('b', { cls: 'm1title', textContent: '덱 편집' }),
      tabs, name,
      h('span', { cls: 'dslots' + (check.total === check.slots ? ' ok' : ' bad'), textContent: `${check.total}/${check.slots}칸` }),
      h('span', { cls: 'm1grow' }),
      useBtn);

    // 왼쪽: 지금 덱(비용 순). 탭 = 1장 빼기
    const ids = d.cards.filter((e) => e.count > 0).map((e) => e.cardId).sort((a, b) => cardInfo(a).cost - cardInfo(b).cost || a.localeCompare(b));
    const list = h('div', { cls: 'dlist' },
      ...ids.map((id) => {
        const n = countOf(d.cards, id);
        return tile(id, `×${n}  − 빼기`, () => set(story.setDeck(profile, cur, withDelta(d.cards, id, -1))),
          'indeck' + (check.issues.some((i) => i.cardId === id) ? ' over' : ''));
      }),
      ...(ids.length ? [] : [h('div', { cls: 'dempty', textContent: '오른쪽 컬렉션에서 카드를 탭해 넣으세요' })]));
    const rule = h('div', { cls: 'drules ' + (check.canStart ? 'ok' : 'bad') },
      ...(check.issues.length ? check.issues.map((i) => h('div', { textContent: `⊘ ${i.message}` })) : [h('div', { textContent: '✓ 이 덱으로 출전할 수 있어요' })]));

    // 오른쪽: 가진 카드(비용 순). 탭 = 1장 넣기(칸·가진 장수·같은 카드 한도 안에서)
    const isNew = (id: string) => fresh.includes(id);
    const owned = coll.filter((c) => c.owned > 0).sort((a, b) => Number(isNew(b.cardId)) - Number(isNew(a.cardId)) || a.cost - b.cost || a.cardId.localeCompare(b.cardId));
    const grid = h('div', { cls: 'dcoll' }, ...owned.map((c) => {
      const inDeck = countOf(d.cards, c.cardId);
      const cap = Math.min(c.owned, MAX_COPIES);
      return tile(c.cardId, `가짐 ${c.owned} · 덱 ${inDeck}`, () => {
        if (inDeck >= c.owned) return act.notify(`${c.name}: 가진 ${c.owned}장을 모두 넣었어요`);
        if (inDeck >= MAX_COPIES) return act.notify(`같은 카드는 ${MAX_COPIES}장까지예요`);
        if (totalOf(d.cards) >= check.slots) return act.notify(`덱 칸 ${check.slots}칸이 가득 찼어요 — 왼쪽에서 먼저 빼세요`);
        set(story.setDeck(profile, cur, withDelta(d.cards, c.cardId, 1)));
      }, (inDeck >= cap ? 'full' : '') + (isNew(c.cardId) ? ' fresh' : ''));
    }));
    const ownedKinds = owned.length;
    const ownedTotal = owned.reduce((a, c) => a + c.owned, 0);

    root.replaceChildren(top, h('div', { cls: 'dbody' },
      h('section', { cls: 'dleft' }, h('div', { cls: 'dhead', textContent: `덱 — ${d.name}` }), list, rule),
      h('section', { cls: 'dright' }, h('div', { cls: 'dhead', textContent: `가진 카드 ${ownedKinds}종 ${ownedTotal}장 — 탭하면 덱에 넣기` }), grid)));
  }
  paint();
  return root;
}

export { KIND_NAME };

/** 카드 테 점(강화 단계). 숫자는 상세에서만(명세 §5.2) */
export function levelDots(level: number): HTMLElement | null {
  if (!level) return null;
  const el = h('span', { cls: 'elv', textContent: '●'.repeat(level), title: `강화 ${level}단계` });
  el.setAttribute('aria-label', `강화 ${level}단계`);
  return el;
}

