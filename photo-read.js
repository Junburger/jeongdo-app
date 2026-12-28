/* 기기 화면 사진 → 숫자 판독 → 사람이 확인·수정 → Raw data 칸에 넣기. 판독은 photo-worker.js(기기 안)에서 실행 */
(function(){
"use strict";
const MB="약 30MB", READY="photoReadReady";
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const css=`
.phr{padding:0;align-items:stretch}.phr .pw{background:#f2f4f7;width:100%;max-width:1100px;margin:0 auto;display:flex;flex-direction:column;min-height:0}
.phr .ph0{display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 14px 10px;background:#fff;border-bottom:1px solid var(--line)}.phr .ph0 b{flex:1;font-size:16px}
.phr .ph0 button{border:0;background:none;font-size:26px;line-height:1;padding:4px 8px;cursor:pointer}
.phr .pb{flex:1;overflow-y:auto;padding:12px 14px}.phr .pf{padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid var(--line)}.phr .pf .btn{width:100%;font-size:16px}
.phr .btn:disabled{opacity:.45;cursor:default}.phr .view{overflow:auto;max-height:52vh;background:#10161d;border-radius:12px;margin-top:10px}
.phr .stage{position:relative;margin:0 auto}.phr .stage canvas{display:block;width:100%}.phr .stage.draw{touch-action:none;cursor:crosshair}.phr .stage.draw .nb{pointer-events:none}
.phr .nb{position:absolute;padding:0;border:2px solid #ffd21f;background:rgba(255,210,31,.12);border-radius:4px;cursor:pointer;transform-origin:center}.phr .nb.used{border-color:#35c46a;background:rgba(53,196,106,.22)}
.phr .rub{position:absolute;border:2px dashed #fff;background:rgba(255,255,255,.15);pointer-events:none}
.phr .tl{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.phr .tl button{border:1.5px solid var(--line);background:#fff;border-radius:9px;padding:8px 11px;font-weight:600;font-size:13px;cursor:pointer}.phr .tl button.on{background:var(--ink);color:#fff;border-color:var(--ink)}
.phr .chips{display:flex;gap:6px;flex-wrap:wrap}.phr .chips button{border:1.5px solid #d9b300;background:#fffbe6;border-radius:9px;padding:8px 12px;font-weight:700;font-size:15px;cursor:pointer}.phr .chips button.used{border-color:#35c46a;background:#e9f9ef}
.phr select{width:100%;font-size:16px;padding:11px;border:1.5px solid var(--ink);border-radius:10px;background:#fff}
.phr h4{margin:14px 0 6px;font-size:14px}.phr .row{background:#fff;border:1.5px solid var(--line);border-radius:12px;padding:10px;margin-bottom:8px}.phr .row.ok{border-color:#35c46a}
.phr .row .r1{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700}.phr .row .r1 span{flex:1}.phr .row .r1 button{border:0;background:none;font-size:20px;color:var(--sub);cursor:pointer;padding:0 6px}
.phr .row img{display:block;max-width:100%;height:56px;object-fit:contain;object-position:left;background:#10161d;border-radius:6px;margin:6px 0}
.phr .row .r2{display:flex;gap:8px;align-items:center}.phr .row input[inputmode]{flex:1;min-width:0;font-size:18px;font-weight:700;padding:9px 10px;border:1.5px solid var(--line);border-radius:9px}
.phr .row label{display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;white-space:nowrap;padding:8px 4px;cursor:pointer}.phr .row label input{width:22px;height:22px}
.phr .row .w{font-size:12.5px;color:#7a4300;background:var(--warn-soft);border-radius:8px;padding:6px 8px;margin-top:6px}
.phr .tb{max-height:300px;overflow:auto;border:1px solid var(--line);border-radius:10px;background:#fff}.phr .tb button{display:flex;width:100%;align-items:center;gap:8px;border:0;border-bottom:1px solid var(--line);background:none;padding:10px 12px;font-size:14px;cursor:pointer;text-align:left}
.phr .tb button.used{background:#e9f9ef}.phr .tb .t{flex:1;color:var(--sub);font-variant-numeric:tabular-nums}.phr .tb b{font-size:16px;font-variant-numeric:tabular-nums}.phr .tb i{font-style:normal;font-size:11.5px;color:#7a4300;background:var(--warn-soft);border-radius:6px;padding:2px 6px}
.phr .colsel{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:13px;font-weight:700}.phr .colsel select{flex:1;min-width:0;padding:8px;font-size:14px}.phr .good{font-size:12.5px;color:var(--ok);margin-top:6px}
.phr .prog{height:8px;border-radius:9px;background:#dde2e8;overflow:hidden;margin-top:8px}.phr .prog i{display:block;height:100%;width:0;background:var(--ink)}
@media (min-width:1000px){.phr .pb{display:grid;grid-template-columns:1.25fr 1fr;gap:0 16px;align-items:start}.phr .view{max-height:66vh}}`;

let S=null, worker=null, seq=0; const wait=new Map();
function getWorker(){
  if(worker) return worker;
  worker=new Worker("photo-worker.js");
  worker.onmessage=e=>{ const m=e.data;
    if(m.type==="progress"){ if(S) progress(m.p); return; }
    if(m.type==="reading"){ if(S&&S.reading){ S.readP=m.p; readStatus(); } return; }
    const w=wait.get(m.id); if(!w) return; wait.delete(m.id); if(m.type==="done"){ try{ localStorage.setItem(READY,"1"); }catch(x){} w[0](m.result); } else w[1](new Error(m.error)); };
  worker.onerror=()=>{ const all=[...wait.values()]; wait.clear(); worker.terminate(); worker=null; all.forEach(w=>w[1](new Error("worker"))); };
  return worker; }
const ask=(msg,tr)=>new Promise((ok,no)=>{ const id=++seq; wait.set(id,[ok,no]); getWorker().postMessage(Object.assign({id},msg),tr||[]); });
const q=s=>S.el.querySelector(s);
const key=f=>f.t+"."+f.k;

function open(o){
  if(!document.getElementById("phrCss")){ const st=document.createElement("style"); st.id="phrCss"; st.textContent=css; document.head.appendChild(st); }
  const el=document.createElement("div"); el.className="modal phr on"; let ready=false; try{ ready=localStorage.getItem(READY)==="1"; }catch(e){}
  el.innerHTML='<div class="pw"><div class="ph0"><b>사진으로 값 읽기 · '+esc(o.item)+'</b><button data-close aria-label="닫기">×</button></div><div class="pb"><div>'+
    (ready?'':'<div class="note" data-first style="margin-bottom:10px">처음 한 번만 판독 도구('+MB+')를 내려받습니다. 와이파이에서 미리 받아 두면 인터넷이 안 되는 현장에서도 쓸 수 있습니다.</div>')+
    '<div class="photo-actions"><button class="btn dark" data-cam>화면 촬영</button><button class="btn ghost" data-alb>사진 고르기</button></div>'+
    '<input type="file" accept="image/*" capture="environment" class="hidden" data-f1><input type="file" accept="image/*" multiple class="hidden" data-f2>'+
    '<div class="hint" data-st>숫자가 크고 반듯하게, 반사 없이 찍을수록 잘 읽습니다. 판독은 이 기기 안에서만 합니다.</div><div class="prog hidden" data-pg><i></i></div>'+
    '<div data-pv class="hidden"><div class="tl"><button data-prev>‹ 이전</button><button data-next>다음 ›</button><button data-zoom>크게 보기</button><button data-all>모든 숫자 보기</button><button data-draw>숫자 직접 지정</button></div><div class="view"><div class="stage"></div></div></div></div>'+
    '<div><h4>1. 넣을 칸</h4><select data-tg></select><h4>2. 사진이나 아래에서 숫자를 누르세요</h4><div data-tbl></div><div class="chips" data-ch></div><h4>3. 사진과 비교해 확인</h4><div data-rows></div></div></div>'+
    '<div class="pf"><button class="btn dark" data-go disabled></button></div></div>';
  document.body.appendChild(el);
  S={o,el,photos:[],cur:-1,rows:[],zoom:false,draw:false,all:false,reading:null,readP:0,target:""};
  const first=o.fields.find(f=>!f.manual&&!o.value(f)); S.target=key(first||o.fields[0]);
  q("[data-close]").onclick=()=>S.rows.length?o.confirm("넣지 않은 값 "+S.rows.length+"개가 있습니다. 닫을까요?",close):close();
  q("[data-cam]").onclick=()=>q("[data-f1]").click(); q("[data-alb]").onclick=()=>q("[data-f2]").click();
  for(const s of ["[data-f1]","[data-f2]"]) q(s).onchange=e=>{ const fs=[...e.target.files]; e.target.value=""; addPhotos(fs); };
  q("[data-prev]").onclick=()=>go(S.cur-1); q("[data-next]").onclick=()=>go(S.cur+1);
  q("[data-zoom]").onclick=()=>{ S.zoom=!S.zoom; layout(); }; q("[data-draw]").onclick=()=>{ S.draw=!S.draw; layout(); };
  q("[data-all]").onclick=()=>{ S.all=!S.all; layout(); };
  q("[data-tg]").onchange=e=>{ S.target=e.target.value; };
  q("[data-go]").onclick=apply; targets(); rows();
}
function close(){ if(S){ S.el.remove(); S=null; } }
function progress(p){ const pg=q("[data-pg]"); pg.classList.toggle("hidden",p>=1); pg.firstChild.style.width=Math.round(p*100)+"%"; if(p<1) status("판독 도구를 준비하는 중… "+Math.round(p*100)+"%"); else readStatus(); }
function status(t){ q("[data-st]").textContent=t; }

function readImage(f){ return new Promise((res,rej)=>{ const u=URL.createObjectURL(f), im=new Image();
  im.onload=()=>{ const s=Math.min(1,2400/Math.max(im.naturalWidth,im.naturalHeight)), c=document.createElement("canvas"); c.width=Math.round(im.naturalWidth*s); c.height=Math.round(im.naturalHeight*s);
    const g=c.getContext("2d",{willReadFrequently:true}); g.imageSmoothingQuality="high"; g.drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(u); res(c); };
  im.onerror=()=>{ URL.revokeObjectURL(u); rej(new Error("image")); }; im.src=u; }); }
function send(p){ const d=p.c.getContext("2d").getImageData(0,0,p.c.width,p.c.height); return ask({type:"image",item:S.o.item,w:d.width,h:d.height,data:d.data},[d.data.buffer]); }
function turned(c,t){ const n=document.createElement("canvas"); n.width=c.height; n.height=c.width; const g=n.getContext("2d",{willReadFrequently:true}); g.translate(n.width/2,n.height/2); g.rotate(t*Math.PI/2); g.drawImage(c,-c.width/2,-c.height/2); return n; }
function readStatus(){ if(!S||!S.reading) return; const n=S.photos.length, i=S.photos.indexOf(S.reading)+1; status((n>1?"사진 "+i+"/"+n+" ":"")+"읽는 중… "+(S.readP?Math.round(S.readP*100)+"%":"")); }
async function addPhotos(files){
  const me=S; let start=-1;
  for(const f of files){ let c; try{ c=await readImage(f); }catch(e){ if(S===me) me.o.toast("열 수 없는 사진입니다: "+f.name); continue; } if(S!==me) return; me.photos.push({c,nums:null,name:f.name,at:f.lastModified||Date.now()}); if(start<0) start=me.photos.length-1; }
  if(start>=0) go(start);
}
function go(i){ if(i<0||i>=S.photos.length) return; S.cur=i; q("[data-pv]").classList.remove("hidden"); layout(); const p=S.photos[i]; if(p.nums&&!S.reading) status(summary(p)); run(); }
// 고른 사진을 차례로 모두 읽는다 (보고 있는 사진 먼저)
async function run(){
  const me=S; if(me.reading) return;
  for(;;){ const p=[me.photos[me.cur],...me.photos].find(x=>x&&!x.nums&&!x.err); if(!p) break;
    me.reading=p; me.readP=0; readStatus();
    try{ const r=await send(p); if(S!==me) return; const f=q("[data-first]"); if(f) f.remove(); if(r.turn) p.c=turned(p.c,r.turn); p.nums=r.nums.map(n=>Object.assign(n,{id:++seq})); p.table=r.table; if(p.table) cells(p); }
    catch(e){ if(S!==me) return; q("[data-pg]").classList.add("hidden"); console.log("photo read",e); p.err=true; me.reading=null; layout();
      status(/download|fetch|worker/i.test(e.message)?"판독 도구를 내려받지 못했습니다. 인터넷에 연결한 뒤 사진을 다시 골라 주세요. 값은 직접 입력할 수 있습니다.":"이 사진을 읽지 못했습니다. 다시 찍거나 값을 직접 입력해 주세요."); if(/download|fetch|worker/i.test(e.message)) return; continue; }
    me.reading=null; layout(); status(summary(me.photos[me.cur])); }
}
// 표에서 고른 열의 값들을 누를 수 있는 숫자로 만든다
function cells(p){ p.vals=p.table.rows.map(r=>{ const c=r.cells[p.table.col]; return c&&Object.assign({id:++seq,when:((r.d||"")+" "+(r.tm||"")).trim(),chk:p.table.checked&&p.table.col===p.table.col0?r.chk:0,tfill:r.tfill||r.dfill||r.tp<.8,off:r.off},c); }).filter(Boolean); }
const doubt=n=>n.p<.9||n.odd||n.chk<0||n.off;
function series(){ const m=new Map(); for(const p of S.photos) for(const n of p.vals||[]){ const k=n.when||"?"+n.id, o=m.get(k); if(o&&o.n.text===n.text&&(doubt(n)||!doubt(o.n))) continue; m.set(o&&o.n.text!==n.text?k+"#"+n.id:k,{p,n}); } return [...m.values()].sort((a,b)=>a.n.when<b.n.when?-1:a.n.when>b.n.when?1:a.n.box.cy-b.n.box.cy); }
function tableView(){
  const box=q("[data-tbl]"), L=series(), p=S.photos[S.cur], used=new Set(S.rows.map(r=>r.nid)); box.innerHTML=""; if(!L.length) return;
  if(p&&p.table&&p.table.cols.length>1){ const d=document.createElement("label"); d.className="colsel"; d.innerHTML='<span>값이 있는 열</span><select>'+p.table.cols.map((c,i)=>{ const ex=p.table.rows.map(r=>r.cells[i]).filter(Boolean).slice(0,3).map(c=>c.text).join(", "); return '<option value="'+i+'">'+(i+1)+"번째 · "+esc(ex)+' …</option>'; }).join("")+'</select>';
    const s=d.querySelector("select"); s.value=p.table.col; s.onchange=()=>{ p.table.col=+s.value; cells(p); layout(); }; box.appendChild(d); }
  if(S.o.suggest&&L.length>5){ const b=document.createElement("button"); b.className="btn ghost"; b.style.cssText="width:100%;margin-bottom:8px"; b.textContent="빈 칸 자동으로 고르기"; b.onclick=()=>auto(L); box.appendChild(b); }
  const t=document.createElement("div"); t.className="tb"; let on=null;
  for(const {p:ph,n} of L){ const b=document.createElement("button"); if(used.has(n.id)) b.className="used"; b.innerHTML='<span class="t">'+esc(n.when||"시각 없음")+'</span>'+(doubt(n)?"<i>확인 필요</i>":"")+'<b>'+esc(n.text)+'</b>'; b.onclick=()=>{ const i=S.photos.indexOf(ph); if(i!==S.cur) S.cur=i; pick(ph,n); }; t.appendChild(b); if(used.has(n.id)) on=b; }
  box.appendChild(t); if(on) t.scrollTop=Math.max(0,on.offsetTop-t.offsetTop-120);
}
// 농도 변화 순서로 칸을 제안한다. 제안일 뿐이고, 사람이 하나씩 확인해야 들어간다
function auto(L){ const ok=L.filter(x=>!x.n.off&&x.n.when.length>=16&&!isNaN(+x.n.text)), by=new Map(ok.map(x=>[+new Date(x.n.when.replace(" ","T")),x])), g=S.o.suggest([...by.keys()].sort((a,b)=>a-b).map(t=>({t,v:+by.get(t).n.text}))); let c=0;
  for(const f of S.o.fields){ const k=key(f), t=g[k]; if(t==null||S.rows.some(r=>r.f===k)||S.o.value(f)) continue; add(by.get(t).p,by.get(t).n,k); c++; }
  if(!c){ S.o.toast("자동으로 고를 수 있는 순서를 찾지 못했습니다. 값을 직접 눌러 주세요."); return; } next(null); targets(); rows(); layout(); S.o.toast(c+"칸을 골랐습니다. 시각과 값이 맞는지 하나씩 확인하세요."); }
const summary=p=>(S.photos.length>1?"사진 "+(S.cur+1)+"/"+S.photos.length+" · ":"")+(p.err?"이 사진은 읽지 못했습니다.":!p.nums?"읽는 중…":p.vals&&p.vals.length?"측정값 "+p.vals.length+"개를 찾았습니다. 시각을 보고 넣을 값을 누르세요.":p.nums.length?"숫자 "+p.nums.length+"개를 찾았습니다. 노란 네모를 누르세요.":"숫자를 찾지 못했습니다. '숫자 직접 지정'을 누르고 숫자 부분을 네모로 그려 주세요.");
function layout(){
  const p=S.photos[S.cur]; if(!p) return; const st=q(".stage"), W=p.c.width, H=p.c.height;
  q("[data-zoom]").classList.toggle("on",S.zoom); q("[data-draw]").classList.toggle("on",S.draw); for(const s of ["[data-prev]","[data-next]"]) q(s).classList.toggle("hidden",S.photos.length<2);
  st.className="stage"+(S.draw?" draw":""); st.style.width=S.zoom?"250%":"min(100%, calc("+(W/H).toFixed(4)+" * 52vh))"; st.innerHTML=""; st.appendChild(p.c);
  const used=new Set(S.rows.map(r=>r.nid)), ch=q("[data-ch]"); const tb=p.vals&&p.vals.length&&!S.all, show=(tb?p.vals.concat((p.nums||[]).filter(n=>n.hand)):p.nums)||[]; q("[data-all]").classList.toggle("on",S.all); q("[data-all]").classList.toggle("hidden",!(p.vals&&p.vals.length)); tableView(); ch.innerHTML=show.length?"":'<span class="hint" style="margin:0">'+(p.nums?"찾은 숫자가 없습니다.":"읽는 중입니다.")+'</span>';
  for(const n of show){ const b=n.box, d=document.createElement("button"); d.className="nb"+(used.has(n.id)?" used":""); d.title=n.text; d.setAttribute("aria-label",n.text);
    d.style.cssText="left:"+(b.cx-b.w/2)/W*100+"%;top:"+(b.cy-b.h/2)/H*100+"%;width:"+b.w/W*100+"%;height:"+b.h/H*100+"%;transform:rotate("+b.a+"rad)"; d.onclick=()=>{ if(!S.draw) pick(p,n); }; st.appendChild(d);
    if(tb&&!n.hand) continue; const c=document.createElement("button"); c.textContent=n.text; c.className=used.has(n.id)?"used":""; c.onclick=()=>pick(p,n); ch.appendChild(c); }
  if(S.draw) drawing(st,p);
}
function drawing(st,p){ let a=null, rub=null; const me=S;
  const at=e=>{ const r=st.getBoundingClientRect(); return [Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))]; };
  st.onpointerdown=e=>{ if(!S.draw) return; e.preventDefault(); a=at(e); try{ st.setPointerCapture(e.pointerId); }catch(x){} rub=document.createElement("div"); rub.className="rub"; st.appendChild(rub); };
  st.onpointermove=e=>{ if(!a) return; const b=at(e); rub.style.cssText="left:"+Math.min(a[0],b[0])*100+"%;top:"+Math.min(a[1],b[1])*100+"%;width:"+Math.abs(a[0]-b[0])*100+"%;height:"+Math.abs(a[1]-b[1])*100+"%"; };
  st.onpointercancel=()=>{ a=null; if(rub) rub.remove(); };
  st.onpointerup=async e=>{ if(!a) return; const b=at(e), W=p.c.width, H=p.c.height, w=Math.abs(a[0]-b[0])*W, h=Math.abs(a[1]-b[1])*H, box={cx:(a[0]+b[0])/2*W,cy:(a[1]+b[1])/2*H,w,h,a:0}; a=null; rub.remove();
    if(w<8||h<8) return; S.draw=false; layout(); status("지정한 부분을 읽는 중…"); let n=null;
    try{ n=await ask({type:"area",box,w:W,h:H,data:p.c.getContext("2d").getImageData(0,0,W,H).data}); }catch(x){ console.log("photo area",x); }
    if(S!==me) return; n=Object.assign(n||{text:"",p:0,box},{id:++seq,hand:true}); (p.nums=p.nums||[]).push(n); status(n.text?"지정한 부분을 읽었습니다. 값을 확인해 주세요.":"숫자를 읽지 못했습니다. 사진을 보고 직접 입력해 주세요."); pick(p,n); };
}
function crop(p,b){ const m=.35*b.h, k=Math.min(3,112/(b.h+2*m)), c=document.createElement("canvas"); c.width=Math.max(8,Math.round((b.w+2*m)*k)); c.height=Math.round((b.h+2*m)*k);
  const g=c.getContext("2d"); g.imageSmoothingQuality="high"; g.translate(c.width/2,c.height/2); g.scale(k,k); g.rotate(-b.a); g.drawImage(p.c,-b.cx,-b.cy); return c.toDataURL("image/jpeg",.9); }
