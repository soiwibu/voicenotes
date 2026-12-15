const $ = (id) => document.getElementById(id);
const views = ["home", "rec", "work", "result"];
// Nhớ bản đang xem: nếu iPhone thiếu RAM tự tải lại trang thì mở lại đúng bản đó, không bị văng về đầu.
let updatePending = false; // có bản mới nhưng đang thu/chép: chờ xong rồi mới tải lại
const show = (v) => {
  views.forEach((x) => ($(x).hidden = x !== v));
  if (v !== "result") sessionStorage.removeItem("open");
  if (updatePending && (v === "home" || v === "result")) location.reload();
};
const toast = (m) => { const t = $("toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2200); };
const fmt = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0"); };
const mb = (b) => Math.round(b / 1048576) + " MB";
const size = (b) => (b < 1048576 ? Math.max(1, Math.round(b / 1024)) + " KB" : (b / 1048576).toFixed(1) + " MB");
const when = (t) => new Date(t).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });

// ---------- Thiết bị: iPhone / iPad / Mac / máy khác ----------
const UA = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isMac = !isIOS && /Macintosh/.test(UA);
const isSafari = /Safari/.test(UA) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(UA);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const devName = isIOS ? (/iPhone|iPod/.test(UA) ? "iPhone" : "iPad") : isMac ? "Mac" : "máy";
const micHelp = isMac ? "Cần cho phép dùng micro (Cài đặt hệ thống → Quyền riêng tư & Bảo mật → Micrô)"
  : isIOS ? "Cần cho phép dùng micro (Cài đặt → Safari → Micro)" : "Cần cho phép dùng micro";
if (isMac) {
  $("recWarn").textContent = "Để cửa sổ này mở trong lúc thu. Gập máy hoặc để Mac ngủ sẽ làm ngừng thu.";
  $("workWarn").textContent = "Cứ dùng app khác trong lúc chờ, chỉ cần đừng đóng cửa sổ này và đừng để Mac ngủ.";
} else if (devName !== "iPhone") ["recWarn", "workWarn"].forEach((id) => ($(id).textContent = $(id).textContent.replace("iPhone", devName)));

// Gợi ý cài thành app riêng (chỉ hiện khi đang mở bằng trình duyệt, bấm "Để sau" là ẩn luôn).
let installEvt = null;
function showInstall(text, btn) {
  if (standalone || localStorage.getItem("installHide")) return;
  $("installText").textContent = text; $("installBtn").hidden = !btn; $("installBox").hidden = false;
}
if (isMac && isSafari) showInstall("Cài thành app trên Mac: trên thanh menu Safari chọn Tệp → Thêm vào Dock (File → Add to Dock). App mở trong cửa sổ riêng, có icon trên Dock, chạy được khi không có mạng.");
else if (isIOS && isSafari) showInstall("Cài thành app: bấm Chia sẻ (hoặc nút ⋯ rồi Chia sẻ) → Thêm vào MH chính.");
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; showInstall("Cài VoiceNotes thành app riêng: mở từ Dock / màn hình chính, chạy được khi không có mạng.", true); });
addEventListener("appinstalled", () => ($("installBox").hidden = true));
$("installBtn").onclick = async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $("installBox").hidden = true; };
$("installClose").onclick = () => { localStorage.setItem("installHide", "1"); $("installBox").hidden = true; };

