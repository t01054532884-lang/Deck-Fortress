// GPT 그림 원본 → 게임용 스프라이트(개발 2팀). 사용: node scripts/art-process.mjs [A 폴더] [B 폴더] [D 폴더]
// - 앱 아이콘(D/app_icon.png, app_icon_adaptive_src.png)만 바꿨으면 npm run art:icon (= 이 스크립트 + 런처 미리보기 release/launcher-preview.png).
// - 원본(기본: ../Deck-Fortress/art-src/gpt/A, B)은 저장소에 넣지 않는다. 결과만 public/art/ 에 저장.
// - 묶음 B: 카드 일러스트 → 가운데 기준 4:3 자르기(원본 가장자리는 잘려도 되게 그려짐) 384×288 webp,
//   아이콘 시트(3×3) → 칸별 투명 여백 정리 후 64×64 png.
// - 건물·적: 투명 여백 잘라냄 → 256×256 캔버스, 물체 아래끝 가로 중앙 = 피벗(캔버스 아래에서 8px 위).
// - 바닥 타일: 192×192(불투명). 이음매 점검 결과를 콘솔에 출력.
// - public/art/manifest.json(피벗·물체 크기), public/art/CREDITS.json(출처·AI 생성·수정 내용)을 같이 쓴다.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.resolve(process.argv[2] ?? path.join(root, '..', 'Deck-Fortress', 'art-src', 'gpt', 'A'));
const srcB = path.resolve(process.argv[3] ?? path.join(root, '..', 'Deck-Fortress', 'art-src', 'gpt', 'B'));
const CARD_W = 384, CARD_H = 288, CARD_KEEP = 0.8; // 원본 가로 80% 폭에서 4:3
const ICON = 64, ICON_PAD = 4;
/** 아이콘 시트 칸 순서(행1: 건설·공격 타워·전술 / 행2: 물리·화염·냉기 / 행3: 단일·범위·보급) */
const ICON_NAMES = ['kind_construction', 'kind_tower', 'kind_tactic', 'dmg_physical', 'dmg_fire', 'dmg_cold', 'target_single', 'target_area', 'supply'];
const out = path.join(root, 'public', 'art');
const SPRITE = 256;
const PAD_BOTTOM = 8;
const TILE = 192;
const ALPHA_MIN = 16; // 이 값 이하 알파는 여백(그림자 가장자리 잡음 무시)

/** 파일 → 분류. 타일은 별도 처리. */
const KIND = {
  tower_arrow: 'towers', tower_fire: 'towers', tower_mortar: 'towers', tower_frost: 'towers',
  wall_block_a: 'walls', wall_block_b: 'walls',
  core_beacon: 'base', spawn_gate: 'base',
  enemy_shadow: 'enemies', enemy_runner: 'enemies', enemy_armored: 'enemies',
  tile_ground_a: 'tiles', tile_ground_b: 'tiles',
};

async function alphaBox(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * c + 3] > ALPHA_MIN) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  // 피벗 = 물체 아래끝(y1) + 물체 가로 중앙. footX(맨 아래 3% 띠 중앙)는 참고용(발 하나만 닿는 적은 치우침)
  const band = Math.max(2, Math.round((y1 - y0) * 0.03));
  let sx = 0, n = 0;
  for (let y = y1 - band; y <= y1; y++) for (let x = x0; x <= x1; x++) if (data[(y * w + x) * c + 3] > ALPHA_MIN) { sx += x; n++; }
  return { w, h, x0, y0, x1, y1, baseX: (x0 + x1) / 2, footX: n ? sx / n : (x0 + x1) / 2 };
}

