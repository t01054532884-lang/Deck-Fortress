// A5: 앱 문자열·카드 데이터의 한글·ASCII가 Jua 서브셋(woff2)에 모두 있는지(빠지면 네모 글자). 기호는 시스템 글꼴로 대신 그려지므로 목록만 남긴다.
/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { collectAppChars, isHangul } from './fontChars';

const HERE = join(fileURLToPath(import.meta.url), '..');
const ROOT = join(HERE, '..', '..');
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|json|html|css)$/.test(f) && !/\.test\.ts$/.test(f)) out.push(p);
  }
  return out;
}
export function appFiles(): { name: string; text: string }[] {
  return [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'docs', 'gdd', 'data')), join(ROOT, 'index.html')].map((p) => ({ name: p, text: readFileSync(p, 'utf8') }));
}

/** woff2 → cmap(코드포인트 → 글리프 번호) */
function woff2Cmap(buf: Buffer): Map<number, number> {
  if (buf.toString('latin1', 0, 4) !== 'wOF2') throw new Error('woff2 아님');
  const numTables = buf.readUInt16BE(12);
  let o = 48;
  const b128 = (): number => { let v = 0; for (let i = 0; i < 5; i++) { const b = buf[o++]!; v = (v << 7) | (b & 0x7f); if (!(b & 0x80)) return v; } throw new Error('b128'); };
  const tables: { tag: string; len: number }[] = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[o++]!;
    const ti = flags & 0x3f, ver = flags >> 6;
    let tag = '';
    if (ti === 63) { tag = buf.toString('latin1', o, o + 4); o += 4; } else tag = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep'][ti] ?? `#${ti}`;
    const orig = b128();
    const transformed = tag === 'glyf' || tag === 'loca' ? ver === 0 : ver !== 0;
    const len = transformed ? b128() : orig;
    tables.push({ tag, len });
  }
  const data = brotliDecompressSync(buf.subarray(o, o + buf.readUInt32BE(20)));
  let at = 0, cmap: Buffer | null = null;
  for (const t of tables) { if (t.tag === 'cmap') cmap = data.subarray(at, at + t.len); at += t.len; }
  if (!cmap) throw new Error('cmap 없음');
  const map = new Map<number, number>();
  const n = cmap.readUInt16BE(2);
  for (let i = 0; i < n; i++) {
    const off = cmap.readUInt32BE(4 + i * 8 + 4);
    const fmt = cmap.readUInt16BE(off);
    if (fmt === 4) {
      const seg = cmap.readUInt16BE(off + 6) / 2, ends = off + 14, starts = ends + seg * 2 + 2, deltas = starts + seg * 2, ranges = deltas + seg * 2;
      for (let s = 0; s < seg; s++) {
        const end = cmap.readUInt16BE(ends + s * 2), start = cmap.readUInt16BE(starts + s * 2), delta = cmap.readInt16BE(deltas + s * 2), ro = cmap.readUInt16BE(ranges + s * 2);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g = 0;
          if (!ro) g = (c + delta) & 0xffff;
          else { const gi = cmap.readUInt16BE(ranges + s * 2 + ro + (c - start) * 2); g = gi ? (gi + delta) & 0xffff : 0; }
          if (g) map.set(c, g);
        }
      }
    } else if (fmt === 12) {
      const groups = cmap.readUInt32BE(off + 12);
      for (let k = 0; k < groups; k++) {
        const g0 = off + 16 + k * 12, s = cmap.readUInt32BE(g0), e = cmap.readUInt32BE(g0 + 4), gid = cmap.readUInt32BE(g0 + 8);
        for (let c = s; c <= e; c++) map.set(c, gid + c - s);
      }
    }
  }
  return map;
}

describe('A5 Jua 서브셋', () => {
  const font = readFileSync(join(HERE, 'fonts', 'jua.woff2'));
  const cmap = woff2Cmap(font);
  const chars = collectAppChars(appFiles());

  it('글꼴 파일 1개, 150KB 이하', () => {
    expect(readdirSync(join(HERE, 'fonts')).filter((f) => /\.(woff2?|ttf|otf)$/.test(f))).toEqual(['jua.woff2']);
    expect(font.length).toBeLessThanOrEqual(150 * 1024);
  });

  it('앱 문자열·카드 데이터의 한글·ASCII 중 서브셋에 없는 글자 0개', () => {
    const need = [...chars].filter((ch) => isHangul(ch) || (ch.codePointAt(0)! < 0x7f && ch !== '`')); // 백틱은 화면 문구에 안 씀(Jua에 없음)
    const missing = need.filter((ch) => !cmap.has(ch.codePointAt(0)!));
    expect(need.length).toBeGreaterThan(300);
    expect(missing).toEqual([]);
  });
});
