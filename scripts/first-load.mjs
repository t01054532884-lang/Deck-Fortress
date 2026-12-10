#!/usr/bin/env node
// 첫 판 전송량(3D 1단계 ⑦, 판정 3D-0단계 4번 셈법)
// 새 프로필로 앱을 열어 1-1 준비 화면이 그려질 때까지 받은 모든 파일(HTML·JS 동적 조각·CSS·글꼴·그림·소리·모델)의
// 압축 후 크기를 합친다. 예산: 앱인토스 웹 기본 렌더 기준 첫 판까지 ≤ 8MB.
//
//   npm run build && node scripts/first-load.mjs                 # 표만 출력(빌드마다)
//   node scripts/first-load.mjs --record <dev2.json 경로>        # perf.firstLoad[빌드]에 기록(BOM 없음)
//   옵션: --dist dist  --electron <electron.exe>  --modes 2d,3d
import { spawnSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dist = path.resolve(root, arg('dist', 'dist'));
const modes = arg('modes', '2d,3d').split(',');
const record = arg('record', '');
const BUDGET = 8 * 1024 * 1024;

let electron = arg('electron', '');
if (!electron) { try { electron = createRequire(import.meta.url)('electron'); } catch { /* 아래에서 안내 */ } }
if (!electron || !fs.existsSync(electron)) { console.error('electron 실행 파일을 찾지 못했어요. --electron <경로>로 알려 주세요.'); process.exit(2); }
if (!fs.existsSync(path.join(dist, 'index.html'))) { console.error(`${dist}/index.html이 없어요. 먼저 npm run build.`); process.exit(2); }

const sizes = new Map();
const sizeOf = (rel) => {
  if (sizes.has(rel)) return sizes.get(rel);
  const buf = fs.readFileSync(path.join(dist, rel));
  // 이미 압축된 형식(그림·글꼴·소리·모델)은 서버가 다시 압축하지 않는다고 본다
  const pre = /\.(png|webp|jpe?g|woff2?|mp3|ogg|m4a|glb|ktx2|ico)$/i.test(rel);
  const s = { raw: buf.length, gzip: pre ? buf.length : zlib.gzipSync(buf, { level: 9 }).length, br: pre ? buf.length : zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length };
  sizes.set(rel, s);
  return s;
};
const kindOf = (f) => (/\.js$/.test(f) ? 'js' : /\.css$/.test(f) ? 'css' : /\.html$/.test(f) ? 'html' : /\.(woff2?|ttf)$/.test(f) ? 'font' : /\.(png|webp|jpe?g|svg|ico)$/.test(f) ? 'image' : /\.(mp3|ogg|m4a|wav)$/.test(f) ? 'audio' : /\.(glb|ktx2)$/.test(f) ? 'model' : 'other');

let build = 'unknown';
try { build = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch { /* git 없음 */ }
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;

const results = {};
for (const mode of modes) {
  const out = path.join(os.tmpdir(), `df-firstload-${process.pid}-${mode}.json`);
  const r = spawnSync(electron, [path.join(here, 'first-load-electron.cjs'), dist, mode, out], { stdio: 'inherit', timeout: 120000 });
  if (!fs.existsSync(out)) { console.error(`${mode}: 측정 실패(electron 종료 코드 ${r.status})`); process.exit(1); }
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  fs.unlinkSync(out);
  const seen = new Set();
  const files = [];
  for (const g of res.files) {
    const rel = g.url === '/' ? 'index.html' : g.url.replace(/^\//, '');
    if (g.status !== 200 || seen.has(rel) || !fs.existsSync(path.join(dist, rel))) continue;
    seen.add(rel);
    files.push({ file: rel, kind: kindOf(rel), ...sizeOf(rel) });
  }
  const sum = (k) => files.reduce((a, f) => a + f[k], 0);
  const byKind = {};
  for (const f of files) byKind[f.kind] = (byKind[f.kind] ?? 0) + f.gzip;
  results[mode] = { reached: res.how, files: files.length, raw: sum('raw'), gzip: sum('gzip'), br: sum('br'), byKindGzip: byKind, top: [...files].sort((a, b) => b.gzip - a.gzip).slice(0, 8).map((f) => `${f.file} ${kb(f.gzip)}`) };
  if (!res.ok) console.error(`${mode}: 1-1 준비 화면까지 못 감(${res.how}) — 그때까지 받은 파일만 셌어요`);
}

function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(2) + 'MB' : (n / 1024).toFixed(1) + 'KB'; }
console.log(`첫 판 전송량 — v${version} ${build} (예산 ${kb(BUDGET)}, gzip 기준)`);
for (const [m, r] of Object.entries(results)) {
  console.log(`  ${m}: ${r.files}개 파일, gzip ${kb(r.gzip)} · br ${kb(r.br)} · 원본 ${kb(r.raw)} — 예산의 ${(r.gzip / BUDGET * 100).toFixed(1)}% (${r.reached})`);
  console.log(`      종류별(gzip): ${Object.entries(r.byKindGzip).map(([k, v]) => `${k} ${kb(v)}`).join(' · ')}`);
  console.log(`      큰 파일: ${r.top.join(', ')}`);
}

if (record) {
  const j = JSON.parse(fs.readFileSync(record, 'utf8').replace(/^﻿/, ''));
  j.perf ??= {};
  j.perf.firstLoad ??= {};
  j.perf.firstLoad[`v${version}_${build}`] = {
    measuredAt: new Date().toISOString(),
    rule: '판정 3D-0단계 4번: 새 프로필(저장·캐시 없음)로 열어 1-1 준비 화면이 그려지고 2.5초 뒤까지 받은 모든 파일, 압축 후(gzip 9, 그림·글꼴·소리·모델은 그대로). 새 사용자는 타이틀 없이 바로 1-1 안내 판으로 들어감',
    budgetBytes: BUDGET,
    ...Object.fromEntries(Object.entries(results).map(([m, r]) => [m, { files: r.files, gzipBytes: r.gzip, brBytes: r.br, rawBytes: r.raw, budgetPct: +(r.gzip / BUDGET * 100).toFixed(1), byKindGzip: r.byKindGzip, reached: r.reached }])),
  };
  fs.writeFileSync(record, JSON.stringify(j, null, 2)); // BOM 없이
  console.log(`기록: ${record} perf.firstLoad.v${version}_${build}`);
}
