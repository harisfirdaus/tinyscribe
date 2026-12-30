import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { MODELS, langLabel } from "../lib/models";
import type { Transcript } from "../lib/types";
import type { WorkerResponse } from "../worker/transcribe.worker";

type Phase = "idle" | "requesting" | "recording" | "saving" | "refining" | "done" | "error";

function concatPcm(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Float32Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function fmtClock(s: number): string {
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export default function RecorderCard({ onSaved }: { onSaved: () => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [liveText, setLiveText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [refineProgress, setRefineProgress] = useState(0);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState("id");

  const workerRef = useRef<Worker | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pcmRef = useRef<Float32Array[]>([]);
  const pendingRef = useRef<Float32Array[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const secondsRef = useRef(0);
  const readyRef = useRef(false);
  const draftRef = useRef<Transcript | null>(null);
  const idRef = useRef<string | null>(null);
  const mimeRef = useRef("audio/webm");

  const cleanupAudio = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (ctxRef.current) {
      void ctxRef.current.close();
      ctxRef.current = null;
    }
  };

  const hardReset = () => {
    cleanupAudio();
    workerRef.current?.terminate();
    workerRef.current = null;
    readyRef.current = false;
    draftRef.current = null;
    idRef.current = null;
    chunksRef.current = [];
    pcmRef.current = [];
    pendingRef.current = [];
  };

  useEffect(() => () => hardReset(), []);

  const doSave = async () => {
    const blob = new Blob(chunksRef.current, { type: mimeRef.current });
    const ext = mimeRef.current.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `recording-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`, {
      type: mimeRef.current,
    });

    try {
      setPhase("saving");
      const { id } = await api.createUpload(file);
      idRef.current = id;
      await api.uploadAudio(id, file);
      await api.complete(id, secondsRef.current);

      const draft = draftRef.current;
      if (draft && draft.words.length > 0) {
        await api.saveTranscript(id, {
          text: draft.text,
          words: draft.words,
          segments: draft.segments,
          duration_s: secondsRef.current,
          model_version: "live-draft",
        });
      }
      onSaved();
      setPhase("refining");

      const worker = workerRef.current!;
      worker.postMessage({ type: "transcribe", pcm: concatPcm(pcmRef.current).buffer, language: lang });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
      hardReset();
    }
  };

  const maybeSave = () => {
    if (draftRef.current && chunksRef.current.length > 0) void doSave();
  };

  const onWorkerMessage = (event: MessageEvent<WorkerResponse>) => {
    const msg = event.data;
    if (msg.type === "record-ready") {
      readyRef.current = true;
      for (const ch of pendingRef.current) {
        workerRef.current!.postMessage({ type: "record-audio", pcm: ch.buffer });
      }
      pendingRef.current = [];
      recorderRef.current?.start(1000);
      setPhase("recording");
      timerRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
      }, 1000);
    } else if (msg.type === "live") {
      setLiveText(msg.text);
    } else if (msg.type === "record-done") {
      draftRef.current = msg.draft;
      maybeSave();
    } else if (msg.type === "status") {
      if (msg.stage === "transcribing") setRefineProgress(msg.progress);
    } else if (msg.type === "done") {
      const id = idRef.current;
      if (id) {
        void api
          .saveTranscript(id, {
            text: msg.transcript.text,
            words: msg.transcript.words,
            segments: msg.transcript.segments,
            duration_s: secondsRef.current,
            model_version: msg.modelFile.replace(".tzf", ""),
          })
          .then(() => api.saveMeta(id, { language: msg.lang }))
          .then(() => {
            setPhase("done");
            setSavedId(id);
            onSaved();
            hardReset();
          })
          .catch((e) => {
            setError(e instanceof Error ? e.message : String(e));
            setPhase("error");
            hardReset();
          });
      }
    } else if (msg.type === "error") {
      setError(msg.message);
      setPhase("error");
      cleanupAudio();
    }
  };

  const start = async () => {
    setError(null);
    setLiveText("");
    setSeconds(0);
    secondsRef.current = 0;
    setPhase("requesting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const worker = new Worker(new URL("../worker/transcribe.worker.ts", import.meta.url), {
        type: "module",
      });
      workerRef.current = worker;
      worker.onmessage = onWorkerMessage;
      worker.postMessage({ type: "record-start", language: lang === "auto" ? "id" : lang });

      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find(
        (t) => "MediaRecorder" in window && MediaRecorder.isTypeSupported(t)
      );
      if (!mime) throw new Error("MediaRecorder is not supported in this browser");
      mimeRef.current = mime.split(";")[0];
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      recorderRef.current = recorder;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => maybeSave();

      const ctx = new AudioContext({ sampleRate: 16000 });
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => {
        const ch = e.inputBuffer.getChannelData(0);
        const copy = new Float32Array(ch);
        pcmRef.current.push(copy);
        if (readyRef.current && workerRef.current) {
          workerRef.current.postMessage({ type: "record-audio", pcm: copy.buffer });
        } else {
          pendingRef.current.push(copy);
        }
      };
      source.connect(node);
      const silent = ctx.createGain();
      silent.gain.value = 0;
      node.connect(silent);
      silent.connect(ctx.destination);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase("error");
      hardReset();
    }
  };

  const stop = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    readyRef.current = false;
    workerRef.current?.postMessage({ type: "record-stop" });
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    cleanupAudio();
  };

  return (
    <div className="card" style={{ marginBottom: 24 }}>
      {phase === "idle" || phase === "error" ? (
        <div className="upload-row">
          <button type="button" className="primary" onClick={() => void start()}>
            <span style={{ color: "var(--err)", marginRight: 6 }}>●</span> Record
          </button>
          <select
            className="lang-select"
            style={{ minWidth: 220 }}
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            aria-label="Language"
          >
            {MODELS.map((m) => (
              <optgroup key={m.file} label={m.name}>
                {m.langs.map((l) => (
                  <option key={l} value={l}>
                    {langLabel(l)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="muted">live transcription, saved on stop</span>
        </div>
      ) : null}

      {phase === "requesting" && <p className="muted">starting microphone and loading model…</p>}

      {phase === "recording" && (
        <>
          <div className="rec-row">
            <span className="rec-dot" />
            <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{fmtClock(seconds)}</span>
            <button type="button" className="danger" onClick={stop}>
              ■ Stop &amp; save
            </button>
          </div>
          <div className="partial-preview card" style={{ marginTop: 12, padding: "10px 12px", minHeight: 60 }}>
            {liveText || <span className="muted">live transcript appears here…</span>}
          </div>
        </>
      )}

      {phase === "saving" && <p className="muted">saving recording…</p>}

      {phase === "refining" && (
        <>
          <p className="muted">saved — refining transcript (second pass)… {Math.round(refineProgress * 100)}%</p>
          <div className="progress-bar" style={{ marginTop: 8 }}>
            <div style={{ width: `${Math.round(refineProgress * 100)}%` }} />
          </div>
        </>
      )}

      {phase === "done" && (
        <p className="muted">
          saved and refined.{" "}
          {savedId && (
            <Link to={`/r/${savedId}`} style={{ color: "var(--primary)", fontWeight: 500 }}>
              open recording →
            </Link>
          )}
        </p>
      )}

      {error && <p className="error-text" style={{ marginTop: 10 }}>{error}</p>}
    </div>
  );
}