/** 타일 이음매: 왼↔오, 위↔아래 가장자리 평균 색 차(0~255). 12 넘으면 이음매가 보일 가능성. */
async function seam(file) {
  const { data, info } = await sharp(file).removeAlpha().resize(TILE, TILE).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  const px = (x, y, k) => data[(y * w + x) * c + k];
  let lr = 0, tb = 0;
  for (let i = 0; i < h; i++) for (let k = 0; k < 3; k++) lr += Math.abs(px(0, i, k) - px(w - 1, i, k));
  for (let i = 0; i < w; i++) for (let k = 0; k < 3; k++) tb += Math.abs(px(i, 0, k) - px(i, h - 1, k));
  let inner = 0; // 비교용: 안쪽 이웃 열끼리 차
  for (let i = 0; i < h; i++) for (let k = 0; k < 3; k++) inner += Math.abs(px(w / 2, i, k) - px(w / 2 + 1, i, k));
  return { leftRight: +(lr / h / 3).toFixed(1), topBottom: +(tb / w / 3).toFixed(1), innerNeighbor: +(inner / h / 3).toFixed(1) };
}

async function meanColor(file) {
  const s = await sharp(file).removeAlpha().stats();
  return s.channels.slice(0, 3).map((ch) => Math.round(ch.mean));
}

