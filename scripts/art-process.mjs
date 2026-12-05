// GPT 그림 원본 → 게임용 스프라이트(개발 2팀). 사용: node scripts/art-process.mjs [A 폴더] [B 폴더]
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
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(out, 'CREDITS.json'), JSON.stringify({ note: '게임 그림 출처. 원본은 저장소 밖(art-src/gpt)에 보관.', files: credits }, null, 2));
console.log(JSON.stringify({ out, count: Object.keys(manifest.items).length, ...report }, null, 1));
