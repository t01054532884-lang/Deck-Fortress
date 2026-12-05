// Electron 셸(Steam/Windows). 개발 서버 없이 dist/index.html을 file://로 연다.
// 저장: userData/saves/<key>.json — 각 쓰기는 임시 파일 → fsync → rename(원자적 교체).
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const saveDir = () => path.join(app.getPath('userData'), 'saves');
const fileFor = (key) => {
  if (!/^[a-z0-9._-]{1,64}$/i.test(key)) throw new Error('bad key');
  return path.join(saveDir(), `${key}.json`);
};

ipcMain.handle('df:read', (_e, key) => {
  try { return fs.readFileSync(fileFor(key), 'utf8'); } catch (err) { if (err.code === 'ENOENT') return null; throw err; }
});
ipcMain.handle('df:write', (_e, key, text) => {
  fs.mkdirSync(saveDir(), { recursive: true });
  const target = fileFor(key);
  const tmp = `${target}.${process.pid}.w`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text, null, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, target);
});
ipcMain.handle('df:remove', (_e, key) => { fs.rmSync(fileFor(key), { force: true }); });
ipcMain.handle('df:path', () => saveDir());
// 플레이테스트 로그 내보내기: 사용자 다운로드 폴더에 쓴다(이름은 영문·숫자·-._만).
ipcMain.handle('df:export', (_e, name, text) => {
  if (!/^[a-z0-9._-]{1,128}$/i.test(name)) throw new Error('bad name');
  const out = path.join(app.getPath('downloads'), name);
  fs.writeFileSync(out, text, 'utf8');
  return out;
});

function createWindow() {
  // DF_SIZE=800x360 : 자동 검증에서 모바일 가로 크기 재현용
  const [sw, sh] = (process.env.DF_SIZE ?? '').split('x').map(Number);
  const win = new BrowserWindow({
    width: sw || 1280, height: sh || 720, minWidth: sw ? 320 : 960, minHeight: sh ? 240 : 540, useContentSize: !!sw,
    backgroundColor: '#12151c', title: 'Deck Fortress', autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  // 자동 검증용(환경변수 있을 때만): 스크립트 실행 후 스크린샷 저장, 종료
  const shot = process.env.DF_SHOT;
  if (shot) {
    win.webContents.once('did-finish-load', async () => {
      try {
        const script = process.env.DF_EVAL ? fs.readFileSync(process.env.DF_EVAL, 'utf8') : 'new Promise(r=>setTimeout(()=>r("ok"),1500))';
        const out = await win.webContents.executeJavaScript(script, true);
        fs.writeFileSync(`${shot}.log.json`, JSON.stringify(out, null, 2));
        for (let i = 0; i < 3; i++) {
          try { const img = await win.webContents.capturePage(); fs.writeFileSync(shot, img.toPNG()); break; }
          catch { await new Promise((r) => setTimeout(r, 300)); } // GPU 캡처 일시 실패 재시도
        }
      } catch (e) {
        fs.writeFileSync(`${shot}.log.json`, JSON.stringify({ error: String(e) }));
      }
      if (!process.env.DF_KEEP) app.quit();
    });
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
