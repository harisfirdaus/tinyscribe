import { useEffect, useRef, useState } from "react";
import type { Transcript } from "../lib/types";
import { MODELS, langLabel } from "../lib/models";
import RecorderCard from "../components/RecorderCard";
import UploadItem from "../components/UploadItem";
import Player from "../components/Player";
import Footer from "../components/Footer";
import ThemeToggle from "../components/ThemeToggle";
import LogoMark from "../components/LogoMark";
import { DownloadIcon, LockIcon, MicIcon, SpeakerIcon, TrashIcon } from "../components/icons";

type DemoItem = {
  id: string;
  title: string;
  url: string;
  duration: number;
  lang: string;
  status: "draft" | "done";
  transcript: Transcript | null;
};

export default function DemoPage() {
  const [items, setItems] = useState<DemoItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lang, setLang] = useState("id");
  const [recorderBusy, setRecorderBusy] = useState(false);
  const [tab, setTab] = useState<"record" | "upload">("record");
  const lastRecordIdRef = useRef<string | null>(null);
  const itemsRef = useRef<DemoItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) URL.revokeObjectURL(item.url);
    };
  }, []);

  const upsert = (id: string, patch: Partial<DemoItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const onDemoDraft = (p: { blob: Blob; transcript: Transcript; duration: number; lang: string }) => {
    const id = crypto.randomUUID();
    lastRecordIdRef.current = id;
    const url = URL.createObjectURL(p.blob);
    const item: DemoItem = {
      id,
      title: `Recording ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`,
      url,
      duration: p.duration,
      lang: p.lang,
      status: "draft",
      transcript: p.transcript.words.length > 0 ? p.transcript : null,
    };
    setItems((prev) => [item, ...prev]);
    setSelectedId(id);
  };

  const onDemoFinal = (p: { transcript: Transcript; duration: number; lang: string; modelFile: string }) => {
    const id = lastRecordIdRef.current;
    if (id) {
      upsert(id, { transcript: p.transcript, status: "done", duration: p.duration, lang: p.lang });
      setSelectedId(id);
    }
  };

  const onDemoUpload = (p: {
    file: File;
    url: string;
    transcript: Transcript;
    duration: number;
    lang: string;
    modelFile: string;
  }) => {
    const id = crypto.randomUUID();
    const item: DemoItem = {
      id,
      title: p.file.name,
      url: p.url,
      duration: p.duration,
      lang: p.lang,
      status: "done",
      transcript: p.transcript,
    };
    setItems((prev) => [item, ...prev]);
    setSelectedId(id);
  };

  const remove = (id: string) => {
    const item = items.find((i) => i.id === id);
    if (item) URL.revokeObjectURL(item.url);
    setItems((prev) => prev.filter((i) => i.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const selected = items.find((i) => i.id === selectedId) ?? null;

  return (
    <div className="container">
      <div className="demo-banner">
        <strong>Demo mode</strong> — recordings live in this tab only.{" "}
        <a href="https://github.com/harisfirdaus/tinyscribe#deploy" target="_blank" rel="noreferrer">
          Deploy your own →
        </a>
      </div>

      <div className="brand-row">
        <LogoMark />
        <div className="brand-col">
          <h1>TinyScribe</h1>
          <div className="muted tagline">Transcribe audio, 100% in the browser</div>
        </div>
        <div className="brand-actions">
          <span className="privacy-badge">
            <LockIcon size={12} /> Local · Private
          </span>
          <ThemeToggle />
        </div>
      </div>

      <div className="card add-rec">
        <div className="add-rec-head">
          <div className="tabs">
            <button
              type="button"
              className={`tab-btn${tab === "record" ? " active" : ""}`}
              disabled={recorderBusy}
              onClick={() => setTab("record")}
            >
              <MicIcon size={14} /> Record Live
            </button>
            <button
              type="button"
              className={`tab-btn${tab === "upload" ? " active" : ""}`}
              disabled={recorderBusy}
              onClick={() => setTab("upload")}
            >
              <DownloadIcon size={14} /> Upload Audio
            </button>
          </div>
          <div className="add-rec-lang">
            <span className="add-rec-lang-label">Language</span>
            <select className="lang-select" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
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
          </div>
        </div>
        {tab === "record" ? (
          <RecorderCard
            lang={lang}
            demo
            onDemoDraft={onDemoDraft}
            onDemoFinal={onDemoFinal}
            onBusyChange={setRecorderBusy}
          />
        ) : (
          <UploadItem demo lang={lang} onDemoResult={onDemoUpload} />
        )}
      </div>

      {items.length > 0 && (
        <>
          <div className="section-head">
            <h2>Session recordings</h2>
            <span className="item-count">
              {items.length} item{items.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="recording-list">
            {items.map((it) => (
              <div
                key={it.id}
                className={`card recording-item${selectedId === it.id ? " selected" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedId(it.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") setSelectedId(it.id);
                }}
              >
                <div className="recording-avatar">
                  <SpeakerIcon size={15} />
                </div>
                <div className="recording-main">
                  <div className="recording-title-row">
                    <span className="recording-title">{it.title}</span>
                    <span className={`badge badge-${it.status === "done" ? "done" : "processing"}`}>
                      {it.status}
                    </span>
                    <span className="badge">{fmtClock(it.duration)}</span>
                    <span className="badge">{langLabel(it.lang)}</span>
                  </div>
                </div>
                <div className="recording-actions" onClick={(e) => e.stopPropagation()}>
                  <a href={it.url} download={it.title} title="Download audio" aria-label="Download audio">
                    <button type="button" className="icon-btn">
                      <DownloadIcon size={15} />
                    </button>
                  </a>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Remove"
                    aria-label="Remove recording"
                    onClick={() => remove(it.id)}
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {selected && (
        <div className="detail-layout" style={{ marginTop: 24 }}>
          <Player audioSrc={selected.url} transcript={selected.transcript} recordingId={selected.id} />
        </div>
      )}

      <Footer />
    </div>
  );
}

function fmtClock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}
