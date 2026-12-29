// 신호기록계 파일 읽기 (요꼬가와)
//  - .GEV/.GDS (GP10·GP20·GX), .DAE/.DAD (DX·FX): 기록계 원본. 공개된 형식 설명이 없어 실제 파일과 그 PDF 출력값을 대조해 알아낸 구조만 읽고, 다르면 읽지 않음
//  - .PDF: 유니버설 뷰어에서 인쇄한 출력물. 쪽마다 '연산구간' 표의 시각과 값을 뽑음 (pdf/ 의 PDF.js 사용)
(function(){
class ReadError extends Error{}
const fail=m=>{ throw new ReadError(m); };
const BAD="알려진 구조와 달라 읽지 않았습니다. 유니버설 뷰어에서 PDF로 인쇄해 넣거나, 이 파일을 개발용 견본으로 보내 주세요.";
const CUT="파일이 중간에 잘렸습니다. 기록계나 SD카드에서 다시 복사해 주세요.";
const ascii=(u,a,b)=>{ let s=""; for(let i=a;i<b&&i<u.length&&u[i];i++) s+=String.fromCharCode(u[i]); return s.trim(); };
const text=(u,a,b)=>{ let e=a; while(e<b&&u[e]) e++; const p=u.subarray(a,e); try{ return new TextDecoder("utf-8",{fatal:true}).decode(p).trim(); }catch(x){ return new TextDecoder("euc-kr").decode(p).trim(); } };
// 기록계 화면에 보이는 시각을 그대로 씀 (이 기기의 시간대와 무관)
const wall=ms=>{ const d=new Date(ms); return new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds(),d.getUTCMilliseconds()); };

const TB=new Uint16Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?(c>>>1)^0xA001:c>>>1; TB[n]=c; }
const crcOk=(u,a,b,be)=>{ let c=0xFFFF; for(let i=a;i<b-2;i++) c=TB[(c^u[i])&255]^(c>>>8); return c===(be?u[b-2]<<8|u[b-1]:u[b-1]<<8|u[b-2]); }; // 기록계가 묶음 끝에 붙인 검사값(CRC-16)과 비교
const hex=n=>"#"+(n>>>0).toString(16).padStart(6,"0");
const BADSUM="파일 안의 검사값이 맞지 않습니다. 복사 중에 깨졌거나 고쳐진 파일일 수 있습니다";

function kindOf(u){ if(ascii(u,0,4)==="%PDF") return "pdf"; if(ascii(u,0,4)==="YREC") return "dx"; if(ascii(u,24,30)==="YNSCFF") return "gp"; return null; }