// ---------- Cài đặt ----------
const cfg = { lang: "auto", model: "small", ...JSON.parse(localStorage.getItem("cfg") || "{}") };
const MODEL_NAME = { tiny: "Nhanh", base: "Chuẩn", small: "Chính xác" };
// Bản mới có mô hình "Chính xác": chuyển máy cũ sang dùng nó một lần (sau đó ông chọn gì giữ nấy).
if (!cfg.v2) { cfg.v2 = 1; if (cfg.model === "base") cfg.model = "small"; localStorage.setItem("cfg", JSON.stringify(cfg)); }
// Lần trước đang nạp mô hình thì trang bị tải lại = máy thiếu RAM cho mô hình đó -> lùi về mô hình nhẹ hơn.
const crashed = localStorage.getItem("loading");
// Mac: trang chết lúc nạp turbo -> tắt turbo, giữ "Chính xác" bằng mô hình small.
const turboOn = () => isMac && !localStorage.getItem("nogpu") && !localStorage.getItem("noturbo");
if (crashed === "small" && turboOn()) {
  localStorage.removeItem("loading"); localStorage.setItem("noturbo", "1");
  setTimeout(() => toast("Mac thiếu bộ nhớ cho mô hình turbo, đã chuyển về mô hình Chính xác thường"), 800);
} else if (crashed) {
  localStorage.removeItem("loading");
  const down = { small: "base", base: "tiny" }[crashed];
  if (down && cfg.model === crashed) { cfg.model = down; localStorage.setItem("cfg", JSON.stringify(cfg)); setTimeout(() => toast(`Máy thiếu bộ nhớ cho mô hình ${MODEL_NAME[crashed]}, đã chuyển sang ${MODEL_NAME[down]}`), 800); }
}
const cacheKey = (m) => "cached:" + (m === "small" && turboOn() ? "turbo" : m);
function renderCfg() {
  document.querySelectorAll(".seg").forEach((g) => g.querySelectorAll("button").forEach((b) => b.classList.toggle("on", cfg[g.dataset.key] === b.dataset.v)));
  const cached = localStorage.getItem(cacheKey(cfg.model));
  $("modelNote").textContent = cached
    ? "Mô hình đã tải, dùng được cả khi không có mạng."
    : cfg.model === "small" && turboOn()
    ? "Chính xác nhất (Whisper large-v3-turbo, chạy bằng GPU của Mac). Lần đầu cần mạng để tải mô hình (~1,6 GB). Sau đó dùng offline."
    : cfg.model === "small"
    ? "Chính xác nhất, chép chậm hơn ~3 lần. Lần đầu cần mạng để tải mô hình (~250 MB). Sau đó dùng offline."
    : cfg.model === "base"
    ? "Lần đầu cần mạng để tải mô hình (~80 MB). Sau đó dùng offline."
    : "Lần đầu cần mạng để tải mô hình (~40 MB). Sau đó dùng offline.";
}
document.querySelectorAll(".seg").forEach((g) => g.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  cfg[g.dataset.key] = b.dataset.v; localStorage.setItem("cfg", JSON.stringify(cfg)); renderCfg();
}));

