import type { Segment, Transcript, Word } from "../lib/types";
import { MODELS, MODEL_OF, codeFor, langLabel } from "../lib/models";

export type WorkerRequest =
  | { type: "transcribe"; pcm: ArrayBuffer; language: string; threads?: number }
  | { type: "record-start"; language: string }
  | { type: "record-audio"; pcm: ArrayBuffer }
  | { type: "record-stop" }
  | { type: "cancel" };

export type WorkerResponse =
  | { type: "info"; text: string }
  | { type: "status"; stage: "loading-model" | "transcribing"; progress: number }
  | { type: "partial"; text: string }
  | { type: "live"; text: string }
  | { type: "record-ready" }
  | { type: "record-done"; draft: Transcript }
  | {
      type: "done";
      transcript: Transcript;
      modelFile: string;
      lang: string;
    }
  | { type: "error"; message: string };

const post = (res: WorkerResponse) => (self as unknown as Worker).postMessage(res);
const postInfo = (text: string) => post({ type: "info", text });
const now = () => performance.now() / 1000;

const BEAM = 1;
const CHUNK_SAMPLES = 80000;
const MODEL_CACHE = "tinyscribe-models-v1";
const HF_BASE = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/";
const GHPAGES_BASE = "https://dkaraush.github.io/tinyasr/models/";

const HELPER_SRC = `
onmessage = ev => {
  const w = ev.data;
  const e = new WebAssembly.Instance(w.mod, { env: { memory: w.memory, now: () => performance.now() / 1000, parallel_for: () => { throw new Error("nested parallel step"); } } }).exports;
  e.__stack_pointer.value = w.top; e.__wasm_init_tls(w.tls);
  postMessage("up");
  const ctl = w.ctl, runTask = e[w.name + "_web_task"]; let seen = 0;
  for (;;) {
    for (let k = 0; Atomics.load(ctl, 0) === seen; k++) if (k > w.spin) Atomics.wait(ctl, 0, seen);
    seen = Atomics.load(ctl, 0);
    const n = ctl[1], task = ctl[4], ctx = ctl[5];
    for (;;) { const i = Atomics.add(ctl, 2, 1); if (i >= n) break; runTask(task, ctx, i); }
    Atomics.add(ctl, 3, 1); Atomics.notify(ctl, 3);
  }
};
`;

type Ptr = [number, number];

type TinyasrExports = {
  memory: WebAssembly.Memory;
  tinyasr_alloc(n: number): number;
  tinyasr_dealloc(p: number, n: number): void;
  tinyasr_load(
    model: number, modelLen: number, vad: number, vadLen: number, err: number, errLen: number
  ): number;
  tinyasr_set_para(m: number, para: number, paraLen: number, err: number, errLen: number): void;
  tinyasr_set_parallel_for(m: number, fn: number, a: number, b: number): void;
  tinyasr_web_parallel_for(): number;
  tinyasr_file_new(m: number, lang: number, beam: number, err: number, errLen: number): number;
  tinyasr_file_push(f: number, pcm: number, len: number): void;
  tinyasr_file_next(f: number): number;
  tinyasr_file_finish(f: number): void;
  tinyasr_file_position(f: number): number;
  tinyasr_file_lang(f: number): number;
  tinyasr_file_free(f: number): void;
  tinyasr_clock(): number;
  tinyasr_session_new(
    m: number, lang: number, clock: number, beam: number, flags: number, err: number, errLen: number
  ): number;
  tinyasr_session_push(s: number, pcm: number, len: number): number;
  tinyasr_session_finish(s: number): number;
  tinyasr_session_free(s: number): void;
  tinylid_alloc(n: number): number;
  tinylid_dealloc(p: number, n: number): void;
  tinylid_load(p: number, len: number): number;
  tinylid_num_languages(h: number): number;
  tinylid_language(h: number, i: number): number;
  tinylid_predict(h: number, a: number, len: number, rate: number, flags: number, o: number): number;
  [key: string]: unknown;
};

type Engine = {
  ex: TinyasrExports;
  mem: () => Uint8Array;
  modelPtr: number | null;
  modelFile: string | null;
};

type LidEngine = {
  ex: TinyasrExports;
  mem: () => Uint8Array;
  handle: number;
  langs: string[];
};

let engine: Engine | null = null;
let lidEngine: LidEngine | null = null;

// ---- shared-memory parallel engine (ported from the tinyasr web demo) ----

