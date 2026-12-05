// 앱 아이콘 런처 모양 미리보기(원형·둥근 사각·스쿼클·레거시·108dp 안전 영역). 사용: node scripts/icon-preview.cjs [출력.png] (기본 release/launcher-preview.png)
const sharp=require(process.cwd()+'/node_modules/sharp');(async()=>{
const R='android/app/src/main/res/';
const full=await sharp(R+'mipmap-xxxhdpi/ic_launcher_background.png').resize(432,432).composite([{input:R+'mipmap-xxxhdpi/ic_launcher_foreground.png'}]).png().toBuffer(); // 적응형 = 배경 레이어(그림) + 전경(투명)
const view=await sharp(full).extract({left:72,top:72,width:288,height:288}).png().toBuffer();
const mask=(svg)=>sharp(view).ensureAlpha().composite([{input:Buffer.from(svg),blend:'dest-in'}]).png().toBuffer();
const circle=await mask('<svg width="288" height="288"><circle cx="144" cy="144" r="144" fill="#fff"/></svg>');
const rsq=await mask('<svg width="288" height="288"><rect width="288" height="288" rx="64" fill="#fff"/></svg>');
const squircle=await mask('<svg width="288" height="288"><path d="M144 0 C 270 0 288 18 288 144 C 288 270 270 288 144 288 C 18 288 0 270 0 144 C 0 18 18 0 144 0 Z" fill="#fff"/></svg>');
const safe0=await sharp(full).composite([{input:Buffer.from('<svg width="432" height="432"><rect x="72" y="72" width="288" height="288" fill="none" stroke="#ff0" stroke-width="3" stroke-dasharray="8 6"/><circle cx="216" cy="216" r="132" fill="none" stroke="#f0f" stroke-width="3"/></svg>')}]).png().toBuffer();
const safe=await sharp(safe0).resize(288,288).png().toBuffer();
const small=async(b)=>sharp(b).resize(48,48).png().toBuffer();
const leg=await sharp(R+'mipmap-xxxhdpi/ic_launcher.png').resize(288,288).png().toBuffer();
const legR=await sharp(R+'mipmap-xxxhdpi/ic_launcher_round.png').resize(288,288).png().toBuffer();
const W=320*6+40;const label=(t,x)=>`<text x="${x}" y="340" font-size="20" fill="#ddd" font-family="Malgun Gothic">${t}</text>`;
const txt=Buffer.from(`<svg width="${W}" height="470">${label('적응형 · 원형',40)}${label('적응형 · 둥근 사각',360)}${label('적응형 · 스쿼클',680)}${label('레거시 사각(API 24~25)',1000)}${label('레거시 원형',1320)}${label('108dp: 노랑=보이는 72dp, 분홍=안전 66dp',1620)}<text x="40" y="410" font-size="18" fill="#aaa" font-family="Malgun Gothic">실제 48px:</text></svg>`);
const comps=[{input:circle,left:20,top:20},{input:rsq,left:340,top:20},{input:squircle,left:660,top:20},{input:leg,left:980,top:20},{input:legR,left:1300,top:20},{input:safe,left:1620,top:20},{input:txt,left:0,top:0}];
let x=160;for(const b of [circle,rsq,squircle,leg,legR]){comps.push({input:await small(b),left:x,top:380});x+=70;}
await sharp({create:{width:W,height:470,channels:4,background:'#20242c'}}).composite(comps).png().toFile(process.argv[2] ?? (require('fs').mkdirSync('release', { recursive: true }), 'release/launcher-preview.png'));
})();
