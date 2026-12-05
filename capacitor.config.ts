import type { CapacitorConfig } from '@capacitor/cli';

// iOS·Android 셸. 웹 빌드(dist)를 그대로 싣는다. 결제·광고·로그인 플러그인 없음(P0).
const config: CapacitorConfig = {
  appId: 'com.deckfortress.prototype',
  appName: 'Deck Fortress',
  webDir: 'dist',
  android: { backgroundColor: '#12151c' },
};

export default config;
