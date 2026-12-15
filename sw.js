// Service worker: giúp app mở được khi không có mạng.
const V = "voicenotes-v5";
const SHELL = ["./", "index.html", "style.css", "app.js", "worker.js", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k.startsWith("voicenotes-")).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // Thư viện (jsDelivr): lưu lại để chạy offline. Mô hình từ HuggingFace do transformers.js tự lưu.
  const lib = u.hostname === "cdn.jsdelivr.net";
  if (u.origin !== location.origin && !lib) return;
  e.respondWith((async () => {
    const c = await caches.open(V);
    const hit = await c.match(e.request, { ignoreSearch: false });
    if (hit && lib) return hit; // jsDelivr có số phiên bản cố định: có sẵn thì dùng luôn, không tải lại (~21 MB) mỗi lần mở
    if (lib) {
      const r = await fetch(e.request).catch(() => null);
      if (r?.ok) c.put(e.request, r.clone());
      return r || Response.error();
    }
    // Code của app: lấy bản mới trên mạng trước, để app luôn tự cập nhật.
    // Mất mạng hoặc mạng chậm quá 4 giây thì dùng bản đã lưu, app vẫn mở được.
    const net = fetch(e.request.url, { cache: "no-cache" }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    e.waitUntil(net);
    const r = await Promise.race([net, hit ? new Promise((res) => setTimeout(res, 4000, null)) : net]);
    return r || hit || (e.request.mode === "navigate" ? c.match("index.html") : Response.error());
  })());
});
