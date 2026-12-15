// Chạy Whisper trong Web Worker để giao diện không bị đơ.
import { pipeline, env, LogitsProcessor, LogitsProcessorList } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm";

env.allowLocalModels = false;
env.useBrowserCache = true; // mô hình lưu trong Cache Storage, chỉ tải một lần

const SR = 16000, CHUNK = 30 * SR, SEARCH = 4 * SR;
// tiny/base sai nhiều với tiếng Việt. small (~250 MB, bản q8) chính xác hơn hẳn, chậm hơn ~3 lần.
const MODELS = { tiny: "onnx-community/whisper-tiny", base: "onnx-community/whisper-base", small: "Xenova/whisper-small" };
// Riêng Mac có GPU: "Chính xác" dùng large-v3-turbo (chính xác hơn small nhiều, GPU chạy vẫn nhanh).
const TURBO = "onnx-community/whisper-large-v3-turbo";
let asr = null, loaded = "", device = "";

const post = (m) => self.postMessage(m);

async function gpuAdapter() {
  try { return (self.navigator.gpu && (await self.navigator.gpu.requestAdapter())) || null; } catch { return null; }
}

async function load(model, ios, silent, turbo) {
  const key = model;
  if (asr && loaded === key) return post({ type: "ready", device });
  // Thư viện báo tiến độ cho từng mẩu nhỏ tải về (hàng nghìn lần). Gửi hết sang giao diện
  // làm luồng chính bận liên tục -> giật. Chỉ gửi tối đa ~4 lần/giây, và không cho thanh tụt lùi.
  let files = {}, lastPost = 0, best = 0;
  const progress_callback = (p) => {
    if (p.status === "progress" && p.total) {
      files[p.file] = [p.loaded, p.total];
      const now = Date.now();
      if (now - lastPost < 250 && p.loaded < p.total) return;
      lastPost = now;
      let l = 0, t = 0;
      for (const [a, b] of Object.values(files)) { l += a; t += b; }
      best = Math.max(best, l / t);
      post({ type: "download", loaded: l, total: t, p: best });
    }
  };
  const tryDevice = async (dev) => {
    const opts = dev === "webgpu"
      ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" } }
      : { device: "wasm", dtype: "q8" };
    return pipeline("automatic-speech-recognition", MODELS[model], { ...opts, progress_callback });
  };
  // iPhone/iPad: bỏ WebGPU. Bản WebGPU phải tải bộ mã hóa fp32 to hơn nhiều và tốn RAM;
  // nếu lỗi giữa chừng thì còn tải thêm bản WASM nữa -> dễ đầy bộ nhớ, Safari văng app.
  const gpu = ios ? null : await gpuAdapter();
  // Turbo cần GPU hỗ trợ số thực 16-bit (Mac M1 trở lên có). Lỗi gì cũng lùi về mô hình small như cũ.
  if (gpu && turbo && model === "small" && gpu.features.has("shader-f16")) {
    try {
      asr = await pipeline("automatic-speech-recognition", TURBO, { device: "webgpu", dtype: { encoder_model: "fp16", decoder_model_merged: "q4" }, progress_callback });
      device = "webgpu"; loaded = key;
      if (!silent) post({ type: "ready", device, turbo: true });
      return;
    } catch (e) { console.warn("Turbo lỗi, dùng mô hình small", e); asr = null; files = {}; best = 0; }
  }
  if (gpu) {
    try { asr = await tryDevice("webgpu"); device = "webgpu"; }
    catch (e) { console.warn("WebGPU lỗi, chuyển sang WASM", e); asr = null; files = {}; best = 0; }
  }
  if (!asr) { asr = await tryDevice("wasm"); device = "wasm"; }
  loaded = key;
  if (!silent) post({ type: "ready", device });
}

// WebGPU nạp được nhưng chạy lỗi (vài bản Safari / card đồ họa): chuyển sang WASM rồi chạy lại đúng đoạn đó.
async function run(part, o) {
  try { return await asr(part, o); }
  catch (e) {
    if (device !== "webgpu") throw e;
    console.warn("WebGPU chạy lỗi, chuyển sang WASM", e);
    post({ type: "fallback" });
    const m = loaded;
    try { await asr.dispose(); } catch {}
    asr = null; loaded = "";
    await load(m, true, true);
    return asr(part, o);
  }
}

// Cắt chỗ im lặng nhất trong 4 giây cuối của mỗi đoạn 30 giây, để không cắt giữa từ.
function plan(a) {
  const out = []; let s = 0;
  while (s < a.length) {
    let e = Math.min(s + CHUNK, a.length);
    if (e < a.length) {
      const frame = SR / 20; let best = e, bestE = Infinity;
      for (let p = e - SEARCH; p < e - frame; p += frame) {
        let sum = 0; for (let i = p; i < p + frame; i++) sum += a[i] * a[i];
        if (sum < bestE) { bestE = sum; best = p + frame / 2; }
      }
      e = Math.round(best);
    }
    out.push([s, e]); s = e;
  }
  return out;
}

