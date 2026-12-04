const fs = require('fs');
const path = require('path');
const root = path.basename(__dirname)==='developer' ? path.resolve(__dirname,'..') : path.resolve(__dirname, '../Deck-Fortress-Planning');
const write = (name, content) => fs.writeFileSync(path.join(root, name), content, 'utf8');
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const table = (heads, rows) => `<div class="table-wrap"><table><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const callout = (title, text, type='note') => `<aside class="callout ${type}"><strong>${title}</strong><p>${text}</p></aside>`;
const fig = (name, caption, cls='') => `<figure class="${cls}"><a href="assets/${name}" target="_blank" rel="noopener"><img src="assets/${name}" alt="${esc(caption)}" loading="lazy"></a><figcaption>${caption}</figcaption></figure>`;
const list = items => `<ul>${items.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const sections=[];
const section=(id,title,body)=>sections.push({id,title,body});
const colors={ink:'#152d36',teal:'#31b7a6',amber:'#ffbd59',coral:'#f07e65',paper:'#f7f5ef'};
const cards=[
 {id:'C01',name:'방벽',type:'건설',cost:1,phase:'P0',copies:3,footprint:[[0,0]],effect:'1칸을 점유해 적 경로를 변경한다.',target:'빈 건설 가능 칸',tags:['wall'],rarity:'기본'},
 {id:'C02',name:'ㄴ자 방벽',type:'건설',cost:2,phase:'P0',copies:1,footprint:[[0,0],[0,1],[1,1]],effect:'ㄴ자 3칸을 점유한다. 90도 회전 가능.',target:'모든 점유 칸이 비어 있는 위치',tags:['wall','rotate'],rarity:'기본'},
 {id:'C03',name:'화살탑',type:'타워',cost:2,phase:'P0',copies:3,footprint:[[0,0]],damage:8,interval:0.75,range:3.5,damageType:'physical',effect:'단일 적에게 물리 피해. 기본 공격 수단.',target:'빈 건설 가능 칸',tags:['tower','physical'],rarity:'기본'},
 {id:'C04',name:'화염탑',type:'타워',cost:3,phase:'P0',copies:1,footprint:[[0,0]],damage:3,interval:0.5,range:2,damageType:'fire',coneDegrees:70,effect:'현재 목표 방향의 부채꼴 안 모든 적에게 화염 피해. P0에는 화상 지속 피해 없음.',target:'빈 건설 가능 칸',tags:['tower','fire','area'],rarity:'기본'},
 {id:'C05',name:'박격포',type:'타워',cost:4,phase:'P0',copies:1,footprint:[[0,0]],damage:16,interval:2,range:4,damageType:'physical',aoeRadius:1.2,effect:'발사 시 고정한 지점에 0.4초 뒤 범위 피해. 최소 사거리 없음.',target:'빈 건설 가능 칸',tags:['tower','physical','area'],rarity:'기본'},
 {id:'C06',name:'서리탑',type:'타워',cost:3,phase:'P0',copies:1,footprint:[[0,0]],damage:4,interval:1,range:3,damageType:'cold',slow:0.25,slowSeconds:2,effect:'단일 적에게 냉기 피해와 2초 동안 25% 감속. 보스 감속량은 절반.',target:'빈 건설 가능 칸',tags:['tower','cold','slow'],rarity:'기본'},
 {id:'C07',name:'수리',type:'전술',cost:2,phase:'P0',copies:1,footprint:[],effect:'기지 체력 4 회복. 최대 체력 초과 불가. 체력이 가득 차면 사용 불가.',target:'기지',tags:['tactic','heal'],rarity:'기본'},
 {id:'C08',name:'재정비',type:'전술',cost:1,phase:'P0',copies:1,footprint:[],effect:'손패의 다른 카드 1장을 이번 웨이브 보류 더미로 보내고 2장 뽑는다. 웨이브당 1회.',target:'다른 손패 카드 1장',tags:['tactic','draw'],rarity:'기본'},
 {id:'C09',name:'발전기',type:'지원',cost:2,phase:'P1',copies:0,footprint:[[0,0]],effect:'상하좌우로 직접 인접한 공격 타워의 공격 간격 ×0.85. 동일 효과 중첩 불가, 지원 건물에는 효과 없음.',target:'빈 건설 가능 칸',tags:['support','adjacent'],rarity:'일반'},
 {id:'C10',name:'증폭기',type:'지원',cost:2,phase:'P1',copies:0,footprint:[[0,0]],effect:'상하좌우로 직접 인접한 공격 타워의 사거리 +0.5칸. 동일 효과 중첩 불가.',target:'빈 건설 가능 칸',tags:['support','adjacent'],rarity:'일반'},
 {id:'C11',name:'과부하',type:'전술',cost:1,phase:'P1',copies:0,footprint:[],effect:'공격 타워 1기의 피해 ×1.5, 다음 전투의 첫 10초 동안만 적용. 타워당 웨이브 1회.',target:'배치된 공격 타워',tags:['tactic','buff'],rarity:'일반'},
 {id:'C12',name:'방어 개조',type:'전술',cost:2,phase:'P1',copies:0,footprint:[],effect:'기지 최대 체력 +2, 현재 체력 +2. 한 전투에서 최대 3회. 최대치에서 사용 불가.',target:'기지',tags:['tactic','core'],rarity:'일반'}
];
const enemies=[
 {id:'E01',name:'그림자',phase:'P0',hp:32,speed:1.1,armor:0,leak:1,slowMultiplier:1,role:'일반 무리 / 기준 적'},
 {id:'E02',name:'질주체',phase:'P0',hp:20,speed:1.8,armor:0,leak:1,slowMultiplier:1,role:'빠른 적 / 짧은 경로의 약점 노출'},
 {id:'E03',name:'중갑체',phase:'P0',hp:120,speed:0.65,armor:3,leak:2,slowMultiplier:1,role:'물리 방어 / 화염·냉기 대응 확인'},
 {id:'E04',name:'방패체',phase:'P2',hp:80,speed:0.9,armor:1,leak:2,slowMultiplier:1,role:'아트 탐색용. 방향 방어 규칙 미확정, 초기 구현 제외'},
 {id:'E05',name:'고대 공성체',phase:'P2',hp:900,speed:0.5,armor:2,leak:20,slowMultiplier:0.5,role:'보스. 공격 패턴 미확정, P0/P1 등장 제외'}
];
const waves=[
 {wave:1,groups:[['E01',8,0.9]],intro:'일반 적과 첫 경로 확인'},
 {wave:2,groups:[['E01',12,0.65]],intro:'무리 처리'},
 {wave:3,groups:[['E02',10,0.65]],intro:'빠른 적과 감속의 가치'},
 {wave:4,groups:[['E03',3,1.4],['E01',8,0.7]],intro:'물리 방어와 속성 대응'},
 {wave:5,groups:[['E01',20,0.4]],intro:'범위 공격'},
 {wave:6,groups:[['E02',12,0.5],['E03',4,1.0]],intro:'속도·체력 혼합'},
 {wave:7,groups:[['E03',7,0.9],['E01',12,0.4]],intro:'누적 건설 효율'},
 {wave:8,groups:[['E02',12,0.45],['E03',8,0.8],['E01',12,0.4]],intro:'종합 검증 / 프로토타입 최종 웨이브'}
].map(w=>({...w,supplyIncome:Math.min(9,6+Math.floor((w.wave-1)/3)),groupGapSeconds:1.5,rewardAfter:[2,5].includes(w.wave)?'P1 only: choose one of three cards or skip':'none',count:w.groups.reduce((a,g)=>a+g[1],0)}));
const cardTable=table(['ID / 단계','카드 · 비용','효과 / 대상'],cards.map(c=>[`${c.id}<br><span class="pill">${c.phase}</span>`, `<b>${c.name}</b><br>${c.type} · 보급 ${c.cost}`,`${c.effect}<br><small>대상: ${c.target} · 시작 덱 ${c.copies}장</small>`]));
const mapLayouts={
 maze:{walls:[[2,0],[2,1],[2,2],[2,3],[2,4],[2,5],[5,2],[5,3],[5,4],[5,5],[5,6],[5,7],[8,0],[8,1],[8,2],[8,3],[8,4],[8,5]],towers:[[3,5,'F'],[6,2,'F'],[9,4,'A'],[7,6,'M']]},
 focus:{walls:[[3,0],[3,1],[3,2],[3,4],[3,5],[3,6],[3,7],[8,0],[8,1],[8,2],[8,4],[8,5],[8,6],[8,7]],towers:[[5,4,'A'],[6,4,'F'],[7,4,'M'],[6,5,'S']]},
 network:{walls:[[2,0],[2,1],[2,2],[2,3],[2,4],[8,4],[8,5],[8,6],[8,7]],towers:[[5,2,'A'],[4,3,'F'],[5,3,'G'],[6,3,'M'],[5,4,'A']]}
};
function bfs(blocked){const q=[[0,3]],seen=new Set(['0,3']),prev={};for(let i=0;i<q.length;i++){let [x,y]=q[i];if(x===11&&y===3){let k='11,3',p=[];while(k){p.push(k.split(',').map(Number));k=prev[k];}return p.reverse();}for(const [dx,dy]of [[1,0],[0,-1],[0,1],[-1,0]]){const a=x+dx,b=y+dy,k=a+','+b;if(a<0||a>=12||b<0||b>=8||seen.has(k)||blocked.has(k))continue;seen.add(k);prev[k]=x+','+y;q.push([a,b]);}}return null;}
function boardSvg(mode='maze',ox=24,oy=60,s=37){const l=mapLayouts[mode],blocked=new Set([...l.walls,...l.towers.map(t=>t.slice(0,2))].map(a=>a.join(','))),route=bfs(blocked);let out='';for(let y=0;y<8;y++)for(let x=0;x<12;x++)out+=`<rect x="${ox+x*s}" y="${oy+y*s}" width="${s-2}" height="${s-2}" rx="4" fill="${(x+y)%2?'#223e47':'#28464d'}"/>`;out+=`<polyline points="${route.map(([x,y])=>`${ox+x*s+s/2-1},${oy+y*s+s/2-1}`).join(' ')}" fill="none" stroke="#ffbd59" stroke-width="5" stroke-linejoin="round" opacity=".8"/>`;for(const[x,y]of l.walls)out+=`<rect x="${ox+x*s+3}" y="${oy+y*s+3}" width="${s-8}" height="${s-8}" rx="4" fill="#91a6a5" stroke="#bed0c9"/>`;for(const[x,y,t]of l.towers){const fill={A:'#60c0df',F:'#f07e65',M:'#ffbd59',S:'#99d6f5',G:'#50d8b9'}[t];out+=`<circle cx="${ox+x*s+s/2-1}" cy="${oy+y*s+s/2-1}" r="${s*.37}" fill="${fill}"/><text x="${ox+x*s+s/2-1}" y="${oy+y*s+s/2+4}" font-size="${s*.36}" text-anchor="middle" fill="#10242c" font-weight="800">${t}</text>`;}for(const[x,y,label,fill]of [[0,3,'IN','#ee8d7b'],[11,3,'CORE','#ffbd59']])out+=`<rect x="${ox+x*s+2}" y="${oy+y*s+2}" width="${s-6}" height="${s-6}" rx="5" fill="${fill}"/><text x="${ox+x*s+s/2-1}" y="${oy+y*s+s/2+3}" text-anchor="middle" font-size="${s*.24}" font-weight="800" fill="#10242c">${label}</text>`;return out;}
const svgWrap=(w,h,body)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>text{font-family:'Malgun Gothic','Segoe UI',sans-serif}</style>${body}</svg>`;
write('assets/04-formation-diagrams.svg',svgWrap(1500,460,`<rect width="1500" height="460" rx="24" fill="#122b34"/>${[['maze','01  미로형','경로를 늘려 공격 시간을 확보'],['focus','02  집중포화형','감속 구역에 화력을 집중'],['network','03  연결형 · P1','지원 건물의 인접 효과 활용']].map(([m,t,d],i)=>`<g transform="translate(${i*500},0)"><text x="24" y="35" font-size="22" fill="#fff" font-weight="700">${t}</text>${boardSvg(m)}<text x="24" y="395" font-size="17" fill="#b3cccd">${d}</text><text x="24" y="425" font-size="13" fill="#8cabad">A 화살 · F 화염 · M 박격 · S 서리 · G 발전</text></g>`).join('')}`));
write('assets/05-system-loop.svg',svgWrap(1400,440,`<rect width="1400" height="440" rx="24" fill="#122b34"/><text x="40" y="48" fill="#fff" font-size="26" font-weight="700">덱 설계 → 공간 설계 → 전투 검증</text>${['출발 덱 편집','다음 적 확인','손패 · 보급','배치 · 되돌리기','자동 전투','보상 · 다음 웨이브'].map((t,i)=>`<rect x="${35+i*225}" y="95" width="205" height="95" rx="14" fill="${i===4?'#ac624c':'#28565b'}"/><text x="${137+i*225}" y="150" fill="#fff" font-size="18" text-anchor="middle" font-weight="700">${t}</text>${i<5?`<text x="${249+i*225}" y="150" fill="#ffbd59" font-size="22">→</text>`:''}`).join('')}<path d="M1260 205 V260 H362 V205" fill="none" stroke="#ffbd59" stroke-width="3"/><text x="650" y="295" fill="#ffbd59" font-size="19">건물 유지 / 보급 새로 지급 / 손패 교체</text><rect x="40" y="335" width="1320" height="65" rx="12" fill="#203e47"/><text x="65" y="374" fill="#c2d6d5" font-size="18">P0: 한 맵 · 8웨이브     P1: 보상 카드 · 인접 지원     P2: 여러 전투를 연결하는 원정</text>`));
write('assets/06-desktop-wireframe.svg',svgWrap(1440,900,`<rect width="1440" height="900" fill="#0e232c"/><rect x="24" y="20" width="1392" height="62" rx="12" fill="#25434c"/><text x="45" y="59" fill="#fff" font-size="21">준비 단계   |   WAVE 03 / 08</text><text x="700" y="59" fill="#ffbd59" font-size="21">기지 18 / 20     보급 8     덱 7 / 버림 0 / 보류 0</text><g transform="translate(25,95)">${boardSvg('maze',36,35,65)}</g><rect x="880" y="110" width="530" height="520" rx="16" fill="#203d47"/><text x="905" y="153" fill="#fff" font-size="24" font-weight="700">다음 적 / 선택한 대상</text><text x="905" y="200" fill="#bcd4d3" font-size="20">질주체 ×10 · 이동 속도 높음</text><text x="905" y="245" fill="#bcd4d3" font-size="19">예상 경로: 금색 선 · 경로 차단 불가</text><text x="905" y="305" fill="#ffbd59" font-size="23">화염탑 · 보급 3</text><text x="905" y="350" fill="#bcd4d3" font-size="19">피해 3 / 0.5초 · 사거리 2칸</text><text x="905" y="390" fill="#bcd4d3" font-size="19">공격 범위와 설치 결과를 미리 표시</text><rect x="905" y="445" width="210" height="58" rx="10" fill="#34565c"/><text x="1010" y="481" fill="#fff" font-size="19" text-anchor="middle">회전 R</text><rect x="1130" y="445" width="250" height="58" rx="10" fill="#34565c"/><text x="1255" y="481" fill="#fff" font-size="19" text-anchor="middle">실행 취소 Ctrl+Z</text><text x="905" y="564" fill="#86aaa9" font-size="17">배치 확정 전 비용과 경로를 검증한다.</text>${['방벽 | 1','화살탑 | 2','화염탑 | 3','박격포 | 4','재정비 | 1'].map((t,i)=>`<rect x="${45+i*172}" y="700" width="156" height="165" rx="12" fill="${i===2?'#754738':'#284c55'}" stroke="${i===2?'#ffbd59':'#47656b'}"/><text x="${123+i*172}" y="750" fill="#fff" font-size="20" text-anchor="middle">${t}</text><text x="${123+i*172}" y="824" fill="#bbd0cd" font-size="16" text-anchor="middle">선택 → 위치 → 확정</text>`).join('')}<rect x="960" y="700" width="420" height="85" rx="12" fill="#ffbd59"/><text x="1170" y="752" fill="#142a32" font-size="27" text-anchor="middle" font-weight="700">전투 시작</text><text x="963" y="833" fill="#a5c1c1" font-size="18">설계도 · 고정 좌표 및 문구는 구현 참고</text>`));
write('assets/07-mobile-wireframe.svg',svgWrap(1280,650,`<rect width="1280" height="650" rx="28" fill="#0e232c"/><rect x="22" y="20" width="1236" height="55" rx="10" fill="#24434c"/><text x="42" y="55" fill="#fff" font-size="21">준비 03/08</text><text x="400" y="55" fill="#ffbd59" font-size="21">기지 18/20   보급 8</text><text x="970" y="55" fill="#bcd4d3" font-size="20">다음 적 ▸</text><g transform="translate(15,80)">${boardSvg('focus',20,5,47)}</g><rect x="650" y="94" width="598" height="348" rx="14" fill="#203e47"/><text x="676" y="133" fill="#fff" font-size="23">선택: 화염탑 · 보급 3</text><text x="676" y="178" fill="#bcd4d3" font-size="20">① 카드 탭  ② 칸 탭  ③ 확정</text><text x="676" y="222" fill="#bcd4d3" font-size="20">길게 누르기: 상세 / 효과 범위</text><rect x="676" y="262" width="170" height="62" rx="10" fill="#385b63"/><text x="761" y="301" fill="#fff" font-size="21" text-anchor="middle">취소</text><rect x="864" y="262" width="170" height="62" rx="10" fill="#385b63"/><text x="949" y="301" fill="#fff" font-size="21" text-anchor="middle">회전</text><rect x="1052" y="262" width="170" height="62" rx="10" fill="#ffbd59"/><text x="1137" y="301" fill="#18343c" font-size="21" text-anchor="middle">확정</text><text x="676" y="385" fill="#8bb4b4" font-size="17">한 번의 탭으로 설치·소비하지 않는다.</text>${['벽 1','화살 2','화염 3','박격 4','교체 1'].map((t,i)=>`<rect x="${34+i*145}" y="485" width="130" height="140" rx="12" fill="${i===2?'#754738':'#2b4e57'}" stroke="#65817f"/><text x="${99+i*145}" y="535" fill="#fff" text-anchor="middle" font-size="22">${t}</text><text x="${99+i*145}" y="588" fill="#bbcecd" text-anchor="middle" font-size="16">길게: 상세</text>`).join('')}<rect x="815" y="485" width="402" height="140" rx="14" fill="#ffbd59"/><text x="1016" y="563" fill="#18343c" font-size="29" font-weight="700" text-anchor="middle">전투 시작</text>`));
write('assets/08-card-anatomy.svg',svgWrap(1200,680,`<rect width="1200" height="680" rx="22" fill="#122b34"/><rect x="68" y="45" width="330" height="590" rx="22" fill="#eee5d0" stroke="#c99f58" stroke-width="5"/><circle cx="110" cy="90" r="28" fill="#367a7a"/><text x="110" y="99" fill="#fff" text-anchor="middle" font-size="28" font-weight="700">3</text><text x="245" y="100" fill="#283d42" text-anchor="middle" font-size="30" font-weight="700">화염탑</text><rect x="92" y="134" width="282" height="228" rx="12" fill="#38545c"/><path d="M176 322V230H286V322Z" fill="#bb7748"/><ellipse cx="231" cy="230" rx="55" ry="21" fill="#e4ab62"/><path d="M232 210C180 180 245 140 250 155C235 178 290 180 260 210Z" fill="#ffbd59"/><text x="232" y="399" text-anchor="middle" fill="#715844" font-size="21">타워 · 화염 · 범위</text><text x="112" y="451" fill="#273e43" font-size="22">피해 3 / 0.5초</text><text x="112" y="490" fill="#273e43" font-size="22">사거리 2칸 · 부채꼴 70°</text><text x="112" y="544" fill="#52676a" font-size="18">물리 방어를 무시합니다.</text><text x="112" y="594" fill="#6d7f7c" font-size="16">C04 · 1칸 · P0 테스트 수치</text>${[['① 비용','현재 보급보다 크면 비활성화'],['② 이름과 분류','색상 + 텍스트 + 아이콘 병행'],['③ 아트 영역','컨셉 이미지와 실제 카드 효과 분리'],['④ 핵심 수치','모호한 강함 대신 피해·간격·사거리'],['⑤ 자세한 규칙','상세 패널에서 판정과 예외 확인'],['⑥ 데이터 식별','고정 ID로 저장·분석·번역 연결']].map(([a,b],i)=>`<text x="475" y="${100+i*94}" fill="#ffbd59" font-size="24" font-weight="700">${a}</text><text x="475" y="${134+i*94}" fill="#bbd0d0" font-size="21">${b}</text>`).join('')}`));
write('assets/09-deck-editor.svg',svgWrap(1360,800,`<rect width="1360" height="800" rx="20" fill="#122b34"/><text x="35" y="53" font-size="28" fill="#fff" font-weight="700">출발 덱 편집 / 기본 방어 덱</text><text x="35" y="95" font-size="19" fill="#b8d0d0">P0 · 12~18장 · 동일 카드 최대 3장 · 공격 타워 4장 이상 · 건설 2장 이상 · 전술 최대 4장</text><rect x="30" y="120" width="850" height="640" rx="14" fill="#1f3d46"/>${cards.slice(0,8).map((c,i)=>{const x=52+(i%4)*205,y=145+Math.floor(i/4)*265;return `<rect x="${x}" y="${y}" width="183" height="237" rx="12" fill="#365861" stroke="#718d8a"/><text x="${x+18}" y="${y+38}" fill="#ffbd59" font-size="24">${c.cost}</text><text x="${x+92}" y="${y+94}" fill="#fff" font-size="23" text-anchor="middle">${c.name}</text><text x="${x+92}" y="${y+136}" fill="#c4d4ce" font-size="18" text-anchor="middle">${c.type}</text><text x="${x+92}" y="${y+200}" fill="#ffbd59" font-size="20" text-anchor="middle">−    ${c.copies}    ＋</text>`}).join('')}<rect x="905" y="120" width="425" height="640" rx="14" fill="#24454d"/><text x="930" y="165" fill="#fff" font-size="25">덱 구성 12 / 18</text>${[['건설 4장',220],['攻撃 타워 6장',265],['전술 2장',310],['평균 보급 2.0',355],['검증: 출발 가능',435]].map(([t,y])=>`<text x="930" y="${y}" fill="#bce0d6" font-size="23">${t.replace('攻撃','공격')}</text>`).join('')}<text x="930" y="500" fill="#a9c6c4" font-size="18">카드 종류를 해금하면</text><text x="930" y="532" fill="#a9c6c4" font-size="18">허용 복사본을 자유롭게 편성</text><rect x="930" y="590" width="375" height="75" rx="12" fill="#ffbd59"/><text x="1117" y="638" fill="#183039" font-size="25" text-anchor="middle" font-weight="700">덱 저장 / 출발</text>`));

// Content sections are appended below. This generator is included separately for maintainability.
section('brief','제품 정의와 문서 사용법',`
<p class="lead">덱으로 준비하고, 공간으로 설계하며, 전투 결과로 판단하는 싱글플레이 전략 디펜스.</p>
<p>가칭 <b>DECK FORTRESS / 덱 포트리스</b>. Emberward의 공간 설계에서 영감을 받되, 출발 덱 편집과 전투 중 카드 순환, 지원 건물의 직접 인접 효과를 결합하는 독자적인 제품 방향이다. 명칭·세계관·수치는 제안이며 사용자 최종 확정 사항이 아니다.</p>
${table(['구분','내용'],[
 ['사용자가 제시한 요구','Emberward 느낌의 전략 디펜스, 여러 방어 구조, 카드 뽑기·관리, 하스스톤처럼 출발 덱 구성, Steam·App Store·Google Play·앱인토스 출시 희망'],
 ['이 문서의 권장 기본안','고정 격자 / 준비 단계에서 카드 사용 / 자동 전투 / 오프라인 싱글플레이 / PC에서 개발하며 터치 조작을 조기 검증'],
 ['아직 결정하지 않은 사항','최종 아트·세계관, 유료 판매 가격, 모바일·토스 과금 방식, 카드 전체 수, 최종 출시일'],
 ['설계 우선순위','공정한 선택 → 명확한 피드백 → 서로 다른 방어 구조 → 플랫폼 확장'],
 ['대상 독자','기획자, Unity 개발자, UI·아트 제작자, 테스트 담당자 및 AI 코딩 도구']
])}
${callout('상태 표기','<b>요구</b>는 사용자 의도, <b>기본안</b>은 구현을 위한 제안 규칙, <b>실험</b>은 플레이테스트로 판단할 가설, <b>후속</b>은 초기 범위에서 제외한 항목이다. “기본안”도 승인된 최종 사양을 의미하지 않는다.')}
<p>읽는 순서: 제품 정의 → 전투 규칙 → 카드·덱 → 경로·공격 판정 → UI → 구현·검수. 개발은 P0부터 시작하고, 상위 단계 기능을 먼저 섞지 않는다. 이미지 클릭으로 원본을 열 수 있고, 모든 자료는 인터넷 연결 없이 읽을 수 있다.</p>`);

section('pillars','핵심 재미와 차별화',`
${table(['설계 원칙','플레이어 경험','검증 방법'],[
 ['덱과 공간의 상호작용','화염 덱은 꺾이는 통로, 박격 덱은 밀집 구역을 만들고 싶어진다.','같은 맵에 다른 덱을 주었을 때 경로·배치가 바뀌는지 관찰'],
 ['확률 속의 통제','손패는 달라도 다음 적을 보고 대응한다. 첫 공격 수단은 보장한다.','패배 이유를 운 외의 선택으로 설명할 수 있는지 확인'],
 ['되돌릴 수 있는 준비','설치 전 경로와 비용을 보고, 전투 시작 전에는 실수를 수정한다.','설명 없이 설치·취소·시작 가능한지 확인'],
 ['읽을 수 있는 전투','무엇이 적을 막고, 무엇이 새고 있는지 한 화면에서 파악한다.','모바일에서 경로·감속·기지 피해를 구분하는지 확인']
])}
<p><b>차별화 가설:</b> 자유로운 미로 건설 자체를 복제하기보다, “직접 편집한 덱 → 손패로 공간 설계 → 인접 지원으로 전술 완성”을 제품의 설명 문장으로 사용한다. 테트로미노 전체 시스템, 기존 게임의 UI·문구·아트를 재현하지 않는다. P0에는 1칸과 ㄴ자 방벽만 두어 공간 전략이 유효한지 확인한다.</p>
${table(['채택하는 참고 요소','독립적으로 설계할 요소'],[
 ['Emberward: 경로 설계와 타워 배치의 상호작용','이 문서의 카드 순환, 보급, 덱 편집, 인접 지원 규칙'],
 ['덱 구성 게임: 비용 곡선·복사본 제한·조합 고민','카드 명칭·틀·아이콘·효과 문구·보상 구조'],
 ['모바일 전략 게임: 탭 조작과 중단 후 재개','실시간 손놀림을 강제하지 않는 준비 중심 전투']
])}`);

section('scope','개발 범위: P0 → P1 → P2',`
${table(['단계','포함','명확히 제외','완료 기준'],[
 ['P0 · 핵심 시제품','맵 1개 / 8웨이브 / 기본 카드 8종 / 적 3종 / 12장 덱 / 경로 미리보기 / 준비 되돌리기 / 자동 전투 / 시작 지점 저장','지원 건물, 보상 선택, 성장, 상점, 업적, 로그인, 결제, 클라우드, 광고','검수표 P0 항목 통과 + 테스트 참가자가 다시 시도할 전략을 설명'],
 ['P1 · 공개 데모 후보','카드 12종 / 발전·증폭 지원 / 웨이브 2·5 보상 / 강화 / 튜토리얼 / 결과 요약 / PC·Android 실기기 테스트','원정 맵 선택, 보스, 유료 상품, 온라인 랭킹','한 전투를 처음부터 끝까지 독립적으로 이해하고 완료'],
 ['P2 · 첫 상업판 후보','전투 3개를 잇는 원정 / 총 카드 약 24종 목표 / 적 5종·보스 / 해금 / 사운드·그래픽 / 출시 준비','실시간 PvP, 길드, 시즌제, 유료 확률형 카드팩','다양한 덱 3개 이상에서 승리 전략 성립 + 저장·배포·접근성 검수'],
 ['플랫폼 확장','iOS·Android UI/성능 조정 / 플랫폼별 저장·결제 검증 / 앱인토스 최적화','계정·구매의 자동 공유를 기본 전제로 삼지 않음','각 플랫폼 실제 설치·중단·재개·구매 복원 등 개별 검수']
])}
${callout('규모 해석','P0는 완성 게임의 축소판이며 출시 약속이 아니다. 본 문서의 구체적인 숫자와 CSV는 P0/P1 기준이다. P2의 24종 카드 중 나머지 12종, 보스 패턴, 원정 보상은 후속 설계가 필요하며 아직 구현 대상으로 지정하지 않는다.','warn')}`);

section('loop','게임 흐름과 세션',`
${fig('05-system-loop.svg','규칙 도면 01 · 전투 내 순환과 단계별 확장')}
${table(['범위','기본안'],[
 ['한 웨이브','준비(시간 제한 없음) → 자동 전투 → 종료 판정 → 보상 또는 다음 준비'],
 ['한 전투','같은 전장·기지·건물을 유지하며 8웨이브. P0 예상 플레이 길이 8~15분은 실험 목표'],
 ['한 원정 · P2','전투 3개 연결. 전투 사이 덱은 유지, 건물·보급·기지 상태는 새 전투 기본값으로 초기화. 30~45분 목표는 미검증'],
 ['원정 종료 · P2','진행 중 추가·강화한 카드는 사라짐. 해금한 카드 종류와 출발 덱 편집 내용은 유지'],
 ['실패','기지 체력 0 이하에서 즉시 실패. 남은 적·발사체는 정지하고 결과 요약. 자동 부활 없음']
])}
<p>화면 연결: 타이틀 → 덱 편집 → 전투 진입 → 첫 준비 안내 → 웨이브 반복 → 결과 → 재도전/덱 편집. P2에서만 덱 편집과 전투 사이에 원정 화면을 삽입한다.</p>`);

section('economy','보급·건설·전투의 기본 규칙',`
${table(['규칙 ID','기본안'],[
 ['R01 · 전장','12열 × 8행. 좌상단 (0,0), x는 오른쪽, y는 아래로 증가. 입구 (0,3), 기지 (11,3). P0 지형 장애물 없음'],
 ['R02 · 기지','최대/시작 체력 20. 적이 기지에 도달하면 적별 누출 피해를 적용하고 제거. 적은 타워·벽을 공격하지 않음'],
 ['R03 · 보급','웨이브 w 시작 시 지급량 min(9, 6 + floor((w−1)/3)). 이전 준비 종료 보급 중 최대 3만 이월. 총 보유 상한 12'],
 ['R04 · 지급 시점','웨이브 1은 보급 6으로 시작. 전투 중 처치 보급 없음. 저장 재개로 지급을 중복하지 않음'],
 ['R05 · 건물','방벽·타워·지원은 한 전투 동안 유지. 모두 통행을 막음. 공격 타워 최대 20, 지원 건물 최대 6. 방벽은 빈 칸과 경로 조건만 적용'],
 ['R06 · 행동 시점','모든 카드 사용·건설·철거·강화는 준비 단계 전용. 전투 중 허용은 일시정지·배속·상세 보기'],
 ['R07 · 공간 조건','입구·기지·보드 밖·기존 점유 칸에 설치 불가. 모든 입구에서 기지까지 4방향 통행 경로가 남아야 함'],
 ['R08 · 전투 시작','손패를 다 쓸 필요 없음. “전투 시작” 확정 시 되돌리기 기록을 폐기하고 시작 스냅샷 저장'],
 ['R09 · 종료','마지막 적이 제거되고 예정 스폰이 없으면 성공. 기지 체력 0 이하는 실패 우선. 제한 시간은 P0에서 두지 않음'],
 ['R10 · 속도','기본 1배, 2배 선택. 일시정지는 시뮬레이션 시간만 멈춤. 일시정지로 건설 불가']
])}
${callout('돈·마나·골드가 따로 있지 않다','P0/P1의 전투 자원은 “보급” 하나다. 해금용 재화·상점용 골드는 구현하지 않는다. 자원 체계를 늘리기 전에 기존 선택만으로 전략이 생기는지 검증한다.')}
<h3>보급 계산 예시</h3><p>웨이브 3 준비를 보급 8로 시작해 3을 쓰고 5를 남겼다면, 웨이브 4에는 이월 3 + 지급 7 = <b>10</b>으로 시작한다. 설치 취소는 사용 전 상태를 복구하므로 보급과 손패도 함께 되돌아간다.</p>`);

section('deck','덱 편집과 카드 순환',`
${fig('09-deck-editor.svg','규칙 도면 02 · 초기 덱 편집 화면. 수치는 시작 덱 CSV와 동일')}
${table(['항목','기본안'],[
 ['출발 덱 크기','12~18장. 같은 카드 ID 최대 3장. 공격 타워 카드 최소 4장, 건설 카드 최소 2장, 전술 카드 최대 4장'],
 ['보유 개념','카드 종류 해금 방식. 종류가 해금되면 복사본을 별도 뽑기 없이 제한 내에서 편성. P0는 기본 8종 전부 해금'],
 ['시작 덱 12장','방벽×3 / ㄴ자 방벽×1 / 화살탑×3 / 화염탑×1 / 박격포×1 / 서리탑×1 / 수리×1 / 재정비×1'],
 ['시작 손패','5장. 첫 준비에서 공격 타워 1장을 덱에서 먼저 무작위 추출하고 나머지 4장 추출. 일반 셔플 확률과 다름을 튜토리얼에 명시'],
 ['첫 손패 교체','첫 준비에서 최대 2장, 1회 무료. 선택한 카드들을 보류로 옮긴 뒤 대체 카드를 뽑아 같은 카드를 즉시 되받지 않음'],
 ['일반 준비','직전 전투 종료 후 아래 순환 규칙으로 5장을 뽑음. 손패 상한 7장'],
 ['카드 사용','유효한 대상 확정 후 보급 차감·효과 적용·카드를 이번 웨이브 보류 더미로 이동. 무효 사용은 아무 상태도 변경하지 않음'],
 ['덱 소진','뽑기 더미가 비면 이전 웨이브들의 버린 더미만 섞는다. 이번 웨이브 보류는 섞지 않음. 둘 다 비면 가능한 수만 뽑음'],
 ['전투 시작','남은 손패 모두 보류로 이동. 손패는 전투 중 비어 있음. 남는 카드를 다음 웨이브까지 손에 보관하지 않음'],
 ['전투 종료','성공이면 보류 전체를 버린 더미에 합침. 다음 준비 직전에 보상·보급·뽑기를 순서대로 처리'],
 ['카드와 건물 관계','건물 설치에 쓴 카드가 다시 뽑히면 같은 종류를 한 기 더 설치할 수 있음. 카드가 버려져도 이미 설치한 건물은 남음']
])}
<h3>네 더미를 구분한다</h3><p><b>뽑기 / 손패 / 버림 / 보류</b>를 별도로 저장한다. 보류 더미를 두는 이유는 재정비 카드를 같은 준비 단계에서 반복 순환시키지 않기 위해서다. UI는 기본적으로 뽑기·버림 수를 보이고 상세에서 보류와 카드 내역을 표시한다.</p>
<h3>재정비의 정확한 처리</h3><ol><li>손패에 재정비 외의 카드가 있고, 보급 1 이상이며, 이번 웨이브에 아직 사용하지 않았는지 검사한다.</li><li>재정비와 선택한 다른 카드 1장을 보류로 이동하고 보급 1 차감.</li><li>기존 뽑기/버림에서 최대 2장을 뽑는다. 전체 사용을 하나의 실행 취소 단위로 기록한다.</li><li>뽑을 수 있는 카드가 0장이면 실행 불가. 1장이면 “1장만 뽑습니다” 확인 후 실행한다.</li></ol>
${callout('공정성 실험','첫 공격 보장과 무료 교체는 카드 운으로 아무 행동도 못 하는 실패를 줄이려는 제안이다. 공격 보장 없이도 재미가 유지되는지 실험할 수 있지만 P0 구현은 위 규칙으로 통일한다.')}`);

section('cards','카드 명세: 기본 8종 + 확장 4종',`
<p>아래 표는 함께 제공한 <a href="data/cards.csv">cards.csv</a> 및 <a href="data/cards.json">cards.json</a>와 같은 데이터에서 생성했다. 전술 카드도 준비 단계에서만 사용한다. P0에서 C09~C12는 로드해도 선택·보상 풀에 노출하지 않는다.</p>
${cardTable}
${fig('08-card-anatomy.svg','규칙 도면 03 · 카드의 정보 계층. 실제 아트·레이아웃은 후속 시각 디자인에서 조정 가능')}
<h3>카드 문구 규칙</h3>${list(['비용은 “보급 N”, 거리는 “N칸”, 지속시간은 “N초”로 표기한다.','공격 속도라는 모호한 값 대신 “공격 간격 0.75초”를 사용한다.','범위·단일·속성은 아이콘과 텍스트를 함께 제공한다. 희귀도 색상만으로 카드 종류를 구분하지 않는다.','범위는 칸 중심 기준 원형 거리이며, 카드 아트가 사거리나 실제 설치 면적을 결정하지 않는다.','카드 ID는 출시 후에도 변경하지 않는다. 이름·설명은 번역 키로 분리한다.'])}`);

section('placement','배치·회전·철거·되돌리기',`
${table(['행동','판정 및 상태 변화'],[
 ['배치 미리보기','손패 카드 선택 → 후보 칸 선택. 점유·보급·경로·건물 상한 확인 후 초록 또는 붉은 설치 고스트. 경로와 사거리 동시 표시'],
 ['확정','유효할 때만 카드·보급·전장 상태를 원자적으로 변경. 두 번 탭·중복 이벤트는 commandId로 한 번만 처리'],
 ['회전','ㄴ자 방벽만 0/90/180/270도. 기준 오프셋 [(0,0),(0,1),(1,1)]에 회전 후 minX/minY가 0이 되도록 정규화'],
 ['준비 내 실행 취소','최근 명령부터 역순 복구. 카드 순서·보급·건물·효과·PRNG 상태까지 복구. 새 행동 후 redo 분기 폐기'],
 ['현재 준비에서 만든 건물','철거 UI 대신 실행 취소 안내. 이후 명령이 있으면 그 명령까지 순차 취소. 부분 환불·카드 복제 방지'],
 ['이전 웨이브의 건물 철거','준비 단계에서만 가능. 최초 설치 보급의 floor(50%) 환급. 강화 비용 환급 없음, 손패로 카드 반환 없음. 결과 보급 최대 12'],
 ['철거 취소','같은 준비 단계라면 실행 취소로 정확히 이전 상태 복구. 다음 전투를 시작하면 복구 불가'],
 ['타워 이동','무료 이동 없음. 새 설치로 대체하거나 이전 타워 철거. P0/P1 이동 카드 없음'],
 ['타깃 오류','기지 완전 회복 상태의 수리, 최대 개조 횟수 초과 등은 사용 불가. 짧은 사유를 카드 아래 표시']
])}
${callout('경로 검증은 미리보기와 확정에서 모두','후보 경로를 별도로 계산하고 유효할 때만 커밋한다. “초록 미리보기였는데 확정 시 다른 상태”가 생기면 최신 상태로 다시 검사하고 실패 시 소비하지 않는다.')}
<h3>기본 입력</h3><p>PC: 카드 클릭 → 칸 클릭 → 확정 / R 회전 / Esc 선택 취소 / Ctrl+Z 실행 취소 / Space 전투 시작 또는 일시정지(현재 상태에 따라 표시). 모바일: 카드 탭 → 칸 탭 → 명시적 확정 버튼. 회전·취소 버튼 항상 제공. 드래그는 선택적 보조 입력이다.</p>`);

section('path','전장과 경로 탐색',`
${fig('04-formation-diagrams.svg','규칙 도면 04 · 같은 12×8 전장의 세 가지 유효한 배치 예시. 보급 한 웨이브 예산을 뜻하지 않는 누적 배치 도면')}
<p>좌표는 타일 중심을 사용한다. 적은 상하좌우로 이동하고 대각선 이동하지 않는다. 건물·방벽은 전부 통행 불가지만 투사체를 가리지 않는다. 초기에는 시야 차단·고저차·비행 적을 구현하지 않는다.</p>
${table(['항목','구현 기준'],[
 ['길찾기','기지에서 모든 통행 칸으로 역방향 BFS 거리장을 계산. 고정 크기 96칸이므로 전체 재계산부터 시작'],
 ['재계산 시점','미리보기는 후보 사본에서 계산. 설치/철거 확정 또는 실행 취소 시 실제 거리장 갱신. 전투 중 경로 구조 변경 없음'],
 ['동일 길이의 갈림길','다음 칸 후보를 +x, −y, +y, −x 순서로 검사하고 거리값이 작은 첫 칸을 선택. 좌표계와 우선순위를 저장/테스트에 고정'],
 ['복수 입구 · P2','활성/예정 입구 모두에서 경로가 존재해야 한다. P0의 입구 하나부터 완성'],
 ['통행 경로 표시','금색 실선과 이동 방향 마커. 경로가 변경되면 기존/새 경로를 짧게 비교 표시. 색상만이 아닌 화살표 병행'],
 ['실패 예외','기존 저장의 손상 등으로 경로가 없으면 전투 시작을 막고 오류 복구 안내. 적을 순간 이동시켜 숨기지 않음']
])}
<h3>배치 규칙 체험</h3><p>아래는 <b>길 차단 검사만</b> 체험하는 도구다. 카드를 소비하거나 전투를 시뮬레이션하지 않는다. 빈 칸을 눌러 벽을 넣거나 제거한다. 입구와 기지는 바꿀 수 없다.</p>
<div class="sandbox"><div class="demo-tools"><button data-layout="maze">미로형</button><button data-layout="focus">집중형</button><button data-layout="network">연결형</button><button id="clearBoard">비우기</button><span id="pathStatus" role="status"></span></div><div id="pathBoard" class="path-board" aria-label="12열 8행 경로 검증 도구"></div><p class="legend">회색=방벽 · 파랑/주황/노랑=타워 · 민트=발전기 · 금색 점=최단 경로 · 붉은 IN=입구</p></div>`);

section('combat','공격·상태 효과·승패 판정',`
${table(['항목','기본안'],[
 ['공격 대상 선택','사거리 안 적 중 기지까지 남은 경로 거리가 가장 작은 적. 동률이면 spawnId가 작은 적. 잔여 거리는 거리장 + 현재 타일 구간 진행률로 계산'],
 ['사거리','타워 중심과 적 중심의 유클리드 거리 ≤ range. 방벽·다른 건물 뒤로도 공격 가능. 비행/고도 없음'],
 ['기본 공격','쿨다운 0에서 즉시 공격 가능. 목표가 없으면 쿨다운을 0에 유지하며 공격을 축적하지 않음'],
 ['피해','물리: max(1, 원피해−armor). 화염/냉기: 원피해 그대로. 치명타·명중률 없음. 내부 float, 체력 UI만 올림 표시'],
 ['화살/서리','선택 시 직접 피해 판정, 연출 투사체는 시각 효과. 사거리 안에서 시작한 공격의 판정은 같은 틱에서 완료'],
 ['박격','발사 시 목표 위치 고정. 0.4 시뮬레이션 초 뒤 반경 1.2칸 내 모든 적에게 피해. 적 이동으로 빗나갈 수 있음. 타워 철거 불가인 전투 중 정상 유지'],
 ['화염','현재 목표를 바라보는 부채꼴 70도, 반경 2칸. 중심 방향이 없는 겹침 적도 적중. 0.5초마다 해당 범위 모든 적 판정. P0 지속 화상 없음'],
 ['감속','같은/다른 서리탑의 감속은 합산하지 않음. 가장 강한 감속만 적용하고 재적중 시 해당 효과 만료시간 갱신. 기본 25%, 보스 12.5%'],
 ['지원 · P1','발전/증폭기는 직접 4방향 인접 공격 타워에만 적용. 네트워크 전파·연쇄 연결 없음. 각 지원 종류는 타워당 한 번만 적용'],
 ['과부하 · P1','전투 시작부터 10초 동안 해당 타워 피해 ×1.5. P1 기본 공격 강화와 곱연산. 여러 과부하 중복 불가'],
 ['틱 순서','예정 스폰 → 상태 만료 → 타워 공격/예약 타격 → 사망 제거 → 적 이동/기지 도달 → 누출 피해 일괄 적용 → 패배 우선 판정 → 성공 판정'],
 ['시뮬레이션','고정 20Hz를 초기값으로 시험. 2배속은 틱 처리량을 늘림. 렌더링은 보간. PRNG와 정렬 순서 고정은 재현성을 돕지만 플랫폼 간 완전 동일 결과를 보장하지 않음']
])}
<h3>숫자 예시</h3><p>화살탑 기본 DPS는 8÷0.75≈10.67. 중갑체(물리 방어 3)에는 (8−3)÷0.75≈6.67. 화염탑 단일 대상 기준은 3÷0.5=6이며, 3마리를 동시에 맞히면 합계 18이다. 이동·사거리·발사 지연을 무시한 계산이므로 실제 효율은 전투 로그로 확인한다.</p>`);

section('enemies','적 유형과 8웨이브 데이터',`
${fig('03-enemy-concepts.png','AI 콘셉트 03 · 왼쪽부터 일반·질주·중갑·방패·보스. 방패체와 보스는 후속 탐색용이며 초기 구현 대상이 아니다.')}
${table(['ID / 단계','이름','HP / 속도 / 방어','누출 / 역할'],enemies.map(e=>[`${e.id} · ${e.phase}`,e.name,`${e.hp} / ${e.speed}칸·초 / ${e.armor}`,`${e.leak} / ${e.role}`]))}
<p>아래 편성은 밸런스가 검증된 난이도표가 아니라 초기 실험 데이터다. 각 그룹은 표 순서대로 등장하며 그룹 안 간격은 해당 초 단위다. 앞 그룹 마지막 스폰 뒤 1.5초 후 다음 그룹을 시작한다. 첫 스폰은 전투 시작 후 1초다. 웨이브가 올라가도 숨겨진 체력 배율을 추가하지 않는다.</p>
${table(['웨이브','스폰 순서 · 개체 간격','합계 / 보급','확인할 점'],waves.map(w=>[w.wave,w.groups.map(([id,n,dt])=>`${enemies.find(e=>e.id===id).name} ${n}마리 · ${dt}초`).join('<br>'),`${w.count}마리 / +${w.supplyIncome}`,w.intro]))}
<p>원본: <a href="data/waves.csv">waves.csv</a>, <a href="data/waves.json">waves.json</a>, <a href="data/enemies.json">enemies.json</a>. 최대 동시 적 60마리는 성능 검수 목표다. 초과 시 적을 삭제하거나 스폰을 임의 축소하지 않고 부하를 측정해 시각 효과·로직을 조정한다.</p>`);

section('growth','보상·강화·해금: P1 이후',`
${table(['시스템','P1 기본안'],[
 ['카드 보상 시점','웨이브 2와 5 성공 후. 12종 중 서로 다른 ID 3개 제시, 하나 선택 또는 건너뛰기. 기본은 ID 균등 추첨, 가중치 없음'],
 ['즉시 사용 가능성','선택 카드는 현재 뽑기 더미의 맨 위에 추가되어 다음 손패에 포함. 기존 더미 전체는 재셔플하지 않음'],
 ['덱 상한','원정 중 최대 18장, 같은 ID 최대 3장. 받을 수 없는 카드는 후보에서 제외. 모든 후보가 없으면 보상 화면 없이 진행'],
 ['상한에서 교체','18장일 때 카드 보상 화면에서 기존 카드 1장을 제거하고 새 카드를 추가하거나 건너뜀. 카드 수 유지'],
 ['강화','준비 단계에서 공격 타워만. 보급 2 → 2레벨, 보급 3 → 3레벨. 피해 기본값 ×1.3^(레벨−1). 사거리·공격 간격은 유지'],
 ['강화의 범위','배치된 타워 개체만 강화. 카드 복사본 전체를 강화하지 않음. 새 전투에서는 건물 초기화와 함께 사라짐'],
 ['정보 표시','선택 타워 상세에 기본 피해·현재 피해·지원·과부하·강화 수준을 각각 표시']
])}
<h3>P2 해금과 원정은 별도 확장</h3><p>영구 성장의 기본 방향은 “처음보다 수치가 강해짐”보다 <b>사용 가능한 덱 선택지 증가</b>다. 보스 처치나 조건 달성으로 새 카드 종류를 해금한다. 일일 숙제·에너지·광고 부활·유료 카드팩은 기본 설계에 포함하지 않는다. 원정 중 카드 제거 장소와 추가 12종 카드 효과는 P1 결과를 보고 별도 작성한다.</p>`);

section('ux','PC·모바일 UI와 화면 명세',`
${fig('06-desktop-wireframe.svg','규칙 도면 05 · PC 준비 화면. 전장·다음 적·손패·전투 시작의 시선 흐름')}
${fig('07-mobile-wireframe.svg','규칙 도면 06 · 가로 모바일 준비 화면. 탭 선택·위치 선택·명시적 확정 조작')}
${table(['화면','필수 정보','행동 / 예외'],[
 ['타이틀','이어하기, 새 게임, 덱, 설정, 버전','저장 없으면 이어하기 비활성. 새 게임은 진행 손실 확인'],
 ['덱 편집','선택 수, 카드 목록·복사본 수, 평균 비용, 규칙 검사 결과','불법 덱은 저장 가능하되 출발 불가. 한 줄 사유 제공. 기본 덱 복원'],
 ['준비','기지 HP, 보급, 웨이브, 다음 적, 전장, 손패, 더미 수, 취소·시작','선택 중인 카드를 큰 패널로 설명. 손패 가림 없이 사거리·점유 미리보기'],
 ['전투','기지 HP, 남은 적/미등장 적, 웨이브, 배속, 일시정지','카드 영역 접기. 타워 선택은 상세만 표시. 건설 조작은 비활성'],
 ['보상 · P1','카드 3개, 비용·효과, 현재 덱 수, 건너뛰기','18장일 때 교체 카드 선택. 다음 단계 이동과 함께 보상 확정 저장'],
 ['결과','성공/실패, 도달 웨이브, 적 누출, 타워별 유효 피해, 덱','재도전은 같은 덱·새 seed. 같은 seed 연습 옵션은 후속. 재도전 확인'],
 ['설정','음량, 언어, 화면, 효과 축소, 배속 기본값','접근성 설정을 전투 중에도 변경. 재시작 필요 옵션에만 안내']
])}
<h3>터치·접근성 기준</h3>${list(['가로 16:9를 최초 기준으로 설계하되 4:3 태블릿·길쭉한 화면에서 보드가 잘리거나 버튼이 Safe Area 밖으로 나가지 않게 레이아웃 조정. 토스 환경에서도 실제 방향·인셋을 조기 확인한다.','터치 대상 최소 44pt(iOS) / 48dp(Android)를 설계 목표로 사용. 격자가 작아지는 기기에는 확대·선택 확대경을 검토한다. 수치는 본 문서의 디자인 목표다.','길게 누르기를 몰라도 상세 버튼으로 동일 정보를 볼 수 있어야 한다. 호버 전용 기능을 만들지 않는다.','유효/무효 색상 외에 체크·금지 아이콘과 사유를 함께 표시한다. 피해 속성도 색상·모양·텍스트 병행.','붉은 점멸과 화면 흔들기 강도를 줄일 수 있게 한다. 전투속도 변경과 일시정지는 큰 버튼으로 제공한다.','PC 툴팁을 그대로 축소하지 않는다. 모바일은 선택 패널을 쓰고 읽는 동안 자동 전투를 일시정지할 수 있다.'])}
<h3>첫 플레이 안내</h3><p>첫 준비에서 카드 선택 → 칸 선택 → 미리보기 → 확정 → 되돌리기 → 전투 시작을 안내한다. 웨이브 2에서는 방벽이 경로를 바꾸는 사례, 웨이브 3에서는 질주체를 예고한다. 3개 이상의 팝업을 한 번에 쌓지 않는다. 튜토리얼은 건너뛸 수 있으며 검증 규칙은 그대로 유지한다.</p>`);

section('art','아트·사운드 방향과 제작 목록',`
${fig('02-tower-concepts.png','AI 콘셉트 02 · 위: 화살·화염·박격 / 아래: 서리·발전·증폭. 모델 실루엣·재질 참고용')}
<p><b>권장 시각 방향:</b> 차분한 청록 환경 + 따뜻한 황금 기지 + 주황 공격 효과. 저폴리곤 3D 또는 그 형태를 살린 2D 스프라이트 중 시제품 제작 속도로 결정한다. 아트는 따뜻한 판타지 제안이며 갸루 빌리지와의 세계관 연결은 미확정이다. 현재 콘셉트 이미지의 장식·통로·위치는 실제 맵 규칙을 나타내지 않는다.</p>
${table(['카테고리','P0 대체재','P1/첫 상업판 제작 목표'],[
 ['공격 타워','색상·문자 다른 기본 도형 4개','화살/화염/박격/서리 4종. 설치·공격·강화 피드백, 실루엣 우선'],
 ['지원·건설','방벽 1칸, ㄴ자 방벽, 기지 도형','발전/증폭 2종, 벽 연결 표현, 기지 상태 표현'],
 ['적','크기·속도 다른 도형 3개','일반·질주·중갑, 이동/피격/사망. 방패·보스는 P2'],
 ['전장','격자 평면과 경로 선','타일 기본 1세트, 테두리·입구·기지, 플레이 방해 없는 주변 장식'],
 ['카드·UI','공통 카드 틀과 텍스트','카드 12종 썸네일, 종류 아이콘, 버튼, 경고, 수치 패널'],
 ['VFX','선·원으로 판정 영역 표시','피격 3속성, 박격 착탄, 감속, 설치, 경로 변경, 누출·승패'],
 ['사운드','임시 무료 효과와 무음 옵션','UI·설치·무효·공격4종·피격·누출·승패 등 약 16종 효과. 준비/전투 BGM 2곡 목표']
])}
<h3>아트 제작 규격 초안</h3><p>격자 한 칸을 Unity 1유닛으로 통일. 바닥 중심을 피벗으로 하고 충돌/점유는 논리 그리드로 관리한다. 렌더 오브젝트 크기로 점유를 추정하지 않는다. 카메라는 고정 정사영을 우선 시험하고, PC·터치에서 동일한 셀 선택 결과가 나와야 한다. 3D 모델 폴리곤/텍스처 예산은 실제 기기 프로파일링 후 정한다.</p>
${callout('이미지 사용 범위','AI 이미지 3장은 방향성 참고 자료이며 게임에서 바로 쓸 수 있는 스프라이트·3D 모델·완성 UI가 아니다. 본 ZIP에는 해당 원본과 생성 프롬프트를 포함했다. 규칙 판단은 SVG 도면과 텍스트 명세를 우선한다.')}
<p>소재를 실제 제품에 넣을 때 공급처·라이선스·상업 이용 범위·수정 여부·출처 표기·AI 생성 여부를 기록한다. 본 패키지는 Emberward나 하스스톤의 게임 이미지·음악·UI 파일을 포함하지 않는다.</p>`);

section('platform','플랫폼·엔진·수익 모델',`
${table(['대상','권장 개발/출시 접근','별도 검수'],[
 ['Steam / Windows','메인 개발·데모 검증 플랫폼. 유료 본편 모델 우선 검토','설치, 해상도, 저장 경로, 종료/재개, 스토어 페이지·빌드 심사'],
 ['Google Play / Android','P0부터 실제 기기에 전투 테스트, 제품 출시는 PC 검증 후','터치·뒤로가기·백그라운드·메모리·발열·상점/저장 연동'],
 ['App Store / iOS','Android UI 검증과 공통 로직 공유, iOS 개별 빌드·테스트','Safe Area·중단/재개·실기기·결제 복원·심사'],
 ['앱인토스','초기에 작은 WebGL 기술 실험. 본 게임의 축약 도전 모드도 후보','첫 로딩·다운로드 크기·WebView 메모리·SDK·Safe Area·광고/결제 정책']
])}
<p><b>엔진 권장안:</b> Unity + C#을 우선 검토한다. PC·네이티브 모바일·앱인토스 WebGL을 함께 시험하는 목적이다. Unity Personal 자격은 현재 공식 페이지상 최근 12개월 매출·투자금 조건을 확인해야 한다. 앱인토스는 공식 Unity SDK와 WebGL 패키징 문서를 제공한다. 지원 사실이 성능이나 출시 승인을 보장하지는 않는다. <a href="https://unity.com/products/unity-personal">Unity Personal</a> · <a href="https://developers-apps-in-toss.toss.im/documentation/unity/overview">앱인토스 Unity 가이드</a></p>
<p>iOS 로컬 빌드는 Xcode가 필요하며 Xcode는 macOS에서 실행된다. Windows에서는 클라우드 빌드 대안과 실제 iOS 검수 장비를 계획한다. <a href="https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/iphone/getting-started/ios-environment-setup">Unity iOS 환경 안내</a></p>
<h3>플랫폼 경계는 얇게 둔다</h3><p>게임 로직에서 Steam·Google·Apple·Toss SDK를 직접 호출하지 않는다. <code>IPlatformServices</code> 아래 저장 위치·로그인·결제·광고·분석을 감싼다. 오프라인 로직과 콘텐츠는 공유하고, 플랫폼별 빌드에서 각 구현만 교체한다. 계정·구매·세이브의 플랫폼 간 공유는 별도 후속 기능이다.</p>
${table(['과금 기본 방향','보류 사항'],[
 ['Steam: 본편 구매 + 추후 확장 콘텐츠 후보','가격과 할인 전략은 데모 반응 이후 결정'],
 ['모바일: 무료 체험 + 전체 콘텐츠 해금 후보','구매 검증·복원·중복 지급 방지·스토어 정책 검토 필요'],
 ['토스: 짧은 도전 모드와 광고/결제 적합성 검토','로그인·결제·광고·정산 요건은 구현 시점 공식 정책으로 재확인'],
 ['게임 내 뽑기: 전투 자원과 카드 순환','유료 확률형 카드팩 판매를 요구사항으로 해석하지 않음']
])}
<p>스토어 등록 고정비 참고: Steam 제품별 $100(+적용 세금), Apple Developer Program 연 $99 또는 현지 통화, Google Play 계정 일회 $25. 앱인토스 관련 비용·수수료는 이 문서에서 확정하지 않는다. 결제 수수료·세금·등급분류·사업 관련 절차는 별도로 산정한다. <a href="https://partner.steamgames.com/doc/gettingstarted/appfee">Steam</a> · <a href="https://developer.apple.com/programs/whats-included">Apple</a> · <a href="https://support.google.com/googleplay/android-developer/answer/6112435?hl=en">Google</a></p>`);

section('architecture','개발 구조와 처리 순서',`
${table(['모듈','책임','참조 방향'],[
 ['Game.Domain','좌표, 카드/적 정의, 보급, 덱 더미, 건물·적 런타임 데이터','엔진 오브젝트·스토어 SDK 참조 금지'],
 ['Game.Simulation','상태 전이, 스폰, 고정 틱, 공격·피해·상태, 승패','Domain만 사용. 렌더 프레임과 분리'],
 ['Game.Commands','배치·철거·강화·카드 사용·취소의 검증과 커밋','Domain·경로 서비스, 실행 취소 스냅샷'],
 ['Game.Pathfinding','후보/확정 거리장, 도달 가능성, 경로 표시 데이터','논리 맵만 참조'],
 ['Game.Presentation','카드·UI·렌더·애니메이션·사운드·툴팁','이벤트를 구독해 표시. 임의로 체력/자원을 변경하지 않음'],
 ['Game.Persistence','저장·백업·원자적 쓰기·스키마 버전 이동','게임 스냅샷 직렬화. 씬 오브젝트 참조 저장 금지'],
 ['Game.Platform','각 플랫폼 SDK·장비 차이','인터페이스 뒤에 구현. P0는 Local/Mock만 사용'],
 ['Game.Content','카드·웨이브·적·번역 데이터','CSV/JSON 검증 후 ScriptableObject 또는 런타임 DTO로 변환']
])}
<h3>권장 전투 상태 머신</h3><pre>Boot → DeckEdit → EncounterInit → PrepStart
PrepStart → DrawAndSupply → PrepIdle
PrepIdle → Preview → Validate → Commit → PrepIdle
PrepIdle → CombatStartCheckpoint → Combat
Combat → WaveWon → [Reward(P1)] → PrepStart(next wave)
Combat → WaveWon(final) → EncounterWon
Combat → CoreHPZero → Defeat
Combat ↔ Paused  // 입력 제한 유지</pre>
<p><code>PrepStart</code>의 지급·드로우는 <code>preparedWave</code> 플래그로 한 번만 수행한다. 전투 복구는 <code>CombatStartCheckpoint</code>에서 시작해 PrepStart를 통과하지 않으므로 보급/손패를 재지급하지 않는다. 보상은 <code>rewardResolvedWave</code>를 커밋한 뒤 다음 준비로 간다.</p>
<h3>카드 사용 트랜잭션</h3><pre>TryExecute(commandId, cardInstanceId, target, rotation):
  reject if state != PrepIdle or commandId already committed
  before = CaptureDomainStateIncludingRng()
  validate ownership, supply, limits, footprint, path, target
  if invalid: return Failure(reason)  // no mutation
  mutate supply + board/effect + card zones together
  recompute path/supports if needed
  push before into undo stack; emit DomainEvents
  return Success</pre>
<p>구현 메모: UI를 먼저 갱신하고 나중에 검증하지 않는다. 성공 이벤트를 받은 뒤에만 소비·설치 애니메이션을 재생한다. 더블 탭 중복은 논리 명령 ID로 막고, 버튼 비활성화만으로 해결하지 않는다.</p>`);

section('data','데이터 계약과 파일 목록',`
${table(['파일','용도 / 핵심 필드'],[
 ['<a href="data/cards.json">cards.json</a> / <a href="data/cards.csv">cards.csv</a>','12종 카드 정의. id, phase, cost, footprint, damage, interval, range, tags. 없는 수치는 null 또는 생략'],
 ['<a href="data/enemies.json">enemies.json</a> / <a href="data/enemies.csv">enemies.csv</a>','5종 적 초안. phase로 P0/P2 구분, hp/speed/armor/leak'],
 ['<a href="data/waves.json">waves.json</a> / <a href="data/waves.csv">waves.csv</a>','P0 8웨이브와 그룹별 스폰 수·간격. CSV는 그룹 1개가 한 행'],
 ['<a href="data/starter-deck.json">starter-deck.json</a>','기본 12장과 복사본 수. 카드 사전과 별도로 편성 저장'],
 ['<a href="data/balance-config.json">balance-config.json</a>','보드 크기·기지·드로우·보급·상한·지원·강화·틱 설정'],
 ['<a href="data/map-prototype.json">map-prototype.json</a>','12×8, 입구/기지, 장애물 없음. 표시 좌표와 논리 좌표 동일'],
 ['<a href="data/save-example.json">save-example.json</a>','시작 준비 체크포인트 예시. 파일 형식·ID·영역 구분 참고'],
 ['<a href="data/qa-checklist.csv">qa-checklist.csv</a>','P0/P1/플랫폼 검수 항목. 초기 상태는 미실행'],
 ['<a href="data/backlog.csv">backlog.csv</a>','의존성과 완료 기준이 있는 구현 순서'],
 ['<a href="data/decision-register.csv">decision-register.csv</a>','기본안·실험·후속·사용자 요구의 구분과 판단 조건']
])}
<p><b>단위:</b> 좌표·사거리·범위는 칸, 속도는 칸/시뮬레이션 초, 간격/지속은 시뮬레이션 초, 피해/체력은 실수 계산, 보급/복사본 수는 정수. 웨이브 번호는 1부터, 좌표는 0부터 시작한다. JSON은 UTF-8, CSV는 Excel 열람을 돕기 위해 UTF-8 BOM을 포함한다.</p>
<h3>카드 정의와 인스턴스 분리</h3><pre>CardDefinition { id: "C03", cost: 2, damage: 8, ... }
CardInstance   { instanceId: "card-004", cardId: "C03" }
TowerInstance  { entityId: "tower-001", cardId: "C03",
                 cell: [4, 2], rotation: 0, level: 1,
                 originalBuildCost: 2, placedWave: 1 }</pre>
<p>동일 카드 ID의 여러 복사본은 서로 다른 instanceId를 갖는다. 하나의 카드 인스턴스가 두 더미에 동시에 들어갈 수 없다. 타워는 카드 인스턴스 자체가 아니므로 카드 순환과 독립적으로 남는다. 정의 파일 변경 후 기존 저장에 없는 ID가 생기면 명시적 마이그레이션 또는 안전한 이전 저장 복구를 실행한다.</p>`);

section('save','저장·중단·재개와 오류 복구',`
${table(['시점','기록 / 복구'],[
 ['덱 저장','선택 카드 종류·수량, 스키마 버전, 콘텐츠 버전. 출발 시 다시 유효성 검사'],
 ['준비 행동 완료','논리 상태·더미·보급·PRNG·실행 취소 기록을 하나의 준비 스냅샷으로 저장. 재진입 때 같은 손패와 취소 가능 상태 복원'],
 ['전투 시작 확정','손패를 보류로 보낸 상태, 전장·기지·보급·과부하, 이번 웨이브 seed를 전투 시작 스냅샷으로 저장'],
 ['전투 중 일반 중단','가능하면 시뮬레이션을 멈추고 메모리 유지. 오디오 일시정지. 복귀 때 자동 진행하지 않고 계속 버튼 제공'],
 ['프로세스 강제 종료','실시간 전투 중간을 완전 복구하지 않고 해당 웨이브 시작 스냅샷에서 재시작. 같은 손패 소비·배치·seed 유지. 규칙을 사용자에게 안내'],
 ['보상 확정','선택 결과와 rewardResolvedWave를 함께 기록. 앱 종료 후 보상 재추첨·중복 추가 방지'],
 ['저장 파일 손상','최근 정상 백업을 제안. 조용히 새 게임으로 덮어쓰지 않음. 지원 정보에서 오류 코드와 버전 표시']
])}
<p>로컬 저장은 임시 파일 쓰기 → 직렬화 검증 → 기존 파일 백업 → 교체 방식으로 원자성을 확보한다. 플랫폼별 파일/스토리지 제약에 맞춰 구현한다. 클라우드 동기화·다중 기기 충돌 해결은 P0/P1 범위 밖이다. 오프라인 게임이라도 결제를 도입하면 구매 검증·복원은 별도 설계가 필요하다.</p>
${callout('프로토타입 보안 범위','저장 암호화나 부정행위 방지는 P0 목표가 아니다. 구매·광고 보상·온라인 랭킹을 붙일 때는 신뢰 경계를 다시 설계한다. 클라이언트 저장만으로 유료 권한을 확정하지 않는다.')}`);

section('balance','밸런스 실험과 관찰 지표',`
<p>수치 조정 전에 패배 원인을 분류한다. 손패 운, 보급 부족, 잘못된 배치, 적 예고 이해 실패, 카드 조합 편중을 구분한다. 아래 목표는 시장 평균이 아니라 이 프로젝트의 <b>실험 기준 초안</b>이다.</p>
${table(['질문','관찰할 값','다음 결정'],[
 ['서로 다른 구조가 성립하는가','미로형/집중형의 승리 여부·건물 위치·경로 길이·누출','한 방식만 유효하면 맵·적 편성부터 조정'],
 ['손패 때문에 행동 불능인가','공격 타워 없는 첫 손패 0회, 보급/대상 불가로 모든 카드 사용 불가한 준비 횟수','보장·교체·카드 비용·덱 규칙 검토'],
 ['어떤 타워가 지나치게 강한가','유효 피해/보급, 범위 적중 수, 공격 가능한 시간, 선택·철거 빈도','실전 효율과 공간 점유 기회비용 함께 비교'],
 ['실패를 이해하는가','플레이 후 “어디를 바꾸면 될까?”에 구체적 설명 가능 여부','5명 중 4명 이상 설명 가능을 초기 목표로 사용'],
 ['UI가 독립적으로 이해되는가','카드 선택·취소·전투 시작에 필요한 도움 횟수','5명 중 4명 이상 무도움 성공을 초기 목표로 사용'],
 ['다시 해보고 싶은가','강요 없이 덱/배치를 바꾸어 재시도하는지','5명 중 3명 이상 자발적 재시도는 긍정 신호, 사업성 결론으로 확대하지 않음']
])}
<h3>초기 로그</h3><p>run_start, prep_start, card_play, placement_rejected(reason), undo, wave_start, tower_damage(effective), enemy_leak, wave_end, encounter_end, resume_from_checkpoint. P0는 기기 안 JSON 로그로 충분하다. 개인 식별 정보나 외부 분석 SDK를 기본으로 요구하지 않는다.</p>
<p>유효 피해는 과잉 피해를 제외한 실제 HP 감소량이다. 타워별 통계는 데미지만으로 순위를 단정하지 않고 감속 시간·지원 기여를 별도 표시한다. 카드·적·맵·빌드 버전을 함께 기록해 밸런스 변경 전후 데이터를 섞지 않는다.</p>`);

const qa=[
 ['P0','덱','기본 덱을 로드','총12장, 공격6·건설4·전술2, 평균비용2.0'],
 ['P0','덱','동일 ID 4장 또는 11장으로 출발','출발 불가, 위반 규칙을 정확히 표시'],
 ['P0','덱','전술5장/공격3장/건설1장 각각 시험','각 위반을 검출, 덱 저장과 출발 가능 여부 분리'],
 ['P0','뽑기','첫 손패를 다양한 seed로 생성','5장 중 공격 타워 최소1장, 인스턴스 중복 없음'],
 ['P0','뽑기','첫 교체에서 유일한 공격 카드 선택','선택을 막고 공격 카드 유지 사유 표시'],
 ['P0','뽑기','첫 손패 교체 후 다시 교체 시도','동일 준비에서 무료 교체 두 번째 실행 불가'],
 ['P0','뽑기','뽑기0, 이전 버림2, 보류3에서 5장 요청','이전 버림2만 뽑고 보류는 섞지 않음'],
 ['P0','뽑기','재정비로 다른 카드 선택 후 실행','비용1, 두 카드 보류, 최대2장 뽑음, 웨이브당1회'],
 ['P0','뽑기','재정비 실행 후 실행 취소','손패순서·더미·보급·PRNG·사용횟수 완전 복구'],
 ['P0','뽑기','재정비에서 뽑을 카드0 또는1','0은 불가, 1은 안내 후 1장만 뽑음'],
 ['P0','배치','입구·기지·보드 밖·점유 칸 선택','소비 없이 거절, 정확한 사유'],
 ['P0','배치','입구 주변 마지막 통행 칸을 차단','후보 빨간 표시, 실제 전장·카드·보급 불변'],
 ['P0','배치','ㄴ자 방벽 4회 회전','원래 면적으로 복귀, 경계·중복 검사 일치'],
 ['P0','배치','확정 버튼을 빠르게 두 번 클릭','명령1회만 적용'],
 ['P0','배치','여러 번 설치 후 순차 실행 취소','모든 중간상태와 최종 원상태 일치'],
 ['P0','배치','현재 준비 설치물 철거 선택','실행 취소 안내, 카드/환불 중복 없음'],
 ['P0','배치','이전 웨이브 박격포 철거','floor(4×0.5)=2 지급, 카드 미반환, 상한12'],
 ['P0','보급','보급5를 남기고 웨이브3→4','다음 보급10, 재개해도 중복 지급 없음'],
 ['P0','보급','모든 카드가 비싸거나 대상 없음','유효 행동 없음 안내, 전투 시작은 가능'],
 ['P0','길찾기','같은 상태에서 거리장 반복 계산','같은 다음칸·경로 반환, 대각선 이동 없음'],
 ['P0','길찾기','실행 취소/철거 후 경로 확인','미리보기와 실제 이동 경로 일치'],
 ['P0','공격','화살8 피해로 방어3 적 공격','실제 HP5 감소, 유효 피해5'],
 ['P0','공격','화염3 피해로 방어3 적 공격','HP3 감소, 물리 방어 미적용'],
 ['P0','공격','서리탑2기가 같은 적 공격','감속25%, 50%로 중첩되지 않음'],
 ['P0','공격','박격 발사 뒤 적이 위치 이동','고정 착탄지에서0.4초후 범위 판정'],
 ['P0','공격','사거리 경계와 동률 타깃 시험','≤ 판정, 잔여경로 동률이면 작은 spawnId'],
 ['P0','전투','전투중 카드/철거/강화 입력','변경 불가, 일시정지해도 동일'],
 ['P0','전투','적이 기지 도달하는 틱에 공격','정의된 틱 순서로 사망/누출 하나만 적용'],
 ['P0','전투','기지0과 마지막 적 제거가 같은 틱','패배 우선, 성공 보상 지급 없음'],
 ['P0','전투','1배와2배로 같은 seed·배치 실행','동일 빌드에서 결과 일치 또는 허용 오차 원인 기록'],
 ['P0','저장','보급 지급 직후 앱 재시작','보급·손패 중복 지급 없음'],
 ['P0','저장','준비에서 설치 후 앱 재시작','동일 전장·더미·보급·취소 기록 복원'],
 ['P0','저장','웨이브 전투 도중 프로세스 종료','같은 웨이브 시작 체크포인트로 복원, 준비 재지급 없음'],
 ['P0','저장','저장 파일 일부 손상','백업 복구 제안, 자동 새게임 덮어쓰기 금지'],
 ['P0','UX','처음인 사람이 카드·설치·취소·시작','튜토리얼 포함 무도움 수행 여부 관찰'],
 ['P0','성능','60적·20타워·2배속 부하 장면','목표 기기 프레임·메모리 측정, 적 임의 삭제 없음'],
 ['P1','지원','타워에 발전기2개·증폭기2개 인접','간격×0.85와거리+0.5 각각1회만'],
 ['P1','지원','지원 건물 철거/실행 취소','대상 목록과 수치 즉시 재계산'],
 ['P1','강화','공격 타워 1→2→3 강화','비용2/3, 피해×1.3/×1.69, 범위·간격 유지'],
 ['P1','전술','최대HP에서수리/개조3회후추가','수리 불가, 개조4회째 불가, 비용 미차감'],
 ['P1','보상','웨이브2·5 성공/실패 각각 확인','성공시에만3선택/건너뛰기, 다른웨이브 보상 없음'],
 ['P1','보상','덱18장/동일ID3장 보유','상한 적용, 교체나건너뛰기, 불법 복사본 미추가'],
 ['P1','보상','보상확정 직후 강제종료','같은 선택 복원, 재추첨·중복추가 없음'],
 ['플랫폼','모바일','가로16:9·태블릿4:3·긴화면','보드·손패·확정 버튼 노출, SafeArea 준수'],
 ['플랫폼','모바일','뒤로가기·전화·화면잠금·복귀','자동 전투 정지, 오디오 정지, 명시적 계속'],
 ['플랫폼','모바일','설치드래그 없이 탭만 사용','모든 행동 가능, 최소 터치 영역 확보'],
 ['플랫폼','토스','WebGL 작은 빌드 실제 미니앱 실행','로딩·메모리·오디오·저장·화면방향 기록'],
 ['플랫폼','결제','전체해금 도입시 취소·실패·복원','권한 중복/미지급 없음, 이 항목은 결제 도입 후 수행']
].map((r,i)=>({id:`QA-${String(i+1).padStart(3,'0')}`,phase:r[0],area:r[1],action:r[2],expected:r[3],status:'미실행'}));
section('qa','검수 기준과 성능 목표',`
${callout('검수표의 의미','아래는 앞으로 개발한 게임에 적용할 검수 계획이다. 게임 구현이 완료되었다거나 테스트가 이미 통과했다는 뜻이 아니다. 패키지 자체의 파일·링크·화면 검증 결과는 별도 검증 보고서에 기록한다.','warn')}
${table(['대상','초기 목표 / 제한'],[
 ['Windows','1080p 60fps를 목표로 측정. 기준 CPU/GPU는 테스트 시작 전 명시'],
 ['Android/iOS','중급 실제 기기에서 최소30fps 목표, 가능하면60fps. 기기 모델·OS·빌드번호 기록'],
 ['앱인토스','WebView 실제 환경에서30fps와 초기 로딩을 측정. 번들/메모리 허용치는 최신 공식 가이드와 기기 측정으로 결정'],
 ['부하 장면','적60·공격타워20·지원6, 2배속, 범위 공격 집중. 10분 지속 측정'],
 ['초기 최적화','오브젝트 풀, 논리틱과 렌더 분리, 경로 캐시, 시각효과 상한. ECS/네트워크 도입은 근거가 생긴 뒤'],
 ['출시 조건','해당 단계 필수 QA 실패0개. 핵심 기능의 간헐 실패는 미해결로 처리']
])}
${table(['ID / 단계','영역 · 실행','기대 결과'],qa.map(q=>[`${q.id}<br>${q.phase}`,`${q.area}<br>${q.action}`,q.expected]))}
<p>실행 기록용 원본: <a href="data/qa-checklist.csv">qa-checklist.csv</a>. 상태 칼럼에 통과/실패/보류, 실제 결과, 기기, 빌드, 재현 seed를 추가해 사용한다.</p>`);

const backlog=[
 ['P0','기초','작은 프로젝트·Domain DTO·데이터 로더','없음','정의 데이터 로드·중복ID·미참조 검증'],
 ['P0','전장','12×8 격자·입구·기지·역BFS','기초','12칸 기본 경로, 차단 후보 검출'],
 ['P0','입력','카드 선택·고스트·회전·확정','전장','탭만으로설치, 무효소비없음'],
 ['P0','덱','더미4종·첫손패보장·교체·재정비','기초','카드보존·이번웨이브 재순환 금지'],
 ['P0','명령','보급·배치트랜잭션·실행취소·철거','입력,덱','카드·보급·경로·PRNG일괄복원'],
 ['P0','시뮬레이션','적3종·스폰·이동·누출·승패','전장','8웨이브를 정상종료'],
 ['P0','공격','타워4종·감속·박격예약타격','시뮬레이션','명세 수치와판정일치'],
 ['P0','저장','준비/전투시작체크포인트·복구','명령,시뮬레이션','재시작중복지급없음'],
 ['P0','검증','튜토리얼최소안·결과로그·실기기','공격,저장','5명플레이테스트·모바일기술위험기록'],
 ['P1','지원','발전/증폭·인접효과·과부하·개조','P0검증','효과비중첩·상한검증'],
 ['P1','성장','보상3선택·강화·덱상한교체','지원','보상영속화·강화비용검증'],
 ['P1','데모','아트교체·음향·안내·스토어소재','성장','한전투전체플레이·P1 QA'],
 ['P2','확장','원정·후속카드·보스별도명세','데모반응','카드24종목표는다시산정'],
 ['플랫폼','출시','각스토어·결제·배포·정책검수','상업판기능완료','플랫폼별개별체크리스트통과']
].map((r,i)=>({id:`TASK-${String(i+1).padStart(2,'0')}`,phase:r[0],area:r[1],task:r[2],dependencies:r[3],done:r[4]}));
section('production','구현 순서와 의사결정 게이트',`
${table(['작업 / 단계','할 일','의존 / 완료 기준'],backlog.map(b=>[`${b.id} · ${b.phase}<br>${b.area}`,b.task,`${b.dependencies}<br>${b.done}`]))}
<h3>세 번의 계속/축소 판단</h3><ol><li><b>G0 · 기술 확인:</b> 격자 선택과 60적 장면을 PC·Android·작은 토스 테스트 빌드에서 실행. 터치·로딩·메모리 위험이 크면 아트나 플랫폼 범위를 조정한다.</li><li><b>G1 · P0 재미 확인:</b> 5명에게 두 개 덱과 동일 맵을 제공. 다른 전략이 성립하고 재시도 이유가 있는지 관찰. 재미가 부족하면 카드 종류를 늘리기 전에 공간·보급·적 예고를 수정한다.</li><li><b>G2 · P1 데모 확인:</b> 튜토리얼·보상·인접 지원이 의사결정을 늘리는지 확인. 이 단계 이후에 상업판 콘텐츠 수·예산·플랫폼 출시 순서를 확정한다.</li></ol>
<p>처음 4주에는 출시를 목표로 하지 않는다. 실제 주간 작업 시간을 기록하고 기초 → 격자/입력 → 덱/명령 → 적 이동/첫 타워 순서로 진행한다. 4주 종료 시 완성도보다 남은 작업량을 다시 추정할 수 있는지가 중요하다.</p>`);

section('estimate','시간·비용의 계획 범위',`
${callout('이전의 작은 게임 예산과 구분','이 기획은 덱 편집·길찾기·자동 전투·저장·여러 플랫폼을 다루므로 앞서 말한 작은 게임의 100만~300만원 범위를 그대로 완성 예산으로 사용하지 않는다. 아래는 외주 없는 직접 개발의 계획용 추정이며 견적·시장 통계가 아니다.','warn')}
${table(['작업 범위','추가 시간 추정','전제'],[
 ['P0','120~220시간','기본 엔진 사용 가능, 도형 그래픽, 핵심 규칙만. 처음 배우면 학습 별도'],
 ['P1','200~400시간','지원·보상·강화·튜토리얼·기본 UI·테스트 추가'],
 ['P2/첫 PC 상업판','500~1,000시간 이상','콘텐츠·아트·사운드·보스·출시 준비. 후속 명세에 따라 재산정'],
 ['모바일·토스 제품 대응','추가80~240시간 이상','PC부터 터치·저장·WebGL을 조기 시험했다는 가정. 결제·서버는 더 늘어날 수 있음']
])}
<p>P0~P2 합계 약820~1,620시간 이상이라는 가정이면, 주15시간 기준 약55~108주다. 갸루 빌리지와 병행할 경우 주간 시간을 고정하고, 초반 2~4주의 실제 속도로 다시 계산한다. AI의 코드 초안 지원을 특정 시간 절감률로 가정하지 않는다.</p>
${table(['현금 지출 항목','계획 방법'],[
 ['첫 기술 시제품','추가구독·유료소재를 최소화해 0~10만원 상한부터. Steam 등록은 즉시 필요하지 않음'],
 ['도구 구독','월0~10만원의 프로젝트 예산 항목으로 관리. 현재 구독의 추가 비용만 집계'],
 ['소재·음향','직접 제작/상업 이용 가능한 소재를 조합. 구체적 구매 목록 확정 후 합계 산정'],
 ['PC 상업판 작업 예산','기존 장비·무료 엔진 자격 전제에서 현금200~600만원을 검토 범위로 두고 G2에서 재산정. 인건비·외주·광고·행정비 제외'],
 ['플랫폼 확장','Apple 연회비, Google 계정비, iOS 빌드 환경, 실기기, 플랫폼 관련 추가작업을 별도 집계'],
 ['비상 예산','확정 구매·개발 예산의20~30%를 계획상 예비비로 두되 실제 지출과 구분']
])}
<p>인건비를 사업성에 반영할 때는 <code>총투입시간 × 본인이 정한 시간가치 + 실제 지출</code>로 계산한다. 오프라인 구조에는 자체 전투 서버가 필수는 아니지만 클라우드·결제검증·광고·운영을 추가하면 해당 비용을 다시 잡아야 한다.</p>`);

const decisions=[
 ['D01','요구','전략디펜스+카드뽑기+출발덱편집','사용자제시','유지'],
 ['D02','요구','Steam/iOS/Android/앱인토스 출시희망','사용자제시','순차검증'],
 ['D03','기본안','준비카드사용+자동전투','모바일조작·판정단순화','P0테스트후판단'],
 ['D04','기본안','12×8격자,보급1종,덱12~18장','초기복잡도제어','P0완료전무분별확장금지'],
 ['D05','실험','미로형과집중형이모두유효','차별화/전략다양성','5명테스트와배치로그'],
 ['D06','실험','인접지원이재미를늘림','P1전략확장','지원없이/있이비교'],
 ['D07','미확정','세계관·최종아트·갸루빌리지연결','현재판타지아트는제안','P0제작속도·취향으로결정'],
 ['D08','미확정','가격·무료체험·광고·플랫폼별상품','수익모델미검증','G2이후정책/반응검토'],
 ['D09','후속','보스·원정·나머지카드12종','P2방향성만정의','P1데모후별도명세'],
 ['D10','후속','PvP·길드·계정공유·유료카드팩','개발/운영규모확대','초기로드맵미포함']
].map(r=>({id:r[0],status:r[1],decision:r[2],reason:r[3],next:r[4]}));
section('decisions','남은 결정과 개발 요청문',`
${table(['ID / 상태','항목','근거 / 다음 판단'],decisions.map(d=>[`${d.id} · ${d.status}`,d.decision,`${d.reason}<br>${d.next}`]))}
<h3>개발자 또는 AI 코딩 도구에 전달할 첫 작업</h3><div class="handoff"><p>이 기획서의 P0 범위로 Unity 시제품을 만든다. 첫 작업은 카드 아트나 결제가 아니라 <b>12×8 논리 격자, 입구(0,3), 기지(11,3), 역방향 BFS, 1칸 방벽의 배치 미리보기·확정·실행 취소</b>다.</p><p>Domain/Simulation을 UI와 분리하고, cards.json과 balance-config.json을 읽는 DTO부터 정의한다. 잘못된 배치에는 상태 변경이 없어야 한다. 카드·보급·PRNG·전장을 함께 복원할 수 있는 명령 구조를 사용한다.</p><p>완료 기준은 “유효 경로 표시, 입구/기지/보드 밖 거절, 완전 차단 거절, 회전 면적 정규화, 동일 명령 중복 적용 방지”다. 이 기준을 확인한 뒤 덱 순환과 적 이동으로 확장한다. P1/P2 기능을 미리 구현하지 않는다.</p></div>
<h3>개발 착수 전에 확인할 세 가지</h3>${list(['기존 Unity/C# 경험과 주당 실제 개발 가능 시간. 시간 추정을 바꾸는 가장 큰 변수다.','시각 스타일: 현재 판타지 콘셉트 유지 / 갸루 캐릭터 연결 / 도형으로 먼저 검증 중 선택. 규칙 구현은 도형으로 시작 가능하다.','첫 외부 플레이테스트 대상과 기기. PC만 쓰는 사람과 터치 사용자를 모두 포함한다.'])}`);

const sources=[
 ['Emberward 공식 스토어','https://store.steampowered.com/app/2459550/Emberward/','공간·블록 카드·타워의 참고 구조. 이미지/아트는 수록하지 않음'],
 ['Steam Direct','https://partner.steamgames.com/steamdirect/','가입·정산·스토어/빌드·출시 준비 개요'],
 ['Steam Direct Fee','https://partner.steamgames.com/doc/gettingstarted/appfee','제품별100달러·적용세금·회수조건'],
 ['Unity Personal','https://unity.com/products/unity-personal','무료플랜 자격은 매출·투자금 조건 확인'],
 ['Unity iOS 환경','https://docs.unity.com/en-us/engine/6000.0/manual/platform-specific/iphone/getting-started/ios-environment-setup','Xcode/macOS 또는 클라우드 빌드 경로'],
 ['Apple Developer Program','https://developer.apple.com/programs/whats-included','연회비99달러/현지통화'],
 ['Google Play Console 가입','https://support.google.com/googleplay/android-developer/answer/6112435?hl=en','일회등록비25달러·계정요건'],
 ['Google 신규 개인계정 테스트','https://support.google.com/googleplay/android-developer/answer/14151465?hl=en','해당계정의공개출시전테스트요건은계정상태와최신문서확인'],
 ['앱인토스 Unity SDK','https://developers-apps-in-toss.toss.im/documentation/unity/overview','UnitySDK·WebGL패키징·광고·빌드가이드'],
 ['Steam 콘텐츠 설문','https://partner.steamgames.com/doc/gettingstarted/contentsurvey','제품에포함되는AI생성콘텐츠공개관련검토']
];
section('sources','출처·이미지·파일 안내',`
<p>공식 자료 확인 기준일: <b>2026년 12월 5일, 한국 시간</b>. 비용·정책·지원 환경은 실제 가입/제출 시점에 다시 확인한다. 나머지 게임 규칙·수치·작업량·목표지표는 이 프로젝트를 위해 제안한 설계이며 외부 자료의 사실로 제시하지 않는다.</p>
${table(['공식 자료','사용 목적'],sources.map(([name,url,note])=>[`<a href="${url}" target="_blank" rel="noopener">${name}</a>`,note]))}
<h3>시각 자료 인덱스</h3>${table(['파일','종류 / 사용법'],[
 ['01-world-concept.png','AI 생성 · 세계/색상/분위기 참고. 정확한 전장 도면 아님'],
 ['02-tower-concepts.png','AI 생성 · 6종 구조물 실루엣 참고. 실제 게임 에셋 아님'],
 ['03-enemy-concepts.png','AI 생성 · 적5종 실루엣 참고. P0는 앞3종만'],
 ['04-formation-diagrams.svg','규칙 도면 · 미로/집중/연결 배치, 경로 유효성 계산'],
 ['05-system-loop.svg','규칙 도면 · 게임 진행과 단계별 범위'],
 ['06-desktop-wireframe.svg','PC UI 설계도'],
 ['07-mobile-wireframe.svg','모바일 가로 UI 설계도'],
 ['08-card-anatomy.svg','카드 정보 계층 설계도'],
 ['09-deck-editor.svg','덱 편집과 기본덱 분포 설계도']
])}
<p>SVG는 원본 편집과 확대가 가능하며 PNG 미리보기도 assets/png에 포함한다. AI 생성은 내장 <code>image_gen</code> 도구를 사용했다. 전체 프롬프트와 참조 관계는 <a href="developer/image-prompts.json">developer/image-prompts.json</a>에 보존했다. 본 패키지의 이미지가 향후 게임 상용 소재의 권리 검토를 대신하지는 않는다.</p>
<p><a href="검증보고서.html">패키지 검증 보고서</a> · <a href="README.txt">빠른 사용 안내</a> · 개발 시 원본 데이터와 기획서 변경 내용을 함께 버전 관리할 것을 권장한다.</p>`);

// First-hand replacement cannot remove the only attack card.
sections.find(s=>s.id==='deck').body=sections.find(s=>s.id==='deck').body.replace('선택한 카드들을 보류로 옮긴 뒤 대체 카드를 뽑아 같은 카드를 즉시 되받지 않음','손패의 유일한 공격 타워는 교체 대상으로 고를 수 없음. 선택 카드는 보류로 옮긴 뒤 대체 카드를 뽑아 같은 인스턴스를 즉시 되받지 않음');

const css=`
:root{--ink:#18333c;--muted:#5a7075;--paper:#f7f5ef;--teal:#177c77;--line:#d8e0db;--amber:#ffbc58;--nav:#112b35}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px}body{margin:0;background:var(--paper);color:var(--ink);font-family:'Malgun Gothic','Apple SD Gothic Neo','Segoe UI',sans-serif;font-size:16px;line-height:1.85;word-break:keep-all;overflow-wrap:anywhere}a{color:#126e77;text-underline-offset:3px}button,input{font:inherit}button{cursor:pointer}.sidebar{position:fixed;inset:0 auto 0 0;width:270px;background:var(--nav);color:#c3d8d7;padding:28px 20px;overflow:auto;z-index:10}.brand{font-size:22px;font-weight:900;line-height:1.2;color:#fff;letter-spacing:.03em}.brand small{display:block;font-size:11px;font-weight:600;letter-spacing:.15em;color:var(--amber);margin:12px 0 24px}.nav-search{width:100%;border:1px solid #49666d;background:#203f49;color:#fff;border-radius:8px;padding:8px 10px;font-size:13px;margin-bottom:18px}.sidebar nav a{display:block;text-decoration:none;color:#c1d5d6;font-size:12px;line-height:1.5;padding:7px 5px;border-bottom:1px solid #25404a}.sidebar nav a:hover,.sidebar nav a.active{color:var(--amber);background:#203e48}.sidebar nav .num{color:#6ca9a5;font-size:10px;margin-right:8px}.nav-foot{font-size:11px;color:#89a9ad;margin-top:22px}.main{margin-left:270px}.hero{background:#112b35;color:#fff;padding:54px 56px 44px}.eyebrow{text-transform:uppercase;letter-spacing:.18em;font-size:12px;color:var(--amber);font-weight:700}.hero h1{font-family:'Segoe UI','Malgun Gothic',sans-serif;font-size:clamp(42px,5vw,78px);line-height:1.05;letter-spacing:-.045em;margin:20px 0}.hero .subtitle{font-size:19px;color:#d3e2df;max-width:900px}.hero img{width:100%;max-height:620px;object-fit:cover;border-radius:18px;margin-top:24px}.hero .caption{font-size:12px;color:#8eafae}.hero .tags{display:flex;flex-wrap:wrap;gap:9px;margin:24px 0}.tags span{border:1px solid #42636b;border-radius:30px;padding:5px 12px;font-size:12px;color:#c9dbd7}.toolbar{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}.toolbar button,.toolbar a{background:var(--amber);border:0;color:#132b35;padding:9px 15px;border-radius:8px;font-weight:700;font-size:13px;text-decoration:none}.toolbar .secondary{background:#2b4b55;color:#e1e9e5}.content{max-width:1260px;margin:auto;padding:0 56px 80px}section{padding:54px 0 20px;border-bottom:1px solid var(--line);scroll-margin-top:18px}section h2{font-size:28px;letter-spacing:-.035em;line-height:1.4;margin:0 0 26px}h2 .section-number{display:block;color:var(--teal);font-size:12px;letter-spacing:.14em;margin-bottom:9px}h3{font-size:19px;margin:30px 0 10px;line-height:1.5}p{margin:12px 0 18px}.lead{font-size:23px;line-height:1.65;font-weight:700;letter-spacing:-.025em}.table-wrap{width:100%;overflow:auto;margin:22px 0 27px;border:1px solid var(--line);border-radius:10px}table{width:100%;border-collapse:collapse;font-size:13px;line-height:1.75;table-layout:auto}th{text-align:left;background:#e7eee7;font-size:12px;color:#285257;white-space:normal}td,th{padding:13px 15px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border-bottom:0}td:first-child{min-width:110px;font-weight:600;color:#24474d}td small{font-size:11px;color:var(--muted);font-weight:400}tbody tr:nth-child(even){background:#ffffff77}.callout{padding:20px 23px;border-left:4px solid var(--teal);background:#e8f0e9;border-radius:0 9px 9px 0;margin:24px 0}.callout strong{font-size:15px}.callout p{font-size:14px;margin:8px 0 0}.callout.warn{background:#f8ecd9;border-color:#d89a39}figure{margin:28px 0}figure img{display:block;width:100%;height:auto;border-radius:12px;border:1px solid #d3dcd6}figcaption{color:var(--muted);font-size:12px;line-height:1.65;margin-top:10px}ul,ol{padding-left:24px}li{margin:8px 0}code{background:#e4ebe5;border-radius:4px;padding:1px 5px;font-size:.9em}pre{background:#142f39;color:#d5e7e0;font-family:Consolas,'Malgun Gothic',monospace;padding:24px;border-radius:12px;overflow:auto;font-size:13px;line-height:1.85;white-space:pre-wrap;word-break:break-word}.pill{font-size:10px;padding:2px 7px;border-radius:12px;background:#dae9df;color:#1c6d63;display:inline-block}.handoff{border:1px solid #a8c9bb;background:#eff5ed;border-radius:12px;padding:24px}.sandbox{border-radius:14px;background:#142e38;padding:22px;color:#cadcd7;margin:24px 0}.demo-tools{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:18px;align-items:center}.demo-tools button{border:1px solid #52757b;background:#284b55;color:#e4eeea;border-radius:6px;padding:6px 10px;font-size:12px}.demo-tools button:hover{border-color:var(--amber)}#pathStatus{font-size:12px;color:var(--amber);margin-left:7px}.path-board{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:3px;max-width:780px;margin:auto}.cell{aspect-ratio:1;border:1px solid #45616b;background:#284a54;color:#bdd2d2;position:relative;border-radius:4px;font-size:clamp(8px,1vw,13px);padding:0}.cell.route:after{content:'';position:absolute;inset:40%;border-radius:50%;background:#ffbd59}.cell.wall{background:#8da4a1;color:#18343b}.cell.tower{background:#58a3bd;color:#0a2832;font-weight:900}.cell.fire{background:#d27b61}.cell.mortar{background:#e5b356}.cell.generator{background:#4ac1a9}.cell.endpoint{background:#ffbd59;color:#19323c;font-size:10px;font-weight:800}.cell.spawn{background:#eb8f7e}.cell:hover{outline:2px solid #ffbd59;z-index:2}.legend{font-size:11px;margin:14px 0 0;color:#9ab9b7}.mobile-head{display:none}.footer{background:#e6ece4;padding:28px 56px;color:#4c6e6d;font-size:12px}.hidden-nav{display:none!important}:focus-visible{outline:3px solid #e59d35;outline-offset:3px}
@media(min-width:1700px){.hero{padding-left:max(56px,calc((100vw - 1450px)/2));padding-right:max(56px,calc((100vw - 1450px)/2))}}
@media(max-width:1000px){.sidebar{width:225px;padding:24px 14px}.main{margin-left:225px}.content{padding:0 30px 60px}.hero{padding:35px 30px}.hero h1{font-size:55px}td,th{padding:10px 11px}section h2{font-size:25px}.footer{padding:24px 30px}}
@media(max-width:740px){.sidebar{position:static;width:auto;padding:20px}.sidebar .brand{font-size:18px}.brand small{margin:8px 0 0}.sidebar nav,.nav-search,.nav-foot{display:none}.sidebar.open nav,.sidebar.open .nav-search{display:block}.sidebar.open .nav-search{margin-top:18px}.mobile-head{display:block;float:right;border:1px solid #567b80;color:#fff;background:transparent;border-radius:6px;padding:5px 12px}.main{margin:0}.hero{padding:30px 20px}.hero h1{font-size:48px}.hero .subtitle{font-size:16px}.content{padding:0 20px 45px}section{padding:35px 0 14px}section h2{font-size:24px}.lead{font-size:20px}body{font-size:14px}table{font-size:12px;min-width:530px}figure{margin:20px 0}.sandbox{padding:12px}.cell{font-size:10px}.footer{padding:20px}.table-wrap{border-radius:6px}}
@page{size:A4;margin:17mm 15mm} @media print{html{scroll-behavior:auto}body{background:#fff;font-size:10pt;color:#142e37;line-height:1.65}.sidebar,.toolbar,.sandbox,.mobile-head{display:none}.main{margin:0}.hero{background:#fff!important;color:#132e37;padding:0;break-after:page}.hero h1{font-size:44pt}.hero .subtitle,.hero .caption{color:#486569}.hero .tags span{color:#365c62;border-color:#adc3bd}.hero img{max-height:150mm;object-fit:contain}.eyebrow{color:#1e7771}.content{padding:0;max-width:none}section{padding:0;border:0;break-before:page}section h2{font-size:21pt;margin:0 0 15pt}h3{font-size:13pt;break-after:avoid}p{orphans:3;widows:3}.lead{font-size:14pt}.table-wrap{overflow:visible;border-radius:0;margin:12pt 0}table{min-width:0!important;font-size:9pt;line-height:1.6}th,td{padding:7pt;min-width:0!important}thead{display:table-header-group}tr{break-inside:avoid}figure{break-inside:avoid;margin:14pt 0}figure img{max-height:200mm;object-fit:contain;border-radius:0}figcaption{font-size:8pt}.callout{break-inside:avoid;padding:12pt}.callout p{font-size:9pt}pre{font-size:8pt;line-height:1.5;background:#edf2ed;color:#15323a;border:1px solid #bdcbc5}a{color:#1a6569;text-decoration:none}.footer{background:#fff;padding:15pt 0;font-size:8pt}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
const clientJs=`
document.getElementById('printDocument').onclick=()=>window.print();
document.getElementById('toggleNav').onclick=()=>document.querySelector('.sidebar').classList.toggle('open');
document.getElementById('navSearch').addEventListener('input',e=>{const q=e.target.value.toLowerCase();document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('hidden-nav',!a.textContent.toLowerCase().includes(q)))});
const observer=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+e.target.id))}},{rootMargin:'-10% 0px -75% 0px'});document.querySelectorAll('section').forEach(s=>observer.observe(s));
const layouts=${JSON.stringify(mapLayouts)};
const pathBfs=${bfs.toString()};
let walls=new Set(), towers=new Map();
const board=document.getElementById('pathBoard'),status=document.getElementById('pathStatus');
function drawBoard(message=''){const blocked=new Set([...walls,...towers.keys()]),route=pathBfs(blocked),routeSet=new Set((route||[]).map(p=>p.join(',')));board.innerHTML='';for(let y=0;y<8;y++)for(let x=0;x<12;x++){const k=x+','+y,b=document.createElement('button');b.type='button';b.className='cell';b.setAttribute('aria-label',x+'열 '+y+'행 '+(walls.has(k)?'방벽':towers.has(k)?'타워':'빈칸'));b.dataset.x=x;b.dataset.y=y;if(routeSet.has(k))b.classList.add('route');if(walls.has(k)){b.classList.add('wall');b.textContent='■';}if(towers.has(k)){b.classList.add('tower');const t=towers.get(k);b.textContent=t;if(t==='F')b.classList.add('fire');if(t==='M')b.classList.add('mortar');if(t==='G')b.classList.add('generator');}if((x===0||x===11)&&y===3){b.className='cell endpoint'+(x===0?' spawn':'');b.textContent=x===0?'IN':'CORE';b.disabled=true;}b.onclick=()=>{if(towers.has(k)){status.textContent='예시 타워는 고정입니다. 빈 칸에 방벽을 배치하세요.';return;}if(walls.has(k))walls.delete(k);else{const candidate=new Set([...blocked,k]);if(!pathBfs(candidate)){status.textContent='배치 거절: 기지까지 경로가 막힙니다. 기존 상태를 유지합니다.';return;}walls.add(k);}drawBoard();};board.appendChild(b);}status.textContent=message||'유효 경로 '+(route?route.length-1:0)+'칸 · 빈 칸을 눌러 방벽 배치';}
function loadLayout(name){const l=layouts[name];walls=new Set(l.walls.map(p=>p.join(',')));towers=new Map(l.towers.map(([x,y,t])=>[x+','+y,t]));drawBoard();}
document.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>loadLayout(b.dataset.layout));document.getElementById('clearBoard').onclick=()=>{walls.clear();towers.clear();drawBoard();};loadLayout('maze');
`;
const html=`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="덱 구성형 전략 디펜스 게임의 개발용 기획서: 전투 규칙, 카드 데이터, UI 설계, 구현 순서와 검수 기준"><title>DECK FORTRESS · 개발용 게임 기획서 v0.1</title><style>${css}</style></head><body>
<aside class="sidebar"><button id="toggleNav" class="mobile-head" aria-label="목차 열기">목차</button><a class="brand" href="#top" style="text-decoration:none">DECK<br>FORTRESS<small>GAME DESIGN DOCUMENT</small></a><input id="navSearch" class="nav-search" type="search" placeholder="목차 검색" aria-label="목차 검색"><nav aria-label="문서 목차">${sections.map((s,i)=>`<a href="#${s.id}"><span class="num">${String(i+1).padStart(2,'0')}</span>${s.title}</a>`).join('')}</nav><div class="nav-foot">v0.1 · 제안 기획<br>2026.12.05 · KST<br>오프라인 열람 지원<br>본문 검색: Ctrl / Cmd + F</div></aside>
<main class="main" id="top"><header class="hero"><div class="eyebrow">BUILD A DECK. SHAPE A FORTRESS.</div><h1>DECK<br>FORTRESS</h1><p class="subtitle">덱 구성 × 공간 설계 × 자동 전투<br>개발자가 구현에 활용하는 상세 게임 기획서</p><div class="tags"><span>싱글플레이 전략 디펜스</span><span>PC · iOS · Android · 앱인토스 목표</span><span>v0.1 / 제안 기본안</span><span>2026.12.05</span></div><img src="assets/01-world-concept.png" alt="청록색 숲의 작은 요새와 화살·화염·박격 타워를 표현한 게임 콘셉트"><p class="caption">AI 콘셉트 01 · 세계와 분위기의 제안. 실제 맵·UI·밸런스는 본문 규칙 도면을 따른다.</p><div class="toolbar"><a href="#brief">기획서 읽기</a><a href="#data" class="secondary">개발 데이터</a><button id="printDocument" type="button" class="secondary">인쇄 / PDF로 저장</button></div></header>
<article class="content">${sections.map((s,i)=>`<section id="${s.id}"><h2><span class="section-number">CHAPTER ${String(i+1).padStart(2,'0')}</span>${s.title}</h2>${s.body}</section>`).join('')}</article><footer class="footer">DECK FORTRESS · Developer Planning Package v0.1 · 제안 기획 및 구현 참고 자료 · 2026년 12월 5일<br>게임 구현/상업성/플랫폼 심사 통과를 보증하는 문서가 아닙니다. 수치와 작업량은 검증 후 변경하세요.</footer></main><script>${clientJs}</script></body></html>`;
write('index.html',html);

function csv(rows){const keys=Object.keys(rows[0]);const q=v=>'"'+String(v==null?'':Array.isArray(v)?JSON.stringify(v):v).replaceAll('"','""')+'"';return '\uFEFF'+[keys.map(q).join(','),...rows.map(r=>keys.map(k=>q(r[k])).join(','))].join('\r\n');}
const json=(name,obj)=>write('data/'+name,JSON.stringify(obj,null,2)+'\n');
json('cards.json',cards);write('data/cards.csv',csv(cards));json('enemies.json',enemies);write('data/enemies.csv',csv(enemies));json('waves.json',waves);write('data/waves.csv',csv(waves.flatMap(w=>w.groups.map(([enemyId,count,interval],i)=>({wave:w.wave,group:i+1,enemyId,count,intervalSeconds:interval,firstSpawnDelaySeconds:1,groupGapSeconds:1.5,supplyIncome:w.supplyIncome,rewardAfter:w.rewardAfter})))));
const starter=cards.filter(c=>c.copies).map(c=>({cardId:c.id,count:c.copies}));json('starter-deck.json',{id:'starter-default',name:'기본 방어 덱',cards:starter});
const config={version:'0.1',contentVersion:'prototype-001',coordinateOrigin:'top-left',board:{width:12,height:8,spawn:[0,3],core:[11,3],neighborOrder:[[1,0],[0,-1],[0,1],[-1,0]]},core:{maxHp:20,startHp:20},deck:{min:12,max:18,maxCopies:3,minAttackCards:4,minConstructionCards:2,maxTactics:4,handSize:5,handLimit:7,openingAttackGuarantee:true,openingMulliganLimit:2,keepOpeningLastAttack:true,redrawUsesPerWave:1,playedCardsToPendingUntilWaveEnd:true},economy:{supplyFormula:'min(9,6+floor((wave-1)/3))',carryMax:3,totalCap:12,killIncome:0,demolitionRefundRatio:0.5,upgradesRefunded:false},construction:{attackTowerCap:20,supportCap:6,buildInCombat:false,lineOfSightBlocking:false,allStructuresBlockMovement:true},combat:{tickHz:20,speeds:[1,2],firstSpawnDelay:1,groupGapSeconds:1.5,physicalDamageFormula:'max(1,raw-armor)',elementalArmorApplies:false,slowStacks:false,slowBossMultiplier:0.5,targetTieBreaker:'remainingPathDistanceThenSpawnId',outcomePriority:'defeatBeforeVictory'},growth:{phase:'P1',rewardWaves:[2,5],offers:3,maxUpgradeLevel:3,upgradeCosts:{2:2,3:3},damageMultiplierPerLevel:1.3,supportIntervalMultiplier:0.85,supportRangeBonus:0.5,overloadDamageMultiplier:1.5,overloadDuration:10,coreModificationLimit:3},scope:{P0CardIds:cards.filter(c=>c.phase==='P0').map(c=>c.id),P1CardIds:cards.map(c=>c.id),P0EnemyIds:['E01','E02','E03']}};
json('balance-config.json',config);json('map-prototype.json',{id:'M01',width:12,height:8,spawns:[[0,3]],core:[11,3],obstacles:[],buildable:'all cells except spawns and core',coordinateOrigin:'top-left'});
const instances=starter.flatMap(c=>Array.from({length:c.count},()=>({cardId:c.cardId}))).map((c,i)=>({instanceId:'card-'+String(i+1).padStart(3,'0'),...c}));
json('save-example.json',{schemaVersion:1,contentVersion:'prototype-001',checkpointType:'PrepCheckpoint',encounterId:'M01',currentWave:1,preparedWave:1,rewardResolvedWave:0,rng:{algorithm:'chosen-by-implementation',seed:12345,state:'opaque-runtime-state-placeholder'},core:{hp:20,maxHp:20,modifications:0},supply:6,cardInstances:instances,zones:{hand:['card-005','card-001','card-004','card-008','card-012'],draw:instances.filter(c=>!['card-005','card-001','card-004','card-008','card-012'].includes(c.instanceId)).map(c=>c.instanceId),discard:[],pending:[]},structures:[],openingMulliganUsed:false,redrawUsedThisWave:false,temporaryBuffs:[],undoStack:[],note:'Illustrative checkpoint after first draw. RNG state is a placeholder; not a directly loadable production save.'});
write('data/qa-checklist.csv',csv(qa));write('data/backlog.csv',csv(backlog));write('data/decision-register.csv',csv(decisions));json('document-outline.json',sections.map((s,i)=>({chapter:i+1,id:s.id,title:s.title})));
write('README.txt',`DECK FORTRESS 개발 방향성 패키지 v0.1\n작성일: 2026-12-05 (한국 시간)\n\n1. ZIP을 먼저 압축 해제한 뒤 index.html을 브라우저로 여세요.\n2. index.html은 인터넷 없이 읽을 수 있습니다. assets/data/developer 폴더를 함께 유지하세요.\n3. 기획서_단일파일.html은 이미지와 개발 데이터를 포함하는 휴대용 문서입니다. 폴더 밖으로 복사해도 본문을 읽을 수 있습니다. SVG 원본 편집은 assets를 사용하세요.\n4. 인쇄 / PDF로 저장 버튼으로 브라우저 인쇄가 가능합니다. PDF 파일 자체는 본 패키지에 포함하지 않았습니다.\n5. assets: AI 콘셉트 PNG 3장 + SVG 도면 6장 + 도면 PNG 미리보기.\n6. data: 카드/적/웨이브 JSON·CSV, 기본 덱, 보급 설정, 저장 예시, 구현 순서, 검수표.\n7. developer: 이미지 생성 프롬프트와 문서 생성 스크립트.\n8. 검증보고서.html: 패키지 자체의 링크/데이터/화면 확인 결과.\n\n사용 주의\n- 가칭·판타지 아트·수치·엔진·수익 모델은 제안이며 사용자 최종 승인 사항이 아닙니다.\n- 게임 전체를 구현한 패키지가 아닙니다. 경로 검증 체험은 전투/경제 시뮬레이터가 아닙니다.\n- P0 카드 8종, P1 총12종을 명세했습니다. P2 나머지 카드와 보스 패턴은 후속 설계 대상입니다.\n- AI 이미지는 방향 참고용이며 바로 사용할 수 있는 스프라이트/3D 모델이 아닙니다.\n- 카드 수치와 작업시간/예산은 미검증 초안입니다. 게임 QA 항목은 미실행 상태입니다.\n- 이미지 생성: 내장 image_gen. 전체 프롬프트: developer/image-prompts.json.\n\n개발 착수\n제품 정의 → 보급/덱 → 배치/경로 → 공격 판정 → 개발 구조 → P0 구현 순서로 읽으세요.\n첫 작업은 12×8 격자와 경로 차단 방지, 배치 미리보기·확정·실행 취소입니다.\n`);
write('developer/CHANGELOG.txt','v0.1 / 2026-12-05\n최초 제안 기획. 게임 구현 없음. P0/P1 규칙과 데이터, UI/아트 참고, 검수 계획 제공.\n');
// Copy original, unmodified generated images into the delivery folder.
const generated='C:/Users/t0105/.codex/generated_images/01a24269-2e5a-7142-9743-40604f7d452e/';
for(const [src,dst]of [['exec-2a89d230-b362-4967-b29f-835cf41f43dc.png','01-world-concept.png'],['exec-62c74dd6-4300-4c3f-90eb-4cb8dade185b.png','02-tower-concepts.png'],['exec-c1e4f15d-a56f-41c0-9ac9-700654ec13fb.png','03-enemy-concepts.png']])if(!fs.existsSync(path.join(root,'assets',dst)))fs.copyFileSync(generated+src,path.join(root,'assets',dst));
const mime=f=>f.endsWith('.png')?'image/png':f.endsWith('.svg')?'image/svg+xml':f.endsWith('.json')?'application/json':f.endsWith('.csv')?'text/csv':'text/plain';
let standalone=html.replace(/<a href="assets\/[^\"]+"[^>]*>(<img[^>]+>)<\/a>/g,'$1');
standalone=standalone.replace(/src="(assets\/[^"]+)"/g,(_,file)=>`src="data:${mime(file)};base64,${fs.readFileSync(path.join(root,file)).toString('base64')}"`);
standalone=standalone.replace(/href="((?:data|developer)\/[^"]+|README\.txt)"/g,(_,file)=>fs.existsSync(path.join(root,file))?`href="data:${mime(file)};base64,${fs.readFileSync(path.join(root,file)).toString('base64')}" download="${path.basename(file)}"`:`href="${file}"`);
standalone=standalone.replace('<a href="검증보고서.html">패키지 검증 보고서</a>','<span>패키지 검증 보고서는 ZIP의 검증보고서.html 참고</span>');
standalone=standalone.replace('원본을 열 수 있고','원본은 ZIP의 assets에서 열 수 있고');
write('기획서_단일파일.html',standalone);
if(path.resolve(__filename)!==path.resolve(root,'developer/build-gdd.cjs'))fs.copyFileSync(__filename,path.join(root,'developer/build-gdd.cjs'));
console.log(JSON.stringify({root,chapters:sections.length,cards:cards.length,qa:qa.length,htmlBytes:Buffer.byteLength(html),standaloneBytes:Buffer.byteLength(standalone)},null,2));
