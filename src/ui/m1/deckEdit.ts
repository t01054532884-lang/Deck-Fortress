// 2-C 덱 편집 화면(가로 844×390 기준). 왼쪽 = 지금 덱(탭하면 1장 빼기), 오른쪽 = 컬렉션(탭하면 1장 넣기).
// 저장 덱 3개 전환·이름 바꾸기·"사용 중" 지정. 규칙 위반 이유를 왼쪽 아래에 보여 주고, 위반이면 출전 불가로 표시.
// 규칙 검사는 지금 목업(storyDeckIssues) — 1팀 1-B "story" 모드 checkDeck이 오면 그 issues[].message로 바꾼다.
import { cardArtUrl } from '../art';
import { cardInfo } from '../cardInfo';
import type { CardCounts, ProfileView } from './mock';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

/** 명세 §2 story 규칙 값(1팀 balance-config deck.* 로 바뀐다) */
export const STORY_RULES = { maxCopies: 2, maxLegendary: 1 };

export interface DeckIssueView { code: string; message: string; cardId?: string }

const rarity = (id: string): string => (cardInfo(id) as { rarity?: string }).rarity ?? '';
const total = (c: CardCounts): number => Object.values(c).reduce((a, n) => a + n, 0);

/** 목업 story 규칙 검사: 정확한 크기·같은 카드 2·전설 1·가진 장수. 문구는 명세 §2 그대로. */
export function storyDeckIssues(deck: CardCounts, owned: CardCounts, slots: number): DeckIssueView[] {
  const out: DeckIssueView[] = [];
  const n = total(deck);
  if (n !== slots) out.push({ code: 'deck_size_mismatch', message: `덱은 정확히 ${slots}장이어야 해요 (지금 ${n}장)` });
  let legend = 0;
  for (const [id, k] of Object.entries(deck)) {
    if (k <= 0) continue;
    const name = cardInfo(id).name;
    if (k > (owned[id] ?? 0)) out.push({ code: 'not_owned', cardId: id, message: `${name}: 가진 장수보다 많이 넣었어요 (가짐 ${owned[id] ?? 0}장)` });
    if (k > STORY_RULES.maxCopies) out.push({ code: 'too_many_copies', cardId: id, message: `${name}: 같은 카드는 최대 ${STORY_RULES.maxCopies}장 (${k}장)` });
    if (rarity(id) === '전설') legend += k;
  }
  if (legend > STORY_RULES.maxLegendary) out.push({ code: 'too_many_legendary', message: `전설 카드는 덱에 ${STORY_RULES.maxLegendary}장까지예요 (${legend}장)` });
  return out;
}

export interface DeckEditActions {
  /** 바뀔 때마다 부른다(자동 저장) */
  onChange(p: ProfileView): void;
  onBack(): void;
  notify(msg: string): void;
}

const byCost = (a: string, b: string): number => cardInfo(a).cost - cardInfo(b).cost || a.localeCompare(b);

