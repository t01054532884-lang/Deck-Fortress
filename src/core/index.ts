// 개발 2팀이 붙이는 진입점. 예)
//   import { gameFactory, reasonText } from './core';
//   const game = gameFactory.newGame(Date.now());
//   const save = game.snapshot(); platform.saveText('slot1', JSON.stringify(save));
//   const resumed = gameFactory.restore(JSON.parse(text));   // 손상 시 SaveError
import { defaultContent } from '../content';
import { createGameFactory } from './game';

export type * from './api';
export { createGameFactory, DeckFortressGame, type GameOptions, type DeckFortressFactory } from './game';
export { REASON_TEXT, REJECT_REASONS, reasonText, type ReasonCode } from './reasons';
export { SaveError, SCHEMA_VERSION, type SaveErrorCode, type DeckFortressSave, type CheckpointType } from './save';
export { rotateFootprint } from './grid';
export { TutorialController, MAX_TUTORIAL_POPUPS, type TutorialState } from './tutorial';
export { summarize } from './summary';
export { TelemetryRecorder, instrumentGame, TELEMETRY_SCHEMA_VERSION, type TelemetryContext, type InstrumentedGame, type TelemetryRecord } from './telemetry';
export { defaultContent, checkDeck } from '../content';

export { createStoryService, ProfileError, PROFILE_SCHEMA_VERSION, normalizeDeck, type ProfileErrorCode, type DeckFortressStoryService } from './story';
export { contentForStage } from './stage';
export { contentWithEnhance, enhancedCard, enhanceEffect } from './enhance';
export { adRewardStatus, grantAdReward, packOdds, shopRarity, shopConfig, openPack, ackPack, grantCard, craftCard, craftCheck, craftCost, enhance, enhanceInfo, dailySingles, buySingle, rollPack, ShopError, PackError, type ShopErrorCode } from './shop';
import { createStoryService } from './story';

/** M1 이야기 모드: 프로필·지역 1 스테이지·덱 편집·스테이지 전투 */
export const storyService = createStoryService(defaultContent());

/** 기본 콘텐츠(docs/gdd/data)로 만든 팩토리(8웨이브). */
export const gameFactory = createGameFactory(defaultContent());
/** R-14 첫 시제품용: 1웨이브 승리 → encounterWon. 데이터는 8웨이브 전부 로드·검증. */
export const prototypeGameFactory = createGameFactory(defaultContent(), { maxWave: 1 });
// VIS-09 부하 재현 장면(src/content/scenes/*.json) 열기 — 개발 메뉴·헤드리스 측정 공용
export { openLoadScene, LoadSceneError, LOAD_SCENE_FORMAT, type LoadSceneFile, type LoadSceneRun } from './loadScene';
