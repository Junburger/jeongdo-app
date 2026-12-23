/* 사진 속 숫자 판독 (휴대폰·PC 안에서만 실행, 사진은 어디로도 전송하지 않음)
   글자 위치 찾기(det) → 줄 단위 판독(rec). 모델: PP-OCRv6 small (ocr/NOTICE.txt) */
importScripts("photo-table.js");
const OCR_CACHE="jeongdo-ocr-1", DIR="ocr/";
const FILES=[["ort.wasm.min.js",53796],["ort-wasm-simd-threaded.mjs",24738],["ort-wasm-simd-threaded.wasm",14848852],["det.onnx",5032438],["rec.onnx",10708386],["keys.txt",75000]];
const TOTAL=FILES.reduce((s,f)=>s+f[1],0);
let det=null, rec=null, KEYS=null, ready=null, img=null;

async function openCache(){ try{ return self.caches?await caches.open(OCR_CACHE):null; }catch(e){ return null; } }
async function getFile(cache,name,onBytes){
  const url=new URL(DIR+name,self.location.href).href;
  let res=cache&&await cache.match(url);
  if(res){ const b=await res.arrayBuffer(); onBytes(b.byteLength); return b; }
  res=await fetch(url); if(!res.ok) throw new Error("download "+name+" "+res.status);
  const type=res.headers.get("content-type")||"application/octet-stream", parts=[]; let n=0;
  if(res.body&&res.body.getReader){ const rd=res.body.getReader(); for(;;){ const {done,value}=await rd.read(); if(done) break; parts.push(value); n+=value.length; onBytes(value.length); } }
  else { const b=new Uint8Array(await res.arrayBuffer()); parts.push(b); onBytes(b.length); }
  const blob=new Blob(parts,{type});
  if(cache) try{ await cache.put(url,new Response(blob,{headers:{"content-type":type}})); }catch(e){} // 저장 공간이 부족해도 이번 판독은 계속
  return blob.arrayBuffer();
}
function load(){
  if(ready) return ready;
  ready=(async()=>{
    const cache=await openCache(), buf={}; let got=0;
    for(const [name] of FILES) buf[name]=await getFile(cache,name,n=>{ got+=n; postMessage({type:"progress",p:Math.min(.99,got/TOTAL)}); });
    postMessage({type:"progress",p:1});
    importScripts(DIR+"ort.wasm.min.js");
    ort.env.wasm.numThreads=1; ort.env.wasm.wasmPaths=new URL(DIR,self.location.href).href; ort.env.wasm.wasmBinary=buf["ort-wasm-simd-threaded.wasm"];
    const o={executionProviders:["wasm"]};
    det=await ort.InferenceSession.create(new Uint8Array(buf["det.onnx"]),o);
    rec=await ort.InferenceSession.create(new Uint8Array(buf["rec.onnx"]),o);
    KEYS=["",...new TextDecoder().decode(buf["keys.txt"]).split("\n")," "];
  })();
  ready.catch(()=>{ ready=null; });
  return ready;
}

/* 원본에서 (x0,y0)을 왼쪽 위로, 가로축 u·세로축 v인 네모를 W×H로 뽑아 모델 입력(BGR, -1~1)으로 만든다. 줄일 때는 여러 점을 평균 */
function sample(x0,y0,ux,uy,vx,vy,W,H,padW){
  const {data:d,w,h}=img, PW=padW||W, out=new Float32Array(3*H*PW), S=PW*H;
  const nx=Math.min(6,Math.max(1,Math.round(Math.hypot(ux,uy)/W))), ny=Math.min(6,Math.max(1,Math.round(Math.hypot(vx,vy)/H))), N=nx*ny;
  for(let j=0;j<H;j++) for(let i=0;i<W;i++){ let r=0,g=0,b=0;
    for(let q=0;q<ny;q++) for(let p=0;p<nx;p++){
      const s=(i+(p+.5)/nx)/W, t=(j+(q+.5)/ny)/H;
      const X=Math.min(w-1,Math.max(0,x0+ux*s+vx*t-.5)), Y=Math.min(h-1,Math.max(0,y0+uy*s+vy*t-.5));
      const xi=X|0, yi=Y|0, fx=X-xi, fy=Y-yi, a=(yi*w+xi)*4, dx=xi<w-1?4:0, dy=yi<h-1?w*4:0;
      const c0=(1-fx)*(1-fy), c1=fx*(1-fy), c2=(1-fx)*fy, c3=fx*fy;
      r+=d[a]*c0+d[a+dx]*c1+d[a+dy]*c2+d[a+dx+dy]*c3; g+=d[a+1]*c0+d[a+dx+1]*c1+d[a+dy+1]*c2+d[a+dx+dy+1]*c3; b+=d[a+2]*c0+d[a+dx+2]*c1+d[a+dy+2]*c2+d[a+dx+dy+2]*c3; }
    const k=j*PW+i; out[k]=b/N/127.5-1; out[S+k]=g/N/127.5-1; out[2*S+k]=r/N/127.5-1; }
  return out;
}

