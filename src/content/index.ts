// 기본 콘텐츠: docs/gdd/data 원본을 그대로 번들에 포함해 검증한다(수치 하드코딩 금지).
import cards from '../../docs/gdd/data/cards.json';
import enemies from '../../docs/gdd/data/enemies.json';
import waves from '../../docs/gdd/data/waves.json';
import balance from '../../docs/gdd/data/balance-config.json';
import starterDeck from '../../docs/gdd/data/starter-deck.json';
import starterDeckB from '../../docs/gdd/data/starter-deck-b.json';
import starterTestMaze from '../../docs/gdd/data/starter-deck-test-maze.json';
import starterTestSlow from '../../docs/gdd/data/starter-deck-test-slow.json';
import starterTestLink from '../../docs/gdd/data/starter-deck-test-link.json';
import map from '../../docs/gdd/data/map-prototype.json';
import maps from '../../docs/gdd/data/maps.json';
import stages from '../../docs/gdd/data/stages.json';
import starterTutorial from '../../docs/gdd/data/starter-deck-tutorial.json';
import economy from '../../docs/gdd/data/economy.json';
import { loadContent } from './load';
import type { Content, RawContent } from './types';

export * from './types';
export { loadContent, ContentError, parseSupplyFormula } from './load';
export { checkDeck } from './deckRules';
export { applyContentOverride, type ContentOverride } from './override';
export type { DeckCheck, DeckIssue, DeckIssueCode, DeckSummary } from './deckRules';

export const RAW_DEFAULT_CONTENT: RawContent = { cards, enemies, waves, balance, starterDeck, extraDecks: [starterDeckB, starterTestMaze, starterTestSlow, starterTestLink, starterTutorial], map, maps, stages, economy };

let cached: Content | undefined;
export function defaultContent(): Content {
  return (cached ??= loadContent(RAW_DEFAULT_CONTENT));
}