const manifest = { sprite: SPRITE, tile: TILE, items: {} };
const credits = [];
const report = { seams: {} };
for (const [name, kind] of Object.entries(KIND)) {
  const file = path.join(src, `${name}.png`);
  if (!fs.existsSync(file)) { console.warn(`없음: ${file}`); continue; }
  fs.mkdirSync(path.join(out, kind), { recursive: true });
  const dest = path.join(out, kind, `${name}.png`);
  const rel = `art/${kind}/${name}.png`;
  if (kind === 'tiles') {
    await sharp(file).removeAlpha().resize(TILE, TILE, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(dest);
    report.seams[name] = { ...(await seam(file)), mean: await meanColor(file) };
    manifest.items[name] = { file: rel, kind };
    credits.push({ file: rel, source: 'GPT 이미지 생성, 제작자 요청, 2026-12-06', aiGenerated: true, original: `${name}.png (1254×1254)`, changes: `${TILE}×${TILE} 축소(lanczos3), 알파 제거` });
    continue;
  }
  const b = await alphaBox(file);
  const ow = b.x1 - b.x0 + 1, oh = b.y1 - b.y0 + 1;
  const scale = Math.min((SPRITE - 4) / ow, (SPRITE - PAD_BOTTOM - 2) / oh);
  const sw = Math.max(1, Math.round(ow * scale)), sh = Math.max(1, Math.round(oh * scale));
  const piv = (b.baseX - b.x0) * scale; // 잘라낸 그림 안에서 피벗 x
  // 피벗이 캔버스 가로 중앙(128)에 오도록 배치. 넘치면 잘리지 않게 가로 위치만 조정.
  let left = Math.round(SPRITE / 2 - piv);
  left = Math.min(Math.max(left, 0), SPRITE - sw);
  const top = SPRITE - PAD_BOTTOM - sh;
  const body = await sharp(file).extract({ left: b.x0, top: b.y0, width: ow, height: oh }).resize(sw, sh, { kernel: 'lanczos3' }).png().toBuffer();
  await sharp({ create: { width: SPRITE, height: SPRITE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: body, left, top }]).png({ compressionLevel: 9 }).toFile(dest);
  manifest.items[name] = { file: rel, kind, pivotX: +(left + piv).toFixed(1), pivotY: SPRITE - PAD_BOTTOM, objW: sw, objH: sh };
  const bottomMarginPct = +(((b.h - 1 - b.y1) / b.h) * 100).toFixed(1);
  credits.push({ file: rel, source: 'GPT 이미지 생성, 제작자 요청, 2026-12-06', aiGenerated: true, original: `${name}.png (${b.w}×${b.h}, 아래 여백 ${bottomMarginPct}%)`, changes: `투명 여백 잘라냄 → ${SPRITE}×${SPRITE} 캔버스, 피벗(물체 아래끝 가로 중앙)을 아래 ${PAD_BOTTOM}px·가로 중앙에 맞춤` });
}
// ── 묶음 B: 카드 일러스트·아이콘 ──
if (fs.existsSync(srcB)) {
  manifest.cards = {};
  manifest.icons = {};
  fs.mkdirSync(path.join(out, 'cards'), { recursive: true });
  fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
  for (const file of fs.readdirSync(srcB).filter((n) => /^card_C\d\d.*\.png$/.test(n)).sort()) {
    const id = file.slice(5, 8);
    const meta = await sharp(path.join(srcB, file)).metadata();
    const w = Math.round(meta.width * CARD_KEEP), h = Math.round((w * CARD_H) / CARD_W);
    const left = Math.round((meta.width - w) / 2), top = Math.round((meta.height - h) / 2);
    const rel = `art/cards/${id}.webp`;
    await sharp(path.join(srcB, file)).removeAlpha().extract({ left, top, width: w, height: h }).resize(CARD_W, CARD_H, { kernel: 'lanczos3' }).webp({ quality: 80 }).toFile(path.join(out, 'cards', `${id}.webp`));
    manifest.cards[id] = rel;
    credits.push({ file: rel, source: 'GPT 이미지 생성, 제작자 요청, 2026-12-06', aiGenerated: true, original: `${file} (${meta.width}×${meta.height})`, changes: `가운데 기준 ${w}×${h}(4:3) 자르기 → ${CARD_W}×${CARD_H} webp(품질 80)` });
  }
  const sheet = path.join(srcB, 'icons_sheet_a.png');
  if (fs.existsSync(sheet)) {
    const meta = await sharp(sheet).metadata();
    const cw = Math.floor(meta.width / 3), ch = Math.floor(meta.height / 3);
    for (let i = 0; i < 9; i++) {
      const cell = await sharp(sheet).extract({ left: (i % 3) * cw, top: Math.floor(i / 3) * ch, width: cw, height: ch }).png().toBuffer();
      const trimmed = await sharp(cell).trim({ threshold: 1 }).png().toBuffer().catch(() => cell);
      const name = ICON_NAMES[i];
      const rel = `art/icons/${name}.png`;
      await sharp(trimmed).resize(ICON - ICON_PAD * 2, ICON - ICON_PAD * 2, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .extend({ top: ICON_PAD, bottom: ICON_PAD, left: ICON_PAD, right: ICON_PAD, background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 9 }).toFile(path.join(out, 'icons', `${name}.png`));
      manifest.icons[name] = rel;
      credits.push({ file: rel, source: 'GPT 이미지 생성, 제작자 요청, 2026-12-06', aiGenerated: true, original: `icons_sheet_a.png 칸 ${i + 1} (${meta.width}×${meta.height} 시트 3×3)`, changes: `칸 분할 → 투명 여백 정리 → ${ICON}×${ICON} png(여백 ${ICON_PAD}px)` });
    }
  }
} else console.warn(`묶음 B 없음: ${srcB}`);

// ── 묶음 D: 앱 아이콘 → Windows ico·창 아이콘, 웹 favicon, 스토어 1024, Android 적응형·레거시 ──
// 파일 이름·잘라내기 좌표는 scripts/art-config.json(appIcon). 원본을 바꾸면 npm run art:icon 한 번으로 모두 다시 나온다.
const srcD = path.resolve(process.argv[4] ?? path.join(root, '..', 'Deck-Fortress', 'art-src', 'gpt', 'D'));
const ICON_CFG = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'art-config.json'), 'utf8')).appIcon;
const iconSrc = path.join(srcD, ICON_CFG.source ?? 'app_icon.png');
const AND_CFG = ICON_CFG.android ?? {};
const andSrc = path.join(srcD, AND_CFG.source ?? 'app_icon_adaptive_src.png');
if (fs.existsSync(iconSrc) && fs.existsSync(andSrc)) {
  const SRC = 'GPT 이미지 생성, 제작자 요청, 2026-12-06';
  const meta = await sharp(iconSrc).metadata(), andMeta = await sharp(andSrc).metadata();
  const base = sharp(iconSrc).removeAlpha();
  const credit = (file, orig, m, changes) => credits.push({ file, source: SRC, aiGenerated: true, original: `${path.basename(orig)} (${m.width}×${m.height})`, changes });
  const png = (img, s) => img.clone().resize(s, s, { kernel: 'lanczos3' }).png({ compressionLevel: 9 });

  // 1) Windows: 여러 크기 PNG를 담은 .ico(256 포함) + 창 아이콘, 2) 웹 favicon, 3) 스토어 제출용(불투명 정사각)
  const resDir = path.join(root, 'build-res');
  fs.mkdirSync(resDir, { recursive: true });
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const pngs = await Promise.all(icoSizes.map((s) => png(base, s).toBuffer()));
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach((p, i) => {
    const e = 6 + 16 * i, s = icoSizes[i];
    head.writeUInt8(s >= 256 ? 0 : s, e); head.writeUInt8(s >= 256 ? 0 : s, e + 1);
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6); head.writeUInt32LE(p.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += p.length;
  });
  fs.writeFileSync(path.join(resDir, 'icon.ico'), Buffer.concat([head, ...pngs]));
  await png(base, 512).toFile(path.join(resDir, 'icon.png'));
  await png(base, 256).toFile(path.join(root, 'electron', 'icon.png'));
  await png(base, 64).toFile(path.join(root, 'public', 'favicon.png'));
  const store = ICON_CFG.storeSize ?? 1024;
  await png(base, store).toFile(path.join(resDir, `store-icon-${store}.png`));
  credit('build-res/icon.ico', iconSrc, meta, `${icoSizes.join('·')}px PNG 묶음 .ico`);
  credit('build-res/icon.png', iconSrc, meta, '512×512 png');
  credit('electron/icon.png', iconSrc, meta, '256×256 png(창 아이콘)');
  credit('public/favicon.png', iconSrc, meta, '64×64 png');
  // 아이폰 홈 화면(불투명, iOS가 모서리를 둥글게 깎음)·PWA 매니페스트
  await png(base, 180).toFile(path.join(root, 'public', 'apple-touch-icon.png'));
  for (const s of [192, 512]) await png(base, s).toFile(path.join(root, 'public', `icon-${s}.png`));
  credit('public/apple-touch-icon.png', iconSrc, meta, '180×180 png(아이폰 홈 화면)');
  credit('public/icon-192.png, icon-512.png', iconSrc, meta, 'PWA 매니페스트 아이콘');
  credit(`build-res/store-icon-${store}.png`, iconSrc, meta, `${store}×${store} png(스토어·iOS 제출용)`);
  // iOS 앱 아이콘(Capacitor ios/ 가 있을 때): 1024 한 장, 알파 없음(App Store는 투명 아이콘을 거부)
  const iosIcon = path.join(root, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset', 'AppIcon-512@2x.png');
  if (fs.existsSync(path.dirname(iosIcon))) {
    await sharp(await png(base, 1024).toBuffer()).flatten({ background: '#002E3D' }).removeAlpha().png().toFile(iosIcon);
    credit('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', iconSrc, meta, '1024×1024 png, 알파 없음(iOS 앱 아이콘)');
  }

  // 4) Android 적응형: 멀리서 본 원본을 crop(정사각)으로 잘라 108dp 배경 레이어 전체에 깐다. 전경은 투명.
  //    런처는 가운데 72dp(2/3)를 원·둥근 사각으로 잘라 보여 준다. 레거시 48dp는 그 보이는 가운데 부분과 같은 범위.
  const crop = AND_CFG.crop ?? { left: 0, top: 0, size: Math.min(andMeta.width, andMeta.height) };
  if (crop.left < 0 || crop.top < 0 || crop.left + crop.size > andMeta.width || crop.top + crop.size > andMeta.height) throw new Error('android.crop이 원본 밖: ' + JSON.stringify(crop));
  const cropBuf = await sharp(andSrc).removeAlpha().extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size }).png().toBuffer();
  const inset = Math.round(crop.size * (18 / 108)); // 108dp 중 바깥 18dp씩 = 보이는 72dp 밖
  const visBuf = await sharp(cropBuf).extract({ left: inset, top: inset, width: crop.size - 2 * inset, height: crop.size - 2 * inset }).png().toBuffer();
  const resA = path.join(root, 'android', 'app', 'src', 'main', 'res');
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const dir = path.join(resA, `mipmap-${d}`);
    const full = Math.round(108 * k), leg = Math.round(48 * k);
    await png(sharp(cropBuf), full).toFile(path.join(dir, 'ic_launcher_background.png'));
    await sharp({ create: { width: full, height: full, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png({ compressionLevel: 9 }).toFile(path.join(dir, 'ic_launcher_foreground.png'));
    const sq = Buffer.from(`<svg width="${leg}" height="${leg}"><rect width="${leg}" height="${leg}" rx="${Math.round(leg * (AND_CFG.legacyCornerRadius ?? 0.18))}" fill="#fff"/></svg>`);
    const circ = Buffer.from(`<svg width="${leg}" height="${leg}"><circle cx="${leg / 2}" cy="${leg / 2}" r="${leg / 2}" fill="#fff"/></svg>`);
    // sharp는 한 파이프라인에서 composite를 resize보다 먼저 처리하므로 줄인 뒤 따로 마스크
    const legBuf = await sharp(visBuf).resize(leg, leg, { kernel: 'lanczos3' }).ensureAlpha().png().toBuffer();
    await sharp(legBuf).composite([{ input: sq, blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher.png'));
    await sharp(legBuf).composite([{ input: circ, blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  }
  const adaptiveXml = '<?xml version="1.0" encoding="utf-8"?>\n<!-- 생성: scripts/art-process.mjs (배경 레이어 = 그림, 전경 = 투명) -->\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@mipmap/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n';
  for (const n of ['ic_launcher', 'ic_launcher_round']) fs.writeFileSync(path.join(resA, 'mipmap-anydpi-v26', `${n}.xml`), adaptiveXml);
  // 색 리소스(ic_launcher_background)는 잘라낸 그림 위 변 평균색으로 남겨 둔다(스플래시 등 단색이 필요한 곳용)
  const { data, info } = await sharp(cropBuf).raw().toBuffer({ resolveWithObject: true });
  const band = Math.max(2, Math.round(info.width * 0.01));
  const sum = [0, 0, 0];
  for (let i = 0; i < info.width * band; i++) for (let c = 0; c < 3; c++) sum[c] += data[i * info.channels + c];
  const bgHex = '#' + sum.map((v) => Math.round(v / (info.width * band)).toString(16).padStart(2, '0')).join('').toUpperCase();
  fs.writeFileSync(path.join(resA, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <!-- 앱 아이콘 잘라낸 그림 위 변 평균색: scripts/art-process.mjs -->\n    <color name="ic_launcher_background">${bgHex}</color>\n</resources>\n`);
  const cs = `(${crop.left},${crop.top}) ${crop.size}×${crop.size}`;
  credit('android/app/src/main/res/mipmap-*/ic_launcher_background.png', andSrc, andMeta, `${cs} 잘라 108dp(mdpi~xxxhdpi)로 축소, 적응형 배경 레이어 전체(전경은 투명)`);
  credit('android/app/src/main/res/mipmap-*/ic_launcher.png, ic_launcher_round.png', andSrc, andMeta, `${cs} 잘라낸 그림의 가운데 72/108(런처에 보이는 범위) → 레거시 48dp 둥근 사각·원`);
  manifest.appIcon = { source: path.basename(iconSrc), androidSource: path.basename(andSrc), crop, background: bgHex };
  console.log(`앱 아이콘: ${path.basename(iconSrc)} · Android ${path.basename(andSrc)} ${cs} · 색 ${bgHex}`);
} else console.warn(`앱 아이콘 원본 없음: ${iconSrc} / ${andSrc}`);
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(out, 'CREDITS.json'), JSON.stringify({ note: '게임 그림 출처. 원본은 저장소 밖(art-src/gpt)에 보관.', files: credits }, null, 2));
console.log(JSON.stringify({ out, count: Object.keys(manifest.items).length, ...report }, null, 1));