let MEM: WebAssembly.Memory;
let H = 0;
let ctl: Int32Array | null = null;
let runTask: ((task: number, ctx: number, i: number) => void) | null = null;
const SPIN = 2000;

const mem = () => new Uint8Array(MEM.buffer);

function parallel_for(n: number, task: number, ctx: number) {
  if (!ctl || !runTask) throw new Error("parallel engine not ready");
  ctl[1] = n; ctl[4] = task; ctl[5] = ctx; Atomics.store(ctl, 2, 0); Atomics.store(ctl, 3, 0);
  Atomics.add(ctl, 0, 1); Atomics.notify(ctl, 0);
  for (;;) {
    const i = Atomics.add(ctl, 2, 1);
    if (i >= n) break;
    runTask(task, ctx, i);
  }
  for (let k = 0, done; (done = Atomics.load(ctl, 3)) < H; k++) if (k > SPIN) Atomics.wait(ctl, 3, done, 1);
}

async function instantiate(
  m: { wasm: ArrayBuffer; mt: ArrayBuffer | null; helper: string; threads: number },
  name: string
): Promise<TinyasrExports> {
  if (m.mt && m.threads > 1 && (self as unknown as { crossOriginIsolated: boolean }).crossOriginIsolated
    && typeof SharedArrayBuffer === "function") {
    const helpers: Worker[] = [];
    let srcUrl: string | undefined;
    try {
      MEM = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true });
      ctl = new Int32Array(new SharedArrayBuffer(64));
      const mod = new WebAssembly.Module(m.mt);
      const ex = new WebAssembly.Instance(mod, {
        env: { memory: MEM, now, parallel_for },
      }).exports as unknown as TinyasrExports & { [k: string]: any };
      runTask = ex[name + "_web_task"] as (task: number, ctx: number, i: number) => void;
      if (!runTask) throw new Error("not a threaded build");
      const STACK = 1 << 20;
      const alloc = ex[name + "_alloc"] as (n: number) => number;
      srcUrl = URL.createObjectURL(new Blob([m.helper], { type: "text/javascript" }));
      await new Promise<void>((resolve, reject) => {
        let up = 0;
        const timeout = setTimeout(() => reject(new Error("helper startup timed out")), 10000);
        const fail = (e: ErrorEvent | MessageEvent) => { e.preventDefault(); reject(e); };
        for (let k = 1; k < m.threads; k++) {
          const w = new Worker(srcUrl!);
          helpers.push(w);
          w.onerror = fail;
          w.onmessageerror = fail;
          w.onmessage = () => {
            if (++up === m.threads - 1) {
              clearTimeout(timeout);
              resolve();
            }
          };
          w.postMessage({
            mod, name, memory: MEM, ctl,
            top: alloc(STACK) + STACK,
            tls: alloc((ex as unknown as { __tls_size: { value: number } }).__tls_size.value),
            spin: SPIN,
          });
        }
      });
      H = helpers.length;
      for (const w of helpers) w.onerror = w.onmessageerror = w.onmessage = null;
      return ex;
    } catch (err) {
      helpers.forEach((w) => w.terminate());
      runTask = null;
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(name + ": using one thread", err);
      postInfo(`multi-thread failed, falling back to single-thread: ${reason}`);
    } finally {
      if (srcUrl) URL.revokeObjectURL(srcUrl);
    }
  }
  const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), { env: { now } }).exports as unknown as TinyasrExports;
  MEM = ex.memory;
  H = 0;
  return ex;
}

async function pickWasm(name: string): Promise<ArrayBuffer | null> {
  for (const suffix of ["-relaxed", ""]) {
    try {
      const b = await (await fetch(`/tinyasr/${name}${suffix}.wasm`)).arrayBuffer();
      if (WebAssembly.validate(b)) return b;
    } catch {
      /* try next */
    }
  }
  return null;
}

function str(memFn: () => Uint8Array, p: number): string {
  if (!p) return "";
  const m = memFn();
  let e = p;
  while (m[e]) e++;
  return new TextDecoder().decode(m.slice(p, e));
}

function gunzipMaybe(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (b[0] !== 0x1f || b[1] !== 0x8b) return Promise.resolve(buf);
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

async function fetchWithProgress(url: string, onProgress: (got: number, total: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status} ${r.statusText}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const reader = r.body!.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress(got, total);
  }
  const out = new Uint8Array(got);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out.buffer;
}

