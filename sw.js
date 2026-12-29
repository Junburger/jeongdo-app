const CACHE="jeongdo-v0.22.0";
const OCR="jeongdo-ocr-1"; // 사진 판독 도구(ocr/, 약 30MB). 앱 버전이 바뀌어도 다시 받지 않게 따로 보관. ocr/ 파일을 바꾸면 photo-worker.js의 OCR_CACHE와 함께 번호를 올릴 것
const PDF="jeongdo-pdf-1"; // PDF 읽는 도구(pdf/, 약 2MB). 처음 쓸 때 받아 둠. pdf/ 파일을 바꾸면 번호를 올릴 것
const FILES=["./","index.html","photo-read.js","photo-worker.js","photo-table.js","excel-read.js","recorder-read.js","recorder-pdf.js","record-sheet.js","manifest.webmanifest","icon-192.png","icon-512.png"];
self.addEventListener("install",e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate",e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!==OCR&&k!==PDF).map(k=>caches.delete(k))))); self.clients.claim(); });
// 온라인이면 새 버전을 받아 캐시에 저장, 오프라인이면 캐시로 실행
self.addEventListener("fetch",e=>{ const u=new URL(e.request.url); if(e.request.method!=="GET"||u.origin!==location.origin) return;
  if(u.pathname.includes("/ocr/")){ e.respondWith(caches.open(OCR).then(c=>c.match(e.request.url)).then(r=>r||fetch(e.request))); return; }
  if(u.pathname.includes("/pdf/")){ e.respondWith(caches.open(PDF).then(c=>c.match(e.request.url).then(r=>r||fetch(e.request).then(r=>{ if(r.ok) c.put(e.request.url,r.clone()); return r; })))); return; }
  e.respondWith(fetch(e.request).then(r=>{ const c=r.clone(); caches.open(CACHE).then(x=>x.put(e.request,c)); return r; }).catch(()=>caches.match(e.request).then(r=>r||caches.match("index.html")))); });