// ---------- Lưu trữ (IndexedDB): bản ghi + file âm thanh ----------
const db = new Promise((res, rej) => {
  const r = indexedDB.open("voicenotes", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("notes", { keyPath: "id" }); r.result.createObjectStore("files"); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (store, mode, fn) => { const d = await db; return new Promise((res, rej) => { const t = d.transaction(store, mode); const q = fn(t.objectStore(store)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
const saveNote = (n) => tx("notes", "readwrite", (s) => s.put(n));
const allNotes = () => tx("notes", "readonly", (s) => s.getAll());
const getNote = (id) => tx("notes", "readonly", (s) => s.get(id));
const saveFile = (id, f) => tx("files", "readwrite", (s) => s.put(f, id));
const getFile = (id) => tx("files", "readonly", (s) => s.get(id));
async function delNote(id) { await tx("notes", "readwrite", (s) => s.delete(id)); await tx("files", "readwrite", (s) => s.delete(id)); }

// ---------- Danh sách bản ghi trong máy ----------
// Xin iPhone giữ dữ liệu lâu dài (không tự xóa khi máy thiếu chỗ).
navigator.storage?.persist?.().catch(() => {});
const sizes = {}; // id -> dung lượng file âm thanh
async function renderList() {
  const [list, keys, files] = await Promise.all([allNotes(), tx("files", "readonly", (s) => s.getAllKeys()), tx("files", "readonly", (s) => s.getAll())]);
  keys.forEach((k, i) => (sizes[k] = files[i]?.size || 0));
  list.sort((a, b) => b.createdAt - a.createdAt);
  $("notesBox").hidden = !list.length;
  const total = list.reduce((t, n) => t + (sizes[n.id] || 0), 0);
  $("usage").textContent = `${list.length} bản · ${size(total)}`;
  $("notes").replaceChildren(...list.map((n) => {
    const li = document.createElement("li");
    const a = document.createElement("div"); a.className = "n"; a.textContent = n.name;
    const b = document.createElement("div"); b.className = "m";
    b.textContent = [when(n.createdAt), fmt(n.duration), sizes[n.id] ? size(sizes[n.id]) : "", n.status === "done" ? "" : "chưa xong"].filter(Boolean).join(" · ");
    li.append(a, b); li.onclick = () => openNote(n.id); return li;
  }));
  navigator.storage?.estimate?.().then(({ usage }) => {
    if (usage) $("appUsage").textContent = `Cả app đang dùng ${size(usage)} trong máy (gồm mô hình chép lời).`;
  }).catch(() => {});
}

// ---------- Giữ màn hình sáng ----------
let lock = null;
async function keepAwake(on) {
  try {
    if (on && "wakeLock" in navigator) lock = await navigator.wakeLock.request("screen");
    else if (lock) { await lock.release(); lock = null; }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && (job || rec)) keepAwake(true); });

// ---------- Giải mã âm thanh: mono 16 kHz ----------
async function decode(file) {
  const buf = await file.arrayBuffer();
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC({ sampleRate: 16000 });
  let ab;
  try { ab = await new Promise((res, rej) => ctx.decodeAudioData(buf, res, rej)?.catch?.(() => {})); }
  finally { ctx.close?.(); }
  const n = ab.length, out = new Float32Array(n), ch = ab.numberOfChannels;
  for (let c = 0; c < ch; c++) { const d = ab.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch; }
  if (ab.sampleRate !== 16000) throw new Error("Không đổi được sang 16 kHz");
  return out;
}

// ---------- Worker + công việc ----------
let worker = null, job = null;
// Chép xong: xin worker trả bộ nhớ mô hình (RAM + GPU) rồi mới đóng hẳn. Đóng ngang thì bộ nhớ
// có thể còn treo một lúc; iPhone đầy RAM là Safari tự tải lại trang (lúc bấm Chia sẻ / Sao chép).
function stopWorker() {
  const w = worker; worker = null; if (!w) return;
  w.onmessage = w.onerror = () => w.terminate();
  w.postMessage({ type: "dispose" });
  setTimeout(() => w.terminate(), 5000);
}
function newWorker() {
  worker?.terminate();
  worker = new Worker("worker.js", { type: "module" });
  worker.onmessage = onMsg;
  worker.onerror = (e) => fail(e.message || "Worker lỗi (có thể do thiếu mạng lần đầu).");
}
// Chỉ đụng vào giao diện khi có gì thay đổi; thanh tiến độ dùng transform (không bắt trình duyệt tính lại bố cục).
const setText = (id, v) => { const el = $(id); if (el.textContent !== v) el.textContent = v; };
const setProgress = (p, stage, pct) => {
  if (stage) setText("stage", stage);
  $("barFill").style.transform = `scaleX(${Math.min(1, Math.max(0, p)).toFixed(3)})`;
  setText("pct", pct ?? "");
};

function onMsg({ data: m }) {
  if (!job) return;
  if (m.type === "download") setProgress(m.p ?? m.loaded / m.total, "Đang tải mô hình (chỉ lần đầu)…", mb(m.loaded) + " / " + mb(m.total));
  else if (m.type === "ready") {
    localStorage.setItem("cached:" + (m.turbo ? "turbo" : job.note.model), "1");
    if (m.turbo) job.note.turbo = true; else delete job.note.turbo;
    job.ready = true; setProgress(0, "Đang chép lời…", "");
    worker.postMessage({ type: "transcribe", audio: job.audio, language: job.note.lang, start: job.note.done }, [job.audio.buffer]);
    job.audio = null;
  } else if (m.type === "plan") job.note.total = m.total;
  else if (m.type === "lang") job.note.detected = m.lang;
  else if (m.type === "fallback") { localStorage.setItem("nogpu", "1"); delete job.note.turbo; setText("stage", "GPU lỗi, chuyển sang chế độ thường…"); }
  else if (m.type === "chunk") onChunk(m);
  else if (m.type === "done") finish();
  else if (m.type === "error") fail(m.message);
}

async function onChunk(m) {
  localStorage.removeItem("loading"); // đã chép xong một đoạn = máy chạy nổi mô hình này
  const n = job.note;
  n.segments.push(...m.segs); n.done = m.i + 1; n.total = m.total;
  await saveNote(n); // lưu từng đoạn, mất điện/đóng app vẫn còn
  setProgress(n.done / n.total, "Đang chép lời…", `${fmt(m.endSec)} / ${fmt(n.duration)}`);
  const last = m.segs.slice(-2).map((s) => s.t).join(" ");
  if (last) $("live").textContent = "…" + last;
}

async function start(note, file) {
  show("work"); $("workName").textContent = note.name; $("live").textContent = "";
  setProgress(0, "Đang đọc file âm thanh…", ""); keepAwake(true);
  job = { note, ready: false, audio: null };
  try {
    job.audio = await decode(file);
  } catch (e) { return fail("Không đọc được file này. Thử file mp3, m4a hoặc wav khác."); }
  note.duration = job.audio.length / 16000; note.status = "running";
  // Bản thu mà giải mã ra ngắn hơn hẳn thời gian đã thu = iPhone đọc thiếu, chép tiếp sẽ ra chữ trống.
  if (note.recSec > 3 && note.duration < note.recSec * 0.6)
    return fail(`${devName} chỉ đọc được ${fmt(note.duration)} trên ${fmt(note.recSec)} đã thu. File gốc vẫn còn, nghe lại được.`);
  await saveNote(note);
  setProgress(0, localStorage.getItem(cacheKey(note.model)) ? "Đang nạp mô hình…" : "Đang tải mô hình (chỉ lần đầu)…", "");
  localStorage.setItem("loading", note.model);
  newWorker(); worker.postMessage({ type: "load", model: note.model, ios: isIOS || !!localStorage.getItem("nogpu"), turbo: turboOn() });
}

// Dừng giữa chừng (lỗi / bấm Hủy): nếu đang "Chép lại" thì trả lại bản chữ cũ, không để mất.
function stopped(n) {
  if (n.prev) { Object.assign(n, n.prev, { status: "done" }); delete n.prev; } else n.status = "paused";
}

async function finish() {
  const n = job.note; n.status = "done"; delete n.prev; await saveNote(n);
  job = null; keepAwake(false); stopWorker();
  await renderList(); openNote(n.id); toast(n.segments.length ? "Xong rồi!" : "Không nghe ra chữ nào trong bản này");
}

async function fail(msg) {
  localStorage.removeItem("loading");
  const n = job?.note; job = null; keepAwake(false); worker?.terminate(); worker = null;
  if (n) { stopped(n); await saveNote(n); }
  await renderList(); show("home");
  toast("Lỗi: " + msg.slice(0, 120));
}

async function addFile(f, recSec = 0) {
  const note = { id: Date.now().toString(36), name: f.name.replace(/\.[^.]+$/, ""), createdAt: Date.now(), duration: 0, recSec, lang: cfg.lang, model: cfg.model, segments: [], done: 0, total: 0, status: "running" };
  await saveFile(note.id, f); await saveNote(note); start(note, f);
}
$("file").addEventListener("change", (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) addFile(f); });

// ---------- Thu âm ----------
let rec = null;
function stopTracks() { rec?.stream.getTracks().forEach((t) => t.stop()); clearInterval(rec?.tick); }
$("recBtn").onclick = async () => {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return toast("Máy không hỗ trợ thu âm");
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } }); }
  catch { return toast(micHelp); }
  const mime = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128000 });
  rec = { mr, stream, parts: [], t0: Date.now(), discard: false };
  mr.ondataavailable = (e) => e.data.size && rec.parts.push(e.data);
  mr.onstop = () => {
    const r = rec; stopTracks(); rec = null;
    if (r.discard || !r.parts.length) return;
    const type = mr.mimeType || mime || "audio/mp4", ext = type.includes("webm") ? "webm" : "m4a";
    const d = new Date(), p = (x) => String(x).padStart(2, "0");
    addFile(new File(r.parts, `Thu âm ${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}.${p(d.getMinutes())}.${ext}`, { type }), (Date.now() - r.t0) / 1000);
  };
  // Không chia nhỏ (timeslice): trên iPhone, chia mỗi giây tạo ra file MP4 từng mảnh, ghép lại
  // thì Safari chỉ giải mã được một phần -> chép lời ra trống. Thu một lèo, bấm Dừng ra một file hoàn chỉnh.
  mr.start();
  keepAwake(true); show("rec"); $("timer").textContent = "0:00";
  rec.tick = setInterval(() => ($("timer").textContent = fmt((Date.now() - rec.t0) / 1000)), 500);
};
$("stopBtn").onclick = () => rec?.mr.state !== "inactive" && rec.mr.stop();
$("discardBtn").onclick = () => { if (!rec) return; rec.discard = true; rec.mr.stop(); show("home"); };

