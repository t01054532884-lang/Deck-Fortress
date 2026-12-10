// 첫 판 전송량(⑦, 판정 3D-0단계 4번) — Electron 쪽. first-load.mjs가 띄운다. 직접 실행하지 않는다.
// dist를 작은 로컬 서버로 내보내고, 새 프로필(빈 저장소)로 앱을 열어
// 타이틀 → 지역 지도 → 1-1 출전 → 준비 단계 판이 그려질 때까지 받은 모든 요청을 적는다.
const { app, BrowserWindow, session } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const [dist, mode, outFile] = process.argv.slice(-3);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.ktx2': 'image/ktx2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };

app.commandLine.appendSwitch('disable-http-cache');
app.whenReady().then(async () => {
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(dist, u === '/' ? 'index.html' : u);
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const ses = session.fromPartition('firstload-' + Date.now()); // 새 프로필: 저장·캐시 없음
  const got = [];
  ses.webRequest.onCompleted((d) => { if (d.url.startsWith('http://127.0.0.1:' + port)) got.push({ url: new URL(d.url).pathname, status: d.statusCode }); });
  const win = new BrowserWindow({ width: 390, height: 844, show: false, webPreferences: { session: ses, offscreen: false } });
  const q = mode === '3d' ? '?r3d=1' : '?r3d=0';
  await win.loadURL(`http://127.0.0.1:${port}/${q}`);
  const run = (js) => win.webContents.executeJavaScript(js, true);
  let ok = false, how = '';
  try {
    how = await run(`(async () => {
      const W = (ms) => new Promise((r) => setTimeout(r, ms));
      const until = async (f, ms) => { for (let t = 0; t < ms; t += 100) { const v = f(); if (v) return v; await W(100); } return null; };
      const btn = (t) => [...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim().startsWith(t));
      // 새 사용자는 타이틀 없이 바로 1-1 안내 판으로 들어간다. 저장이 있는 경우를 대비해 타이틀 → 지역 지도 → 출전도 처리
      const prep = () => window.__df && window.__df.game && window.__df.game.view().phase === 'prep' && document.querySelector('.boardWrap canvas');
      const first = await until(() => prep() || btn('지역 지도'), 20000);
      if (!first) return 'no-start: ' + [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).join('|').slice(0, 200);
      let path = 'direct';
      if (first instanceof HTMLElement && first.tagName === 'BUTTON') {
        path = 'title-map'; first.click();
        const go = await until(() => btn('출전'), 15000); if (!go) return 'no-map';
        go.click();
        const okBtn = await until(() => (document.querySelector('.dialog') ? btn('출전') : null), 500); if (okBtn) okBtn.click();
      }
      const ready = await until(() => window.__df && window.__df.game && window.__df.game.view().phase === 'prep' && document.querySelector('.boardWrap canvas'), 20000);
      if (!ready) return 'no-prep';
      if (${mode === '3d'}) { const k = await until(() => window.__df.renderer.kind === '3d', 15000); if (!k) return 'no-3d'; }
      await W(2500); // 판이 그려진 뒤 늦게 오는 그림·소리까지
      return 'ok:' + path + ':' + (window.__df.stageId ?? window.__df.runStage ?? '') + ':' + window.__df.renderer.kind;
    })()`);
    ok = String(how).startsWith('ok');
  } catch (e) { how = 'error ' + e.message; }
  fs.writeFileSync(outFile, JSON.stringify({ ok, how, files: got }));
  srv.close();
  app.quit();
});
