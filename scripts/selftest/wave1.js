// Electron 렌더러에서 실행하는 자동 검증: 새 게임 → 탭(클릭) 배치 → 확정 → 전투 시작 → 웨이브 1 결과.
// DOM 버튼 클릭과 캔버스 pointerup(touch)만 사용한다. 반환값은 로그 객체.
(async () => {
  const log = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(text));
  const df = window.__df;
  const tapCell = (x, y) => {
    const cv = document.querySelector('canvas');
    const r = cv.getBoundingClientRect();
    const s = r.width / 12;
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: r.left + (x + 0.5) * s, clientY: r.top + (y + 0.5) * s }));
  };
  await sleep(500);
  const mode = window.__DF_MODE || 'play';
  if (mode === 'resume') {
    // 재실행: 이어하기가 활성인지, 같은 전장·손패·보급인지 기록
    const cont = btn('이어하기');
    log.push({ continueEnabled: cont && !cont.disabled });
    cont?.click();
    await sleep(400);
    const v = df.view;
    log.push({ restored: { wave: v.wave, phase: v.phase, supply: v.supply, hand: v.hand.map((h) => h.instanceId + ':' + h.cardId), structures: v.structures.map((s) => s.cardId + '@' + s.cells.map((c) => c.join(',')).join('|')), canUndo: v.canUndo } });
    return log;
  }
  if (mode === 'corrupt') {
    const t = document.querySelector('.dialog')?.innerText;
    log.push({ dialog: t });
    btn('최근 백업으로 복구')?.click();
    await sleep(400);
    const v = df.view;
    log.push({ afterRecover: v && { wave: v.wave, supply: v.supply, structures: v.structures.length, hand: v.hand.length } });
    return log;
  }
  btn('새 게임')?.click();
  await sleep(300);
  btn('새 게임 시작')?.click();
  await sleep(300);
  document.querySelector('.deckbtn')?.click(); // 덱 고르기 화면이면 기본 덱
  await sleep(300);
  const spots = [[4, 2], [7, 4], [5, 4], [8, 2], [3, 4], [6, 2], [9, 4], [2, 2]];
  let si = 0;
  for (let guard = 0; guard < 12; guard++) {
    const v = df.view;
    const card = v.hand.find((c) => c.playable && ['C03', 'C04', 'C05', 'C06', 'C01'].includes(c.cardId));
    if (!card) break;
    document.querySelector(`button[data-inst="${card.instanceId}"]`).click();
    await sleep(80);
    let placed = false;
    while (si < spots.length && !placed) {
      const [x, y] = spots[si++];
      tapCell(x, y);
      await sleep(80);
      const ok = btn('확정');
      if (ok && !ok.disabled) {
        ok.click();
        await sleep(120);
        placed = true;
        log.push({ placed: card.cardId, at: [x, y], supply: df.view.supply });
      }
    }
    if (!placed) { btn('취소')?.click(); break; }
  }
  // 되돌리기 한 번 → 다시 배치 확인
  const before = df.view.structures.length;
  btn('되돌리기')?.click();
  await sleep(120);
  log.push({ undo: { before, after: df.view.structures.length, supply: df.view.supply } });
  if (mode === 'prepOnly') { await sleep(300); const v = df.view; log.push({ beforeQuit: { wave: v.wave, phase: v.phase, supply: v.supply, hand: v.hand.map((h) => h.instanceId + ':' + h.cardId), structures: v.structures.map((s) => s.cardId + '@' + s.cells.map((c) => c.join(',')).join('|')), canUndo: v.canUndo } }); return log; } // 준비 중 저장 → 종료 → 재실행 검증용
  btn('전투 시작')?.click();
  await sleep(100);
  btn('2x')?.click();
  const t0 = performance.now();
  while (performance.now() - t0 < 90000) {
    await sleep(500);
    const v = df.view;
    if (v.phase !== 'combat' && v.phase !== 'paused') break;
    if (window.__DF_SHOT_MID && performance.now() - t0 > 6000 && !log.midDone) { log.midDone = true; return { log, mid: true }; }
  }
  const v = df.view;
  log.push({ end: { phase: v.phase, wave: v.wave, coreHp: v.coreHp, supply: v.supply, hand: v.hand.length, secs: Math.round((performance.now() - t0) / 1000) } });
  return log;
})();