$("cancelBtn").onclick = async () => {
  localStorage.removeItem("loading");
  const n = job?.note; job = null; keepAwake(false); worker?.terminate(); worker = null;
  if (n) { stopped(n); await saveNote(n); }
  await renderList(); show("home");
};

// ---------- Kéo thả file (Mac / máy tính) + mở file từ Finder (Chrome) ----------
const isMedia = (f) => /^(audio|video)\//.test(f.type) || /\.(m4a|mp3|wav|aac|caf|mp4|mov|ogg|opus|flac|webm)$/i.test(f.name);
let dragN = 0;
const dropOff = () => { dragN = 0; $("dropZone").hidden = true; };
addEventListener("dragenter", (e) => { if (!e.dataTransfer?.types.includes("Files")) return; e.preventDefault(); if (++dragN === 1 && !job && !rec) $("dropZone").hidden = false; });
addEventListener("dragleave", () => { if (--dragN <= 0) dropOff(); });
addEventListener("dragover", (e) => e.preventDefault()); // không cho trình duyệt tự mở file
addEventListener("drop", (e) => {
  e.preventDefault(); dropOff();
  const f = [...(e.dataTransfer?.files || [])].find(isMedia);
  if (!f) return toast("Chỉ nhận file âm thanh hoặc video");
  if (job || rec) return toast("Đang bận, đợi xong rồi thả lại nha");
  $("player").pause(); addFile(f);
});
window.launchQueue?.setConsumer(async ({ files }) => { if (files?.length && !job && !rec) addFile(await files[0].getFile()); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("result").hidden) $("backBtn").click(); });