export function renderDeckEdit(profile: ProfileView, act: DeckEditActions): HTMLElement {
  let cur = profile.activeDeck;
  const root = h('div', { cls: 'm1screen deckedit' });

  const tile = (id: string, n: number, extra: string, onclick: () => void, cls = ''): HTMLButtonElement => {
    const ci = cardInfo(id);
    const art = cardArtUrl(id);
    const b = h('button', { cls: `dtile ${cls}`, onclick },
      h('span', { cls: 'dcost', textContent: String(ci.cost) }),
      h('span', { cls: 'dname', textContent: ci.name }),
      h('span', { cls: 'dtype', textContent: ci.type }),
      h('span', { cls: 'dcount', textContent: extra }));
    if (art) b.style.backgroundImage = `linear-gradient(180deg, rgba(14,18,24,.62), rgba(14,18,24,.9) 75%), url("${art}")`;
    b.dataset.card = id;
    b.dataset.n = String(n);
    return b;
  };

  function paint(): void {
    const d = profile.decks[cur]!;
    const n = total(d.cards);
    const issues = storyDeckIssues(d.cards, profile.collection, profile.deckSlots);
    const change = () => { act.onChange(profile); paint(); };

    const tabs = h('div', { cls: 'dtabs' }, ...profile.decks.map((k, i) => h('button', {
      cls: (i === cur ? 'on ' : '') + (i === profile.activeDeck ? 'active' : ''),
      textContent: `${i + 1}${i === profile.activeDeck ? ' ✓' : ''}`,
      title: k.name,
      onclick: () => { cur = i; paint(); },
    })));
    const name = h('input', { cls: 'dname-in', value: d.name, maxLength: 12, placeholder: `덱 ${cur + 1}`,
      onchange: () => { d.name = name.value.trim() || `덱 ${cur + 1}`; change(); } });
    const useBtn = h('button', {
      cls: cur === profile.activeDeck ? 'dinuse' : 'primary',
      textContent: cur === profile.activeDeck ? '사용 중' : '이 덱 사용',
      disabled: cur === profile.activeDeck,
      onclick: () => { profile.activeDeck = cur; change(); act.notify(`"${d.name}"을(를) 출전 덱으로 정했어요`); },
    });
    const top = h('header', { cls: 'm1top' },
      h('button', { cls: 'm1back', textContent: '‹ 지도', onclick: () => act.onBack() }),
      h('b', { cls: 'm1title', textContent: '덱 편집' }),
      tabs, name,
      h('span', { cls: 'dslots' + (n === profile.deckSlots ? ' ok' : ' bad'), textContent: `${n}/${profile.deckSlots}칸` }),
      h('span', { cls: 'm1grow' }),
      useBtn);

    // 왼쪽: 지금 덱(비용 순). 탭 = 1장 빼기
    const ids = Object.keys(d.cards).filter((id) => (d.cards[id] ?? 0) > 0).sort(byCost);
    const list = h('div', { cls: 'dlist' },
      ...ids.map((id) => tile(id, d.cards[id]!, `×${d.cards[id]}  − 빼기`, () => {
        d.cards[id] = (d.cards[id] ?? 0) - 1;
        if (d.cards[id]! <= 0) delete d.cards[id];
        change();
      }, 'indeck' + ((d.cards[id] ?? 0) > (profile.collection[id] ?? 0) ? ' over' : ''))),
      ...(ids.length ? [] : [h('div', { cls: 'dempty', textContent: '오른쪽 컬렉션에서 카드를 탭해 넣으세요' })]));
    const rule = h('div', { cls: 'drules ' + (issues.length ? 'bad' : 'ok') },
      ...(issues.length ? issues.map((i) => h('div', { textContent: `⊘ ${i.message}` })) : [h('div', { textContent: '✓ 이 덱으로 출전할 수 있어요' })]));

    // 오른쪽: 컬렉션(가진 카드만, 비용 순). 탭 = 1장 넣기(칸·가진 장수·같은 카드 한도 안에서)
    const owned = Object.keys(profile.collection).filter((id) => (profile.collection[id] ?? 0) > 0).sort(byCost);
    const coll = h('div', { cls: 'dcoll' }, ...owned.map((id) => {
      const have = profile.collection[id]!;
      const inDeck = d.cards[id] ?? 0;
      const cap = Math.min(have, STORY_RULES.maxCopies);
      return tile(id, inDeck, `가짐 ${have} · 덱 ${inDeck}`, () => {
        if (inDeck >= have) return act.notify(`${cardInfo(id).name}: 가진 ${have}장을 모두 넣었어요`);
        if (inDeck >= STORY_RULES.maxCopies) return act.notify(`같은 카드는 ${STORY_RULES.maxCopies}장까지예요`);
        if (total(d.cards) >= profile.deckSlots) return act.notify(`덱 칸 ${profile.deckSlots}칸이 가득 찼어요 — 왼쪽에서 먼저 빼세요`);
        d.cards[id] = inDeck + 1;
        change();
      }, inDeck >= cap ? 'full' : '');
    }));

    root.replaceChildren(top, h('div', { cls: 'dbody' },
      h('section', { cls: 'dleft' }, h('div', { cls: 'dhead', textContent: `덱 — ${d.name}` }), list, rule),
      h('section', { cls: 'dright' }, h('div', { cls: 'dhead', textContent: `컬렉션 (${Object.keys(profile.collection).length}종 ${total(profile.collection)}장) — 탭하면 덱에 넣기` }), coll)));
  }
  paint();
  return root;
}
