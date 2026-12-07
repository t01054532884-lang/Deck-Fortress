/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_MAX_WAVE?: string;
  /** '1'이면 지도 "개발:" 목록·가짜 광고를 켠다(TestFlight 테스트 빌드). 스토어·앱인토스 제출 빌드는 비워 둔다 */
  readonly VITE_DEV_MENU?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
