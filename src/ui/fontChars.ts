// A5 글꼴: 앱 문자열·카드 데이터에 나오는 글자 모으기(Jua 서브셋 만들기와 빠진 글자 테스트가 같이 쓴다).
// TS·CSS는 문자열 리터럴 안의 글자만(주석·정규식·코드 문법은 화면에 안 나옴), JSON·HTML은 전체. 순수 함수 — 파일 읽기는 부르는 쪽에서.

/** TS/CSS 소스의 문자열 리터럴 내용만 이어 붙인다(주석 건너뜀, 템플릿의 ${…} 안 코드는 제외) */
export function stringLiterals(src: string): string {
  let out = '', i = 0;
  while (i < src.length) {
    const c = src[i]!, n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      i++;
      let depth = 0;
      while (i < src.length) {
        const d = src[i]!;
        if (d === '\\') { i += 2; continue; }
        if (c === '`' && depth === 0 && d === '$' && src[i + 1] === '{') { depth = 1; i += 2; continue; }
        if (depth) { if (d === '{') depth++; else if (d === '}') depth--; i++; continue; }
        if (d === c || (c !== '`' && d === '\n')) { i++; break; }
        out += d; i++;
      }
      out += '\n';
      continue;
    }
    i++;
  }
  return out;
}

/** 한글 음절·자모·호환 자모 */
export const isHangul = (ch: string): boolean => /[\uac00-\ud7a3\u1100-\u11ff\u3130-\u318f]/.test(ch);

/** 앱 글자 모음: ASCII 인쇄 문자 + 앱 문자열·데이터의 비ASCII 글자 */
export function collectAppChars(files: { name: string; text: string }[]): Set<string> {
  const set = new Set<string>();
  for (let c = 0x20; c < 0x7f; c++) set.add(String.fromCharCode(c));
  for (const f of files) {
    const t = /\.(json|html)$/.test(f.name) ? f.text : stringLiterals(f.text);
    for (const ch of t) if (ch.codePointAt(0)! >= 0x80 && !/\s/.test(ch)) set.add(ch);
  }
  return set;
}
