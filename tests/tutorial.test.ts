import { describe, expect, it } from 'vitest';
import { createGameFactory } from '../src/core/game';
import type { Cell, SaveData } from '../src/core/api';
import { content } from './helpers';

const factory = createGameFactory(content, { tutorial: true });
let n = 0;
const cid = () => `tut-${++n}`;
const step = (g: ReturnType<typeof factory.newGame>) => g.view().tutorial?.step ?? 'none';

/** 웨이브 1 안내를 끝까지 따라가는 사람 흉내 */
function followWave1(g: ReturnType<typeof factory.newGame>) {
  const t0 = g.view().tutorial!;
  const card = t0.highlight.cardInstanceIds[0]!;
  g.tutorialInput({ kind: 'cardSelected', cardInstanceId: card });
  const cell = g.view().tutorial!.highlight.cells[0]!;
  g.tutorialInput({ kind: 'cellSelected', cell });
  return { card, cell };
}

describe('첫 플레이 안내(튜토리얼)', () => {
  it('켜지 않으면 view에 안내가 없다', () => {
    expect(createGameFactory(content).newGame(1).view().tutorial).toBeUndefined();
  });

  it('카드 선택 → 칸 선택 → 미리보기 → 확정 → 되돌리기 → 전투 시작 순서', () => {
    const g = factory.newGame(2026);
    const v0 = g.view().tutorial!;
    expect(v0.step).toBe('selectCard');
    expect(v0.highlight.cardInstanceIds.length).toBeGreaterThan(0);
    for (const id of v0.highlight.cardInstanceIds) expect(content.cards.get(g.view().hand.find((h) => h.instanceId === id)!.cardId)!.kind).toBe('tower');

    const { card, cell } = followWave1(g);
    expect(step(g)).toBe('preview');
    const pv = g.view().tutorial!;
    expect(pv.highlight.cells).toEqual([cell]);
    expect(pv.popups.find((p) => p.id === 'preview')!.dismissible).toBe(true);
    expect(pv.popups.find((p) => p.id === 'preview')!.text).toContain('하늘색 점선'); // VIS-05 B2
    // 추천 칸은 실제로 유효한 칸
    expect(g.preview(card, cell).valid).toBe(true);

    g.tutorialInput({ kind: 'dismiss', popupId: 'preview' });
    expect(step(g)).toBe('confirm');
    expect(g.view().tutorial!.highlight.buttons).toEqual(['confirm']);

    expect(g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell }).ok).toBe(true);
    expect(step(g)).toBe('undo');
    expect(g.execute({ kind: 'undo', commandId: cid() }).ok).toBe(true);
    expect(step(g)).toBe('startCombat');
    // 되돌린 뒤 타워가 없으면 다시 지으라고 안내
    expect(g.view().tutorial!.popups[0]!.textKey).toBe('tutorial.startCombat.needTower');
    g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell });
    expect(g.view().tutorial!.popups[0]!.textKey).toBe('tutorial.startCombat');
    expect(g.execute({ kind: 'startCombat', commandId: cid() }).ok).toBe(true);
    expect(step(g)).toBe('wave2Walls');
    expect(g.view().tutorial!.popups).toEqual([]); // 전투 중엔 조용히
  });

  it('확정 단계를 건너뛰고 바로 설치해도 앞으로 진행', () => {
    const g = factory.newGame(5);
    const card = g.view().tutorial!.highlight.cardInstanceIds[0]!;
    const cell: Cell = [4, 2];
    expect(g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell }).ok).toBe(true);
    expect(step(g)).toBe('undo');
  });

  it('잘못된 칸이면 거절 사유 힌트(팝업은 최대 2개), 검증 규칙은 그대로', () => {
    const g = factory.newGame(7);
    const card = g.view().tutorial!.highlight.cardInstanceIds[0]!;
    g.tutorialInput({ kind: 'cardSelected', cardInstanceId: card });
    g.tutorialInput({ kind: 'cellSelected', cell: [0, 3] }); // 입구
    const t = g.view().tutorial!;
    expect(t.step).toBe('selectCell');
    expect(t.popups.map((p) => p.id)).toEqual(['selectCell', 'hint']);
    expect(t.popups[1]!.text).toContain('ON_SPAWN');
    // 실제 명령도 똑같이 거절(안내가 규칙을 바꾸지 않음)
    expect(g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell: [0, 3] })).toEqual({ ok: false, reason: 'ON_SPAWN' });
    expect(g.view().tutorial!.popups.length).toBeLessThanOrEqual(2);
    g.tutorialInput({ kind: 'dismiss', popupId: 'hint' });
    expect(g.view().tutorial!.popups.map((p) => p.id)).toEqual(['selectCell']);
    // VIS-05 B2: 경로는 흙길(금색 아님)
    expect(g.view().tutorial!.popups[0]!.text).toContain('흙길');
    expect(g.view().tutorial!.popups[0]!.text).not.toContain('금색');
  });

  it('전술 카드를 고르면 타워 카드를 고르라는 힌트', () => {
    const g = factory.newGame(11);
    const tactic = g.view().hand.find((h) => content.cards.get(h.cardId)!.kind === 'tactic');
    if (!tactic) return;
    g.tutorialInput({ kind: 'cardSelected', cardInstanceId: tactic.instanceId });
    expect(step(g)).toBe('selectCard');
    expect(g.view().tutorial!.popups.map((p) => p.textKey)).toContain('tutorial.selectCard.notBuilding');
  });

  it('건너뛰기 → 안내 끝(이후 view에 없음)', () => {
    const g = factory.newGame(3);
    g.tutorialInput({ kind: 'skip' });
    expect(g.view().tutorial).toBeUndefined();
  });

  it('웨이브 2 방벽 안내 → 웨이브 3 새 적(질주체) 예고 → 끝', () => {
    const g = factory.newGame(2026);
    followWave1(g);
    g.tutorialInput({ kind: 'dismiss', popupId: 'preview' });
    const t = g.view();
    const card = t.hand.find((h) => content.cards.get(h.cardId)!.kind === 'tower')!.instanceId;
    g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell: [4, 2] });
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.runUntilCombatEnds();
    expect(g.view()).toMatchObject({ wave: 2, phase: 'prep' });
    const w2 = g.view().tutorial!;
    expect(w2.step).toBe('wave2Walls');
    expect(w2.popups[0]!.textKey).toBe('tutorial.wave2Walls');
    for (const id of w2.highlight.cardInstanceIds) expect(content.cards.get(g.view().hand.find((h) => h.instanceId === id)!.cardId)!.kind).toBe('construction');
    g.tutorialInput({ kind: 'dismiss', popupId: 'wave2Walls' });
    expect(step(g)).toBe('newEnemyWarning');
    expect(g.view().tutorial!.popups).toEqual([]); // 웨이브 3 준비에서 보여 줌
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.runUntilCombatEnds();
    if (g.view().phase !== 'prep') return; // (드물게) 웨이브 2 패배
    const w3 = g.view().tutorial!;
    expect(w3.step).toBe('newEnemyWarning');
    expect(w3.popups[0]!.text).toContain(content.enemies.get('E02')!.name);
    g.execute({ kind: 'startCombat', commandId: cid() });
    expect(g.view().tutorial).toBeUndefined();
  });

  it('저장·재개하면 같은 안내 단계에서 이어진다(준비·전투 체크포인트)', () => {
    const g = factory.newGame(2026);
    const { card, cell } = followWave1(g);
    const prep = JSON.parse(JSON.stringify(g.snapshot())) as SaveData;
    const r = factory.restore(prep);
    expect(r.view().tutorial).toEqual(g.view().tutorial);

    g.tutorialInput({ kind: 'dismiss', popupId: 'preview' });
    g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell });
    g.execute({ kind: 'undo', commandId: cid() });
    g.execute({ kind: 'playCard', commandId: cid(), cardInstanceId: card, cell });
    g.execute({ kind: 'startCombat', commandId: cid() });
    g.advanceTicks(100);
    const cp = JSON.parse(JSON.stringify(g.snapshot())) as SaveData;
    const r2 = factory.restore(cp);
    expect(r2.view().tutorial!.step).toBe('wave2Walls');
  });

  it('안내 없는 옛 저장도 그대로 읽힌다(체크섬 호환)', () => {
    const plain = createGameFactory(content).newGame(1).snapshot();
    expect(() => factory.restore(JSON.parse(JSON.stringify(plain)) as SaveData)).not.toThrow();
    expect(factory.restore(JSON.parse(JSON.stringify(plain)) as SaveData).view().tutorial).toBeUndefined();
  });
});
