import type { CapacitorConfig } from '@capacitor/cli';

// iOS·Android 셸. 웹 빌드(dist)를 앱 안에 싣는다(인터넷 없이 실행). 결제·광고·로그인 플러그인 없음.
// appId = iOS Bundle ID(com.deckfortress.app, TestFlight). 안드로이드 applicationId는 android/app/build.gradle 값(com.deckfortress.prototype)을 그대로 쓴다.
const config: CapacitorConfig = {
  appId: 'com.deckfortress.app',
  appName: '덱 포트리스',
  webDir: 'dist',
  android: { backgroundColor: '#12151c' },
  ios: {
    contentInset: 'never', // 안전 영역은 게임 CSS가 env(safe-area-inset-*)로 직접 처리(웹과 같게)
    backgroundColor: '#002E3D', // 런치 화면과 같은 청록(아이콘 배경색)
    scrollEnabled: false,
  },
};

export default config;
