// 스테이지별 콘텐츠: 기본 Content의 보드·웨이브를 그 스테이지 것으로 바꾼 사본.
// 게임 로직(배치·경로·전투·저장)은 content.board / content.waves만 보므로 이것만 바꾸면 스테이지가 된다.
import type { Content } from '../content/types';

export function contentForStage(content: Content, stageId: string): Content {
  const st = content.stages.get(stageId);
  if (!st) throw new Error(`없는 스테이지 ${stageId}`);
  return { ...content, board: st.board, waves: st.waves, encounterId: st.id };
}

/** 저장의 encounterId로 스테이지 콘텐츠를 고른다(스테이지가 아니면 기본 콘텐츠). */
export function contentForEncounter(content: Content, encounterId: unknown): Content {
  return typeof encounterId === 'string' && content.stages.has(encounterId) ? contentForStage(content, encounterId) : content;
}
