// 빌드 플래그. 개발 메뉴(지도 "개발:" 목록)·가짜 광고는 개발 서버(npm run dev)와 VITE_DEV_MENU=1 빌드(TestFlight 테스트)에서만.
// 스토어·앱인토스 제출 빌드는 VITE_DEV_MENU를 비워 두면 꺼진다(기본 꺼짐 — 깜빡해도 제출본에 안 들어감).
export const DEV_MENU: boolean = import.meta.env.DEV || import.meta.env.VITE_DEV_MENU === '1';
