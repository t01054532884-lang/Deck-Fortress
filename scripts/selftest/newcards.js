// 새 카드 8종 화면 검증: window.__DF_DECK(시작 덱 id), window.__DF_MODE = 'prep'(배치 + 마지막 카드 고스트) | 'combat'(전투 몇 초) | 'decks'(덱 고르기 화면),
// window.__DF_SHAPE = true 면 도형 모드. 손패의 건물 카드를 놓을 수 있는 칸에 차례로 놓고, 관통탑은 자동 방향을 쓴다.
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t));
  const df = window.__df;
  const log = [];
  const tapCell = (x, y, type = 'pointerup') => {
    const cv = document.querySelector('canvas');
    const r = cv.getBoundingClientRect();
    const s = r.width / 12;
    cv.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: r.left + (x + 0.5) * s, clientY: r.top + (y + 0.5) * s }));
  };
  await sleep(500);
  df.prefs.tutorialDone = true;
  if (window.__DF_MODE === 'decks') { btn('새 게임')?.click(); await sleep(200); btn('새 게임 시작')?.click(); await sleep(300); log.push({ decks: [...document.querySelectorAll('.deckbtn b')].map((b) => b.textContent) }); return log; }
  df.prefs.deckId = window.__DF_DECK;
  df.newGame(false);
  await sleep(300);
  df.renderer.artMode = !window.__DF_SHAPE;
  log.push({ deck: window.__DF_DECK, hand: df.view.hand.map((c) => c.cardId) });
  // 경로 둘레 칸 후보(경로 옆 → 탑이 맞히기 좋게)
  const v = df.view;
  const onPath = new Set(v.path.map((p) => `${p[0]},${p[1]}`));
  const near = [];
  for (let y = 0; y < v.board.height; y++) for (let x = 0; x < v.board.width; x++) {
    const d = v.path.some((p) => Math.abs(p[0] - x) + Math.abs(p[1] - y) === 1);
    if (d && !onPath.has(`${x},${y}`)) near.push([x, y]);
  }
  near.sort((a, b) => Math.abs(a[0] - 5.5) - Math.abs(b[0] - 5.5));
  const placeOrder = window.__DF_ORDER ?? ['C09', 'N08', 'H02', 'R01', 'N01', 'C03', 'N04', 'C06', 'C04', 'R03', 'C05', 'C01', 'C02'];
  const placeAll = async () => {
    for (let guard = 0; guard < 12; guard++) {
      const hand = df.view.hand.filter((c) => c.playable);
      const card = placeOrder.map((id) => hand.find((c) => c.cardId === id)).find(Boolean) ;
      if (!card) return;
      document.querySelector(`button[data-inst="${card.instanceId}"]`).click();
      await sleep(50);
      const path = df.view.path;
      const spots = card.cardId === 'R04' ? path.slice(3, -3) : near.filter(([x, y]) => !df.view.structures.some((s) => s.cells.some((q) => q[0] === x && q[1] === y)));
      let placed = false;
      for (const [x, y] of spots) {
        tapCell(x, y); await sleep(30);
        const ok = btn('확정');
        if (ok && !ok.disabled) { log.push({ placed: card.cardId, at: [x, y], rot: df.rot, line: df.ghost?.line?.length, buffTargets: df.ghost?.buffTargets?.length }); ok.click(); await sleep(80); placed = true; break; }
      }
      if (!placed) { btn('취소')?.click(); await sleep(30); return; }
    }
  };
  const waves = window.__DF_WAVES ?? 3;
  for (let w = 1; w <= waves; w++) {
    await placeAll();
    if (w === waves) break;
    btn('전투 시작')?.click(); await sleep(50); df.speed = 8;
    const t0 = performance.now();
    while (performance.now() - t0 < 60000 && df.view.phase !== 'prep') await sleep(100);
    await sleep(200);
    if (df.view.phase !== 'prep') break;
  }
  if (window.__DF_MODE === 'prep') { // 남은 건물 카드 하나를 고르고 칸만 탭(고스트·방향·인접 강조)
    const pick = ['R01', 'H02', 'C09', 'N08', 'N01', 'R04', 'R03', 'N04'].map((id) => df.view.hand.find((c) => c.cardId === id)).find(Boolean);
    if (pick) {
      document.querySelector(`button[data-inst="${pick.instanceId}"]`).click(); await sleep(60);
      const spots = pick.cardId === 'R04' ? df.view.path.slice(3, -3) : near.filter(([x, y]) => !df.view.structures.some((s) => s.cells.some((q) => q[0] === x && q[1] === y)));
      for (const [x, y] of spots) { tapCell(x, y); await sleep(40); if (df.ghost?.valid || pick.cardId === 'R01') break; }
      log.push({ ghost: { card: pick.cardId, cand: df.cand, rot: df.rot, valid: df.ghost?.valid, reason: df.ghost?.reason, line: df.ghost?.line, buffTargets: df.ghost?.buffTargets }, side: document.querySelector('.side')?.innerText.slice(0, 400) });
    }
  }
  log.push({ structs: df.view.structures.map((s) => ({ c: s.cardId, rot: s.rotation, pass: s.passable, buffs: s.buffs?.map((b) => `${b.label ?? b.name}:${b.text ?? b.multiplier}`) })) });
  if (window.__DF_MODE === 'combat') {
    btn('전투 시작')?.click(); await sleep(100);
    let poisoned = 0, traps = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < (window.__DF_WAIT ?? 9000)) { await sleep(100); poisoned = Math.max(poisoned, df.view.enemies.filter((e) => e.poisoned).length); }
    log.push({ phase: df.view.phase, enemies: df.view.enemies.length, maxPoisoned: poisoned, traps });
  }
  log.push({ art: df.renderer.artMode, size: [innerWidth, innerHeight] });
  return log;
})();
