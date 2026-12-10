// 2-C2 보스 고르기 보상 화면(가로 844×390 기준). 데이터 = StageCompletion.pick 또는 StageInfo.reward.pick(고르기 대기 중).
// 카드 3장을 앞면으로 나란히 보여 주고, 탭해서 하나 고른 뒤 "받기" → 확인 1번(고른 뒤 바꿀 수 없음) → onChosen.
// 고르는 판정·지급은 코어 storyService.choosePick(앱이 부름).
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

/** 받침 있으면 "을", 없으면 "를" */
const eul = (w: string): string => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '을' : '를'; };

export interface PickRewardInfo {
  stageId: string;
  stageName: string;
  count: number;
  cards: { cardId: string; name: string }[];
}

export interface PickRewardActions {
  /** 확인까지 끝난 뒤(앱이 choosePick·저장) */
  onChosen(cardIds: string[]): void;
  /** 나중에 고르기(고르기 대기로 남음 — 지도에서 다시 열림) */
  onLater(): void;
}

export function renderPickReward(info: PickRewardInfo, act: PickRewardActions): HTMLElement {
  let picked: string | null = null;
  const root = h('div', { cls: 'm1screen pickreward' });
  const go = h('button', { cls: 'primary', textContent: '카드를 골라 주세요', disabled: true });
  const cards = info.cards.map((c) => {
    const ci = cardInfo(c.cardId);
    const art = cardArtUrl(c.cardId);
    const b = h('button', { cls: 'pkcard', onclick: () => { picked = c.cardId; paint(); } },
      h('span', { cls: 'dcost', textContent: String(ci.cost) }),
      h('div', { cls: 'pkart' }, ...(art ? [h('img', { src: art, alt: '' })] : [h('span', { textContent: c.name.slice(0, 1) })])),
      h('b', { textContent: c.name }),
      h('span', { cls: 'pktype', textContent: ci.type }),
      h('span', { cls: 'pkeff', textContent: ci.effect }));
    applyCardFrame(b, c.cardId);
    b.dataset.card = c.cardId;
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', `${c.name} — ${ci.type}, 보급 ${ci.cost}`);
    return b;
  });

  function paint(): void {
    for (const b of cards) {
      const on = b.dataset.card === picked;
      b.classList.toggle('picked', on);
      b.setAttribute('aria-pressed', String(on));
    }
    const name = info.cards.find((c) => c.cardId === picked)?.name;
    go.disabled = !picked;
    go.textContent = name ? `${name} 받기` : '카드를 골라 주세요';
  }

  // 확인 1번: 화면 안 작은 창(오버레이를 쓰지 않아 전투 화면 오버레이와 겹치지 않음)
  const ask = h('div', { cls: 'pkask', hidden: true });
  go.onclick = () => {
    if (!picked) return;
    const name = info.cards.find((c) => c.cardId === picked)?.name ?? picked;
    ask.replaceChildren(h('div', { cls: 'pkaskbox' },
      h('b', { textContent: `${name}${eul(name)} 받을까요?` }),
      h('p', { textContent: '고른 뒤에는 다른 카드로 바꿀 수 없어요.' }),
      h('div', { cls: 'btnrow2' },
        h('button', { textContent: '다시 고르기', onclick: () => { ask.hidden = true; } }),
        h('button', { cls: 'primary', textContent: '받기', onclick: () => { ask.hidden = true; act.onChosen([picked!]); } }))));
    ask.hidden = false;
  };

  root.append(
    h('header', { cls: 'm1top' },
      h('b', { cls: 'm1title', textContent: `${info.stageId} ${info.stageName} — 보스 보상` }),
      h('span', { cls: 'm1grow' }),
      h('button', { textContent: '나중에 고르기', onclick: () => act.onLater() })),
    h('div', { cls: 'pkbody' },
      h('div', { cls: 'pkhint', textContent: `${info.cards.length}장 중 ${info.count}장을 골라요. 탭하면 고르고, 아래 버튼으로 받아요.` }),
      h('div', { cls: 'pkcards' }, ...cards),
      h('div', { cls: 'pkbtns' }, go)),
    ask);
  paint();
  return root;
}
