# Android debug APK 빌드(개발 2팀). 사용: npm run apk:debug
# - 프로젝트 경로에 한글("문서")이 있으면 AGP가 거부하므로 빈 드라이브 문자로 subst 해서 빌드한 뒤 해제한다.
# - Capacitor 8 플러그인은 Java 21 필요: JAVA21_HOME 또는 %LOCALAPPDATA%\Java\jdk-21
# - Android SDK: ANDROID_HOME 또는 %LOCALAPPDATA%\Android\Sdk
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
$jdk = if ($env:JAVA21_HOME) { $env:JAVA21_HOME } else { Join-Path $env:LOCALAPPDATA 'Java\jdk-21' }
if (-not (Test-Path (Join-Path $sdk 'platform-tools'))) { throw "Android SDK 없음: $sdk" }
if (-not (Test-Path (Join-Path $jdk 'bin\java.exe'))) { throw "Java 21 없음: $jdk" }

$used = (Get-PSDrive -PSProvider FileSystem).Name
$letter = @('Q','R','T','W','X','Y','Z') | Where-Object { $used -notcontains $_ } | Select-Object -First 1
if (-not $letter) { throw '빈 드라이브 문자 없음' }
subst "$($letter):" $root
try {
  $env:ANDROID_HOME = $sdk
  $env:JAVA_HOME = $jdk
  Push-Location "$($letter):\android"
  & .\gradlew.bat assembleDebug
  if ($LASTEXITCODE -ne 0) { throw "gradle 실패($LASTEXITCODE)" }
  Pop-Location
} finally {
  subst "$($letter):" /D
}
$apk = Join-Path $root 'android\app\build\outputs\apk\debug\app-debug.apk'
Write-Output "APK: $apk ($([math]::Round((Get-Item $apk).Length / 1MB, 1)) MB)"