/* ---------- GP/GX: 블록 = 길이(4) 묶음표시(2) … 종류(4) … 머리 24바이트, 마지막 2바이트는 검사값 ---------- */
function readGP(u){
  const v=new DataView(u.buffer,u.byteOffset,u.byteLength), B={}; let ok=true;
  (function walk(o,end){ while(o<end){ if(o+24>end) fail(CUT); const L=v.getUint32(o); if(L<24||o+L>end) fail(CUT);
    const t=v.getUint32(o+8)>>>0; if(!crcOk(u,o,o+24,1)) ok=false; if(v.getUint16(o+4)===0x0101) walk(o+24,o+L); else if(!crcOk(u,o+24,o+L,1)) ok=false; if(v.getUint16(o+4)!==0x0101) (B[t]=B[t]||[]).push([o+24,o+L]); o+=L; } })(0,u.length);
  const one=t=>{ if(!B[t]||B[t].length!==1) fail(BAD); return B[t][0][0]; };
  const inf=one(0x02007500), tab=one(0x02007600), [d0,d1]=(one(0x02007700),B[0x02007700][0]), hd=B[0x01000200]&&B[0x01000200][0][0], tz=one(0x01000300);
  const ms=v.getUint32(inf+8), cnt=v.getUint32(inf+12), n=v.getUint16(tab), len=v.getUint16(tab+6), bias=v.getInt32(tz);
  if(!ms||!n||len<12||Math.abs(bias)>900) fail(BAD); if(d0+cnt*len>d1) fail(CUT);
  const cols=[]; for(let i=0;i<n;i++){ const q=tab+8+i*16; if(v.getUint16(q)!==1||v.getUint16(q+6)!==0x0204) fail(BAD);
    const c={no:v.getUint16(q+2),so:v.getUint32(q+8),vo:v.getUint32(q+12)}; if(c.so+2>len||c.vo+4>len||cols.some(x=>x.no===c.no)) fail(BAD); cols.push(c); }
  const decs={}; for(const [o] of B[0x0200f100]||[]) decs[v.getUint16(o+2)]=v.getUint32(o+4);
  const def={}; for(const [o,e] of B[0x02006300]||[]){ const no=v.getUint16(o+2), dec=v.getUint16(o+4); if(v.getUint16(o)!==1) continue;
    const s=[]; let p=o+8; while(s.length<3&&p<e-2){ let q=p; while(q<e-2&&u[q]) q++; s.push(text(u,p,q)); p=q+1; }
    def[no]={unit:s[0]||"",tag:s[1]||"",dec,sure:dec===v.getUint16(o+6)&&(decs[no]===undefined||decs[no]===dec)}; }
  // 출력물 머리글과 그래프에 쓰는 설정: 표시 눈금·색(채널 설정 바로 뒤 묶음), 그룹
  (B[0x02006300]||[]).forEach(([o],i)=>{ const d=def[v.getUint16(o+2)], s=(B[0x02006400]||[])[i]; if(d&&s) Object.assign(d,{lo:v.getInt32(s[0]),hi:v.getInt32(s[0]+4),color:hex(v.getUint32(s[0]+8)>>>8)}); });
  const groups=(B[0x02005300]||[]).map(([o,e],i)=>{ const g=(B[0x02005400]||[])[i], n=v.getUint32(o+12), nos=[]; if(g) for(let j=0;j<n&&g[0]+j*4+4<=g[1]-2;j++) if(v.getUint16(g[0]+j*4)===1) nos.push(v.getUint16(g[0]+j*4+2)); return {name:text(u,o+64,e-2),nos}; });
  const run=B[0x02000100]&&B[0x02000100][0], q=run&&run[0]+40, blank=run&&!/[^\s\0]/.test(String.fromCharCode(...u.subarray(q+8,q+48)));
  const head={ok,tz:"(UTC"+(bias>0?"-":"+")+String(Math.floor(Math.abs(bias)/60)).padStart(2,"0")+":"+String(Math.abs(bias)%60).padStart(2,"0")+")",meas:n,extra:["통신채널수",0],math:0,
    start:run&&v.getUint16(q+4)===1?"자동":"",stop:run&&v.getUint16(q+6)===1?"수동":"",user:blank?"[키입력]":"",trig:v.getUint32(inf+60)===cnt-1};
  const ch=cols.map(c=>{ const d=def[c.no]; if(!d||d.dec>5) fail(BAD); return {no:c.no,group:(groups.find(g=>g.nos.includes(c.no))||{}).name||"",name:"CH"+String(c.no).padStart(4,"0"),...d,bad:0}; });
  const t=new Array(cnt), val=cols.map(()=>new Array(cnt));
  for(let i=0;i<cnt;i++){ const r=d0+i*len; t[i]=v.getUint32(r+4)*1000+v.getUint16(r+8)-bias*60000;
    cols.forEach((c,j)=>{ if(v.getUint16(r+c.so)!==0){ val[j][i]=null; ch[j].bad++; } else val[j][i]=v.getInt32(r+c.vo); }); } // 상태가 0이 아니면 단선·범위 초과 등
  return {head,model:hd?ascii(u,hd+48,hd+56):"",serial:hd?ascii(u,hd+64,hd+80):"",ms,t,val,ch}; }