const UA = (self as unknown as { navigator?: { userAgent?: string } }).navigator?.userAgent ?? "";
const isEdge = /\bEdg\//.test(UA);
const autoThreads = isEdge
  ? 1
  : (self as unknown as { crossOriginIsolated: boolean }).crossOriginIsolated
    && typeof SharedArrayBuffer === "function"
    ? Math.min(4, (self as unknown as { navigator: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency || 1)
    : 1;

async function ensureEngine(threadsOverride?: number): Promise<Engine> {
  if (engine) return engine;

  const threads = Math.max(1, Math.min(4, threadsOverride ?? autoThreads));

  const wasm = await pickWasm("tinyasr");
  if (!wasm) throw new Error("could not load tinyasr wasm build");
  const mt = threads > 1 ? await pickWasm("tinyasr-mt") : null;

  const ex = await instantiate({ wasm, mt, helper: HELPER_SRC, threads }, "tinyasr");
  postInfo(`engine: ${H + 1} thread${H ? "s" : ""}${mt ? " (multi-thread)" : " (single-thread)"}${isEdge ? " — Edge: default single-thread" : ""}`);

  const memFn = mem;
  engine = { ex, mem: memFn, modelPtr: null, modelFile: null };
  return engine;
}

async function loadVadPara(): Promise<{ vad: Uint8Array; para: Uint8Array }> {
  const vad = new Uint8Array(await gunzipMaybe(await (await fetch("/tinyasr/silero_vad.onnx.gz")).arrayBuffer()));
  const para = new Uint8Array(await gunzipMaybe(await (await fetch("/tinyasr/tinypar.tpar.gz")).arrayBuffer()));
  return { vad, para };
}

async function ensureModel(eng: Engine, file: string): Promise<number> {
  if (eng.modelPtr && eng.modelFile === file) return eng.modelPtr;
  if (eng.modelPtr) throw new Error("model mismatch: one worker loads one model only");

  const { ex } = eng;
  const put = (b: Uint8Array): Ptr => {
    const p = ex.tinyasr_alloc(b.length);
    eng.mem().set(b, p);
    return [p, b.length];
  };
  const free = (ptr: Ptr) => ex.tinyasr_dealloc(ptr[0], ptr[1]);

  post({ type: "status", stage: "loading-model", progress: 1 });
  const { vad, para } = await loadVadPara();

  const modelBytes = new Uint8Array(await loadModelBytes(file));
  const tLoad = performance.now();
  const a = put(modelBytes);
  const v = put(vad);
  const err = ex.tinyasr_alloc(256);
  eng.mem()[err] = 0;
  const modelPtr = ex.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a);
  free(v);
  const e = str(eng.mem, err);
  ex.tinyasr_dealloc(err, 256);
  if (!modelPtr) throw new Error(e || "could not load model");
  postInfo(`model ${file} loaded in ${(performance.now() - tLoad).toFixed(0)}ms`);

  const pb = put(para);
  const pe = ex.tinyasr_alloc(256);
  ex.tinyasr_set_para(modelPtr, pb[0], pb[1], pe, 256);
  free(pb);
  ex.tinyasr_dealloc(pe, 256);
  if (H) ex.tinyasr_set_parallel_for(modelPtr, ex.tinyasr_web_parallel_for(), 0, H + 1);

  eng.modelPtr = modelPtr;
  eng.modelFile = file;
  return modelPtr;
}

async function loadModelBytes(file: string): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(MODEL_CACHE);
    const hit = await cache.match(file);
    if (hit) {
      postInfo(`model ${file} from browser cache`);
      return hit.arrayBuffer();
    }
  } catch {
    cache = null;
  }

  const sources = [HF_BASE + file + ".gz", GHPAGES_BASE + file + ".gz"];
  let lastErr: unknown = null;
  for (const url of sources) {
    try {
      const buf = await gunzipMaybe(
        await fetchWithProgress(url, (got, total) => {
          post({ type: "status", stage: "loading-model", progress: total > 0 ? got / total : 0 });
        })
      );
      if (cache) {
        await cache.put(file, new Response(buf.slice(0))).catch(() => undefined);
      }
      return buf;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("could not download model");
}

// ---- tinylid (deteksi bahasa lisan; instance wasm terpisah, memori sendiri) ----

async function ensureLid(): Promise<LidEngine> {
  if (lidEngine) return lidEngine;

  const wasm = await pickWasm("tinyasr");
  if (!wasm) throw new Error("could not load tinyasr wasm build");
  const ex = new WebAssembly.Instance(new WebAssembly.Module(wasm), { env: { now } }).exports as unknown as TinyasrExports;
  const memFn = () => new Uint8Array(ex.memory.buffer);

  const bin = new Uint8Array(await gunzipMaybe(await (await fetch("/tinyasr/tinylid.bin.gz")).arrayBuffer()));
  const p = ex.tinylid_alloc(bin.length);
  memFn().set(bin, p);
  const handle = ex.tinylid_load(p, bin.length);
  ex.tinylid_dealloc(p, bin.length);
  if (!handle) throw new Error("could not load tinylid");

  const n = ex.tinylid_num_languages(handle);
  const langs: string[] = [];
  for (let i = 0; i < n; i++) langs.push(str(memFn, ex.tinylid_language(handle, i)));

  lidEngine = { ex, mem: memFn, handle, langs };
  return lidEngine;
}

// hanya bagian audio yang jelas speech (frame > noise floor + 12 dB), seperti demo tinyasr
function speechOnly(a: Float32Array): Float32Array {
  const hop = 480;
  const nf = Math.floor(a.length / hop);
  if (!nf) return a.subarray(0, 0);
  const db = new Float32Array(nf);
  for (let f = 0; f < nf; f++) {
    let e = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) e += a[i] * a[i];
    db[f] = 10 * Math.log10(e / hop + 1e-12);
  }
  const floor = [...db].sort((x, y) => x - y)[Math.floor(nf * 0.1)];
  const thr = Math.max(floor + 12, -55);
  const pad = Math.round(0.2 / 0.03);
  const keep = new Uint8Array(nf);
  for (let f = 0; f < nf; f++) {
    if (db[f] > thr) {
      for (let g = Math.max(0, f - pad); g <= Math.min(nf - 1, f + pad); g++) keep[g] = 1;
    }
  }
  const out = new Float32Array(keep.reduce((s, k) => s + k, 0) * hop);
  let o = 0;
  for (let f = 0; f < nf; f++) {
    if (keep[f]) {
      out.set(a.subarray(f * hop, (f + 1) * hop), o);
      o += hop;
    }
  }
  return out;
}

