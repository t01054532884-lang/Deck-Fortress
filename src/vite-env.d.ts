/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_MAX_WAVE?: string;
  /** '1'이면 지도 "개발:" 목록·가짜 광고를 켠다(TestFlight 테스트 빌드). 스토어·앱인토스 제출 빌드는 비워 둔다 */
  readonly VITE_DEV_MENU?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
/** vite.config.ts define: 개발 메뉴 빌드(개발 서버 또는 VITE_DEV_MENU=1)면 true. 제출 빌드에서 개발 전용 코드를 빼는 데 쓴다 */
declare const __DEV_MENU_BUILD__: boolean;