/* 점들을 감싸는 가장 작은 (기울어진) 네모 */
function minRect(P){
  P.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]), half=A=>{ const h=[]; for(const p of A){ while(h.length>1&&cr(h[h.length-2],h[h.length-1],p)<=0) h.pop(); h.push(p); } h.pop(); return h; };
  const H=half(P).concat(half(P.slice().reverse())); let best=null;
  for(let i=0;i<H.length;i++){ const a=H[i], b=H[(i+1)%H.length], L=Math.hypot(b[0]-a[0],b[1]-a[1]); if(!L) continue;
    const ux=(b[0]-a[0])/L, uy=(b[1]-a[1])/L; let u0=1/0,u1=-1/0,v0=1/0,v1=-1/0;
    for(const p of H){ const u=p[0]*ux+p[1]*uy, v=-p[0]*uy+p[1]*ux; u0=Math.min(u0,u); u1=Math.max(u1,u); v0=Math.min(v0,v); v1=Math.max(v1,v); }
    const area=(u1-u0)*(v1-v0); if(!best||area<best.area) best={area,ux,uy,u0,u1,v0,v1}; }
  if(!best) return null;
  let {ux,uy,u0,u1,v0,v1}=best, cx=(u0+u1)/2*ux-(v0+v1)/2*uy, cy=(u0+u1)/2*uy+(v0+v1)/2*ux, w=u1-u0, h=v1-v0, a=Math.atan2(uy,ux);
  while(a>Math.PI/4){ a-=Math.PI/2; [w,h]=[h,w]; } while(a<=-Math.PI/4){ a+=Math.PI/2; [w,h]=[h,w]; }
  return {cx,cy,w,h,a};
}
async function detect(){
  const {w,h}=img, r=Math.min(736/Math.min(w,h),1600/Math.max(w,h)), W=Math.max(32,Math.round(w*r/32)*32), H=Math.max(32,Math.round(h*r/32)*32);
  const out=await det.run({[det.inputNames[0]]:new ort.Tensor("float32",sample(0,0,w,0,0,h,W,H),[1,3,H,W])});
  const p=out[det.outputNames[0]].data, seen=new Uint8Array(W*H), on=i=>p[i]>.3, boxes=[], st=[];
  for(let s=0;s<W*H;s++){ if(seen[s]||!on(s)) continue;
    let sum=0,n=0; const edge=[]; st.push(s); seen[s]=1;
    while(st.length){ const i=st.pop(), x=i%W, y=(i/W)|0; sum+=p[i]; n++; let border=false;
      for(let dy=-1;dy<2;dy++) for(let dx=-1;dx<2;dx++){ const X=x+dx, Y=y+dy; if(X<0||Y<0||X>=W||Y>=H){ border=true; continue; } const k=Y*W+X; if(!on(k)){ border=true; continue; } if(!seen[k]){ seen[k]=1; st.push(k); } }
      if(border) edge.push([x,y],[x+1,y],[x,y+1],[x+1,y+1]); }
    if(n<12||sum/n<.5) continue;
    const b=minRect(edge); if(!b||Math.min(b.w,b.h)<3) continue;
    const m=b.w*b.h*1.6/(2*(b.w+b.h)); // 모델이 글자보다 좁게 표시하므로 바깥으로 넓힘
    const sx=w/W, sy=h/H; boxes.push({cx:b.cx*sx,cy:b.cy*sy,w:(b.w+2*m)*sx,h:(b.h+2*m)*sy,a:b.a}); }
  return boxes.sort((a,b)=>Math.abs(a.cy-b.cy)<Math.min(a.h,b.h)*.5?a.cx-b.cx:a.cy-b.cy).slice(0,400);
}
async function readBox(b){
  const c=Math.cos(b.a), s=Math.sin(b.a), W=Math.min(1600,Math.max(8,Math.round(48*b.w/b.h))), T=Math.max(160,Math.ceil((W+8)/8)*8);
  const x0=b.cx-b.w/2*c+b.h/2*s, y0=b.cy-b.w/2*s-b.h/2*c;
  const x=sample(x0,y0,b.w*c,b.w*s,-b.h*s,b.h*c,W,48,T);
  if(T>W) for(let ch=0;ch<3;ch++) for(let j=0;j<48;j++) x.fill(0,(ch*48+j)*T+W,(ch*48+j)*T+T);
  const o=(await rec.run({[rec.inputNames[0]]:new ort.Tensor("float32",x,[1,3,48,T])}))[rec.outputNames[0]], [,N,C]=o.dims, d=o.data, chars=[];
  for(let t=0,prev=0;t<N;t++){ let m=0,mv=-1; for(let k=0,q=t*C;k<C;k++) if(d[q+k]>mv){ mv=d[q+k]; m=k; }
    if(m&&m!==prev) chars.push({c:KEYS[m]||"?",p:mv,x:(t+.5)/N*T/W}); prev=m; }
  return chars;
}
/* 판독한 글자열에서 측정값이 될 수 있는 숫자만 골라낸다 (날짜·시각 제외) */
const LOOK={"O":"0","o":"0","l":"1","I":"1","|":"1",",":".","·":".","。":".","．":".","−":"-","–":"-","—":"-"};
function numbers(chars,manual){
  let t=chars.map(k=>k.c.length===1?k.c:"?").join("").replace(/[０-９]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248)).replace(/[,·。．−–—]/g,c=>LOOK[c]);
  if(manual) t=t.replace(/[Ool|I]/g,c=>LOOK[c]);
  const mask=re=>{ t=t.replace(re,m=>"#".repeat(m.length)); };
  mask(/(?:\d{4}|\d{2})\s?[-\/.]\s?\d{1,2}\s?[-\/.]\s?\d{1,2}/g); mask(/\d{1,2}\s?:\s?\d{2}(?:\s?:\s?\d{2})?/g);
  const out=[], re=/-?\d+(?:\s?\.\s?\d+)?/g; let m;
  while(m=re.exec(t)){ const i=m.index, e=i+m[0].length, before=t[i-1]||"", after=t[e]||"";
    if(/[A-Za-z#]/.test(before)||(after==="."&&/\d/.test(t[e+1]||""))||/[#]/.test(after)) continue; // CH1, 버전 번호 등
    const neg=m[0][0]==="-"&&/[\dA-Za-z)]/.test(before.trim()), txt=m[0].replace(/\s/g,"").slice(neg?1:0);
    if(txt.replace(/\D/g,"").length>7) continue;
    const cs=chars.slice(i,e);
    out.push({text:txt,p:Math.min(...cs.map(k=>k.p)),x0:cs[0].x,x1:cs[cs.length-1].x,alone:cs.length===chars.length}); }
  return out;
}
function place(b,n,count){ // 줄에서 숫자 부분만 네모로
  if(n.alone||count<2) return b; const ch=1/count;
  const l=Math.max(0,n.x0-ch*.8), r=Math.min(1,n.x1+ch*.8), off=((l+r)/2-.5)*b.w;
  return {cx:b.cx+off*Math.cos(b.a),cy:b.cy+off*Math.sin(b.a),w:(r-l)*b.w,h:b.h,a:b.a};
}
function rotated(s,t){ const {data:d,w,h}=s, W=h, H=w, A=new Uint32Array(d.buffer,d.byteOffset,w*h), B=new Uint32Array(w*h); // t=1 시계 방향 90°, 3 반시계 방향
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) B[t===1?x*W+(h-1-y):(w-1-x)*W+y]=A[y*w+x];
  return {data:new Uint8ClampedArray(B.buffer),w:W,h:H}; }