async function detectLanguage(pcm: Float32Array): Promise<string | null> {
  const lid = await ensureLid();
  const sp = speechOnly(pcm);
  const clip = sp.subarray(0, Math.min(sp.length, 10 * 16000));
  if (clip.length < 2 * 16000) {
    postInfo("language detection: speech too short, using default Indonesian");
    return null;
  }

  const ex = lid.ex;
  const a = ex.tinylid_alloc(clip.length * 4);
  const o = ex.tinylid_alloc(lid.langs.length * 4);
  new Float32Array(ex.memory.buffer, a, clip.length).set(clip);
  const rc = ex.tinylid_predict(lid.handle, a, clip.length, 16000, 0, o);
  const probs = new Float32Array(ex.memory.buffer, o, lid.langs.length).slice();
  ex.tinylid_dealloc(a, clip.length * 4);
  ex.tinylid_dealloc(o, lid.langs.length * 4);

  if (rc !== 0) return null;
  const top = [...probs]
    .map((p, i) => ({ lang: lid.langs[i], p }))
    .sort((x, y) => y.p - x.p)
    .slice(0, 5);
  postInfo(
    "language detection: " +
      top.map((t) => `${langLabel(t.lang)} ${Math.round(100 * t.p)}%`).join(" · ")
  );
  const best = top[0];
  if (best.lang === "other" || best.p < 0.6) return null;
  return best.lang;
}

// ---- transkripsi ----

type RawWord = { text: string; start: number; end: number; join?: number };

async function resolveModel(language: string, pcm: Float32Array): Promise<{ file: string; code: string; lang: string }> {
  if (language && language !== "auto") {
    const idx = MODEL_OF[language];
    if (idx !== undefined) {
      const model = MODELS[idx];
      return { file: model.file, code: codeFor(model, language), lang: language };
    }
    postInfo(`language "${language}" not recognized, using auto-detect`);
  }

  const detected = await detectLanguage(pcm);
  if (detected && MODEL_OF[detected] !== undefined) {
    const model = MODELS[MODEL_OF[detected]];
    return { file: model.file, code: codeFor(model, detected), lang: detected };
  }
  postInfo("language uncertain, using default Indonesian");
  return { file: "id-ms.tzf", code: "id", lang: "id" };
}

