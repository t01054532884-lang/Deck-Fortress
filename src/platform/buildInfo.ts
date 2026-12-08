// VIS-01: 앱 버전·빌드 번호·소스 SHA. 검수 캡처마다 같은 기준을 남기려고 개발 메뉴·타이틀(개발 빌드)에 표시한다.
// iOS/Android 앱은 Capacitor App.getInfo()가 실제 설치 빌드 번호(CFBundleVersion)를 준다. 웹은 빌드 번호 없음('-').
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';

declare const __SRC_SHA__: string;
declare const __BUILD_TIME__: string;

export interface BuildInfo { version: string; build: string; sha: string; builtAt: string }

export const SRC_SHA: string = typeof __SRC_SHA__ === 'string' ? __SRC_SHA__ : 'unknown';
export const BUILT_AT: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';

let cached: BuildInfo | null = null;
/** appVersion = 게임 쪽 VERSION(웹 빌드 기준). 앱이면 설치된 앱의 버전·빌드로 덮는다 */
export async function buildInfo(appVersion: string): Promise<BuildInfo> {
  if (cached) return cached;
  let version = appVersion;
  let build = '-';
  if (Capacitor.isNativePlatform()) {
    try { const i = await App.getInfo(); version = `${i.version} (${appVersion})`; build = i.build; } catch { /* 웹뷰만: 그대로 */ }
  }
  cached = { version, build, sha: SRC_SHA, builtAt: BUILT_AT };
  return cached;
}

export const buildLine = (b: BuildInfo): string => `v${b.version} · 빌드 ${b.build} · ${b.sha}${b.builtAt ? ` · ${b.builtAt}` : ''}`;
