// A-5: W8 빌드(VITE_MAX_WAVE=8)에서 봇으로 웨이브 8 준비까지 이동 → 2배속 전투의 프레임·동시 적 수 측정.
// window.__DF_PEAK = N 이면 적이 N마리 이상일 때 바로 반환(스크린샷용).
(async () => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  const btn = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.includes(t));
  const df = window.__df;
  await W(600);
  btn('새 게임')?.click(); await W(300); btn('새 게임 시작')?.click(); await W(300); document.querySelector('.deckbtn')?.click(); await W(300); // 덱 고르기 화면이면 기본 덱
  const ff = await df.debugFastForward(8);
  if (ff.phase !== 'prep' || ff.wave !== 8) return { ff, error: '웨이브 8 준비 도달 실패', overlay: document.querySelector('.overlay')?.innerText };
  const prep = { structures: df.view.structures.length, supply: df.view.supply, coreHp: df.view.coreHp };
  btn('전투 시작')?.click(); await W(100);
  btn('2x')?.click();
  df.resetPerf();
  const t0 = performance.now();
  const samples = [];
  while (performance.now() - t0 < 180000) {
    await W(500);
    const v = df.view;
    samples.push(v.enemies.length);
    if (window.__DF_PEAK && v.enemies.length >= window.__DF_PEAK) return { ff, prep, peakShot: true, enemies: v.enemies.length, perf: df.perfStats() };
    if (v.phase !== 'combat' && v.phase !== 'paused') break;
  }
  const v = df.view;
  return { ff, prep, end: { phase: v.phase, coreHp: v.coreHp, secs: Math.round((performance.now() - t0) / 1000) }, perf: df.perfStats(), maxEnemies: df.perf.maxEnemies, devicePixelRatio, size: [innerWidth, innerHeight], samples: samples.join(',') };
})();
