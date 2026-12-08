import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

// VIS-01: 화면(개발 메뉴)에 소스 SHA를 보이도록 빌드 때 심는다. Codemagic은 CM_COMMIT, 로컬은 git.
function sourceSha(): string {
  const cm = process.env.CM_COMMIT;
  if (cm) return cm.slice(0, 7);
  try { return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; }
}

// base './' : Electron(file://)·Capacitor·앱인토스에서 개발 서버 없이 열리도록 상대 경로로 빌드
export default defineConfig({
  base: './',
  server: { port: 5190 },
  define: {
    __SRC_SHA__: JSON.stringify(sourceSha()),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
});