function targets(){ const s=q("[data-tg]"), has=new Set(S.rows.map(r=>r.f)); let h="", t="";
  for(const f of S.o.fields){ if(f.t!==t){ h+=(t?"</optgroup>":"")+'<optgroup label="'+esc(f.test)+'">'; t=f.t; } const v=S.o.value(f), k=key(f); h+='<option value="'+esc(k)+'">'+esc(f.test+" · "+f.label)+(has.has(k)?" · 고름":v?" · 현재 "+esc(v):"")+'</option>'; }
  s.innerHTML=h+"</optgroup>"; s.value=S.target; }
function add(p,n,k){ const f=S.o.fields.find(x=>key(x)===k), old=S.rows.findIndex(r=>r.f===k);
  const row={ph:p,f:k,label:f.test+" · "+f.label,was:S.o.value(f),val:n.text,read:n.text,p:n.p,nid:n.id,when:n.when,odd:n.odd,chk:n.chk,tfill:n.tfill,off:n.off,img:crop(p,n.box),ok:false};
  if(old>=0) S.rows[old]=row; else S.rows.push(row); }
function next(f){ const has=new Set(S.rows.map(r=>r.f)), free=x=>!x.manual&&!S.o.value(x)&&!has.has(key(x)), nx=(f?S.o.fields.slice(S.o.fields.indexOf(f)+1).find(free):null)||S.o.fields.find(free); if(nx) S.target=key(nx); }
function pick(p,n){ const f=S.o.fields.find(x=>key(x)===S.target); add(p,n,S.target); next(f); targets(); rows(); layout(); }
const valid=v=>/^-?\d+(\.\d+)?$/.test(v);
function warns(r){ const w=[], v=parseFloat(r.val); if(!r.read) w.push("숫자를 읽지 못했습니다. 사진을 보고 직접 입력하세요."); else if(r.val===r.read&&r.p<.9) w.push("흐릿해서 잘못 읽었을 수 있습니다.");
  if(r.val===r.read&&r.odd) w.push("다른 줄과 소수 자리가 다릅니다."); if(r.val===r.read&&r.chk<0) w.push("화면의 신호·기울기로 계산한 농도와 다릅니다."); if(r.off) w.push("위아래 줄과 시각 순서가 다릅니다. 시간 평균 줄이 아닌지 보세요."); else if(r.tfill) w.push("시각이 가려지거나 흐립니다. 시각도 확인하세요.");
  if(r.read&&r.val!==r.read) w.push("사진에서는 "+r.read+"(으)로 읽었습니다.");
  if(r.val&&!valid(r.val)) w.push("숫자 형식이 아닙니다."); else { if(r.val&&!r.val.includes(".")) w.push("소수점이 빠지지 않았는지 보세요."); if(S.o.range>0&&v>S.o.range*1.1) w.push("측정범위("+S.o.range+")보다 큽니다."); }
  if(r.was&&r.was!==r.val) w.push("이 칸에 이미 "+r.was+" 값이 있습니다. 넣으면 바뀝니다."); return w; }