// ---------- Màn hình kết quả ----------
let cur = null, audioUrl = null;
async function openNote(id) {
  cur = await getNote(id); if (!cur) return show("home");
  sessionStorage.setItem("open", id);
  $("resName").textContent = cur.name;
  $("resMeta").textContent = [when(cur.createdAt), fmt(cur.duration), sizes[id] ? size(sizes[id]) : "", cur.lang === "vi" ? "Tiếng Việt" : "Tự động" + (cur.detected ? ` (${cur.detected})` : ""), MODEL_NAME[cur.model] + (cur.turbo ? " (turbo)" : "")].filter(Boolean).join(" · ");
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  const f = await getFile(id); audioUrl = f ? URL.createObjectURL(f) : ""; $("player").src = audioUrl;
  $("resumeBox").hidden = cur.status === "done";
  $("segs").replaceChildren(...cur.segments.map((s) => {
    const r = document.createElement("div"); r.className = "seg-row";
    const t = document.createElement("div"); t.className = "t"; t.textContent = fmt(s.s); t.onclick = () => { $("player").currentTime = s.s; $("player").play(); };
    const x = document.createElement("div"); x.className = "x"; x.textContent = s.t;
    r.append(t, x); return r;
  }));
  show("result"); window.scrollTo(0, 0);
}
$("backBtn").onclick = () => { $("player").pause(); renderList(); show("home"); };
$("resumeBtn").onclick = async () => { const f = await getFile(cur.id); if (f) { cur.status = "running"; start(cur, f); } else toast("Không còn file âm thanh."); };
$("renameBtn").onclick = async () => {
  const name = prompt("Tên mới", cur.name)?.trim(); if (!name || name === cur.name) return;
  cur.name = name; await saveNote(cur); $("resName").textContent = name; renderList(); toast("Đã đổi tên");
};
// Chép lại từ đầu, theo ngôn ngữ + chất lượng đang chọn ở màn hình chính.
$("redoBtn").onclick = async () => {
  const f = await getFile(cur.id); if (!f) return toast("Không còn file âm thanh.");
  if (!confirm(`Chép lại từ đầu? (${cfg.lang === "vi" ? "Tiếng Việt" : "Tự động"} · ${MODEL_NAME[cfg.model]}) Chữ cũ sẽ bị thay.`)) return;
  $("player").pause();
  const { segments, done, total, lang, model, duration } = cur;
  if (cur.status === "done") cur.prev = { segments, done, total, lang, model, duration };
  Object.assign(cur, { segments: [], done: 0, total: 0, lang: cfg.lang, model: cfg.model, status: "running" });
  delete cur.detected;
  start(cur, f);
};
$("delBtn").onclick = async () => { if (!confirm("Xóa bản này và file âm thanh?")) return; await delNote(cur.id); await renderList(); show("home"); };

