import { execSync } from 'node:child_process';
import { defineConfig, loadEnv } from 'vite';

// VIS-01: 화면(개발 메뉴)에 소스 SHA를 보이도록 빌드 때 심는다. Codemagic은 CM_COMMIT, 로컬은 git.
function sourceSha(): string {
  const cm = process.env.CM_COMMIT;
  if (cm) return cm.slice(0, 7);
  try { return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; }
}

// base './' : Electron(file://)·Capacitor·앱인토스에서 개발 서버 없이 열리도록 상대 경로로 빌드
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // VIS-09: 개발 메뉴 전용 코드(부하 장면 JSON 동적 import)를 제출 빌드에서 통째로 빼려고 빌드 때 상수로 박는다.
  // 런타임 DEV_MENU(src/platform/buildFlags.ts)와 같은 조건: 개발 서버이거나 VITE_DEV_MENU=1
  const devMenu = command === 'serve' || (process.env.VITE_DEV_MENU ?? env.VITE_DEV_MENU) === '1';
  return {
    base: './',
    server: { port: 5190 },
    define: {
      __SRC_SHA__: JSON.stringify(sourceSha()),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
      __DEV_MENU_BUILD__: JSON.stringify(devMenu),
    },
  };
});
