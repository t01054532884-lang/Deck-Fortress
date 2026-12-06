// 아이폰(같은 와이파이)에서 웹 빌드 열기: npm run phone  (= 빌드 + 이 스크립트)
// dist/를 PC의 모든 네트워크 주소로 내보내고, 아이폰 Safari에 칠 주소를 출력한다. 끄기: Ctrl+C.
// 처음 실행 때 Windows 방화벽 창이 뜨면 "개인 네트워크" 허용을 눌러야 아이폰에서 열린다(이 스크립트는 방화벽을 바꾸지 않음).
import { preview } from 'vite';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
  console.error('dist/가 없습니다. npm run phone 으로 실행하세요(빌드 포함).');
  process.exit(1);
}
const port = Number(process.env.PHONE_PORT ?? 5199);
const server = await preview({ root, preview: { host: process.env.PHONE_HOST ?? '0.0.0.0', port, strictPort: true }, logLevel: 'warn' });

// 가상 어댑터(WSL·Hyper-V·VirtualBox·VPN)는 뒤로, 보통 와이파이 주소(192.168.x / 10.x / 172.16~31.x)를 앞으로
const virt = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|Loopback|Tailscale|ZeroTier|vpn/i;
const addrs = Object.entries(os.networkInterfaces())
  .flatMap(([name, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => ({ name, ip: a.address })))
  .sort((a, b) => Number(virt.test(a.name)) - Number(virt.test(b.name)));

const line = '─'.repeat(52);
console.log(`\n${line}\n 덱 포트리스 — 아이폰에서 열기 (PC와 같은 와이파이)\n${line}`);
if (!addrs.length) console.log(' 네트워크 주소를 찾지 못했습니다. 와이파이 연결을 확인하세요.');
addrs.forEach((a, i) => console.log(`${i === 0 ? ' ▶' : '  '} http://${a.ip}:${port}/   (${a.name}${virt.test(a.name) ? ', 가상 어댑터' : ''})`));
console.log(`${line}
 1) 아이폰 Safari 주소창에 위 ▶ 주소를 그대로 입력
 2) 안 열리면: PC 방화벽 창에서 "개인 네트워크 허용"을 눌렀는지,
    아이폰과 PC가 같은 와이파이인지(게스트 와이파이는 기기끼리 막힐 수 있음) 확인
 3) 홈 화면에 추가: Safari 공유 버튼 → "홈 화면에 추가" → 주소창 없이 전체 화면
 4) 앱인토스 버튼 자리 미리보기: 주소 끝에 ?toss=1
 끄기: Ctrl+C
${line}`);
server.printUrls = () => {};
process.on('SIGINT', () => { void server.close().then(() => process.exit(0)); });
