// 신호기록계 PDF 만들기: 마킹한 시각마다 A4 가로 한 쪽 (머리글, 연산구간 표, 그래프, 표시선과 값)
//  - 배치는 연구원이 성적서에 쓰던 유니버설 뷰어 출력물의 좌표를 재서 맞춤. 단위는 pt, 왼쪽 위가 원점
//  - 글꼴은 pdf/NanumGothicCoding-sub.ttf (OFL)에서 쓴 글자만 골라 넣음
(function(){
const PW=841.92, PH=595.32, L0=70.44, B0=540.6, YB=535.74;
const enc=new TextEncoder(), p2=n=>String(n).padStart(2,"0"), r=n=>String(+n.toFixed(2));
const dt=t=>{ const d=new Date(t); return d.getFullYear()+"/"+p2(d.getMonth()+1)+"/"+p2(d.getDate())+" "+p2(d.getHours())+":"+p2(d.getMinutes())+":"+p2(d.getSeconds())+"."+String(d.getMilliseconds()).padStart(3,"0"); };

/* ---------- 글꼴 ---------- */
let font=null;
// 내장 글꼴에는 PDF에 필요 없는 OS/2 표가 빠져 있는데 브라우저는 이 표가 있어야 글꼴로 받아 주므로 앞에 붙여 줌
function webFont(b,v){ const n=v.getUint16(4), S=12+n*16, up=16+96, u=new Uint8Array(b.length+up), w=new DataView(u.buffer); u.set(b.subarray(0,12)); w.setUint16(4,n+1); u.set(b.subarray(12,S),28); u.set(b.subarray(S),S+up);
  for(let i=0;i<n;i++) w.setUint32(28+i*16+8,v.getUint32(12+i*16+8)+up);
  const o=S+16; u.set([79,83,47,50],12); w.setUint32(20,o); w.setUint32(24,96); w.setUint16(o,4); w.setInt16(o+2,500); w.setUint16(o+4,400); w.setUint16(o+6,5); u.set([65,66,67,32],o+58); w.setUint16(o+62,64); w.setUint16(o+64,32); w.setUint16(o+66,0xFFFF);
  w.setInt16(o+68,800); w.setInt16(o+70,-200); w.setUint16(o+74,800); w.setUint16(o+76,200); return u.buffer; }
async function loadFont(){ if(font) return font;
  let b; try{ const q=await fetch("pdf/NanumGothicCoding-sub.ttf"); if(!q.ok) throw 0; b=new Uint8Array(await q.arrayBuffer()); }catch(e){ throw new Error("PDF 글꼴을 내려받지 못했습니다. 인터넷에 연결된 상태에서 한 번 만들어 주세요."); }
  const v=new DataView(b.buffer), T={}; for(let i=0,n=v.getUint16(4);i<n;i++){ const o=12+i*16; T[String.fromCharCode(...b.subarray(o,o+4))]=[v.getUint32(o+8),v.getUint32(o+12)]; }
  const c=T.cmap[0]+v.getUint32(T.cmap[0]+8), sg=v.getUint16(c+6), map=new Map(); // cmap 형식 4
  for(let i=0;i<sg;i+=2){ const e=v.getUint16(c+14+i), s=v.getUint16(c+16+sg+i), d=v.getUint16(c+16+2*sg+i), ro=c+16+3*sg+i, ra=v.getUint16(ro);
    for(let u=s;u<=e&&u<0xFFFF;u++){ let g=ra?v.getUint16(ro+ra+(u-s)*2):u; if(g||!ra) g=(g+d)&0xFFFF; if(g) map.set(u,g); } }
  if(typeof FontFace!=="undefined"&&document.fonts) try{ document.fonts.add(await new FontFace("JDREC",webFont(b,v)).load()); }catch(e){} // 화면에 띄우는 쪽도 같은 글꼴
  return font={b,v,T,map,n:v.getUint16(T.maxp[0]+4),nh:v.getUint16(T.hhea[0]+34)}; }
const wide=ch=>{ const g=font.map.get(ch.codePointAt(0)); if(!g) return false; return font.v.getUint16(font.T.hmtx[0]+4*Math.min(g,font.nh-1))>600; };
const width=(s,z,tc)=>{ let w=0; for(const ch of s) w+=(wide(ch)?1:0.5)*z+(tc||0); return w; };
// 쓰지 않은 글자의 모양을 비운 글꼴
function subset(used){ const {b,v,T,n}=font, g0=T.glyf[0], l0=T.loca[0], keep=new Set([0,...used]), loca=new Uint8Array(4*(n+1)), lv=new DataView(loca.buffer), parts=[]; let at=0;
  for(let g=0;g<n;g++){ lv.setUint32(4*g,at); if(keep.has(g)){ const a=v.getUint32(l0+4*g), e=v.getUint32(l0+4*g+4); const u=new Uint8Array((e-a+3)&~3); u.set(b.subarray(g0+a,g0+e)); parts.push(u); at+=u.length; } } lv.setUint32(4*n,at);
  const names=["cmap","glyf","head","hhea","hmtx","loca","maxp"], data=names.map(k=>k==="glyf"?cat(parts):k==="loca"?loca:b.slice(T[k][0],T[k][0]+T[k][1]));
  const out=[], h=new Uint8Array(12+16*names.length), hv=new DataView(h.buffer); hv.setUint32(0,0x10000); hv.setUint16(4,names.length); hv.setUint16(6,64); hv.setUint16(8,2); hv.setUint16(10,16*names.length-64);
  let o=h.length; names.forEach((k,i)=>{ const d=data[i], pad=new Uint8Array((d.length+3)&~3); pad.set(d); let sum=0; const dv=new DataView(pad.buffer); for(let j=0;j<pad.length;j+=4) sum=(sum+dv.getUint32(j))>>>0;
    h.set(enc.encode(k),12+16*i); hv.setUint32(16+16*i,sum); hv.setUint32(20+16*i,o); hv.setUint32(24+16*i,d.length); out.push(pad); o+=pad.length; });
  return cat([h,...out]); }
function cat(a){ let n=0; for(const x of a) n+=x.length; const u=new Uint8Array(n); n=0; for(const x of a){ u.set(x,n); n+=x.length; } return u; }
async function deflate(u){ if(typeof CompressionStream==="undefined") return null; return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer()); }

/* ---------- 눈금 ---------- */
const S=1000, M=60*S, H=60*M, D=24*H;
const DIV=[[1,2,5,10,20,30].map(n=>[n*S,n+"sec"]),[1,2,5,10,15,20,30].map(n=>[n*M,n+"min"]),[1,2,4,6,8,12].map(n=>[n*H,n+(n>1?"hours":"hour")]),[1,2,5,10,20,50].map(n=>[n*D,n+(n>1?"days":"day")])].flat();
function yStep(range){ const m=Math.pow(10,Math.floor(Math.log10(range))-1); for(const k of [1,2,5,10,20,50,100]) if(range/(k*m)<=7.0001) return k*m; return range; }

/* ---------- 한 쪽 그리기 ---------- */
class Page{ constructor(used){ this.o=[]; this.used=used; }
  col(c,k){ const n=parseInt(c.slice(1),16); return [n>>16&255,n>>8&255,n&255].map(x=>+(x/255).toFixed(4)).join(" ")+" "+k; }
  hexs(s){ let h=""; for(const ch of s){ const g=font.map.get(ch.codePointAt(0))||font.map.get(0x25A1)||0; this.used.set(g,ch); h+=g.toString(16).padStart(4,"0"); } return "<"+h+">"; }
  text(s,x,y,o={}){ s=String(s); if(!s) return; const z=o.z||7.2, tc=o.tc!==undefined?o.tc:z===7.2?0:0.05, w=width(s,z,tc)-tc; let X=x;
    if(o.a==="r") X=x-w; else if(o.a==="c") X=x-w/2;
    this.o.push("BT "+this.col(o.c||"#000000","rg")+" /F1 "+z+" Tf "+tc+" Tc "+(o.up?"0 1 -1 0 "+r(x)+" "+r(PH-y-w/2)+" Tm":"1 0 0 1 "+r(X)+" "+r(PH-y)+" Tm")+" "+this.hexs(s)+" Tj ET"); }
  line(x0,y0,x1,y1,w=0.375,c="#000000"){ this.o.push(this.col(c,"RG")+" "+w+" w "+r(x0)+" "+r(PH-y0)+" m "+r(x1)+" "+r(PH-y1)+" l S"); }
  rect(x0,y0,x1,y1,c,fill,w=0.375){ this.o.push(this.col(c,fill?"rg":"RG")+" "+w+" w "+r(x0)+" "+r(PH-y1)+" "+r(x1-x0)+" "+r(y1-y0)+" re "+(fill?"f":"S")); }
  circle(x,y,q,w,c="#000000"){ const k=q*0.5523, g=(a,b)=>r(x+a)+" "+r(PH-y+b); this.o.push(this.col(c,"RG")+" "+w+" w "+g(q,0)+" m "+g(q,k)+" "+g(k,q)+" "+g(0,q)+" c "+g(-k,q)+" "+g(-q,k)+" "+g(-q,0)+" c "+g(-q,-k)+" "+g(-k,-q)+" "+g(0,-q)+" c "+g(k,-q)+" "+g(q,-k)+" "+g(q,0)+" c S"); }
  tri(x,y,c){ this.o.push(this.col(c,"rg")+" "+r(x)+" "+r(PH-y)+" m "+r(x+4.2)+" "+r(PH-y)+" l "+r(x)+" "+r(PH-y-4.2)+" l f"); }
  curve(b,c,key,seg){ this.o.push("q "+r(b[0])+" "+r(PH-b[3])+" "+r(b[2]-b[0])+" "+r(b[3]-b[1])+" re W n "+this.col(c,"RG")+" 0.96 w 1 J 1 j"); this.o.push(this.share(key,()=>seg().map(s=>s.map((p,i)=>r(p[0])+" "+r(PH-p[1])+(i?" l":" m")).join("\n")).join("\n")+" S")); this.o.push("Q"); }
}
// 같은 쪽을 화면에 그림 (글자·선 좌표가 PDF와 같음)
const xml=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let clipN=0;
class Svg{ constructor(){ this.o=[]; }
  text(s,x,y,o={}){ s=String(s); if(!s) return; const z=o.z||7.2, tc=o.tc!==undefined?o.tc:z===7.2?0:0.05, w=width(s,z,tc)-tc, X=o.a==="r"?x-w:o.a==="c"?x-w/2:x; this.o.push('<text xml:space="preserve" '+(o.up?'transform="translate('+r(x)+','+r(y+w/2)+') rotate(-90)"':'x="'+r(X)+'" y="'+r(y)+'"')+' font-size="'+z+'"'+(tc?' letter-spacing="'+tc+'"':'')+' fill="'+(o.c||"#000000")+'">'+xml(s)+'</text>'); }
  line(x0,y0,x1,y1,w=0.375,c="#000000"){ this.o.push('<line x1="'+r(x0)+'" y1="'+r(y0)+'" x2="'+r(x1)+'" y2="'+r(y1)+'" stroke="'+c+'" stroke-width="'+w+'"/>'); }
  rect(x0,y0,x1,y1,c,fill,w=0.375){ this.o.push('<rect x="'+r(x0)+'" y="'+r(y0)+'" width="'+r(x1-x0)+'" height="'+r(y1-y0)+'" '+(fill?'fill="'+c+'"':'fill="none" stroke="'+c+'" stroke-width="'+w+'"')+'/>'); }
  circle(x,y,q,w,c="#000000"){ this.o.push('<circle cx="'+r(x)+'" cy="'+r(y)+'" r="'+q+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"/>'); }
  tri(x,y,c){ this.o.push('<path d="M'+r(x)+' '+r(y)+'h4.2l-4.2 4.2z" fill="'+c+'"/>'); }
  curve(b,c,key,seg){ const id="jdc"+(++clipN); this.o.push('<clipPath id="'+id+'"><rect x="'+r(b[0])+'" y="'+r(b[1])+'" width="'+r(b[2]-b[0])+'" height="'+r(b[3]-b[1])+'"/></clipPath><path clip-path="url(#'+id+')" fill="none" stroke="'+c+'" stroke-width="0.96" stroke-linejoin="round" d="'+seg().map(s=>"M"+s.map(p=>r(p[0])+" "+r(p[1])).join("L")).join("")+'"/>'); }
}
// J: {files,model,serial,ms,n,head,group,cal, t:[ms], v:[숫자|null], ch:{name,unit,dec,lo,hi,color}, from,to(인쇄범위 줄번호), marks:[{label,a,b}](줄번호)}
// m: {label,a,b} 마킹 한 개 / null 마킹 없는 전체 그래프 / {all:[마킹…]} 모든 마킹을 한 그래프에. 돌려주는 값: 그래프가 놓인 자리(화면에서 누른 곳을 시각으로 바꿀 때 씀)
function draw(P,J,m){
  const A=m&&m.all; if(A) m=null; const lay=A?allLayout(J,A):null;
  const T0=lay?lay.T0:m?216.6:178.2, YT=T0+4.8; // 표가 없는 쪽은 그래프가 위로 넓어짐
  const {t,v,ch,head}=J, z=head.tz?" "+head.tz:"", F=n=>n.toFixed(ch.dec), dash=x=>x===undefined||x===null||x===""?"-":x, iv=m&&m.b>m.a;
  const i0=iv?m.a:J.from, i1=iv?m.b:J.to; // 구간을 마킹한 쪽은 그 구간만 크게
  const left=[["파일명",J.files.length>1?J.files[0]+(J.files.length>2?",...,":", ")+J.files[J.files.length-1]:J.files[0]],["파일메세지",""],["기종",J.model],["시리얼번호",J.serial],["시간변경",head.even?"무":"-"],["시작요인",dash(head.start)],["종료요인",dash(head.stop)],["측정채널수",head.meas],["연산채널수",head.math],head.extra,["데이터수",t.length],["교정 채널 입력",dash(J.cal)]];
  left.forEach(([k,x],i)=>{ const y=42.24+7.2*i; P.text(k,36,y); P.text(":",122.4,y); P.text(x,127.8,y); });
  P.text("1/1",805.92,42.24,{a:"r"});
  [["샘플주기",(J.ms/1000).toFixed(3)+" sec"],["시작시간",dt(t[0])+z],["종료시간",dt(t[t.length-1])+z],["트리거시간",head.trig?dt(t[t.length-1])+z:"-"],["트리거위치",head.trig?t.length-1:"-"],["파일상태",head.ok?"정상":"검사값 불일치"],["시작User",dash(head.user0)],["종료User",dash(head.user1)]].forEach(([k,x],i)=>{ const y=56.64+7.2*i; P.text(k,431.76,y); P.text(":",518.16,y); P.text(x,523.56,y); });
  [["인쇄 그룹의",dash(J.group)],["인쇄범위",dt(t[i0])+" - "+dt(t[i1])+z],["코멘트",""]].forEach(([k,x],i)=>{ const y=135.84+7.2*i; P.text(k,36,y); P.text(":",122.4,y); P.text(x,127.8,y); });
  const name=ch.name+"["+ch.unit+"]";
  if(m&&m.label){ let z=15, s=(J.item?J.item+"  ":"")+m.label; while(z>7.5&&width(s,z,0)>320) z-=0.5; s=width(s,z,0)>320?fit(s,320*7.2/z):s; const w=width(s,z,0)+20; P.rect(805.2-w,166.2,805.2,192.6,"#000000",false,0.6); P.text(s,805.2-w/2,179.4+z*0.35,{z,tc:0,a:"c"}); } // 이 쪽의 검사항목 이름 (표 오른쪽 빈 자리)
  if(m){ let lo=Infinity,hi=-Infinity,su=0,sq=0,n=0; for(let i=m.a;i<=m.b;i++){ const x=v[i]; if(x===null) continue; n++; su+=x; sq+=x*x; if(x<lo) lo=x; if(x>hi) hi=x; }
    P.text("연산구간",84.6,171.84); P.rect(126,162.6,164.4,175.8,"#000000"); P.rect(174,162.6,212.4,175.8,"#000000"); P.text(m.a,163.2,171.84,{a:"r"}); P.text("-",167.4,171.84); P.text(m.b,211.2,171.84,{a:"r"});
    P.text(dt(t[m.a]),229.44,171.84); P.text("-",317.4,171.84); P.text(dt(t[m.b]),326.04,171.84);
    const X=[36,165.6,213.6,261.6,309.6,357.6,405.6]; for(let i=0;i<6;i++){ P.rect(X[i],176.4,X[i+1],188.4,"#000000"); P.rect(X[i],188.4,X[i+1],198,"#000000"); P.text([ch.tag?"태그 코멘트":"채널","최소","최대","P-P","평균치","실효치"][i],(X[i]+X[i+1])/2,185.04,{a:"c"}); }
    P.rect(36,196.2,165.6,198,ch.color,true); P.rect(36,196.2,165.6,198,"#000000"); P.text(name,100.8,194.88,{a:"c"});
    (n?[lo,hi,hi-lo,su/n,Math.sqrt(sq/n)].map(F):Array(5).fill("-")).forEach((x,i)=>P.text(x,X[i+2]-3,195.84,{a:"r"})); }
  // 그래프
  const Z={z:7.56}, lg=805.2-Math.max(17.76+3.84*width(ch.name,2),17.76+3.84*5), R0=lg-6.24, t0=t[i0], t1=t[i1], xx=x=>L0+(R0-0.12-L0)*(x-t0)/((t1-t0)||1), yy=x=>YB-(YB-YT)*(x-ch.lo)/(ch.hi-ch.lo);
  const dv=DIV.find(d=>(t1-t0)/d[0]<=8)||DIV[DIV.length-1], off=new Date(t0).getTimezoneOffset()*M, sec=dv[0]<=M;
  for(let x=Math.ceil((t0-off)/dv[0])*dv[0]+off;x<=t1;x+=dv[0]){ const X=xx(x), d=new Date(x); P.line(X,T0,X,B0,0.25,"#b0b0b0"); P.line(X,542.4,X,544.2);
    P.text((sec?"":p2(d.getMonth()+1)+"/"+p2(d.getDate())+" ")+p2(d.getHours())+":"+p2(d.getMinutes())+(sec?":"+p2(d.getSeconds()):""),X,550.68,{...Z,a:"c"}); }
  const st=yStep(ch.hi-ch.lo), de=Math.max(0,-Math.floor(Math.log10(st)+1e-9)); for(let i=Math.ceil(ch.lo/st-1e-9);i*st<=ch.hi+st*1e-6;i++){ const y=yy(i*st); P.line(L0,y,R0,y); P.line(57.84,y,60.72,y,0.375,ch.color); P.text((i*st).toFixed(de),57.8,y+2.64,{...Z,a:"r",c:ch.color}); }
  P.line(60.72,YT,60.72,YB,0.375,ch.color); P.rect(L0,T0,R0,B0,"#808080",false,0.24); P.line(L0,542.4,R0,542.4);
  P.curve([L0,T0,R0,B0],ch.color,iv?null:T0+":"+R0,()=>path(t,v,i0,i1,xx,yy));
  if(m) for(const i of iv?[m.a,m.b]:[m.a]){ const X=xx(t[i]); P.line(X,T0,X,B0,0.3,"#000099"); if(v[i]===null) continue;
    if(v[i]<ch.lo||v[i]>ch.hi){ P.circle(X,Math.min(B0-2,Math.max(T0+2,yy(v[i]))),1.8,0.24); continue; } // 눈금 밖 값은 유니버설 뷰어처럼 값 표시를 붙이지 않음 (값은 위 표에 나옴)
    const y=Math.min(B0-2,Math.max(T0+2,yy(v[i]))), s=F(v[i]), cut=ch.name.length>7, nm=cut?ch.name.slice(0,7):ch.name, w=Math.max(34.08,width(nm,7.56,0.05)+6,width(s,7.56,0.05)+4), l=X+12.24+w+0.24>R0, bx=l?X-12.24-w:X+12.24, by=Math.min(B0-16.5,Math.max(T0+0.3,y-8.04));
    P.line(X,y,l?X-12:X+12,y,0.6); P.circle(X,y,1.8,0.24);
    P.rect(bx,by,bx+w,by+16.08,"#ffffff",true); P.rect(bx-0.12,by-0.12,bx+w+0.12,by+16.2,"#000000",false,0.24);
    P.tri(bx+0.36,by+0.36,ch.color);
    P.text(nm,bx+3.36,by+8.04,Z); if(cut) for(const i of [0,1,2]){ const x=bx+3.36+width(nm,7.56,0.05)+0.3+i*1.2; P.rect(x,by+7.4,x+0.6,by+8,"#000000",true); } P.text(s,bx+w-0.5,by+15.24,{...Z,a:"r"}); }
  if(lay) drawAll(P,J,A,lay,xx,yy,F);
  P.text(name,44.16,(T0+B0)/2,{...Z,up:1,c:ch.color});
  P.rect(51.24,551.4,90,559.08,"#000000"); P.text(dt(t0).slice(0,10),51.48,558,Z); P.text("절대시간 "+(sec?"[h:m:s]":"[M/D h:m]"),(L0+R0)/2,558.24,{...Z,a:"c"});
  const lab=dv[1]+"/div", lw=width(lab,7.56,0.05)+0.4; P.rect(R0-0.12-lw,551.4,R0-0.12,559.08,"#000000"); P.text(lab,R0-lw+0.12,558,Z);
  P.rect(lg,T0,805.2,541.8,"#808080",false,0.24); P.text("범례 표시",(lg+805.2)/2,T0+6.48,{...Z,a:"c"}); P.rect(lg+2.88,T0+8.28,lg+7.68,T0+13.08,ch.color,true); P.text(ch.name,lg+10.08,T0+13.44,Z);
  return {L0,R1:R0-0.12,T0,B0,t0,t1,spots:lay?lay.spots:[]}; }
/* ---------- 전체 쪽: 번호를 붙인 표와, 같은 번호를 단 그래프 ---------- */
const TR=8.6, GAP=16;
function allLayout(J,A){ const {t,ch}=J, R1=805.2-Math.max(17.76+3.84*width(ch.name,2),17.76+3.84*5)-6.36, t0=t[J.from], t1=t[J.to], rows=[], pos=[];
  const Q=A.map((m,i)=>({i,m,x:L0+(R1-L0)*((t[m.a]+t[m.b])/2-t0)/((t1-t0)||1),w:width(String(i+1),6.2)+1.8})).sort((a,b)=>a.x-b.x||a.i-b.i);
  for(const q of Q){ let k=rows.findIndex(e=>e<=q.x-q.w/2); if(k<0){ k=rows.length; rows.push(0); } rows[k]=q.x+q.w/2; pos[q.i]={x:q.x,w:q.w,k}; } // 번호가 겹치지 않게 위로 쌓음
  const n=Math.max(1,Math.ceil(A.length/3)), tb=162+TR*(n+1); return {n,tb,pos,spots:[],T0:Math.min(430,tb+GAP+7.4*Math.max(1,rows.length))}; }
function drawAll(P,J,A,lay,xx,yy,F){ const {t,v}=J, cw=769.2/3, hm=x=>dt(x).slice(5,19), Z={z:6.2,tc:0};
  for(let c=0;c<3;c++){ const x=36+c*cw, h=162+TR; P.rect(x,162,x+cw,h,"#eeeeee",true); P.text("번호",x+3,162+6.6); P.text("검사항목",x+26,162+6.6); P.text("시각",x+92,162+6.6); P.text("값",x+cw-4,162+6.6,{a:"r"}); }
  A.forEach((m,i)=>{ const c=Math.floor(i/lay.n), x=36+c*cw, y=162+TR*(1+i%lay.n), iv=m.b>m.a, q=i=>v[i]===null?"-":F(v[i]); if(m.on&&P.hot) P.hot(x,y,x+cw,y+TR); if(m.bad&&P.hot&&!m.on) P.rect(x,y,x+cw,y+TR,"#fff0c2",true);
    P.text(i+1,x+17,y+6.5,{a:"r"}); P.text(fit(m.label,64),x+26,y+6.5); P.text(hm(t[m.a])+(iv?"~"+(hm(t[m.a]).slice(0,5)===hm(t[m.b]).slice(0,5)?hm(t[m.b]).slice(6)+" "+r((t[m.b]-t[m.a])/1000)+"초":hm(t[m.b])):""),x+92,y+6.5); P.text(iv?q(m.a)+"~"+q(m.b):q(m.a),x+cw-4,y+6.5,{a:"r"}); lay.spots.push([i,x,y,x+cw,y+TR]); });
  for(let c=0;c<=3;c++) P.line(36+c*cw,162,36+c*cw,lay.tb); for(let i=0;i<=lay.n+1;i++) P.line(36,162+TR*i,805.2,162+TR*i,0.2,i>1&&i<=lay.n?"#b0b0b0":"#000000");
  A.forEach((m,i)=>{ const q=lay.pos[i], y=lay.T0-3-7.4*q.k, c=m.on&&P.hot?"#d6336c":"#000099"; if(m.b>m.a){ const a=xx(t[m.a]), b=xx(t[m.b]); P.line(a,lay.T0,a,B0,0.3,c); if(b-a>0.6) P.line(b,lay.T0,b,B0,0.3,c); }
    P.line(q.x,y,q.x,v[m.a]===null||m.b>m.a?lay.T0:Math.max(lay.T0,yy(v[m.a])),0.25,c); for(const j of m.b>m.a?[m.a,m.b]:[m.a]) if(v[j]!==null) P.circle(xx(t[j]),Math.min(B0-2,Math.max(lay.T0+2,yy(v[j]))),1.6,m.on&&P.hot?0.9:0.4,c); });
  A.forEach((m,i)=>{ const q=lay.pos[i], y=lay.T0-3-7.4*q.k, on=m.on&&P.hot; P.rect(q.x-q.w/2+0.2,y-6,q.x+q.w/2-0.2,y+0.6,on?"#d6336c":"#ffffff",true); P.text(i+1,q.x,y-0.7,{...Z,a:"c",c:on?"#ffffff":"#000099"}); lay.spots.push([i,q.x-q.w/2,y-6.4,q.x+q.w/2,y+0.8]); }); }
const fit=(s,w)=>{ if(width(s,7.2)<=w) return s; while(s.length>1&&width(s+"..",7.2)>w) s=s.slice(0,-1); return s+".."; };
// 가로 0.12pt 안에 여러 값이 있으면 처음·최소·최대·마지막만 남김 (모양은 같고 파일이 작아짐)
function path(t,v,i0,i1,xx,yy){ const o=[]; let g=null, k=null, a=[]; const put=()=>{ if(!a.length) return; const s=[a[0]]; let lo=a[0],hi=a[0]; for(const p of a){ if(p[1]<lo[1]) lo=p; if(p[1]>hi[1]) hi=p; } for(const p of [lo,hi].sort((x,y)=>x[2]-y[2]).concat([a[a.length-1]])) if(p!==s[s.length-1]) s.push(p);
    if(!g) o.push(g=[]); g.push(...s); a=[]; };
  for(let i=i0;i<=i1;i++){ if(v[i]===null){ put(); g=null; k=null; continue; } const x=xx(t[i]), q=Math.floor(x/0.12); if(q!==k){ put(); k=q; } a.push([x,yy(v[i]),i]); }
  put(); return o; }
// 화면에 띄울 한 쪽: {svg, geo}. 글꼴을 받기 전이면 null
function page(J,m){ if(!font) return null; const P=new Svg(); P.hot=(a,b,c,d)=>P.rect(a,b,c,d,"#ffe3ec",true); const geo=draw(P,J,m);
  return {geo,svg:'<rect width="'+PW+'" height="'+PH+'" fill="#ffffff"/>'+P.o.join("")+geo.spots.map(([i,a,b,c,d])=>'<rect data-mk="'+i+'" x="'+r(a)+'" y="'+r(b)+'" width="'+r(c-a)+'" height="'+r(d-b)+'" fill="#ffffff" fill-opacity="0" style="cursor:pointer"/>').join("")}; }

/* ---------- 파일로 묶기 ---------- */
// jobs: J 여러 개(채널마다). 돌려주는 값: {blob,pages}
async function make(jobs,title){
  await loadFont(); const obj=[], add=x=>obj.push(x), used=new Map(), utf=s=>"<FEFF"+[...Array(s.length).keys()].map(i=>s.charCodeAt(i).toString(16).padStart(4,"0")).join("")+">";
  const stream=async(dict,u)=>{ const z=await deflate(u); const d=z||u; return cat([enc.encode("<<"+dict+(z?"/Filter/FlateDecode":"")+"/Length "+d.length+">>\nstream\n"),d,enc.encode("\nendstream")]); };
  const CAT=add(null), PAGES=add(null), FONT=add(null), RES=add(null), kids=[], marks=[], forms=[];
  for(const J of jobs){ const seen={}; // 전체 그래프 선은 한 번만 넣고 쪽마다 다시 씀
    const share=(key,f)=>{ if(!key) return f(); if(!(key in seen)){ seen[key]=forms.length; forms.push(f()); } return "/X"+seen[key]+" Do"; };
    for(const m of J.marks){ const P=new Page(used); P.share=share; draw(P,J,m); const c=add(await stream("",enc.encode(P.o.join("\n")))); kids.push(add("<</Type/Page/Parent "+PAGES+" 0 R/MediaBox[0 0 "+PW+" "+PH+"]/Resources "+RES+" 0 R/Contents "+c+" 0 R>>")); marks.push((jobs.length>1?J.item+" ":"")+(m?m.all?"전체 마킹":m.label:"전체 그래프")); } }
  const xo=[]; for(let i=0;i<forms.length;i++) xo.push("/X"+i+" "+add(await stream("/Type/XObject/Subtype/Form/BBox[0 0 "+PW+" "+PH+"]",enc.encode(forms[i])))+" 0 R");
  const g=[...used.keys()].sort((a,b)=>a-b), f=subset(g), ff=add(await stream("/Length1 "+f.length,f));
  const fd=add("<</Type/FontDescriptor/FontName/JDREC+NanumGothicCoding/Flags 5/FontBBox[-100 -250 1050 900]/ItalicAngle 0/Ascent 800/Descent -200/CapHeight 700/StemV 80/FontFile2 "+ff+" 0 R>>");
  const W=g.map(x=>x+"["+font.v.getUint16(font.T.hmtx[0]+4*Math.min(x,font.nh-1))+"]").join(" "), cid=add("<</Type/Font/Subtype/CIDFontType2/BaseFont/JDREC+NanumGothicCoding/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor "+fd+" 0 R/DW 500/W["+W+"]/CIDToGIDMap/Identity>>");
  let cm="/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange\n"; for(let i=0;i<g.length;i+=100){ const s=g.slice(i,i+100); cm+=s.length+" beginbfchar\n"+s.map(x=>"<"+x.toString(16).padStart(4,"0")+"> <"+(used.get(x)||" ").charCodeAt(0).toString(16).padStart(4,"0")+">").join("\n")+"\nendbfchar\n"; } cm+="endcmap end end";
  const tu=add(await stream("",enc.encode(cm)));
  obj[FONT-1]="<</Type/Font/Subtype/Type0/BaseFont/JDREC+NanumGothicCoding/Encoding/Identity-H/DescendantFonts["+cid+" 0 R]/ToUnicode "+tu+" 0 R>>";
  obj[RES-1]="<</Font<</F1 "+FONT+" 0 R>>/XObject<<"+xo.join("")+">>>>"; obj[PAGES-1]="<</Type/Pages/Count "+kids.length+"/Kids["+kids.map(k=>k+" 0 R").join(" ")+"]>>";
  const ol=add(null), first=ol+1; kids.forEach((k,i)=>add("<</Title "+utf(marks[i])+"/Parent "+ol+" 0 R/Dest["+k+" 0 R/Fit]"+(i?"/Prev "+(first+i-1)+" 0 R":"")+(i<kids.length-1?"/Next "+(first+i+1)+" 0 R":"")+">>")); obj[ol-1]="<</Type/Outlines/First "+first+" 0 R/Last "+(first+kids.length-1)+" 0 R/Count "+kids.length+">>";
  obj[CAT-1]="<</Type/Catalog/Pages "+PAGES+" 0 R/Outlines "+ol+" 0 R>>"; const info=add("<</Title "+utf(title)+"/Creator "+utf("정도검사 현장기록 앱")+"/Producer "+utf("정도검사 현장기록 앱 (신호기록계 원본 파일에서 만듦)")+">>");
  const out=[enc.encode("%PDF-1.5\n%\u00e2\u00e3\n")], at=[]; let n=out[0].length; const push=u=>{ out.push(u); n+=u.length; };
  obj.forEach((x,i)=>{ at.push(n); push(enc.encode((i+1)+" 0 obj\n")); push(typeof x==="string"?enc.encode(x):x); push(enc.encode("\nendobj\n")); });
  const xr=n; push(enc.encode("xref\n0 "+(obj.length+1)+"\n0000000000 65535 f \n"+at.map(a=>String(a).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<</Size "+(obj.length+1)+"/Root "+CAT+" 0 R/Info "+info+" 0 R>>\nstartxref\n"+xr+"\n%%EOF"));
  return {blob:new Blob(out,{type:"application/pdf"}),pages:kids.length}; }
window.JDRecorderPdf={make,loadFont,page,ready:()=>!!font,W:PW,H:PH};
})();
