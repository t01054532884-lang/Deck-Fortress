// 플랫폼 서비스 선택: Electron(파일) / Capacitor(Preferences) / 웹(localStorage).
import type { IPlatformServices } from '../core/api';
import { SaveStore, type LoadResult, type RawStorage } from './saveStore';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';

export type PlatformKind = 'electron' | 'android' | 'ios' | 'web';

interface NativeBridge {
  read(key: string): Promise<string | null>;
  write(key: string, text: string): Promise<void>;
  remove(key: string): Promise<void>;
  savePath(): Promise<string>;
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
  store: SaveStore;
  loadChecked(key: string): Promise<LoadResult>;
  describeStorage(): Promise<string>;
  onBack(cb: () => void): void;
}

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
    document.addEventListener('visibilitychange', () => {
      (document.hidden ? pauseCbs : resumeCbs).forEach((f) => f());
    });
  }

  return {
    kind,
    store,
    saveText: (k, t) => store.save(k, t),
    loadText: async (k) => {
      const r = await store.load(k);
      return r.status === 'ok' ? r.text : null;
    },
    loadChecked: (k) => store.load(k),
    onPause: (cb) => pauseCbs.push(cb),
    onResume: (cb) => resumeCbs.push(cb),
    onBack: (cb) => backCbs.push(cb),
    describeStorage: async () =>
      native ? await native.savePath() : kind === 'web' ? 'localStorage' : 'Capacitor Preferences',
  };
}
