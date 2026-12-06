// 2-D 컬렉션 화면(가로 844×390 기준). 데이터 = 코어 storyService.listCollection(profile):
// 가진 카드는 그림·장수, 아직 없는 카드는 실루엣 + "지역 1-x 보상". 카드를 탭하면 오른쪽에 자세히.
import type { CollectionCard } from '../../core/api';
import { cardArtUrl } from '../art';
import { KIND_NAME } from './deckEdit';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const k of kids) el.append(k);
  return el;
}

export interface CollectionActions {
  onBack(): void;
  onDeck(): void;
}

/** fresh = 방금 얻은 새 카드(팩 등) — NEW 표시하고 앞쪽에 둔다 */
export function renderCollection(cards: CollectionCard[], act: CollectionActions, fresh: readonly string[] = []): HTMLElement {
  // 가진 카드 먼저, 그다음 얻는 순서(보상 스테이지 id 순), 같은 묶음은 비용 순
  const list = [...cards].sort((a, b) =>
    Number(b.owned > 0) - Number(a.owned > 0) || Number(fresh.includes(b.cardId)) - Number(fresh.includes(a.cardId)) || (a.rewardFrom ?? '').localeCompare(b.rewardFrom ?? '', undefined, { numeric: true }) || a.cost - b.cost || a.cardId.localeCompare(b.cardId));
  const own = list.filter((c) => c.owned > 0);
  let sel = list[0]?.cardId ?? '';

  const detail = h('aside', { cls: 'cdetail' });
  const tiles = list.map((c) => {
    const has = c.owned > 0;
    const art = cardArtUrl(c.cardId);
    const b = h('button', { cls: `ctile ${has ? 'owned' : 'missing'}${c.rarity === '전설' ? ' legend' : ''}${has && fresh.includes(c.cardId) ? ' fresh' : ''}`, onclick: () => { sel = c.cardId; paint(); } },
      h('span', { cls: 'dcost', textContent: String(c.cost) }),
      h('span', { cls: 'cname', textContent: c.name }), // 지도 보상 칸에도 이름이 나오므로 이름은 보여 준다(그림만 실루엣)
      h('span', { cls: 'cfoot', textContent: has ? `×${c.owned}` : c.rewardFrom ? `지역 ${c.rewardFrom} 보상` : '아직 없음' }));
    if (art) b.style.setProperty('--art', `url("${art}")`);
    b.dataset.card = c.cardId;
    return b;
  });

  function paint(): void {
    tiles.forEach((t) => t.classList.toggle('picked', t.dataset.card === sel));
    const c = list.find((x) => x.cardId === sel);
    if (!c) { detail.replaceChildren(); return; }
    const has = c.owned > 0;
    const art = cardArtUrl(c.cardId);
    detail.replaceChildren(
      h('div', { cls: 'cart' + (has ? '' : ' missing') }, ...(art ? [h('img', { src: art, alt: '' })] : [h('span', { textContent: c.name.slice(0, 1) })])),
      h('b', { cls: 'ctitle', textContent: c.name }),
      h('div', { cls: 'cmeta', textContent: `${KIND_NAME[c.kind]} · 보급 ${c.cost} · ${c.rarity}` }),
      h('div', { cls: 'ceffect', textContent: c.effect }),
      h('div', { cls: 'cown' + (has ? '' : ' missing'), textContent: has ? `가진 장수 ${c.owned}` : c.rewardFrom ? `지역 ${c.rewardFrom} 첫 클리어 보상으로 얻어요` : '카드팩·조각으로 얻어요' }));
  }

  const top = h('header', { cls: 'm1top' },
    h('button', { cls: 'm1back', textContent: '‹ 지도', onclick: () => act.onBack() }),
    h('b', { cls: 'm1title', textContent: '컬렉션' }),
    h('span', { cls: 'm1stat', textContent: `${own.length}/${list.length}종 · ${own.reduce((a, c) => a + c.owned, 0)}장` }),
    h('span', { cls: 'm1grow' }),
    h('button', { textContent: '덱 편집', onclick: () => act.onDeck() }));
  paint();
  return h('div', { cls: 'm1screen collection' }, top, h('div', { cls: 'cbody' }, h('div', { cls: 'cgrid' }, ...tiles), detail));
}
