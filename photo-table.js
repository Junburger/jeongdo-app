/* 사진에서 읽은 글자 줄들을 측정 이력 표(시각 · 값)로 정리한다. photo-worker.js가 불러 쓴다.
   줄: {box:{cx,cy,w,h,a}, chars:[{c,p,x}]}  x = 줄 안에서의 위치(0~1) */
(function(G){
"use strict";
const FIX={"，":",","．":".","。":".","·":".","：":":","／":"/","−":"-","–":"-","—":"-","O":"0","o":"0","l":"1","I":"1","|":"1","U":"0","i":"1"};
const med=a=>{ const b=[...a].sort((x,y)=>x-y); return b.length?b[b.length>>1]:0; };
const pad=n=>String(n).padStart(2,"0");
const okDate=(y,m,d)=>y>=2000&&y<2100&&m>=1&&m<=12&&d>=1&&d<=31, okTime=(h,m,s)=>h<24&&m<60&&s<60;

/* 한 줄의 글자를 시각·숫자 조각으로 나눈다 */
function parts(line){
  const cs=line.chars.filter(k=>k.c.length===1), raw=cs.map(k=>k.c).join("").replace(/[，．。·：／−–—０-９]/g,c=>FIX[c]||String.fromCharCode(c.charCodeAt(0)-65248));
  let t=raw; const out=[], b=line.box;
  // 숫자가 대부분인 줄에서만 비슷하게 생긴 글자를 숫자로 고친다
  if((t.match(/\d/g)||[]).length>=2&&!/[A-HJ-NP-TV-Za-hjkmnp-z가-힣]/.test(t)) t=t.replace(/[OolI|Ui]/g,c=>FIX[c]);
  const add=(kind,i,n,v)=>{ const s=cs.slice(i,i+n); if(!s.length) return; const ch=1/Math.max(1,cs.length);
    const l=Math.max(0,s[0].x-ch*.7), r=Math.min(1,s[s.length-1].x+ch*.7), off=((l+r)/2-.5)*b.w, whole=n>=cs.length;
    out.push(Object.assign({kind,p:Math.min(...s.map(k=>k.p)),box:whole?b:{cx:b.cx+off*Math.cos(b.a),cy:b.cy+off*Math.sin(b.a),w:(r-l)*b.w,h:b.h,a:b.a}},v)); t=t.slice(0,i)+"#".repeat(n)+t.slice(i+n); };
  const find=(re,fn)=>{ let m; while(m=re.exec(t)){ const v=fn(m); if(v) add(v.kind,m.index,m[0].length,v); re.lastIndex=m.index+m[0].length; } };
  find(/(?<!\d)(\d{4})\s?[-\/.]\s?(\d{1,2})\s?[-\/.]\s?(\d{2})\s?[\/\-]?\s?(\d{1,2})\s?[:.]\s?(\d{2})(?:\s?[:.]\s?(\d{2}))?(?!\d)/g,m=>okDate(+m[1],+m[2],+m[3])&&okTime(+m[4],+m[5],+(m[6]||0))?{kind:"dt",d:m[1]+"-"+pad(+m[2])+"-"+m[3],tm:pad(+m[4])+":"+m[5]+(m[6]?":"+m[6]:"")}:null);
  find(/(?<!\d)(\d{1,2})\/(\d{1,2})\/(\d{4})\s?(\d{1,2}):(\d{2})\s?([AP])M/g,m=>okDate(+m[3],+m[1],+m[2])?{kind:"dt",d:m[3]+"-"+pad(+m[1])+"-"+pad(+m[2]),tm:pad(+m[4]%12+(m[6]==="P"?12:0))+":"+m[5]}:null);
  find(/(?<!\d)(20\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?!\d)/g,m=>okDate(+m[1],+m[2],+m[3])&&okTime(+m[4],+m[5],+m[6])?{kind:"dt",d:m[1]+"-"+m[2]+"-"+m[3],tm:m[4]+":"+m[5]+":"+m[6]}:null);
  find(/(?<!\d)(\d{4})\s?[-\/.]\s?(\d{1,2})\s?[-\/.]\s?(\d{1,2})(?!\d)/g,m=>okDate(+m[1],+m[2],+m[3])?{kind:"d",d:m[1]+"-"+pad(+m[2])+"-"+pad(+m[3])}:null);
  find(/(?<![\d.])(\d{2})\s?:\s?(\d{2})(?:\s?[:.]\s?(\d{2}))?(?!\d)/g,m=>okTime(+m[1],+m[2],+(m[3]||0))?{kind:"t",tm:pad(+m[1])+":"+m[2]+(m[3]?":"+m[3]:"")}:null);
  find(/^\s?(\d?)\s?:\s?(\d{2})\s?$/g,m=>+m[2]<60?{kind:"t",tm:"",mm:m[2],part:true}:null); // 앞자리가 가려진 시각
  if(/#/.test(t)&&/[-\/:]\s?\d/.test(t)&&!/[.,]\d/.test(t)) return {out,raw};
  t=t.replace(/,/g,".");
  find(/-?\d+(?:\s?\.\s?\d+)?/g,m=>{ const i=m.index, e=i+m[0].length, bf=t[i-1]||"", af=t[e]||"";
    if(/[A-Za-z:\/]/.test(bf)||/[:\/%]/.test(af)||(af==="."&&/\d/.test(t[e+1]||""))||(bf==="."&&/\d/.test(t[i-2]||""))) return null;
    const s=m[0].replace(/\s/g,""); return s.replace(/\D/g,"").length>7?null:{kind:"n",text:s}; });
  return {out,raw};
}
const decs=s=>s.includes(".")?s.length-s.indexOf(".")-1:0;

/* 시각 칸이 왼쪽에 있는 줄마다, 오른쪽으로 이어지는 기울기를 맞춰 같은 줄의 칸을 모은다 */
function build(lines,W,H,item){
  const P=[], texts=[];
  for(const l of lines){ if(!l.chars.length) continue; const {out,raw}=parts(l); texts.push({s:raw,box:l.box}); out.forEach(o=>P.push(o)); }
  // 한 칸인데 날짜와 시각이 따로 잡힌 것은 붙인다
  for(const d of P.filter(o=>o.kind==="d")){ const e=d.box.cx+d.box.w/2, m=P.find(o=>o.kind==="t"&&!o.part&&Math.abs(o.box.cy-d.box.cy)<d.box.h*.4&&o.box.cx-o.box.w/2-e>-d.box.h&&o.box.cx-o.box.w/2-e<d.box.h*.8); if(!m) continue;
    P.splice(P.indexOf(m),1); const l=d.box.cx-d.box.w/2, r=m.box.cx+m.box.w/2; Object.assign(d,{kind:"dt",tm:m.tm,p:Math.min(d.p,m.p),box:{cx:(l+r)/2,cy:(d.box.cy+m.box.cy)/2,w:r-l,h:d.box.h,a:d.box.a}}); }
  const single=detail(P,texts); if(single) return single;
  let T=P.filter(o=>o.kind==="dt"); const D=P.filter(o=>o.kind==="d"), M=P.filter(o=>o.kind==="t");
  let split=false;
  if(T.length<Math.max(2,M.length*.5)&&M.length>=3){ T=M; split=true; } else T=T.concat(M.filter(o=>o.part));
  if(!T.length) return null;
  // 시각 칸은 세로로 한 줄(기둥)이다: 가장 많은 칸이 놓이는 기울어진 세로선에 맞는 것만 남긴다
  const hh=med(T.map(o=>o.box.h)); const left=o=>o.box.cx-o.box.w/2;
  if(T.length>=2){ let best=null;
    for(const a of T) for(const b of T){ if(b.box.cy-a.box.cy<hh*.6) continue; const k=(left(b)-left(a))/(b.box.cy-a.box.cy); if(Math.abs(k)>.35) continue;
      const g=T.filter(o=>Math.abs(left(o)-left(a)-k*(o.box.cy-a.box.cy))<hh*1.1); if(!best||g.length>best.length) best=g; }
    if(best) T=best; }
  T.sort((a,b)=>a.box.cy-b.box.cy); if(T.length<2&&!item) return null;
  const gaps=[]; for(let i=1;i<T.length;i++) gaps.push(T[i].box.cy-T[i-1].box.cy); const gap=gaps.length?med(gaps):hh*1.5;
  const x0=med(T.map(o=>o.box.cx)), N=P.filter(o=>o.kind==="n"&&o.box.h<hh*2.2);
  // 줄 기울기 = s0 + s1·(위아래 위치). 숫자 칸이 줄에 가장 잘 맞는 값을 찾는다 (원근 때문에 위·아래 기울기가 다름)
  const ym=(T[0].box.cy+T[T.length-1].box.cy)/2, yr=Math.max(1,(T[T.length-1].box.cy-T[0].box.cy)/2), cand=N.filter(o=>o.box.cx>x0&&o.box.cy>T[0].box.cy-gap*3&&o.box.cy<T[T.length-1].box.cy+gap*3);
  const ang=med(lines.filter(l=>l.box.w>l.box.h*5&&l.box.a).map(l=>Math.tan(l.box.a))), at=(o,s0,s1)=>{ const dx=o.box.cx-x0; let y=o.box.cy; for(let i=0;i<2;i++) y=o.box.cy-(s0+s1*(y-ym)/yr)*dx; return y; };
  let best={v:-1/0,s0:0,s1:0};
  const near=y=>{ let lo=0,hi=T.length-1; while(lo<hi){ const m=(lo+hi)>>1; if(T[m].box.cy<y) lo=m+1; else hi=m; } return lo>0&&Math.abs(T[lo-1].box.cy-y)<Math.abs(T[lo].box.cy-y)?lo-1:lo; };
  const score=(s0,s1)=>{ let v=-Math.abs(s0-ang)*cand.length*2-Math.abs(s1)*cand.length*1.5; for(const o of cand){ const y=at(o,s0,s1), d=(y-(T[near(y)].box.cy+(T[near(y)].slope||0)))/gap; v+=Math.exp(-d*d*12); } return v; };
  const scan=(c0,r0,n0,c1,r1,n1)=>{ for(let i=-n0;i<=n0;i++) for(let j=-n1;j<=n1;j++){ const s0=c0+r0*i/n0, s1=c1+r1*j/n1, v=score(s0,s1); if(v>best.v) best={v,s0,s1}; } };
  scan(ang,.07,28,0,.05,10); scan(best.s0,.004,6,best.s1,.005,4);
  const rows=T.map(o=>({t:o,cells:[]}));
  for(const o of N){ if(o.box.cx<=x0) continue; const y=at(o,best.s0,best.s1), i=near(y); if(Math.abs(y-T[i].box.cy)<gap*.42) rows[i].cells.push(Object.assign({u:o.box.cx+o.box.w/2-left(T[i])},o)); }
  if(split) for(const o of D){ const y=at(o,best.s0,best.s1), i=near(y); if(o.box.cx<T[i].box.cx&&Math.abs(y-T[i].box.cy)<gap*.42) rows[i].day=o; }
  return finish(rows,texts,hh,item,split,{slope:y=>best.s0+best.s1*(y-ym)/yr,at:o=>at(o,best.s0,best.s1),top:T[0].box.cy,gap,x0,left:left(T[0])});
}
/* 값 하나만 보여 주는 상세 화면 (Measurement date / Value) */
function detail(P,texts){
  const lab=texts.find(t=>/Re[so]\w{1,3}\W*Value|^\W*Value\s*:/i.test(t.s)), dt=P.filter(o=>o.kind==="dt"), md=texts.find(t=>/easurement\s*date/i.test(t.s)); if(!lab||!md) return null;
  const y=lab.box.cy, h=lab.box.h, s=Math.tan(md.box.a||lab.box.a||0);
  const n=P.filter(o=>o.kind==="n"&&o.box.cx>lab.box.cx-1&&Math.abs(o.box.cy-y-s*(o.box.cx-lab.box.cx))<h*.6).sort((a,b)=>a.box.cx-b.box.cx)[0], d=dt[0];
  if(!n&&!d) return null;
  return {cols:[{name:"Value",n:n?1:0}],col:0,rows:[{d:d?d.d:"",tm:d?d.tm:"",tp:d?d.p:0,tbox:d?d.box:lab.box,cells:[n?{text:n.text,p:n.p,box:n.box}:null]}]};
}
function finish(rows,texts,hh,item,split,geo){
  // 칸을 열로 묶기: 위 줄부터 내려가며 같은 거리(오른쪽 끝)에 있는 칸을 잇는다
  const cols=[]; rows.forEach((r,i)=>{ r.cells.sort((a,b)=>a.u-b.u); for(const c of r.cells){ let b=null,bd=1/0; for(const k of cols){ const d=Math.min(Math.abs(k.u-c.u),Math.abs(k.m-(c.box.cx-left0(r))));
        if(d<bd){ bd=d; b=k; } } if(!b||bd>hh*1.1){ b={u:c.u,m:0,cells:[]}; cols.push(b); } else if(b.cells[i]){ if(b.cells[i].text.length>=c.text.length) continue; }
      b.cells[i]=c; b.u=c.u; b.m=c.box.cx-left0(r); } });
  function left0(r){ return r.t.box.cx-r.t.box.w/2; }
  let C=cols.map(k=>({cells:rows.map((r,i)=>k.cells[i]||null),n:k.cells.filter(Boolean).length})).map(k=>Object.assign(k,{u:med(k.cells.filter(Boolean).map(c=>c.u)),l:med(k.cells.filter(Boolean).map(c=>c.box.cx-c.box.w/2)),r:med(k.cells.filter(Boolean).map(c=>c.box.cx+c.box.w/2)),dec:med(k.cells.filter(Boolean).map(c=>decs(c.text))),dot:k.cells.filter(c=>c&&c.text.includes(".")).length/Math.max(1,k.cells.filter(Boolean).length)}));
  C=C.filter(k=>k.n>=Math.max(1,rows.length*.25)).sort((a,b)=>a.u-b.u);
  // 상태신호(0·00)처럼 소수점 없는 열은 값이 아니다
  const real=C.filter(k=>k.dot>=.5); if(real.length) C=real; if(!C.length) return null;
  // 제목 줄에서 농도 열 찾기
  const heads=texts.filter(t=>{ const y=geo.at({box:t.box}); return y<geo.top-geo.gap*.35&&y>geo.top-geo.gap*4.5; });
  const kind=String(item||"").toUpperCase().replace(/[-\s]/g,"");
  C.forEach(k=>{ const h=heads.filter(t=>t.box.cx+t.box.w/2>k.l-hh*1.2&&t.box.cx-t.box.w/2<k.r+hh*1.2&&t.box.w<(k.r-k.l)*4).sort((a,b)=>b.box.cy-a.box.cy); k.head=h.map(x=>x.s.trim()).filter(Boolean)[0]||"";
    const s=h.map(x=>x.s).join(" ").toUpperCase().replace(/O/g,"0"); k.sc=/C0NC|M01|MG\/L|농도|측정값|G\/L/.test(s)?3:0; if(kind==="TN"&&/T0N|TN/.test(s)) k.sc=4; if(kind==="TP"&&/T0P|TP/.test(s)) k.sc=4; if(kind==="TOC"&&/T0C/.test(s)) k.sc=4;
    const nm=/T0N/.test(s)?"T-N":/T0P/.test(s)?"T-P":/T0C|^C00/.test(s)?"TOC":/PHY/.test(s)?"pH":/SUS/.test(s)?"SS":""; if(nm) k.head=nm; });
  let ci=0, top=Math.max(...C.map(k=>k.sc));
  if(top>0) ci=C.findIndex(k=>k.sc===top); else if(split&&C.length>=3) ci=C.length-1; // Date|Time|Abs.|Slope|Intercept|Conc. 화면
  const rel=relation(C,ci);
  const out=rows.map((r,i)=>({d:r.t.d||(r.day?r.day.d:""),tm:r.t.tm,mm:r.t.mm,tp:Math.min(r.t.p,r.day?r.day.p:1),tbox:r.t.box,cells:C.map(k=>k.cells[i]?{text:k.cells[i].text,p:k.cells[i].p,box:k.cells[i].box}:null),chk:rel?rel[i]:0}));
  // 소수 자리: 상태신호 0이 붙어 읽힌 경우(23.57100) 잘라 낸다
  C.forEach((k,j)=>{ const ds=out.map(r=>r.cells[j]).filter(Boolean).map(c=>decs(c.text)), cnt={}; ds.forEach(d=>cnt[d]=(cnt[d]||0)+1); const mode=+Object.keys(cnt).sort((a,b)=>cnt[b]-cnt[a])[0], sure=cnt[mode]>=ds.length*.7&&ds.length>=4; k.mode=sure?mode:null;
    if(sure) out.forEach(r=>{ const c=r.cells[j]; if(!c) return; const d=decs(c.text); if(d>mode){ if(!/^0+$/.test(c.text.slice(mode-d))) c.odd=true; c.text=c.text.slice(0,mode-d).replace(/\.$/,""); } else if(d!==mode) c.odd=true; }); });
  // 다른 줄에는 소수점이 있는데 없는 값, 비었거나 흐린 값은 칸 자리를 다시 잘라 읽도록 알려 준다
  const V=out.map(r=>r.cells[ci]), dotty=V.filter(c=>c&&c.text.includes(".")).length>=out.length*.3; V.forEach(c=>{ if(c&&dotty&&!c.text.includes(".")) c.odd=true; });
  const good=V.map((c,i)=>c&&!c.odd&&c.p>=.6?i:-1).filter(i=>i>=0), wide=Math.max(0,...good.map(i=>V[i].box.w)), todo=[];
  if(good.length) out.forEach((r,i)=>{ const c=V[i]; if(c&&!c.odd&&c.p>=.6) return; const j=good.reduce((a,b)=>Math.abs(b-i)<Math.abs(a-i)?b:a), g=V[j].box, dx=g.cx+g.w/2-out[j].tbox.cx, s=geo.slope(r.tbox.cy), s2=geo.slope(out[j].tbox.cy);
    const right=r.tbox.cx+dx+hh*.15, w=wide+hh*.3; todo.push({i,box:{cx:right-w/2,cy:r.tbox.cy+s*(right-w/2-r.tbox.cx)+(g.cy-out[j].tbox.cy-s2*(g.cx-out[j].tbox.cx)),w,h:g.h,a:Math.atan(s)}}); });
  days(out); times(out); order(out);
  return {cols:C.map((k,j)=>({name:k.head,n:k.n,dec:k.mode})),col:ci,col0:ci,rows:out,checked:!!rel,todo};
}
/* 날짜 칸이 흐려 빠진 줄은 위아래 줄과 같을 때만 채운다 */
function days(rows){ for(let i=0;i<rows.length;i++) if(!rows[i].d){ let a=i-1,b=i+1; while(a>=0&&!rows[a].d) a--; while(b<rows.length&&!rows[b].d) b++; const A=rows[a], B=rows[b]; if(A&&B&&A.d===B.d){ rows[i].d=A.d; rows[i].dfill=true; } } }
/* 앞자리가 가려진 시각(:30)은 위아래 시각 사이에 들어갈 수 있는 시가 하나뿐일 때만 채운다 */
function times(rows){ const S=t=>+t.slice(0,2)*60+ +t.slice(3,5); const known=rows.filter(r=>r.tm); if(known.length<2) return; const up=S(known[known.length-1].tm)>=S(known[0].tm);
  const step=med(rows.slice(1).map((r,i)=>r.tm&&rows[i].tm?Math.abs(S(r.tm)-S(rows[i].tm)):0).filter(Boolean))||15;
  rows.forEach((r,i)=>{ if(r.tm||!r.mm) return; const a=rows[i-1], b=rows[i+1], ok=[]; for(let h=0;h<24;h++){ const v=h*60+ +r.mm, da=a&&a.tm?(v-S(a.tm))*(up?1:-1):null, db=b&&b.tm?(S(b.tm)-v)*(up?1:-1):null; if((da===null||(da>0&&da<=step*4))&&(db===null||(db>0&&db<=step*4))&&(da!==null||db!==null)) ok.push(h); }
    if(ok.length===1) r.tm=pad(ok[0])+":"+r.mm; r.tfill=true; }); }
/* 위아래 줄과 시각 순서가 맞지 않는 줄 (5분 자료 사이의 시간 평균 줄이거나 시각을 잘못 읽은 것) */
function order(rows){ const k=rows.map(r=>r.tm?(r.d||"")+" "+r.tm:""); let u=0; for(let i=1;i<k.length;i++) if(k[i]&&k[i-1]) u+=k[i]>k[i-1]?1:-1;
  const ok=(a,b)=>!a||!b||(u>0?a<b:a>b); for(let i=0;i<k.length;i++) if(k[i]&&!(ok(k[i-1],k[i])&&ok(k[i],k[i+1]))&&ok(k[i-1],k[i+1])&&(k[i-1]||k[i+1])&&k.length>3&&(i===0||i===k.length-1?!ok(k[i-1],k[i])||!ok(k[i],k[i+1]):true)) rows[i].off=true; }
/* 다시 읽은 칸을 표에 반영: 형식이 맞고 더 또렷할 때만 바꾼다 */
function patch(tb,i,line){
  const k=tb.cols[tb.col], r=tb.rows[i], old=r.cells[tb.col], ns=parts(line).out.filter(o=>o.kind==="n"), n=ns.find(o=>o.text.includes("."))||ns[0]; if(!n) return;
  let x=n.text, odd=false; if(k.dec!=null){ const d=decs(x); if(d>k.dec){ if(!/^0+$/.test(x.slice(k.dec-d))) odd=true; x=x.slice(0,k.dec-d).replace(/\.$/,""); } else if(d<k.dec) odd=true; } else if(!x.includes(".")) odd=true;
  if(old&&((odd&&!old.odd)||(odd===!!old.odd&&n.p<=old.p))) return;
  r.cells[tb.col]={text:x,p:n.p,box:n.box,odd:odd||undefined,again:true}; }
/* 같은 화면의 기울기·절편으로 다시 계산해 농도와 맞는지 본다 (농도 = 신호 × 기울기 + 절편). 1 맞음, -1 다름, 0 모름 */
function relation(C,ci){
  const cst=C.map(k=>{ const m={}; k.cells.forEach(c=>{ if(c) m[c.text]=(m[c.text]||0)+1; }); const t=Object.keys(m).sort((a,b)=>m[b]-m[a])[0]; return m[t]>=Math.max(3,k.n*.5)?t:null; });
  const unit=s=>Math.pow(10,-decs(s)); let best=null; const low=Math.min(...C[ci].cells.filter(Boolean).map(c=>+c.text)); // 화면에 보이는 마지막 자리 하나만큼은 어긋날 수 있다고 본다
  const fit=(sg,a,b,v)=>{ const A=+a,B=+b,S=+sg,V=+v, tol=Math.abs(A)*unit(sg)+Math.abs(S)*unit(a)*.5+unit(b)+unit(v), y=S*A+B; return Math.abs(y-V)<=tol?(tol<Math.max(.25*Math.abs(V),unit(v)*10)?1:0):V<=low&&y<=V?0:-1; };
  for(let x=0;x<C.length;x++){ if(x===ci||cst[x]) continue;
    for(let a=0;a<C.length;a++) for(let b=0;b<C.length;b++){ if(a===b||a===ci||b===ci||!cst[a]||!cst[b]||!+cst[a]) continue;
      let ok=0,n=0; const res=C[ci].cells.map((v,i)=>{ const s=C[x].cells[i], a1=C[a].cells[i], b1=C[b].cells[i]; if(!v||!s) return 0; n++;
        const r=Math.max(fit(s.text,cst[a],cst[b],v.text),fit(s.text,(a1||{text:cst[a]}).text,(b1||{text:cst[b]}).text,v.text)); if(r>=0) ok++; return r; });
      if(n>=4&&ok>=n*.6&&new Set(C[ci].cells.filter((c,i)=>res[i]>0).map(c=>c.text)).size>=Math.max(2,Math.min(5,n*.3))&&(!best||ok>best.ok)) best={ok,res}; } }
  return best&&best.res;
}
G.JDTable={build,parts,patch};
})(typeof self!=="undefined"?self:globalThis);
