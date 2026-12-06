// 그림 모드 스크린샷용: 새 게임 → 타워·방벽(ㄴ자 포함) 배치 → (prep) 준비 화면 / (combat) 전투 몇 초 뒤.
// window.__DF_MODE = 'prep' | 'combat' | 'magnify' | 'mulligan', window.__DF_SHAPE = true 면 도형 모드로 같은 장면.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t));
  const df = window.__df;
  const tapCell = (x, y) => {
    const cv = document.querySelector('canvas');
    const r = cv.getBoundingClientRect();
    const s = r.width / 12;
    cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: r.left + (x + 0.5) * s, clientY: r.top + (y + 0.5) * s }));
  };
  await sleep(500);
  btn('새 게임')?.click(); await sleep(300); btn('새 게임 시작')?.click(); await sleep(300); document.querySelector('.deckbtn')?.click(); await sleep(300); // 덱 고르기 화면이면 기본 덱
  btn('안내 건너뛰기')?.click(); await sleep(100);
  df.renderer.artMode = !window.__DF_SHAPE;
  const log = [];
  const spots = ['mulligan', 'magnify'].includes(window.__DF_MODE) ? [] : [[4, 2], [6, 4], [3, 4], [8, 2], [7, 2], [5, 4], [9, 4], [2, 2], [5, 1], [8, 5]];
  for (let guard = 0; guard < 10; guard++) {
    const card = df.view.hand.find((c) => c.playable && ['C01', 'C02', 'C03', 'C04', 'C05', 'C06'].includes(c.cardId));
    if (!card) break;
    document.querySelector(`button[data-inst="${card.instanceId}"]`).click();
    await sleep(80);
    let placed = false;
    for (const [x, y] of spots) {
      tapCell(x, y); await sleep(60);
      const ok = btn('확정');
      if (ok && !ok.disabled) { ok.click(); await sleep(120); placed = true; log.push({ placed: card.cardId, at: [x, y] }); break; }
    }
    if (!placed) { btn('취소')?.click(); break; }
  }
  if (window.__DF_MODE === 'magnify') { // 카드 고르고 칸 탭한 상태(확대경)
    const card = df.view.hand.find((c) => c.playable && ['C03', 'C04', 'C05', 'C06', 'C01'].includes(c.cardId));
    if (card) { document.querySelector(`button[data-inst="${card.instanceId}"]`).click(); await sleep(80); const [cx, cy] = window.__DF_CELL ?? [5, 5]; tapCell(cx, cy); await sleep(200); }
    log.push({ cell: df.renderer.cell, card: card?.cardId });
  }
  if (window.__DF_MODE === 'mulligan') { await sleep(50); btn('첫 손패 교체')?.click(); await sleep(80); document.querySelector('button[data-inst]')?.click(); await sleep(150); }
  if (window.__DF_MODE === 'combat') {
    btn('전투 시작')?.click(); await sleep(100);
    df.resetPerf();
    await sleep(window.__DF_WAIT ?? 7000);
    log.push({ enemies: df.view.enemies.length, perf: df.perfStats() });
  }
  log.push({ art: df.renderer.artMode, size: [innerWidth, innerHeight] });
  return log;
})();
