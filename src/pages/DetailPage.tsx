import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api";
import { decodeToPcm16k } from "../lib/audio";
import { spawnTranscriber } from "../lib/transcriber";
import Player from "../components/Player";
import Footer from "../components/Footer";
import ThemeToggle from "../components/ThemeToggle";
import { ArrowLeftIcon, PencilIcon } from "../components/icons";
import { MODELS, langLabel } from "../lib/models";
import { MODEL_LABEL, type Recording } from "../lib/types";

type TranscribeState = "idle" | "decoding" | "running" | "done" | "error";

export default function DetailPage() {
  const { id } = useParams<{ id: string }>();
  const [recording, setRecording] = useState<Recording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<TranscribeState>("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState<"loading-model" | "transcribing">("transcribing");
  const [startedAt, setStartedAt] = useState(0);
  const startedRef = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const [partial, setPartial] = useState("");
  const [debugLog, setDebugLog] = useState<string[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [selectedLang, setSelectedLang] = useState<string>("auto");

  useEffect(() => {
    if (recording?.language) setSelectedLang(recording.language);
  }, [recording?.id, recording?.language]);

  useEffect(() => {
    if (state !== "decoding" && state !== "running") return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [state, startedAt]);

  const load = useCallback(() => {
    if (!id) return;
    api
      .get(id)
      .then(setRecording)
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const transcribe = async () => {
    if (!id || !recording) return;
    setError(null);
    setState("decoding");
    setProgress(0);
    setPartial("");
    setDebugLog([]);
    setSummary(null);

    try {
      await api.setStatus(id, "processing");
      setRecording((r) => (r ? { ...r, status: "processing", error: null } : r));
      setStartedAt(Date.now());
      startedRef.current = Date.now();
      setElapsed(0);
      const audioUrl = `/api/recordings/${id}/audio`;
      const blob = await (await fetch(audioUrl)).blob();
      const { pcm, duration } = await decodeToPcm16k(blob);

      setState("running");
      const urlThreads = Number(new URLSearchParams(window.location.search).get("threads")) || undefined;
      const result = await spawnTranscriber(pcm, selectedLang, (p) => {
        setStage(p.stage);
        setProgress(p.progress);
        if (p.partialText) setPartial(p.partialText);
      }, urlThreads, (info) => setDebugLog((prev) => [...prev, info]));
      const transcript = result.transcript;

      if (transcript.words.length === 0) {
        throw new Error(
          "Transcription is empty (0 words). This browser's audio decoder probably failed on this file — try Chrome."
        );
      }

      setSummary(
        `finished in ${Math.round((Date.now() - startedRef.current) / 1000)}s · ${transcript.words.length} words · ${transcript.segments.length} segments`
      );

      await api.saveTranscript(id, {
        text: transcript.text,
        words: transcript.words,
        segments: transcript.segments,
        duration_s: duration,
        model_version: result.modelFile.replace(".tzf", ""),
      });
      await api.saveMeta(id, { language: result.lang });

      setState("done");
      load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setState("error");
      await api.setStatus(id, "failed", msg).catch(() => undefined);
    }
  };

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formTitle, setFormTitle] = useState("");
  const [formInterviewee, setFormInterviewee] = useState("");
  const [formRole, setFormRole] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formEvent, setFormEvent] = useState("");

  const startEdit = () => {
    if (!recording) return;
    setFormTitle(recording.title);
    setFormInterviewee(recording.interviewee ?? "");
    setFormRole(recording.interviewee_role ?? "");
    setFormDate(recording.interview_date ?? "");
    setFormEvent(recording.event_name ?? "");
    setEditing(true);
  };

  const saveMeta = async () => {
    if (!id || !recording || !formTitle.trim()) return;
    setSaving(true);
    try {
      const updated = await api.saveMeta(id, {
        title: formTitle.trim(),
        interviewee: formInterviewee,
        interviewee_role: formRole,
        interview_date: formDate,
        event_name: formEvent,
      });
      setRecording(updated);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  if (error && !recording) {
    return (
      <div className="container">
        <Link to="/" className="icon-btn" aria-label="Back to list" title="Back" style={{ marginBottom: 12 }}>
          <ArrowLeftIcon size={16} />
        </Link>
        <p className="error-text">{error}</p>
      </div>
    );
  }

  if (!recording) {
    return (
      <div className="container">
        <Link to="/" className="icon-btn" aria-label="Back to list" title="Back" style={{ marginBottom: 12 }}>
          <ArrowLeftIcon size={16} />
        </Link>
        <p className="muted">loading…</p>
      </div>
    );
  }

  const hasTranscript =
    recording.status === "done" && !!recording.transcript && recording.transcript.words.length > 0;

  return (
    <div className="container">
      <div className="topbar">
        <div>
          <Link to="/" className="icon-btn" aria-label="Back to list" title="Back" style={{ marginBottom: 12 }}>
            <ArrowLeftIcon size={16} />
          </Link>
          <h1 style={{ margin: "6px 0 0", display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ overflowWrap: "anywhere" }}>{recording.title}</span>{" "}
            <span className={`badge badge-${recording.status}`}>{recording.status}</span>
            {!editing && (
              <button type="button" className="title-edit-btn" title="Edit title & metadata" aria-label="Edit title and metadata" onClick={startEdit}>
                <PencilIcon size={15} />
              </button>
            )}
          </h1>
          <div className="muted" style={{ marginTop: 4 }}>
            {recording.language ? langLabel(recording.language) : MODEL_LABEL}
            {recording.duration_s != null && ` · ${Math.round(recording.duration_s)}s`}
          </div>
          {(recording.interviewee || recording.interview_date || recording.event_name) && !editing && (
            <div className="interview-meta">
              {recording.interviewee && (
                <strong style={{ color: "var(--body-strong)", fontWeight: 500 }}>
                  {recording.interviewee}
                  {recording.interviewee_role && ` — ${recording.interviewee_role}`}
                </strong>
              )}
              {recording.interviewee && (recording.event_name || recording.interview_date) && " · "}
              {recording.event_name}
              {recording.event_name && recording.interview_date && " · "}
              {recording.interview_date &&
                new Date(recording.interview_date + "T00:00:00").toLocaleDateString("en-GB", {
                  dateStyle: "long",
                })}
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <ThemeToggle />
          {hasTranscript && (
            <>
              <a href={`/api/recordings/${id}/export?format=txt`} download><button type="button">TXT</button></a>
              <a href={`/api/recordings/${id}/export?format=srt`} download><button type="button">SRT</button></a>
            </>
          )}
        </div>
      </div>

      {editing && (
        <div className="card" style={{ marginBottom: 16 }}>
          <form
            className="meta-form"
            onSubmit={(e) => {
              e.preventDefault();
              void saveMeta();
            }}
          >
            <label className="full">
              Title
              <input
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                required
              />
            </label>
            <label>
              Speaker
              <input
                value={formInterviewee}
                onChange={(e) => setFormInterviewee(e.target.value)}
                placeholder="e.g. Budi Santoso"
              />
            </label>
            <label>
              Speaker role
              <input
                value={formRole}
                onChange={(e) => setFormRole(e.target.value)}
                placeholder="e.g. Journalist"
              />
            </label>
            <label>
              Event
              <input
                value={formEvent}
                onChange={(e) => setFormEvent(e.target.value)}
                placeholder="e.g. Annual press conference"
              />
            </label>
            <label>
              Date
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
              />
            </label>
            <div className="meta-form-actions">
              <button type="submit" className="primary" disabled={saving || !formTitle.trim()}>
                {saving ? "Saving…" : "Save"}
              </button>
              <button type="button" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        </div>
      )}

      {recording.error && <p className="error-text">{recording.error}</p>}
      {error && <p className="error-text">{error}</p>}
      {summary && <p className="muted">{summary}</p>}
      {debugLog.length > 0 && (
        <div style={{ marginTop: 4 }}>
          <button type="button" className="link" onClick={() => setShowDebug((v) => !v)}>
            {showDebug ? "hide debug" : `debug (${debugLog.length})`}
          </button>
          {showDebug && (
            <pre className="partial-preview card" style={{ padding: "10px 12px" }}>
              {debugLog.join("\n")}
            </pre>
          )}
        </div>
      )}

      {(state === "decoding" || state === "running") && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="muted">
            {state === "decoding"
              ? `preparing audio (decode 16kHz)… ${elapsed}s`
              : stage === "loading-model"
                ? `downloading model… ${Math.round(progress * 100)}% · ${elapsed}s`
                : `transcribing… ${Math.round(progress * 100)}% · ${elapsed}s`}
          </div>
          <div className="progress-bar" style={{ marginTop: 8 }}>
            <div style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          {partial && <div className="partial-preview" style={{ marginTop: 10 }}>{partial}</div>}
        </div>
      )}

      <Player audioSrc={`/api/recordings/${id}/audio`} transcript={hasTranscript ? recording.transcript : null} />

      {!hasTranscript && (
        <div className="card">
          <p className="muted">
            {recording.status === "failed"
              ? "Previous transcription failed. Try again."
              : "Not transcribed yet. The process runs 100% in this browser."}
          </p>
          <div className="lang-row">
            <select
              className="lang-select"
              style={{ minWidth: 240 }}
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              disabled={state === "decoding" || state === "running"}
              aria-label="Language"
            >
              <option value="auto">Auto-detect language</option>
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
            <button
              type="button"
              className="primary"
              onClick={() => void transcribe()}
              disabled={state === "decoding" || state === "running"}
            >
              {state === "decoding" || state === "running" ? "Processing…" : "Transcribe in browser"}
            </button>
          </div>
          <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>
            the language model (~30 MB) downloads once per language, then stays cached in the browser.
          </p>
        </div>
      )}

      <Footer />
    </div>
  );
}
