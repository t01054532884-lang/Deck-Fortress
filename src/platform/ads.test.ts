import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeAds, FAKE_ADS_KEY } from './ads';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});

describe('가짜 광고 래퍼(2-E5)', () => {
  afterEach(() => store.clear());

  it('개발 플래그가 없으면 꺼짐', () => {
    expect(createFakeAds(0, true).available()).toBe(false);
  });

  it('개발 메뉴 빌드 + 플래그면 켜지고 끝까지 본 것으로', async () => {
    store.set(FAKE_ADS_KEY, '1');
    const ads = createFakeAds(0, true);
    expect(ads.available()).toBe(true);
    await expect(ads.show('gold')).resolves.toBe('earned');
  });

  it('제출 빌드(개발 메뉴 꺼짐)는 플래그가 있어도 꺼짐', async () => {
    store.set(FAKE_ADS_KEY, '1');
    const ads = createFakeAds(0, false);
    expect(ads.available()).toBe(false);
    await expect(ads.show('pack')).resolves.toBe('failed');
  });
});
