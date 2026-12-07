// 플랫폼 서비스 선택: Electron(파일) / Capacitor(Preferences) / 웹(localStorage).
import type { IPlatformServices } from '../core/api';
import { SaveStore, type LoadResult, type RawStorage } from './saveStore';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';

import { createFakeAds, type AdService } from './ads';
export type PlatformKind = 'electron' | 'android' | 'ios' | 'web';

interface NativeBridge {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
  savePath(): Promise<string>;
  exportFile(name: string, text: string): Promise<string>;
}
declare global {
  interface Window { dfNative?: NativeBridge }
}

const PREFIX = 'deckfortress.';

const webRaw: RawStorage = {
  read: async (k) => localStorage.getItem(PREFIX + k),
  write: async (k, t) => localStorage.setItem(PREFIX + k, t),
  remove: async (k) => localStorage.removeItem(PREFIX + k),
};

const capRaw: RawStorage = {
  read: async (k) => (await Preferences.get({ key: PREFIX + k })).value,
  write: async (k, t) => Preferences.set({ key: PREFIX + k, value: t }),
  remove: async (k) => Preferences.remove({ key: PREFIX + k }),
};

export interface Platform extends IPlatformServices {
  kind: PlatformKind;
  /** 보상형 광고(2-E5). 지금은 가짜 구현만 — 개발 플래그 없으면 available() = false */
  ads: AdService;
  store: SaveStore;
  loadChecked(key: string): Promise<LoadResult>;
  describeStorage(): Promise<string>;
  onBack(cb: () => void): void;
  /** 사용자가 꺼낼 수 있는 곳에 텍스트 파일을 쓴다. 반환: 저장 위치 설명. */
  exportFile(name: string, text: string): Promise<string>;
  /**
   * M1 프로필(컬렉션·저장 덱·덱 칸·스테이지 기록) 저장 — 키 `df.profile`, 전투 체크포인트(SAVE_KEY)와 따로.
   * 내용(JSON 문자열)의 형식·검증은 1팀 parseProfile/makeProfile. 여기는 원자적 저장(tmp → 검증 → bak → 교체)만.
   * 저장소는 RawStorage(비동기 문자열 키-값) 하나로 갈아 끼운다: 웹 localStorage / Electron 파일 / Capacitor Preferences
   * (앱인토스 Storage는 M2에서 RawStorage 구현 하나만 더하면 된다).
   */
  loadProfile(): Promise<LoadResult>;
  saveProfile(text: string): Promise<void>;
}

export const PROFILE_KEY = 'df.profile';

export function createPlatform(): Platform {
  const native = window.dfNative;
  const kind: PlatformKind = native
    ? 'electron'
    : Capacitor.isNativePlatform()
      ? (Capacitor.getPlatform() as 'android' | 'ios')
      : 'web';
  const raw: RawStorage = native ?? (kind === 'web' ? webRaw : capRaw);
  const store = new SaveStore(raw);

  const pauseCbs: (() => void)[] = [];
  const resumeCbs: (() => void)[] = [];
  const backCbs: (() => void)[] = [];
  if (kind === 'android' || kind === 'ios') {
    void App.addListener('pause', () => pauseCbs.forEach((f) => f()));
    void App.addListener('resume', () => resumeCbs.forEach((f) => f()));
    void App.addListener('backButton', () => backCbs.forEach((f) => f()));
  } else {
    // 웹(아이폰 Safari·앱인토스 웹뷰 포함): 탭 전환·홈으로 나가기·화면 잠금 = 일시정지(소리가 생기면 여기서 끈다)
    document.addEventListener('visibilitychange', () => {
      (document.hidden ? pauseCbs : resumeCbs).forEach((f) => f());
    });
    // 앱인토스 게임 내비게이션 바 자리 확인용: 주소에 ?toss=1 (SDK 연동 전 임시)
    if (kind === 'web' && new URLSearchParams(location.search).has('toss')) document.documentElement.classList.add('tossnav');
  }
  if (kind === 'web' || kind === 'ios') {
    // 아이폰 Safari·iOS 앱(WKWebView)은 user-scalable=no를 무시하므로 핀치 확대를 직접 막는다(더블탭 확대는 CSS touch-action: manipulation)
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    document.addEventListener('contextmenu', (e) => e.preventDefault()); // 길게 누르기 메뉴
  }

  return {
    kind,
    store,
    ads: createFakeAds(),
    saveText: (k, t) => store.save(k, t),
    loadText: async (k) => {
      const r = await store.load(k);
      return r.status === 'ok' ? r.text : null;
    },
    loadChecked: (k) => store.load(k),
    loadProfile: () => store.load(PROFILE_KEY),
    saveProfile: (t) => store.save(PROFILE_KEY, t),
    onPause: (cb) => pauseCbs.push(cb),
    onResume: (cb) => resumeCbs.push(cb),
    onBack: (cb) => backCbs.push(cb),
    exportFile: async (name, text) => {
      if (native) return native.exportFile(name, text);
      if (kind !== 'web') {
        const r = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Documents, encoding: Encoding.UTF8 });
        return r.uri;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-ndjson' }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return '';
    },
    describeStorage: async () =>
      native ? await native.savePath() : kind === 'web' ? 'localStorage' : 'Capacitor Preferences',
  };
}
