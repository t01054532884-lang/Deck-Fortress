// VIS-09 부하 재현 장면: seed·배치를 파일(JSON)로 저장해 두고, 개발 메뉴·헤드리스 측정이 같은 장면을 연다.
// 장면 = 준비 체크포인트(SaveData, gameFactory.restore와 같은 형식) + 배속·측정 시간 + (선택) 적 수 유지.
// 코어 규칙은 바꾸지 않는다. keepAlive는 QA-036 전용 부하 장치로, 기지에 도달해 빠진 적만 입구에 다시 넣는다(적 임의 삭제 없음).
import type { Content } from '../content/types';
import type { Cell, SaveData } from './api';
import { DeckFortressGame } from './game';
import { nextStep } from './grid';
import { contentForEncounter } from './stage';
import type { CombatState, EnemyRt } from '../sim/combat';

export const LOAD_SCENE_FORMAT = 'deckfortress-load-scene';

export interface LoadSceneFile {
  format: typeof LOAD_SCENE_FORMAT;
  version: 1;
  id: string;
  title: string;
  /** 무엇을 재는 장면인지(사람용) */
  note: string;
  /** 만든 콘텐츠 버전. 다르면 열지 않는다(npm run scenes로 다시 만든다) */
  contentVersion: string;
  /** 측정 배속·시간(실시간 초) */
  speed: 1 | 2;
  measureSeconds: number;
  /** 준비 체크포인트. openLoadScene이 복원 후 바로 전투를 시작한다 */
  save: SaveData;
  /** QA-036: 동시 적 수를 count로 유지(체력 hp, enemyIds를 돌아가며). warmupTicks만큼 먼저 돌려 길 위에 퍼뜨린다 */
  keepAlive?: { count: number; enemyIds: string[]; hp: number; warmupTicks: number };
}

export interface LoadSceneRun {
  game: DeckFortressGame;
  /** advance 뒤마다 부른다(keepAlive 장면이면 빠진 적을 채움, 아니면 아무것도 안 함) */
  afterAdvance(): void;
}

export class LoadSceneError extends Error {
  constructor(public readonly code: 'format' | 'content_version' | 'start', detail: string) {
    super(`부하 장면: ${code} (${detail})`);
    this.name = 'LoadSceneError';
  }
}

/** 장면 열기: 형식·콘텐츠 버전 확인 → 복원 → 전투 시작 → (keepAlive) 적 채우고 워밍업 */
export function openLoadScene(content: Content, scene: LoadSceneFile): LoadSceneRun {
  if (scene?.format !== LOAD_SCENE_FORMAT || scene.version !== 1) throw new LoadSceneError('format', String(scene?.format));
  if (scene.contentVersion !== content.contentVersion) throw new LoadSceneError('content_version', `${scene.contentVersion} ≠ ${content.contentVersion}`);
  const game = DeckFortressGame.restore(content, scene.save);
  const r = game.execute({ kind: 'startCombat', commandId: `scene-${scene.id}-start` });
  if (!r.ok) throw new LoadSceneError('start', r.reason);
  const ka = scene.keepAlive;
  if (!ka) return { game, afterAdvance: () => {} };
  const cs = game.debugCombat() as CombatState;
  const board = contentForEncounter(content, (scene.save.state as { encounterId?: unknown }).encounterId).board;
  cs.schedule = [{ tick: Number.MAX_SAFE_INTEGER, enemyId: ka.enemyIds[0]! }]; // 웨이브가 끝나지 않게
  let i = 0;
  const topUp = () => {
    while (cs.enemies.length < ka.count) {
      const enemyId = ka.enemyIds[i++ % ka.enemyIds.length]!;
      const d = content.enemies.get(enemyId)!;
      const spawn: Cell = [board.spawn[0], board.spawn[1]];
      const e: EnemyRt = {
        spawnId: cs.nextSpawnId++, enemyId, hp: ka.hp, maxHp: ka.hp, speed: d.speed, armor: d.armor, leak: d.leak, slowMultiplier: d.slowMultiplier,
        cell: spawn, next: nextStep(board, cs.dist, spawn) ?? spawn, progress: (cs.nextSpawnId * 0.37) % 0.99, slowAmount: 0, slowUntilTick: 0,
      };
      cs.enemies.push(e);
    }
  };
  topUp();
  for (let w = 0; w < ka.warmupTicks; w++) { game.advanceTicks(1); topUp(); }
  return { game, afterAdvance: topUp };
}