/* ---------- DX/FX ---------- */
function readDX(u){
  const v=new DataView(u.buffer,u.byteOffset,u.byteLength); if(u.length<8000) fail(CUT);
  const cfg=v.getUint32(20), sec=v.getUint32(16); if(cfg!==216||sec+160>u.length) fail(BAD); if(sec+v.getUint32(sec)>u.length) fail(CUT);
  const nd=v.getUint32(cfg+8), cl=v.getUint32(cfg+16), ch=[];
  if(!nd||nd>64||cl!==88) fail(BAD);
  const groups=[], go=v.getUint32(196); if(go>=cfg&&go+24<sec&&v.getUint32(go+20)===96) for(let i=0;i<v.getUint32(go+12)&&go+24+(i+1)*96<=sec;i++){ const o=go+24+i*96, nos=[]; if(v.getUint16(o+2)!==1) continue; for(let j=0;j<20;j++){ const n=v.getUint16(o+32+j*2); if(n===0xFFFF) break; nos.push(n); } groups.push({name:text(u,o+8,o+32),nos}); }
  let math=0, ext=0; for(let i=0;i<nd;i++){ const n=v.getUint16(cfg+24+i*cl+4); if(n>200) ext++; else if(n>100) math++; }
  const head={ok:crcOk(u,0,cfg)&&crcOk(u,sec,sec+144)&&v.getUint32(sec+136)<v.getUint32(sec)&&crcOk(u,sec+v.getUint32(sec+136),sec+v.getUint32(sec)),tz:"",meas:nd-math-ext,math,extra:["확장채널수",ext],start:v.getUint16(68)===1?"자동":"",stop:v.getUint16(70)===1?"수동":"",user:u.subarray(sec+76,sec+112).some(x=>x)?"":"[키입력]",trig:true};
  for(let i=0;i<nd;i++){ const o=cfg+24+i*cl; const co=u.subarray(o+cl-19,o+cl-16); if(v.getUint32(o+cl-4)&0x30) /* 기록하는 채널 */ ch.push({group:(groups.find(g=>g.nos.includes(v.getUint16(o+4)))||{}).name||"",lo:v.getInt32(o+56),hi:v.getInt32(o+60),color:hex(co[2]<<16|co[1]<<8|co[0]),no:v.getUint16(o+4),name:"CH"+String(v.getUint16(o+4)).padStart(3,"0"),tag:text(u,o+8,o+32),unit:text(u,o+32,o+40),dec:v.getUint16(o+44),sure:true,bad:0}); }
  const cnt=v.getUint32(sec+64), dat=sec+v.getUint32(sec+136), len=v.getUint32(dat+8), n=ch.length, r0=dat+16;
  if(!n||len!==8+4*n||ch.some(c=>c.dec>5)) fail(BAD); if(r0+cnt*len>u.length) fail(CUT);
  const t=new Array(cnt), val=ch.map(()=>new Array(cnt));
  for(let i=0;i<cnt;i++){ const r=r0+i*len; if(!u[r+1]||u[r+1]>12||u[r+2]>31||u[r+3]>23||u[r+4]>59||u[r+5]>59) fail(BAD);
    t[i]=Date.UTC(2000+u[r],u[r+1]-1,u[r+2],u[r+3],u[r+4],u[r+5],v.getUint16(r+6));
    ch.forEach((c,j)=>{ const x=v.getInt16(r+8+2*j); if(Math.abs(x)>=0x7FF0){ val[j][i]=null; c.bad++; } else val[j][i]=x; }); }
  return {head,model:ascii(u,168,176)==="B8730YA"?"FX1000":"DX/FX",serial:ascii(u,144,160),ms:cnt>1?t[1]-t[0]:0,t,val,ch}; }