function rms(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / (a.length || 1)); }

// Chặn ký hiệu không phải lời nói (♪, [, (...). Whisper gốc có bước này, thư viện chưa làm.
class Suppress extends LogitsProcessor {
  constructor(ids) { super(); this.ids = ids; }
  _call(input_ids, logits) { for (let i = 0; i < input_ids.length; i++) { const d = logits[i].data; for (const t of this.ids) d[t] = -Infinity; } return logits; }
}
// Chỉ cho chọn token ngôn ngữ: dùng để nhận ra bản thu đang nói tiếng gì.
class OnlyLang extends LogitsProcessor {
  constructor(ids) { super(); this.ids = ids; }
  _call(input_ids, logits) { for (let i = 0; i < input_ids.length; i++) { const d = logits[i].data, keep = this.ids.map((t) => d[t]); d.fill(-Infinity); this.ids.forEach((t, k) => (d[t] = keep[k])); } return logits; }
}
const procs = (...p) => { const l = new LogitsProcessorList(); l.extend(p); return l; };

// "Tự động": thư viện chưa biết tự nhận ngôn ngữ, để trống là nó coi mọi thứ là tiếng Anh
// (tiếng Việt bị dịch/phiên âm sai bét). Nên tự đoán một lần trên đoạn có tiếng đầu tiên, rồi dùng cho cả bài.
async function detectLang(part) {
  const gc = asr.model.generation_config, map = gc.lang_to_id || {};
  const ids = Object.values(map); if (!ids.length) return null;
  const { input_features } = await asr.processor(part);
  const out = await asr.model.generate({ inputs: input_features, decoder_input_ids: [gc.decoder_start_token_id], max_new_tokens: 1, logits_processor: procs(new OnlyLang(ids)) });
  const id = Number(out.tolist()[0].at(-1));
  const tok = Object.keys(map).find((k) => map[k] === id);
  return tok ? tok.slice(2, -2) : null;
}

// Mô hình nhỏ hay bị "kẹt" lặp một câu mãi, hoặc bịa câu chào kênh YouTube ở chỗ im lặng.
const looped = (t) => /(.{3,}?)(?:\s*\1){3,}/.test(t) || (() => { const w = t.split(/\s+/); return w.length >= 24 && new Set(w).size / w.length < 0.3; })();
const junk = /ghiền mì gõ|hãy subscribe|subscribe cho kênh|đăng ký kênh để|la la school|amara\.org/i;

async function recognize(part, o) {
  const sup = asr.model.generation_config.suppress_tokens || [];
  let r = await run(part, { ...o, logits_processor: procs(new Suppress(sup)) });
  const text = (r.chunks || []).map((c) => c.text).join(" ");
  // Bị lặp thì chép lại đoạn đó, cấm lặp cụm 5 từ.
  if (looped(text)) r = await run(part, { ...o, no_repeat_ngram_size: 5, logits_processor: procs(new Suppress(sup)) });
  return r;
}

async function transcribe({ audio, language, start }) {
  const chunks = plan(audio);
  post({ type: "plan", total: chunks.length });
  let lang = language === "auto" ? null : language;
  for (let i = start; i < chunks.length; i++) {
    const [s, e] = chunks[i];
    const part = audio.subarray(s, e), off = s / SR, segs = [];
    if (rms(part) > 0.0008) {
      if (!lang) { lang = (await detectLang(part).catch(() => null)) || "vi"; post({ type: "lang", lang }); }
      const r = await recognize(part, { task: "transcribe", return_timestamps: true, language: lang });
      for (const c of r.chunks || []) {
        const text = (c.text || "").trim();
        if (!text || junk.test(text)) continue;
        const t0 = c.timestamp?.[0] ?? 0, t1 = c.timestamp?.[1] ?? (e - s) / SR;
        segs.push({ s: +(off + t0).toFixed(2), e: +(off + t1).toFixed(2), t: text });
      }
    }
    post({ type: "chunk", i, total: chunks.length, segs, endSec: e / SR });
  }
  post({ type: "done" });
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === "load") await load(data.model, data.ios, false, data.turbo);
    else if (data.type === "transcribe") await transcribe(data);
    else if (data.type === "dispose") { await asr?.dispose(); asr = null; loaded = ""; post({ type: "disposed" }); }
  } catch (err) {
    post({ type: "error", message: String(err?.message || err) });
  }
};
