import { defineConfig } from 'vite';
// base './' : Electron(file://)·Capacitor·앱인토스에서 개발 서버 없이 열리도록 상대 경로로 빌드
export default defineConfig({ base: './', server: { port: 5190 } });