function read(u,name){
  const k=kindOf(u), R=k==="gp"?readGP(u):readDX(u); if(!R.t.length) fail("측정 자료가 없는 파일입니다.");
  R.name=name; R.warn=[];
  for(let i=1;i<R.t.length;i++) if(R.t[i]<=R.t[i-1]) fail(BAD);
  if(!R.head.ok) R.warn.push(name+": "+BADSUM);
  // 파일 이름의 시작 시각(…_yymmdd_hhmmss)과 비교
  const m=/_(\d\d)(\d\d)(\d\d)_(\d\d)(\d\d)(\d\d)\.\w+$/.exec(name);
  if(m&&Math.abs(Date.UTC(2000+ +m[1],m[2]-1,+m[3],+m[4],+m[5],+m[6])-R.t[0])>60000) R.warn.push(name+": 파일 이름의 시각과 안의 시작 시각이 다릅니다");
  if(/\.gds$/i.test(name)) R.warn.push(".GDS는 견본으로 확인하지 못했습니다. 유니버설 뷰어 값과 한두 개 비교하세요");
  for(const c of R.ch) if(!c.sure) R.warn.push(c.name+" 소수점 자리 확인 필요");
  return R; }

// 이어지는 파일 합치기: 시각이 겹치면 한 번만 씀. 채널 구성이 다르면 fail
function merge(list){
  const L=list.slice().sort((a,b)=>a.t[0]-b.t[0]), key=R=>R.ch.map(c=>c.no+"|"+c.tag+"|"+c.unit+"|"+c.dec).join(";"), k0=key(L[0]);
  if(L.some(R=>key(R)!==k0)) return null;
  const ch=L[0].ch.map(c=>({...c,bad:0})), t=[], val=ch.map(()=>[]), gaps=[]; let last=-Infinity;
  for(const R of L){ R.ch.forEach((c,j)=>{ ch[j].bad+=c.bad; });
    for(let i=0;i<R.t.length;i++){ if(R.t[i]<=last) continue; if(last>-Infinity&&R.t[i]-last>Math.max(R.ms*3,60000)) gaps.push([last,R.t[i]]); last=R.t[i]; t.push(last); val.forEach((a,j)=>a.push(R.val[j][i])); } }
  // 출력물 머리글: 파일에서 확인되는 것만 채우고 모르는 것은 빈 값
  const a=L[0].head, z=L[L.length-1].head, even=t.every((x,i)=>!i||x-t[i-1]===L[0].ms);
  // 시작요인: 파일 안의 값은 같아도 뷰어 출력물은 한 파일이면 수동, 이어 붙인 파일이면 자동으로 찍힘 (견본 네 벌에서 확인)
  const head={files:L.map(R=>R.name),ok:L.every(R=>R.head.ok),tz:a.tz,meas:a.meas,math:a.math,extra:a.extra,start:L.length===1&&a.start?"수동":a.start,stop:z.stop,user0:a.user,user1:z.user,trig:z.trig,even};
  return {head,model:L[0].model,serial:L[0].serial,ms:L[0].ms,ch,t,val,gaps,warn:[...new Set(L.flatMap(R=>R.warn))]}; }

/* ---------- PDF 출력물 ---------- */
let lib=null, worker=null;
async function pdfLib(){ if(!lib){ try{ lib=await import("./pdf/pdf.min.mjs"); }catch(e){ fail("PDF 읽는 도구를 내려받지 못했습니다. 인터넷에 연결된 상태에서 한 번 열어 주세요."); }
    lib.GlobalWorkerOptions.workerSrc=new URL("pdf/pdf.worker.min.mjs",document.baseURI).href; }
  return lib; }
const DT="(\\d{4})[\\/.-](\\d{1,2})[\\/.-](\\d{1,2})\\s+(\\d{1,2}):(\\d{2}):(\\d{2})(?:\\.\\d+)?";
const RE_SEC=new RegExp("(\\d+)\\s*-\\s*(\\d+)\\s+"+DT+"\\s*-\\s*"+DT);
const NUM="([-+]?\\d+(?:\\.\\d+)?)", RE_ROW=new RegExp("^(.+?)\\s+"+Array(5).fill(NUM).join("\\s+")+"$");
function lines(items){ const L=[]; for(const it of items){ if(!it.str||!it.str.trim()) continue; const [x,y]=it.p; let l=L.find(l=>Math.abs(l.y-y)<3); if(!l) L.push(l={y,a:[]}); l.a.push([x,it.str]); }
  return L.sort((a,b)=>a.y-b.y).map(l=>l.a.sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join(" ").replace(/\s+/g," ").trim()); }