async function transcribe(
  pcmIn: Float32Array,
  language: string,
  threadsOverride?: number
): Promise<{ transcript: Transcript; modelFile: string; lang: string }> {
  const eng = await ensureEngine(threadsOverride);
  const { ex } = eng;
  const totalSec = pcmIn.length / 16000;

  const resolved = await resolveModel(language, pcmIn);
  const modelPtr = await ensureModel(eng, resolved.file);

  const cstr = (s: string): Ptr => {
    const b = new TextEncoder().encode(s + "\0");
    const p = ex.tinyasr_alloc(b.length);
    eng.mem().set(b, p);
    return [p, b.length];
  };

  const err = ex.tinyasr_alloc(512);
  eng.mem()[err] = 0;
  const l = cstr(resolved.code || "id");
  const f = ex.tinyasr_file_new(modelPtr, l[0], BEAM, err, 512);
  const errMsg = str(eng.mem, err);
  ex.tinyasr_dealloc(err, 512);
  ex.tinyasr_dealloc(l[0], l[1]);
  if (!f) throw new Error(errMsg || "could not start recognition");

  const words: Word[] = [];
  const breaks = new Set<number>();
  const committedText: string[] = [];

  const drain = () => {
    for (let r; (r = ex.tinyasr_file_next(f)); ) {
      const parsed = JSON.parse(str(eng.mem, r)) as RawWord[] | { words?: RawWord[] };
      const evWords = Array.isArray(parsed) ? parsed : parsed.words ?? [];
      if (evWords.length > 0) {
        for (const w of evWords) {
          if (w.text === "\n" || w.text === "\n\n") {
            if (words.length > 0) breaks.add(words.length);
            continue;
          }
          words.push({ w: w.text, s: w.start, e: w.end });
        }
        committedText.push(...evWords.filter((w) => w.text !== "\n" && w.text !== "\n\n").map((w) => w.text));
        post({ type: "partial", text: committedText.join(" ") });
      }
      const pos = ex.tinyasr_file_position(f);
      post({ type: "status", stage: "transcribing", progress: totalSec > 0 ? Math.min(1, pos / totalSec) : 1 });
    }
  };

  for (let off = 0; off < pcmIn.length; off += CHUNK_SAMPLES) {
    const ch = pcmIn.subarray(off, Math.min(off + CHUNK_SAMPLES, pcmIn.length));
    const p = ex.tinyasr_alloc(ch.length * 4);
    new Float32Array(MEM.buffer, p, ch.length).set(ch);
    const tChunk = performance.now();
    try {
      ex.tinyasr_file_push(f, p, ch.length);
    } finally {
      ex.tinyasr_dealloc(p, ch.length * 4);
    }
    drain();
    const pos = ex.tinyasr_file_position(f);
    post({ type: "status", stage: "transcribing", progress: totalSec > 0 ? Math.min(1, pos / totalSec) : 1 });
    const chunkMs = performance.now() - tChunk;
    postInfo(`chunk ${off / CHUNK_SAMPLES + 1}/${Math.ceil(pcmIn.length / CHUNK_SAMPLES)}: ${chunkMs.toFixed(0)}ms`);
  }
  ex.tinyasr_file_finish(f);
  drain();
  const heardLang = str(eng.mem, ex.tinyasr_file_lang(f));
  ex.tinyasr_file_free(f);

  const segments: Segment[] = [];
  let current: Word[] = [];
  const flush = () => {
    if (current.length === 0) return;
    segments.push({
      text: current.map((w) => w.w).join(" "),
      start: current[0].s,
      end: current[current.length - 1].e,
    });
    current = [];
  };
  words.forEach((w, i) => {
    current.push(w);
    if (breaks.has(i + 1) || /[.!?。！？]$/.test(w.w) || current.length >= 25) flush();
  });
  flush();

  return {
    transcript: {
      text: segments.map((s) => s.text).join("\n\n"),
      words,
      segments,
    },
    modelFile: resolved.file,
    lang: heardLang || resolved.lang,
  };
}

// ---- live recording (streaming session) ----

let session: number | null = null;
let liveWords: Word[] = [];
let liveBreaks = new Set<number>();
let liveCommittedText: string[] = [];
let livePartialText = "";

function pushLiveWords(raw: RawWord[]) {
  for (const w of raw) {
    if (w.text === "\n" || w.text === "\n\n") {
      if (liveWords.length > 0) liveBreaks.add(liveWords.length);
      continue;
    }
    liveWords.push({ w: w.text, s: w.start, e: w.end });
    liveCommittedText.push(w.text);
  }
}

