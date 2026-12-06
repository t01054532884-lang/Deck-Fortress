# 덱 포트리스 — 아이폰 앱(TestFlight) 처음 한 번 할 일

제작자용 안내입니다. Mac 없이 **Codemagic**이 앱을 빌드하고 서명해서 App Store Connect(TestFlight)에 올립니다.
드래곤 특공대 때와 같은 애플 개발자 계정과 Codemagic 계정을 그대로 씁니다. **새로 돈이 드는 일은 없습니다.**

| 항목 | 값 |
|---|---|
| 앱 이름(홈 화면) | 덱 포트리스 |
| Bundle ID | `com.deckfortress.app` |
| 버전 | 0.0.6 (빌드 번호는 Codemagic이 TestFlight 최신 + 1로 자동) |
| 기기 | 아이폰 전용 · 한국어 |
| 화면 방향 | 이번 테스트 빌드는 **가로·세로 모두** 허용(두 방향을 비교해 보고 정하기) |
| 빌드 설정 | 저장소 루트 `codemagic.yaml`의 `ios-testflight` 워크플로 |

> 키·비밀번호·인증서는 저장소나 채팅에 올리지 않습니다. Codemagic·애플 웹 화면에만 입력합니다.

---

## 1. Bundle ID 등록 (Apple Developer)

1. https://developer.apple.com/account → **Certificates, Identifiers & Profiles** → **Identifiers** → **+**
2. **App IDs** → **App** → 계속
3. Description: `Deck Fortress` / Bundle ID: **Explicit** `com.deckfortress.app`
4. Capabilities는 아무것도 켜지 않아도 됩니다(로그인·결제·푸시 없음) → **Register**

## 2. App Store Connect에 새 앱 만들기

1. https://appstoreconnect.apple.com → **앱** → **+** → **신규 앱**
2. 플랫폼 **iOS**, 이름 **덱 포트리스**, 기본 언어 **한국어**, 번들 ID **com.deckfortress.app**, SKU 예: `deckfortress`(아무 영문), 사용자 액세스 **전체 액세스**
3. 만든 뒤 **앱 정보 → 일반 정보 → Apple ID**(10자리 숫자)를 메모합니다. 4번에서 씁니다.

## 3. Codemagic에 저장소 추가

1. https://codemagic.io → **Add application** → GitHub → **Deck-Fortress** 저장소 선택
2. 프로젝트 종류는 **codemagic.yaml** 사용으로 둡니다(화면에서 따로 설정하지 않음).
3. App Store Connect API 키는 드래곤 특공대와 같은 **Team integrations 키 `ansimgil_asc`**를 씁니다.
   이름이 다르면 `codemagic.yaml`의 `app_store_connect: ansimgil_asc`를 Codemagic에 등록된 이름으로 바꿔야 합니다(관리자팀에 알려 주세요).
4. 서명은 Codemagic **자동 서명**이 배포 인증서와 프로파일을 가져오거나 만듭니다. 따로 올릴 파일은 없습니다.

## 4. 앱 Apple ID를 codemagic.yaml에 넣기

`codemagic.yaml`의 이 줄에 2번에서 메모한 숫자를 넣습니다.

```yaml
        APP_STORE_APPLE_ID: ""   # ← 예: 6840000000
```

- 직접 고치기 어렵다면 숫자만 관리자팀에 알려 주세요. 관리자팀이 main에 넣습니다.
- 비워 두어도 첫 빌드는 됩니다(빌드 번호 1). 두 번째 빌드부터는 번호가 겹치지 않도록 꼭 넣어 주세요.

## 5. 빌드 버튼 누르기

1. Codemagic → Deck-Fortress → **Start new build**
2. 브랜치 **main**, 워크플로 **iOS TestFlight** → **Start new build**
3. 약 10~20분 걸립니다. 순서: npm 설치 → 테스트 → 게임 빌드 + Capacitor 동기화 → 서명 → 빌드 번호 → ipa → App Store Connect 업로드
4. 실패하면 빌드 화면의 빨간 단계 로그를 관리자팀에 전달해 주세요.

## 6. TestFlight 내부 테스터 추가

1. 업로드 후 App Store Connect → 덱 포트리스 → **TestFlight** 탭. 빌드가 "처리 중"에서 "테스트 가능"이 될 때까지 5~30분 걸립니다.
2. **내부 테스팅** → **+**(그룹 만들기, 예: `제작자`) → 본인 애플 계정을 테스터로 추가
3. 아이폰에 **TestFlight** 앱(App Store 무료)을 설치하고 초대를 수락하면 덱 포트리스를 설치할 수 있습니다.
4. 내부 테스터는 애플 심사 없이 바로 설치됩니다.

## 7. 수출 규정(암호화) 질문

- 앱에 `ITSAppUsesNonExemptEncryption = false`(표준 암호화 외 사용 없음)를 넣어 두었으므로, 보통은 질문이 뜨지 않습니다.
- 그래도 빌드에 "수출 규정 정보 누락"이 뜨면 **"아니요, 암호화를 사용하지 않음 / 면제 대상만 사용"**을 고릅니다.
  덱 포트리스는 서버 통신·로그인·결제가 없습니다(기기 안 저장만).

---

## 참고 (개발팀)

- 프로젝트: `ios/` (Capacitor 8, Swift Package Manager). 웹 빌드 `dist/`를 `npm run build:ios`로 `ios/App/App/public`에 복사합니다.
- 저장: 앱에서는 Capacitor Preferences(UserDefaults)를 씁니다. 웹 localStorage와 따로입니다.
- 안전 영역: 웹과 같은 CSS(`env(safe-area-inset-*)`, `viewport-fit=cover`)를 씁니다. `contentInset: never`.
- 개인정보 매니페스트: `ios/App/App/PrivacyInfo.xcprivacy`(추적·수집 없음, UserDefaults CA92.1, FileTimestamp C617.1).
- 아이콘: `npm run art`가 `art-src/gpt/D/app_icon.png`에서 1024 불투명 PNG(`AppIcon-512@2x.png`)를 만듭니다. 런치 화면은 청록 단색(#002E3D)입니다.
- Windows에서는 `npx cap sync ios`까지만 확인할 수 있습니다. Xcode 빌드는 Codemagic에서만 합니다.