// 한 쪽의 글줄 → {serial,model,ok,pts:[{t0,t1,ch,unit,min,max,mean}],miss}
function parsePage(ls){
  const get=re=>{ for(const l of ls){ const m=re.exec(l); if(m) return m[1].trim(); } return ""; };
  const P={serial:get(/(?:시리얼번호|Serial No\.?)\s*:\s*(\S+)/),model:get(/(?:기종|Device Type)\s*:\s*(\S+)/),state:get(/(?:파일상태|Damage Check)\s*:\s*(.+)$/),pts:[],miss:[]};
  const i=ls.findIndex(l=>RE_SEC.test(l)&&!/인쇄범위|Print Range/.test(l)); P.graph=!!P.serial; if(i<0) return P;
  const m=RE_SEC.exec(ls[i]), D=o=>new Date(+m[o],m[o+1]-1,+m[o+2],+m[o+3],+m[o+4],+m[o+5]);
  const h=ls.slice(i+1,i+4).findIndex(l=>/(평균|Mean)/i.test(l)&&/(최소|MIN)/i.test(l)); if(h<0) return P;
  for(const l of ls.slice(i+2+h)){ const r=RE_ROW.exec(l); if(!r){ if(/\[[^\]]*\]\s/.test(l)&&/^\S/.test(l)) P.miss.push(l); break; }
    const u=/^(.*?)\s*\[(.*)\]$/.exec(r[1]), a={t0:D(3),t1:D(9),ch:(u?u[1]:r[1]).trim(),unit:u?u[2]:"",min:r[2],max:r[3],mean:r[5]};
    // 최소 ≤ 평균 ≤ 최대, 최대-최소 = P-P 가 맞아야 표를 바로 읽은 것
    if(!(+a.min<=+a.mean&&+a.mean<=+a.max)||Math.abs(+a.max-a.min-r[4])>0.011*Math.max(1,Math.pow(10,2-(a.mean.split(".")[1]||"").length))) P.miss.push(l); else P.pts.push(a); }
  return P; }
async function readPdf(u){
  const L=await pdfLib(); let doc; if(!worker||worker.destroyed) worker=new L.PDFWorker(); // 파일마다 새로 띄우면 느려서 하나를 계속 씀
  try{ doc=await L.getDocument({data:u.slice(),worker,cMapUrl:new URL("pdf/cmaps/",document.baseURI).href,cMapPacked:true,isEvalSupported:false,useSystemFonts:true}).promise; }
  catch(e){ fail(e&&e.name==="PasswordException"?"암호가 걸린 PDF입니다.":"PDF를 열 수 없습니다. 파일이 깨졌거나 문서보안(DRM)이 걸려 있을 수 있습니다."); }
  const out=[]; let chars=0;
  for(let n=1;n<=doc.numPages;n++){ const pg=await doc.getPage(n), vp=pg.getViewport({scale:1}), c=await pg.getTextContent();
    const it=c.items.filter(x=>x.str).map(x=>{ chars+=x.str.trim().length; const e=x.transform[4], f=x.transform[5], q=vp.transform; return {str:x.str,p:[q[0]*e+q[2]*f+q[4],q[1]*e+q[3]*f+q[5]]}; });
    out.push({page:n,...parsePage(lines(it))}); pg.cleanup(); }
  const pages=doc.numPages; await doc.loadingTask.destroy();
  if(!chars) fail("글자가 없는 PDF(스캔한 그림)라 값을 뽑을 수 없습니다. 유니버설 뷰어에서 인쇄한 PDF를 넣어 주세요.");
  if(!out.some(p=>p.graph||p.pts.length)) fail("요꼬가와 유니버설 뷰어 출력물이 아닌 PDF입니다.");
  return {pages,list:out}; }
window.JDRecorder={ReadError,kindOf,read,merge,readPdf,parsePage,wall};
})();
