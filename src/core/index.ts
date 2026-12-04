// 개발 2팀이 붙이는 진입점. 예)
//   import { gameFactory, reasonText } from './core';
//   const game = gameFactory.newGame(Date.now());
//   const save = game.snapshot(); platform.saveText('slot1', JSON.stringify(save));
//   const resumed = gameFactory.restore(JSON.parse(text));   // 손상 시 SaveError
import { defaultContent } from '../content';
import { createGameFactory } from './game';

export type * from './api';
export { createGameFactory, DeckFortressGame } from './game';
export { REASON_TEXT, reasonText, type ReasonCode } from './reasons';
export { SaveError, SCHEMA_VERSION, type SaveErrorCode, type DeckFortressSave, type CheckpointType } from './save';
export { rotateFootprint } from './grid';
export { defaultContent, checkDeck } from '../content';

/** 기본 콘텐츠(docs/gdd/data)로 만든 팩토리. */
export const gameFactory = createGameFactory(defaultContent());
