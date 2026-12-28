// 엑셀로 받은 Raw data 읽기 (외부 라이브러리 없음)
//  - read : .xlsx/.xlsm, 옛 .xls(BIFF), 확장자만 .xls인 HTML 표·XML·탭 구분 글자 → [{name,hidden,rows:[[글자]]}]
//  - tables: 시트마다 제목 줄·머리글·일시 열을 찾아 변환 화면이 쓰는 모양으로 정리
(function(){
const pad=n=>String(n).padStart(2,"0");
class ReadError extends Error{}
const fail=m=>{ throw new ReadError(m); };
const MSG_LOCK="암호가 걸린 엑셀 파일입니다. 암호를 풀고 다시 저장한 뒤 넣어 주세요.";
const MSG_BAD="엑셀 파일로 읽을 수 없습니다. 파일이 깨졌거나 문서보안(DRM)이 걸려 있을 수 있습니다. 엑셀에서 열어 .xlsx나 CSV로 다시 저장해 보세요.";

/* ---------- 셀 값 → 글자 ---------- */
// 표시형식이 날짜·시간인지: null 또는 {d:날짜 있음, t:시각 있음, s:초 표시}
const BUILTIN={14:"yyyy-mm-dd",15:"d-mmm-yy",16:"d-mmm",17:"mmm-yy",18:"h:mm",19:"h:mm:ss",20:"h:mm",21:"h:mm:ss",22:"yyyy-mm-dd h:mm",45:"mm:ss",46:"h:mm:ss",47:"mm:ss"};
function dateFmt(id,code){
  if(code==null){ code=BUILTIN[id]; if(!code&&((id>=27&&id<=31)||id===36||(id>=50&&id<=58))) code="yyyy-mm-dd"; if(!code&&id>=32&&id<=35) code="h:mm:ss"; }
  if(!code) return null;
  const c=code.split(";")[0].replace(/"[^"]*"/g,"").replace(/\\./g,"").replace(/_./g,"").replace(/\[(h+|m+|s+)\]/gi,"$1").replace(/\[[^\]]*\]/g,"").toLowerCase();
  if(!/[ymdhs]/.test(c)||/[0#?]/.test(c.replace(/s\.0+/g,"s"))) return null;
  return {d:/[yd]/.test(c),t:/[hs]/.test(c),s:/s/.test(c)}; }
function serialText(n,f,d1904){
  if(!(n>=0)||n>2958466) return String(n);
  let sec=Math.round(n*86400); const day=Math.floor(sec/86400); sec-=day*86400;
  const ss=sec%60, tm=pad(Math.floor(sec/3600))+":"+pad(Math.floor(sec/60)%60)+(f.s||ss?":"+pad(ss):"");
  if(day===0||!f.d&&f.t&&day<366) return tm; // 시각만 있는 칸
  const D=new Date(Math.round((day-25569+(d1904?1462:0))*86400000));
  return D.getUTCFullYear()+"-"+pad(D.getUTCMonth()+1)+"-"+pad(D.getUTCDate())+(f.t||sec?" "+tm:""); }
const numText=n=>String(+n.toPrecision(15)); // 0.30000000000000004 → 0.3 (엑셀에 보이는 값)
const cellNum=(n,f,d1904)=>!Number.isFinite(n)?"":f?serialText(n,f,d1904):numText(n);

/* ---------- XLSX ---------- */
const ENT={lt:"<",gt:">",amp:"&",quot:'"',apos:"'"};
const un=s=>s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi,(m,e)=>e[0]==="#"?String.fromCodePoint(/^#x/i.test(e)?parseInt(e.slice(2),16):+e.slice(1)):ENT[e]||m).replace(/_x([0-9A-F]{4})_/g,(m,h)=>String.fromCharCode(parseInt(h,16)));
const attr=(s,k)=>{ const m=new RegExp("(?:^|\\s)"+k+"\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)')").exec(s); return m?un(m[1]!=null?m[1]:m[2]):null; };
const texts=x=>{ let s=""; for(const m of x.replace(/<rPh[\s>][\s\S]*?<\/rPh>/g,"").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)) s+=un(m[1]); return s; };
const colIdx=ref=>{ let n=0; for(let i=0;i<ref.length;i++){ const c=ref.charCodeAt(i); if(c<65||c>90) break; n=n*26+c-64; } return n-1; };
async function readXlsx(u,unzip){
  let files; try{ files=await unzip(u); }catch(e){ fail(MSG_BAD); }
  const td=new TextDecoder(), map=new Map(files.map(f=>[f.name.replace(/\\/g,"/").replace(/^\//,"").toLowerCase(),f.data]));
  const txt=p=>{ const d=map.get(p.toLowerCase()); if(!d) return null; const s=td.decode(d); return /<\w+:(worksheet|workbook|sst|styleSheet|Relationships)[\s>]/.test(s.slice(0,2000))?s.replace(/<(\/?)\w+:/g,"<$1"):s; };
  const wb=txt("xl/workbook.xml"); if(!wb) fail(map.has("xl/workbook.bin")?".xlsb 형식은 읽을 수 없습니다. 엑셀에서 .xlsx로 다시 저장해 주세요.":MSG_BAD);
  const rels={}; for(const m of (txt("xl/_rels/workbook.xml.rels")||"").matchAll(/<Relationship\s([^>]*)>/g)) rels[attr(m[1],"Id")]=attr(m[1],"Target");
  const d1904=/<workbookPr[^>]*\sdate1904\s*=\s*["'](1|true)["']/.test(wb);
  const sst=[]; for(const m of (txt("xl/sharedStrings.xml")||"").matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)) sst.push(texts(m[1]||""));
  const st=txt("xl/styles.xml")||"", codes={}; for(const m of st.matchAll(/<numFmt\s([^>]*)>/g)) codes[attr(m[1],"numFmtId")]=attr(m[1],"formatCode");
  const xfs=[], cx=/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st); if(cx) for(const m of cx[1].matchAll(/<xf[\s>]([^>]*)/g)){ const id=+attr(" "+m[1],"numFmtId")||0; xfs.push(dateFmt(id,codes[id])); }
  const out=[];
  for(const m of wb.matchAll(/<sheet\s([^>]*)>/g)){
    const rid=attr(m[1],"\\w+:id"), t=rels[rid]; if(!t) continue;
    const x=txt(t[0]==="/"?t.slice(1):"xl/"+t.replace(/^\.\//,"")); if(!x||!/<sheetData/.test(x)) continue;
    const rows=[]; let ri=-1;
    for(const r of x.matchAll(/<row(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/row>)/g)){
      const rn=attr(r[1]||"","r"); ri=rn?+rn-1:ri+1; if(ri>1048575) break; const row=rows[ri]=[]; let ci=-1;
      for(const c of (r[2]||"").matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const a=c[1]||"", ref=attr(a,"r"), ty=attr(a,"t"), b=c[2]; ci=ref?colIdx(ref):ci+1; if(!b) continue;
        let v; if(ty==="inlineStr") v=texts(b);
        else { const q=/<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(b); if(!q) continue; const s=un(q[1]);
          v=ty==="s"?sst[+s]:ty==="str"?s:ty==="e"?"":ty==="b"?(s==="1"?"TRUE":"FALSE"):ty==="d"?s.replace("T"," ").replace(/(\.\d+)?Z?$/,""):cellNum(Number(s),xfs[+attr(a,"s")||0],d1904); }
        if(v!=null&&v!=="") row[ci]=v; } }
    out.push({name:attr(m[1],"name")||"Sheet",hidden:/hidden/i.test(attr(m[1],"state")||""),rows}); }
  if(!out.length) fail(MSG_BAD);
  return out; }

/* ---------- 옛 XLS (OLE 묶음 + BIFF5/8) ---------- */
function ole(u){
  const dv=new DataView(u.buffer,u.byteOffset,u.byteLength), U=o=>dv.getUint32(o,true), ss=1<<dv.getUint16(30,true), ms=1<<dv.getUint16(32,true), END=0xFFFFFFFA, at=s=>512+s*ss-(ss===4096?-3584:0);
  const max=Math.ceil(u.length/ss)+1, fs=[]; for(let i=0;i<109;i++) fs.push(U(76+i*4));
  for(let s=U(68),n=0;s<END&&n<max;n++){ const o=at(s); for(let i=0;i<ss/4-1;i++) fs.push(U(o+i*4)); s=U(o+ss-4); }
  const fat=[]; for(const s of fs) if(s<END) for(let i=0;i<ss/4;i++) fat.push(U(at(s)+i*4));
  const chain=(s,tab,size,pos,src)=>{ const a=[]; for(let n=0;s<END&&n<=tab.length;n++){ a.push(src.subarray(pos(s),pos(s)+size)); s=tab[s]; } const r=new Uint8Array(a.reduce((x,b)=>x+b.length,0)); let o=0; for(const b of a){ r.set(b,o); o+=b.length; } return r; };
  const big=s=>chain(s,fat,ss,at,u), dir=big(U(48)), dd=new DataView(dir.buffer), ent=[];
  for(let o=0;o+128<=dir.length;o+=128){ const nl=dd.getUint16(o+64,true); if(!nl||!dir[o+66]) continue; let n=""; for(let i=0;i<nl-2;i+=2) n+=String.fromCharCode(dd.getUint16(o+i,true)); ent.push({n,type:dir[o+66],s:dd.getUint32(o+116,true),size:dd.getUint32(o+120,true)}); }
  const rootE=ent.find(e=>e.type===5), cut=U(56); let mini,mf;
  return {names:ent.map(e=>e.n),get(n){ const e=ent.find(e=>e.type===2&&e.n.toLowerCase()===n.toLowerCase()); if(!e) return null;
    if(e.size>=cut) return big(e.s).subarray(0,e.size);
    if(!mini){ mini=big(rootE.s); const f=big(U(60)), v=new DataView(f.buffer); mf=[]; for(let i=0;i+4<=f.length;i+=4) mf.push(v.getUint32(i,true)); }
    return chain(e.s,mf,ms,s=>s*ms,mini).subarray(0,e.size); }}; }
function readXls(u){
  let box; try{ box=ole(u); }catch(e){ fail(MSG_BAD); }
  if(box.names.some(n=>/^EncryptedPackage$/i.test(n))) fail(MSG_LOCK);
  const b=box.get("Workbook")||box.get("Book"); if(!b) fail(MSG_BAD);
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength), recs=[];
  for(let p=0;p+4<=b.length;){ const id=dv.getUint16(p,true), n=dv.getUint16(p+2,true); recs.push({id,o:p+4,n:Math.min(n,b.length-p-4),p}); p+=4+n; }
  const v8=recs[0]&&dv.getUint16(recs[0].o,true)===0x600, U2=o=>dv.getUint16(o,true), U4=o=>dv.getUint32(o,true);
  const kr=new TextDecoder("euc-kr"), wide=(o,n,hi)=>{ let s=""; for(let i=0;i<n;i++) s+=String.fromCharCode(hi?U2(o+i*2):b[o+i]); return s; };
  // 글자: lenBytes 1|2 (BIFF8은 뒤에 압축 표시 1바이트)
  const str=(o,lb)=>{ const n=lb===1?b[o]:U2(o); o+=lb; if(!v8) return kr.decode(b.subarray(o,o+n)); const fl=b[o++]; if(fl&8) o+=2; if(fl&4) o+=4; return wide(o,n,fl&1); };
  // 공유 글자표: CONTINUE 레코드로 나뉘어 있고, 글자 도중에 나뉘면 새 레코드 첫 바이트가 압축 표시
  const sst=[]; const si=recs.findIndex(r=>r.id===0xFC);
  if(si>=0){ const seg=[recs[si]]; for(let i=si+1;recs[i]&&recs[i].id===0x3C;i++) seg.push(recs[i]);
    let g=0, o=seg[0].o+8, end=seg[0].o+seg[0].n; const total=U4(seg[0].o+4);
    const next=()=>{ if(++g>=seg.length) return false; o=seg[g].o; end=o+seg[g].n; return true; }, skip=n=>{ while(n>0){ const k=Math.min(n,end-o); o+=k; n-=k; if(n>0&&!next()) return; } };
    for(let k=0;k<total;k++){ if(o>=end&&!next()) break; let n=U2(o), fl=b[o+2], runs=0, ext=0; o+=3; if(fl&8){ runs=U2(o); o+=2; } if(fl&4){ ext=U4(o); o+=4; }
      let s="", hi=fl&1; while(n>0){ if(o>=end){ if(!next()) break; hi=b[o++]&1; } const k=Math.min(n,Math.floor((end-o)/(hi?2:1))); if(!k) break; s+=wide(o,k,hi); o+=k*(hi?2:1); n-=k; }
      skip(runs*4+ext); sst.push(s); } }
  const codes={}, xfs=[], sheets=[]; let d1904=false;
  for(const r of recs){ if(r.id===0x0A) break; // 통합 문서 정보 끝
    if(r.id===0x2F) fail(MSG_LOCK);
    else if(r.id===0x22) d1904=U2(r.o)===1;
    else if(r.id===0x41E) codes[U2(r.o)]=str(r.o+2,v8?2:1);
    else if(r.id===0xE0) xfs.push(U2(r.o+2));
    else if(r.id===0x85&&b[r.o+5]===0) sheets.push({pos:U4(r.o),hidden:b[r.o+4]!==0,name:str(r.o+6,1)}); }
  const fm=xfs.map(id=>dateFmt(id,codes[id])), rk=v=>{ let n; if(v&2) n=v>>2; else { const t=new DataView(new ArrayBuffer(8)); t.setUint32(4,v&0xFFFFFFFC,true); n=t.getFloat64(0,true); } return v&1?n/100:n; };
  const byPos=new Map(recs.map((r,i)=>[r.p,i])), out=[];
  for(const s of sheets){ const rows=[]; let depth=0, last=null;
    const put=(o,v)=>{ if(v==null||v==="") return; const r=U2(o); (rows[r]=rows[r]||[])[U2(o+2)]=v; }, num=(o,n,xf)=>put(o,cellNum(n,fm[xf],d1904));
    for(let i=byPos.get(s.pos);i!=null&&i<recs.length;i++){ const {id,o,n}=recs[i];
      if(id===0x809) depth++; else if(id===0x0A){ if(--depth<=0) break; }
      if(depth>1) continue; // 시트 안에 든 차트
      if(id===0x203) num(o,dv.getFloat64(o+6,true),U2(o+4));
      else if(id===0x27E) num(o,rk(dv.getInt32(o+6,true)),U2(o+4));
      else if(id===0xBD){ const c0=U2(o+2); for(let k=0;4+k*6+6<=n-2;k++){ const v=cellNum(rk(dv.getInt32(o+6+k*6,true)),fm[U2(o+4+k*6)],d1904), r=U2(o); if(v!=="") (rows[r]=rows[r]||[])[c0+k]=v; } }
      else if(id===0xFD) put(o,sst[U4(o+6)]);
      else if(id===0x204||id===0xD6) put(o,str(o+6,2));
      else if(id===6||id===0x206||id===0x406){ if(U2(o+12)===0xFFFF){ last=b[o+6]===0?o:null; if(b[o+6]===1) put(o,b[o+8]?"TRUE":"FALSE"); } else num(o,dv.getFloat64(o+6,true),U2(o+4)); }
      else if(id===0x207&&last!=null){ put(last,str(o,2)); last=null; } }
    out.push({name:s.name,hidden:s.hidden,rows}); }
  if(!out.length) fail(MSG_BAD);
  return out; }

/* ---------- 확장자만 .xls인 글자 파일 ---------- */
function readText(t){
  if(/<(\w+:)?Workbook[\s>]/.test(t.slice(0,3000))){ const NS="urn:schemas-microsoft-com:office:spreadsheet", D=new DOMParser().parseFromString(t,"application/xml"), kids=(e,n)=>[...e.getElementsByTagNameNS(NS,n)];
    return kids(D,"Worksheet").map(w=>{ const rows=[]; let ri=-1; for(const r of kids(w,"Row")){ const x=r.getAttributeNS(NS,"Index"); ri=x?+x-1:ri+1; const row=rows[ri]=[]; let ci=-1;
      for(const c of kids(r,"Cell")){ const y=c.getAttributeNS(NS,"Index"); ci=y?+y-1:ci+1; const d=kids(c,"Data")[0]; if(d){ const s=d.textContent, ty=d.getAttributeNS(NS,"Type"); row[ci]=ty==="DateTime"?s.replace("T"," ").replace(/\.\d+$/,"").replace(/^1899-12-3[01] /,""):ty==="Number"?numText(+s):s; } ci+=+c.getAttributeNS(NS,"MergeAcross")||0; } }
      return {name:w.getAttributeNS(NS,"Name")||"Sheet",rows}; }); }
  if(/<table[\s>]/i.test(t)){ const D=new DOMParser().parseFromString(t,"text/html");
    return [...D.querySelectorAll("table")].filter(x=>!x.querySelector("table")).map((x,i)=>({name:"표"+(i+1),rows:(()=>{ const G=[...x.rows].map(()=>[]); [...x.rows].forEach((r,i)=>{ let j=0; for(const c of r.cells){ while(G[i][j]!=null) j++; const cs=Math.min(c.colSpan,200), rs=Math.min(c.rowSpan,G.length-i);
        for(let q=0;q<rs;q++) for(let k=0;k<cs;k++) G[i+q][j+k]=q||k?"":c.textContent.replace(/\s+/g," ").trim(); j+=cs; } }); return G; })()})); }
  return null; }

// 파일 내용으로 종류를 가림. 엑셀이 아니면 null (→ CSV로 읽음)
async function read(u,opt){
  let S;
  if(u[0]===0x50&&u[1]===0x4B) S=await readXlsx(u,opt.unzip);
  else if(u[0]===0xD0&&u[1]===0xCF&&u[2]===0x11&&u[3]===0xE0) S=readXls(u);
  else { const t=opt.text(); S=readText(t);
    if(!S&&opt.excel){ const L=t.split(/\r\n|\n|\r/).filter(l=>l.trim()!==""); // 탭으로 나눈 글자
      if(/[\x00-\x08]/.test(t.slice(0,4000))) fail(MSG_BAD);
      if(L.length&&L.filter(l=>l.includes("\t")).length>=L.length/2) S=[{name:"Sheet",rows:L.map(l=>l.split("\t").map(c=>c.replace(/^"([\s\S]*)"$/,"$1")))}]; }
    if(!S) return null; }
  return S.map(s=>({...s,rows:Array.from(s.rows,r=>Array.from(r||[],c=>c==null?"":String(c).trim()))})); }

/* ---------- 표 모양 알아보기 ---------- */
const NAMES={"T-N":["TN","총질소"],"T-P":["TP","총인"],"TOC":["총유기탄소"],"COD":["CODMN","CODCR","화학적산소요구량"],"SS":["부유물질","부유물질량"],"pH":["PH","수소이온농도"],"DO":["용존산소"],"탁도":["TURBIDITY"],"잔류염소":[],"수온":["온도","TEMP","TEMPERATURE"],"전기전도도":["EC"]};
const LOOK=new Map(); for(const [k,a] of Object.entries(NAMES)) for(const n of [k,...a]) LOOK.set(n.toUpperCase().replace(/[-\s_]/g,""),k);
// 머리글 → 측정항목 이름: T-N, TN(mg/L), 총질소(T-N), TN 측정값 …
function itemOf(h){ const s=String(h||""), inner=(/[(\[]([^)\]]*)[)\]]/.exec(s)||[])[1]||"";
  for(const c of [s,s.replace(/[(\[][^)\]]*[)\]]/g," "),inner]){ const k=c.toUpperCase().replace(/(MG\/L|NTU|PPM|℃|°C)/g,"").replace(/[-\s_]/g,"").replace(/(측정값|측정치|측정농도|농도|값|VALUE|DATA|PV)$/,""); if(LOOK.has(k)) return LOOK.get(k); }
  return null; }
const RE_DAY=/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/, RE_FULL=/^\d{4}[-./]\d{1,2}[-./]\d{1,2}[ T]+\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?$/, RE_TIME=/^\d{1,2}:\d{2}(:\d{2})?$/, RE_N=/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
// 여러 가지로 적힌 일시 글자를 "2026-12-01 15:05" 모양으로
function dateText(s){ if(!s||RE_FULL.test(s)||RE_DAY.test(s)||RE_N.test(s)) return s;
  let t=s.replace(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/,"$1-$2-$3").replace(/(\d{1,2})\s*시\s*(\d{1,2})\s*분(?:\s*(\d{1,2})\s*초)?/,(m,h,i,c)=>h+":"+pad(i)+(c?":"+pad(c):"")).replace(/^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?=\s|$)/,"$1-$2-$3").replace(/^(\d{2})([-./])(\d{1,2})\2(\d{1,2})(?=\s+\d{1,2}:)/,"20$1-$3-$4").replace(/\([일월화수목금토]\)/,"").trim();
  const m=/(오전|오후|AM|PM)/i.exec(t); if(m){ const pm=/오후|PM/i.test(m[1]); t=t.replace(m[0]," ").replace(/(\d{1,2}):(\d{2})/,(x,h,i)=>pad(h%12+(pm?12:0))+":"+i).replace(/\s+/g," ").trim(); }
  return RE_FULL.test(t)||RE_DAY.test(t)||RE_TIME.test(t)?t:s; }
// 날짜 서식 없이 숫자로 들어 있는 일시: 202612011505 / 46357.628
function rawDate(s){ const m=/^(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?$/.exec(s); if(m) return +m[2]>=1&&m[2]<=12&&+m[3]>=1&&m[3]<=31&&m[4]<=24&&m[5]<60?m[1]+"-"+m[2]+"-"+m[3]+" "+m[4]+":"+m[5]+(m[6]?":"+m[6]:""):null;
  return RE_N.test(s)&&+s>=36526&&+s<73051?serialText(+s,{d:1,t:1,s:0}):null; }
const RE_NOTVAL=/기준|상태|상한|하한|플래그|limit|status|flag/i;
const RE_UNIT=/^[(\[]?\s*(mg\/L|㎎\/L|NTU|ppm|m?V|mA|℃|°C|%|[μµu]?S\/cm|㎥\/?[a-z]*|m3\/?[a-z]*)\s*[)\]]?$/i; // 머리글 아래 단위 줄
const RE_TH=/일시|시각|시간|날짜|일자|date|time/i;

function table(sheet,fname){
  let R=sheet.rows.filter(r=>r.some(c=>c!=="")).map(r=>r.map(c=>/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(c)?c.replace(/,/g,""):dateText(c)));
  if(R.length<2) return null;
  const W=Math.min(R.reduce((m,r)=>Math.max(m,r.length),0),500), cnt=(j,f)=>R.reduce((n,r)=>n+(r[j]&&f(r[j])?1:0),0), isD=c=>RE_FULL.test(c)||RE_DAY.test(c);
  // 일시 열: 일시가 가장 많은 열 (같으면 왼쪽)
  let dc=-1, best=1; for(let j=0;j<W;j++){ const n=cnt(j,isD); if(n>best){ best=n; dc=j; } }
  if(dc<0) for(let j=0;j<Math.min(W,3)&&dc<0;j++){ // 숫자로만 들어 있는 일시
    const i0=R.findIndex(r=>r[j]&&rawDate(r[j])); if(i0<0||!(i0===0||RE_TH.test(R.slice(0,i0).map(r=>r[j]).join(" ")))) continue;
    if(R.slice(i0).filter(r=>r[j]&&rawDate(r[j])).length>=Math.max(2,(R.length-i0)*0.9)){ R=R.map((r,i)=>i<i0?r:r.map((c,q)=>q===j?rawDate(c)||c:c)); dc=j; } }
  if(dc<0){ const i=R.findIndex(r=>r.filter(c=>c!=="").length>1); return i<0?null:{kind:"tab",dated:false,rows:R.slice(i)}; }
  // 날짜 열과 시각 열이 나뉜 표는 하나로 합침. 날짜를 하루에 한 번만 적은 표는 아래로 채움
  for(const tc of [dc+1,dc-1]){ if(tc<0||tc>=W||cnt(dc,c=>RE_FULL.test(c))) continue; const nt=cnt(tc,c=>RE_TIME.test(c)); if(nt<2||nt<best*0.8) continue;
    let day=""; const lo=Math.min(dc,tc); R=R.map(r=>{ const a=r.slice(); while(a.length<=lo+1) a.push(""); if(isD(a[dc])) day=a[dc]; const t=a[tc], v=RE_TIME.test(t)&&day?day+" "+t:isD(a[dc])?a[dc]:a[dc]||t; a.splice(lo,2,v); return a; }); dc=lo; break; }
  const i0=R.findIndex(r=>isD(r[dc]||"")&&r.filter(c=>c!=="").length>1); if(i0<0) return null;
  const up=[]; for(let i=i0-1;i>=0&&up.length<3;i--) if(R[i].filter(c=>c!=="").length>1) up.push(R[i]); // 머리글 후보 (가까운 줄부터)
  const body=R.slice(i0).filter(r=>isD(r[dc]||"")), extra=R.length-i0-body.length; if(!body.length) return null; // 평균·합계 줄은 일시가 없어 빠짐
  const w=body.reduce((m,r)=>Math.max(m,r.length),0), ts=body.map(r=>+new Date(r[dc].replace(/[./]/g,"-").replace(/^(\d+)-(\d+)-(\d+)/,(m,y,a,b)=>y+"/"+a+"/"+b).replace("T"," "))).filter(Number.isFinite).sort((a,b)=>a-b);
  const gaps=ts.slice(1).map((t,i)=>t-ts[i]).filter(g=>g>0).sort((a,b)=>a-b), slow=gaps.length>0&&gaps[gaps.length>>1]>=60000;
  const where=itemOf(sheet.name)||fname.replace(/\.[^.]+$/,"").split(/[\s_()\[\],]+/).map(itemOf).find(Boolean)||null;
  // 1) 일시, 항목, 값(, 항목, 값 …)
  const f=body[0], hd=(up[0]||[])[dc+1]||"";
  if(f[dc+1]&&!RE_N.test(f[dc+1])&&RE_N.test(f[dc+2]||"")&&(!up.length||itemOf(f[dc+1])||/항목|item/i.test(hd)))
    return {kind:"rec",dated:true,extra,rows:body.map(r=>{ const a=[r[dc]]; for(let i=dc+1;i+1<r.length;i+=2) if(r[i]) a.push(itemOf(r[i])||r[i],r[i+1]); return a; })};
  // 2) 일시, T-N, T-P … (항목마다 한 열)
  const cols=[]; for(let j=0;j<w;j++){ if(j===dc) continue; let num=0, fill=0; for(const r of body){ const c=r[j]; if(!c) continue; fill++; if(RE_N.test(c)) num++; } if(!fill) continue;
    const hs=up.map(r=>r[j]||"").filter(Boolean), isN=num>=fill/2; cols.push({j,isN,item:isN?hs.map(itemOf).find(Boolean)||null:null,name:hs.find(h=>!RE_UNIT.test(h))||"열"+(j+1)}); }
  // 항목 이름 한 칸 아래에 기준치·측정치·상태정보가 나뉜 표 (수질TMS 측정자료조회): 측정치 열만 그 항목으로
  up.forEach((row,k)=>{ if(!k) return; for(let j=0;j<w;j++){ const it=itemOf(row[j]); if(!it) continue; let e=j+1; while(e<w&&!row[e]) e++;
      const G=cols.filter(c=>c.j>=j&&c.j<e), sub=c=>up[k-1][c.j]||""; if(G.length<2||!G.some(c=>sub(c)&&!RE_UNIT.test(sub(c)))) continue;
      const ok=G.filter(c=>c.isN&&!RE_NOTVAL.test(sub(c))), v=ok.find(c=>/측정|농도|값|value|data/i.test(sub(c)))||ok[0];
      for(const c of G){ c.item=c===v?it:null; c.name=it+" "+(sub(c)||c.j+1); } } });
  const nums=cols.filter(c=>c.isN); if(where&&!nums.some(c=>c.item)&&(nums.length===1||nums.length&&/값|측정|농도|value|data/i.test(nums[0].name))) nums[0].item=where;
  if(nums.some(c=>c.item&&!["수온","전기전도도"].includes(c.item)&&(slow||!["pH","DO"].includes(c.item)))){ // 초 단위로 적는 휴대용 pH·DO 측정기 자료는 표 그대로
    const used=new Map(); for(const c of cols){ const n=c.item||c.name, k=(used.get(n)||0)+1; used.set(n,k); c.key=k>1?n+"("+k+")":n; }
    // 방류구가 여럿 섞인 표는 방류구별로 나눔
    const oc=cols.find(c=>/^(방류구|배출구)/.test(c.name)), outs=oc?[...new Set(body.map(r=>r[oc.j]||""))]:[], use=cols.filter(c=>c!==oc);
    const mk=B=>B.map(r=>{ const a=[r[dc]]; for(const c of use) a.push(c.key,r[c.j]||""); return a; });
    if(outs.length>1&&outs.length<=20) return outs.map((o,i)=>({kind:"rec",dated:true,extra:i?0:extra,part:/^\d+$/.test(o)?o+"방류구":o||"방류구 없음",rows:mk(body.filter(r=>(r[oc.j]||"")===o))}));
    return {kind:"rec",dated:true,extra,rows:mk(body)}; }
  // 3) 그 밖의 표
  const head=up[0]?up[0].map((c,j)=>c||(up[1]&&up[1][j])||""):null;
  return {kind:"tab",dated:true,extra,rows:head?[head,...body]:body}; }

// → {list:[{name(시트),kind,rows}], skipped:[시트 이름]}
function tables(sheets,fname){
  const vis=sheets.filter(s=>!s.hidden), T=(vis.length?vis:sheets).flatMap(s=>[table(s,fname)].flat().filter(Boolean).map(t=>({...t,name:t.part?(sheets.length>1?s.name+" ":"")+t.part:s.name})));
  const list=T.some(t=>t.dated)?T.filter(t=>t.dated):T;
  // 항목마다 시트가 나뉜 파일(TN 시트, TP 시트 …)은 한 자료로 합침. 같은 항목이 겹치면 시트별로 둠
  const rec=list.filter(t=>t.kind==="rec"), seen=new Set(); let clash=rec.length<2;
  for(const t of rec){ const k=new Set(); for(const r of t.rows) for(let i=1;i<r.length;i+=2) k.add(r[i]); for(const x of k){ if(seen.has(x)) clash=true; seen.add(x); } }
  const res=clash?list:[{name:rec.map(t=>t.name).join(", "),kind:"rec",extra:rec.reduce((n,t)=>n+t.extra,0),rows:rec.flatMap(t=>t.rows)},...list.filter(t=>t.kind!=="rec")];
  return {list:res,skipped:T.filter(t=>!list.includes(t)).map(t=>t.name)}; }

window.JDExcel={read,tables,ReadError};
})();