let busy=Promise.resolve();
onmessage=e=>{ const m=e.data; busy=busy.then(async()=>{
  try{
    await load(); let result=null;
    if(m.type==="image"){ img={data:m.data,w:m.w,h:m.h}; const nums=[], lines=[];
      let boxes=await detect(), turn=0;
      const long=boxes.filter(b=>b.w>b.h*2.5||b.h>b.w*2.5), tall=long.filter(b=>b.h>b.w);
      if(tall.length>=6&&tall.length>long.length*.6){ // 옆으로 누운 화면: 두 방향 중 글자가 더 또렷한 쪽으로 돌림
        const src=img, pick=async t=>{ img=rotated(src,t); const bs=await detect(), some=bs.filter(b=>b.w>b.h*4).sort((a,b)=>b.w-a.w).slice(1,7); let s=0; for(const b of some){ const cs=await readBox(b); s+=cs.reduce((x,k)=>x+k.p,0)/Math.max(cs.length,b.w/b.h); } return {t,bs,im:img,s:s/Math.max(1,some.length)}; };
        const A=await pick(1), B=await pick(3), R=A.s>=B.s?A:B; img=R.im; boxes=R.bs; turn=R.t; }
      const N=boxes.length; let k=0;
      for(const b of boxes){ const cs=await readBox(b); lines.push({box:b,chars:cs}); for(const n of numbers(cs)) nums.push({text:n.text,p:n.p,box:place(b,n,cs.length)});
        if(++k%8===0) postMessage({type:"reading",id:m.id,p:k/N}); }
      const table=JDTable.build(lines,img.w,img.h,m.item);
      if(table&&table.todo) for(const t of table.todo) JDTable.patch(table,t.i,{box:t.box,chars:await readBox(t.box)});
      if(m.raw) m.raw=lines;
      result={nums,table,turn,lines:m.raw}; }
    else if(m.type==="area"){ // 사람이 직접 지정한 네모: 안에서 글자 줄을 다시 찾지 않고 통째로 읽음
      img={data:m.data,w:m.w,h:m.h}; const cs=await readBox(m.box), n=numbers(cs,true).sort((a,b)=>b.text.length-a.text.length)[0];
      result=n?{text:n.text,p:n.p,box:m.box}:null; }
    postMessage({type:"done",id:m.id,result});
  }catch(err){ postMessage({type:"fail",id:m.id,error:String(err&&err.message||err)}); } }); };
