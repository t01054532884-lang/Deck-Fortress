// 2-E5 보상형 광고 래퍼(명세 §6). 진짜 SDK(앱인토스 광고)는 2-E6에서 이 인터페이스 뒤에 붙인다.
// 지금은 가짜 구현만: 평소엔 available() = false → 상점에 광고 버튼이 자리째 없다(§6.4).
// 개발 확인용으로 localStorage `deckfortress.dev.fakeAds` = '1'이면 켜지고, show()는 잠깐 기다린 뒤 'earned'를 준다.
// 단 개발 메뉴가 꺼진 빌드(DEV_MENU false = 스토어·앱인토스 제출본)에서는 이 플래그를 무시하고 항상 꺼짐.
import { DEV_MENU } from './buildFlags';

export type AdPlacement = 'gold' | 'pack';
/** earned = 끝까지 봐서 보상 받을 자격(SDK userEarnedReward) · dismissed = 중간에 닫음 · failed = 불러오기 실패 */
export type AdOutcome = 'earned' | 'dismissed' | 'failed';

export interface AdService {
  /** 광고를 보여 줄 수 있는 빌드·환경인지. false면 광고 버튼을 그리지 않는다 */
  available(): boolean;
  /** 보상형 광고 1편. 보상(코어 grantAdReward)은 'earned'일 때만 준다 */
  show(placement: AdPlacement): Promise<AdOutcome>;
  /** 가짜 광고인지(화면에 "개발용" 표시) */
  readonly fake: boolean;
}

export const FAKE_ADS_KEY = 'deckfortress.dev.fakeAds';

const readFlag = (): boolean => {
  try { return localStorage.getItem(FAKE_ADS_KEY) === '1'; } catch { return false; }
};

export function setFakeAds(on: boolean): void {
  try { if (on) localStorage.setItem(FAKE_ADS_KEY, '1'); else localStorage.removeItem(FAKE_ADS_KEY); } catch { /* 저장소 막힘: 그냥 꺼진 채 */ }
}

/** 가짜 광고: 개발 메뉴가 있는 빌드에서 개발 플래그가 켜졌을 때만 available, 0.8초 뒤 끝까지 본 것으로 */
export function createFakeAds(delayMs = 800, devMenu = DEV_MENU): AdService {
  const on = (): boolean => devMenu && readFlag();
  return {
    fake: true,
    available: on,
    show: (_placement) => new Promise((res) => setTimeout(() => res(on() ? 'earned' : 'failed'), delayMs)),
  };
}
