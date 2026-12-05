// Electron 렌더러 자동 검증: 첫 플레이 안내 단계 진행 → 전투 → 결과 화면(summary).
// window.__DF_MODE = 'start' 이면 첫 단계 화면만, 'skip' 이면 안내 건너뛰기·알겠어요만 확인한다.
(async () => {
  const log = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
  const df = window.__df;
  const tut = () => { const t = df.view?.tutorial; return t && { step: t.step, buttons: t.highlight.buttons, cards: t.highlight.cardInstanceIds.length, cells: t.highlight.cells.length, popups: t.popups.map((p) => p.text), hlDom: document.querySelectorAll('.tut-hl').length }; };
  const tapCell = (x, y) => {
    const cv = document.querySelector('canvas');
    const r = cv.getBoundingClientRect();
    const s = r.width / 12;
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: r.left + (x + 0.5) * s, clientY: r.top + (y + 0.5) * s }));
  };
  await sleep(500);
  btn('첫 플레이 안내로 새 게임')?.click();
  await sleep(300);
  btn('새 게임 시작')?.click();
  await sleep(300);
  log.push({ start: tut() });
  if (window.__DF_MODE === 'start') { document.querySelector('button[data-inst]')?.click(); await sleep(200); log.push({ afterCard: tut() }); return log; }
  if (window.__DF_MODE === 'skip') {
    btn('알겠어요')?.click();
    await sleep(150);
    log.push({ afterDismiss: tut() });
    btn('안내 건너뛰기')?.click();
    await sleep(150);
    log.push({ afterSkip: tut(), box: !!document.querySelector('.tutbox') });
    return log;
  }
  // 화살탑 카드 → 칸 → 확정 → 실행 취소 → 다시 설치 → 전투
  const arrow = () => df.view.hand.find((c) => c.cardId === 'C03');
  const place = async (x, y) => {
    document.querySelector(`button[data-inst="${arrow().instanceId}"]`).click();
    await sleep(100);
    log.push({ afterCard: tut() });
    tapCell(x, y);
    await sleep(100);
    log.push({ afterCell: tut() });
    btn('확정').click();
    await sleep(150);
  };
  await place(5, 3);
  log.push({ afterConfirm: tut() });
  btn('실행 취소').click();
  await sleep(150);
  log.push({ afterUndo: tut() });
  await place(5, 3);
  // 남은 공격 카드도 놓아 둔다(박격포)
  const mortar = df.view.hand.find((c) => c.cardId === 'C05' && c.playable);
  if (mortar) {
    document.querySelector(`button[data-inst="${mortar.instanceId}"]`).click();
    await sleep(80);
    for (const [x, y] of [[7, 4], [8, 4], [3, 4]]) { tapCell(x, y); await sleep(80); const ok = btn('확정'); if (ok && !ok.disabled) { ok.click(); await sleep(120); break; } }
  }
  log.push({ beforeCombat: tut() });
  btn('전투 시작').click();
  await sleep(150);
  btn('2x')?.click();
  log.push({ combat: tut() });
  const t0 = performance.now();
  while (performance.now() - t0 < 120000) {
    await sleep(500);
    if (df.view.phase !== 'combat' && df.view.phase !== 'paused') break;
  }
  await sleep(600);
  log.push({ end: { phase: df.view.phase, coreHp: df.view.coreHp, secs: Math.round((performance.now() - t0) / 1000) } });
  log.push({ dialog: document.querySelector('.dialog')?.innerText });
  return log;
})();
