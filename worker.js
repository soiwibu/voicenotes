// Chạy Whisper trong Web Worker để giao diện không bị đơ.
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/+esm";

env.allowLocalModels = false;
env.useBrowserCache = true; // mô hình lưu trong Cache Storage, chỉ tải một lần

const SR = 16000, CHUNK = 30 * SR, SEARCH = 4 * SR;
const MODELS = { tiny: "onnx-community/whisper-tiny", base: "onnx-community/whisper-base" };
let asr = null, loaded = "", device = "";

const post = (m) => self.postMessage(m);

async function hasWebGPU() {
  try { return !!(self.navigator.gpu && (await self.navigator.gpu.requestAdapter())); } catch { return false; }
}

async function load(model) {
  const key = model;
  if (asr && loaded === key) return post({ type: "ready", device });
  const files = {};
  const progress_callback = (p) => {
    if (p.status === "progress" && p.total) {
      files[p.file] = [p.loaded, p.total];
      let l = 0, t = 0;
      for (const [a, b] of Object.values(files)) { l += a; t += b; }
      post({ type: "download", loaded: l, total: t });
    }
  };
  const tryDevice = async (dev) => {
    const opts = dev === "webgpu"
      ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" } }
      : { device: "wasm", dtype: "q8" };
    return pipeline("automatic-speech-recognition", MODELS[model], { ...opts, progress_callback });
  };
  if (await hasWebGPU()) {
    try { asr = await tryDevice("webgpu"); device = "webgpu"; }
    catch (e) { console.warn("WebGPU lỗi, chuyển sang WASM", e); asr = null; }
  }
  if (!asr) { asr = await tryDevice("wasm"); device = "wasm"; }
  loaded = key;
  post({ type: "ready", device });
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

async function transcribe({ audio, language, start }) {
  const chunks = plan(audio);
  post({ type: "plan", total: chunks.length });
  for (let i = start; i < chunks.length; i++) {
    const [s, e] = chunks[i];
    const part = audio.subarray(s, e), off = s / SR, segs = [];
    if (rms(part) > 0.002) {
      const o = { task: "transcribe", return_timestamps: true };
      if (language !== "auto") o.language = language === "vi" ? "vietnamese" : language;
      const r = await asr(part, o);
      for (const c of r.chunks || []) {
        const text = (c.text || "").trim();
        if (!text) continue;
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
    if (data.type === "load") await load(data.model);
    else if (data.type === "transcribe") await transcribe(data);
  } catch (err) {
    post({ type: "error", message: String(err?.message || err) });
  }
};