function rows(){ const box=q("[data-rows]"); box.innerHTML=S.rows.length?"":'<div class="hint" style="margin:0">아직 고른 값이 없습니다.</div>';
  S.rows.forEach(r=>{ const d=document.createElement("div"); d.className="row";
    d.innerHTML='<div class="r1"><span>'+esc(r.label)+(r.when?'<br><small style="font-weight:400;color:var(--sub)">'+esc(r.when)+'</small>':'')+'</span><button aria-label="빼기">×</button></div><img alt="사진에서 잘라 낸 숫자"><div class="r2"><input inputmode="decimal" aria-label="'+esc(r.label)+' 값"><label><input type="checkbox"> 사진과 같음</label></div><div class="w"></div>'+(r.chk>0?'<div class="good">화면의 신호·기울기로 계산한 농도와 맞습니다.</div>':'');
    const inp=d.querySelector("input[inputmode]"), ck=d.querySelector("[type=checkbox]"), w=d.querySelector(".w"); d.querySelector("img").src=r.img; inp.value=r.val;
    const upd=()=>{ if(!valid(r.val)) r.ok=false; ck.disabled=!valid(r.val); ck.checked=r.ok; d.classList.toggle("ok",r.ok); const t=warns(r); w.textContent=t.join(" "); w.classList.toggle("hidden",!t.length); foot(); };
    inp.oninput=()=>{ r.val=inp.value.trim().replace(",","."); r.ok=false; upd(); }; ck.onchange=()=>{ r.ok=ck.checked; upd(); };
    d.querySelector(".r1 button").onclick=()=>{ S.rows=S.rows.filter(x=>x!==r); S.target=r.f; targets(); rows(); layout(); }; box.appendChild(d); upd(); }); foot(); }
function foot(){ const n=S.rows.filter(r=>r.ok).length, b=q("[data-go]"), all=S.rows.length; b.disabled=!all||n<all; b.textContent=!all?"확인한 값 넣기":n<all?"사진과 같은지 확인하세요 ("+n+"/"+all+")":"확인한 값 "+all+"개 넣기"; }
function apply(){ if(!S.rows.length||S.rows.some(r=>!r.ok)) return; const list=S.rows.map(r=>{ const f=S.o.fields.find(x=>key(x)===r.f); return {t:f.t,k:f.k,v:r.val}; }), o=S.o;
  // 값을 넣은 사진만 함께 넘긴다 (cells: 이 사진에서 읽은 칸)
  const shots=[...new Set(S.rows.map(r=>r.ph))].map(p=>({name:p.name,at:p.at,data:p.c.toDataURL("image/jpeg",.85),cells:S.rows.filter(r=>r.ph===p).map(r=>r.f)}));
  close(); o.apply(list,shots); }
window.JDPhoto={open};
})();