// ---------- Xuất ----------
const plain = () => cur.segments.map((s) => s.t).join("\n");
const ts = (x) => { const h = Math.floor(x / 3600), m = Math.floor((x % 3600) / 60), s = Math.floor(x % 60), ms = Math.round((x % 1) * 1000); const p = (v, l = 2) => String(v).padStart(l, "0"); return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`; };
const srt = () => cur.segments.map((s, i) => `${i + 1}\n${ts(s.s)} --> ${ts(Math.max(s.e, s.s + 0.5))}\n${s.t}\n`).join("\n");
async function out(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// Bản chưa có chữ thì báo luôn, khỏi xuất ra file trống.
const hasText = () => (plain().trim() ? true : (toast("Bản này chưa có chữ nào"), false));
$("copyBtn").onclick = async () => { if (!hasText()) return; try { await navigator.clipboard.writeText(plain()); toast("Đã sao chép"); } catch { toast("Không sao chép được"); } };
$("shareBtn").onclick = async () => { if (!hasText()) return; try { await navigator.share({ title: cur.name, text: plain() }); } catch (e) { if (e.name !== "AbortError") toast("Máy không hỗ trợ chia sẻ"); } };
$("txtBtn").onclick = () => hasText() && out(cur.name + ".txt", plain(), "text/plain");
$("srtBtn").onclick = () => hasText() && out(cur.name + ".srt", srt(), "application/x-subrip");

// ---------- Khởi động ----------
renderCfg(); renderList();
const reopen = sessionStorage.getItem("open");
if (reopen) openNote(reopen); else show("home");
// ---------- Tự cập nhật ----------
// Mỗi lần mở app (hoặc quay lại app) đều hỏi có bản mới không. Có thì tự tải lại trang,
// trừ lúc đang thu âm / đang chép lời: khi đó đợi xong việc rồi mới tải lại.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  let hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadSW) return (hadSW = true); // lần cài đầu tiên, không cần tải lại
    if (rec || job) { updatePending = true; toast("Có bản mới, sẽ cập nhật khi xong việc"); }
    else location.reload();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
  });
}
$("updBtn").onclick = async () => {
  toast("Đang kiểm tra cập nhật…");
  try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch {}
  sessionStorage.setItem("checked", "1"); location.reload(); // tải lại = lấy code mới nhất trên mạng
};
navigator.serviceWorker?.ready.then(() => caches.keys()).then((ks) => {
  const v = ks.find((k) => k.startsWith("voicenotes-"));
  if (v) $("ver").textContent = "Phiên bản " + v.replace("voicenotes-", "");
  if (sessionStorage.getItem("checked")) { sessionStorage.removeItem("checked"); toast("Đang dùng bản mới nhất" + (v ? " (" + v.replace("voicenotes-", "") + ")" : "")); }
}).catch(() => {});