function postLive() {
  const suffix = livePartialText ? (liveCommittedText.length ? " " : "") + livePartialText : "";
  post({ type: "live", text: liveCommittedText.join(" ") + suffix });
}

function handleLiveEvents(raw: unknown) {
  const ev = raw as { type: string; words?: RawWord[]; open?: RawWord[]; tail?: RawWord[] }[];
  if (!Array.isArray(ev)) return;
  for (const e of ev) {
    if (e.type === "commit" && e.words) {
      pushLiveWords(e.words);
      livePartialText = "";
    } else if (e.type === "replace" && e.words) {
      liveWords = [];
      liveBreaks.clear();
      liveCommittedText = [];
      livePartialText = "";
      pushLiveWords(e.words);
    } else if (e.type === "partial" && (e.open || e.tail)) {
      livePartialText = [...(e.open ?? []), ...(e.tail ?? [])]
        .map((w) => w.text)
        .filter((t) => t !== "\n" && t !== "\n\n")
        .join(" ");
    }
  }
  postLive();
}

function liveDraft(): Transcript {
  const segments: Segment[] = [];
  let current: Word[] = [];
  const flush = () => {
    if (current.length === 0) return;
    segments.push({
      text: current.map((w) => w.w).join(" "),
      start: current[0].s,
      end: current[current.length - 1].e,
    });
    current = [];
  };
  liveWords.forEach((w, i) => {
    current.push(w);
    if (liveBreaks.has(i + 1) || /[.!?。！？]$/.test(w.w) || current.length >= 25) flush();
  });
  flush();

  return {
    text: segments.map((s) => s.text).join("\n\n"),
    words: liveWords,
    segments,
  };
}

async function handleRecordStart(language: string) {
  const eng = await ensureEngine();
  const { ex } = eng;

  const langKey = MODEL_OF[language] !== undefined ? language : "id";
  const model = MODELS[MODEL_OF[langKey]];
  const code = codeFor(model, langKey);
  const modelPtr = await ensureModel(eng, model.file);

  const b = new TextEncoder().encode(code + "\0");
  const lp = ex.tinyasr_alloc(b.length);
  eng.mem().set(b, lp);
  const err = ex.tinyasr_alloc(512);
  eng.mem()[err] = 0;
  session = ex.tinyasr_session_new(modelPtr, lp, ex.tinyasr_clock(), BEAM, 0, err, 512);
  const errMsg = str(eng.mem, err);
  ex.tinyasr_dealloc(err, 512);
  ex.tinyasr_dealloc(lp, b.length);
  if (!session) throw new Error(errMsg || "could not start live session");

  liveWords = [];
  liveBreaks.clear();
  liveCommittedText = [];
  livePartialText = "";
  post({ type: "record-ready" });
}

function handleRecordAudio(pcmBuf: ArrayBuffer) {
  if (!session) return;
  const eng = engine!;
  const { ex } = eng;
  const ch = new Float32Array(pcmBuf);
  const p = ex.tinyasr_alloc(ch.length * 4);
  new Float32Array(MEM.buffer, p, ch.length).set(ch);
  try {
    const r = ex.tinyasr_session_push(session, p, ch.length);
    if (r) handleLiveEvents(JSON.parse(str(eng.mem, r)));
  } finally {
    ex.tinyasr_dealloc(p, ch.length * 4);
  }
}

function handleRecordStop() {
  if (!session) return;
  const eng = engine!;
  const { ex } = eng;
  const r = ex.tinyasr_session_finish(session);
  if (r) handleLiveEvents(JSON.parse(str(eng.mem, r)));
  ex.tinyasr_session_free(session);
  session = null;
  livePartialText = "";
  postLive();
  post({ type: "record-done", draft: liveDraft() });
}

self.addEventListener("message", async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "cancel") return;

  try {
    if (msg.type === "transcribe") {
      const pcm = new Float32Array(msg.pcm);
      const result = await transcribe(pcm, msg.language, msg.threads);
      post({
        type: "done",
        transcript: result.transcript,
        modelFile: result.modelFile,
        lang: result.lang,
      });
    } else if (msg.type === "record-start") {
      await handleRecordStart(msg.language);
    } else if (msg.type === "record-audio") {
      handleRecordAudio(msg.pcm);
    } else if (msg.type === "record-stop") {
      handleRecordStop();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: "error", message });
  }
});
