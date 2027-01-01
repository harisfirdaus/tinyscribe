import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import type { Recording } from "../lib/types";
import { langLabel } from "../lib/models";
import UploadItem from "../components/UploadItem";
import RecorderCard from "../components/RecorderCard";
import Footer from "../components/Footer";
import ThemeToggle from "../components/ThemeToggle";
import { DownloadIcon, SpeakerIcon, TrashIcon } from "../components/icons";

const PAGE_SIZE = 20;

function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function fmtClock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

export default function ListPage() {
  const [recordings, setRecordings] = useState<Recording[] | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const refresh = useCallback(() => {
    api
      .list()
      .then((rows) => {
        setRecordings(rows);
        setVisibleCount(PAGE_SIZE);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !recordings || visibleCount >= recordings.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => Math.min(c + PAGE_SIZE, recordings!.length));
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [recordings, visibleCount]);

  const remove = async (id: string) => {
    if (!confirm("Delete this recording along with its audio?")) return;
    await api.remove(id);
    refresh();
  };

  const visible = recordings?.slice(0, visibleCount) ?? [];

  return (
    <div className="container">
      <div className="topbar">
        <div className="brand-col">
          <div className="brand">
            <h1>TinyScribe</h1>
            <span className="badge">speech to text</span>
          </div>
          <div className="muted tagline">Transcribe audio, 100% in the browser</div>
        </div>
        <ThemeToggle />
      </div>

      <div className="card add-recording">
        <div className="add-recording-grid">
          <RecorderCard onSaved={refresh} />
          <div className="add-recording-divider" />
          <UploadItem onDone={refresh} />
        </div>
      </div>

      {error && <p className="error-text">{error}</p>}
      {!recordings && !error && <p className="muted">loading…</p>}

      {recordings && recordings.length === 0 && (
        <p className="muted">No recordings yet. Record or upload audio to get started.</p>
      )}

      <div className="recording-list">
        {visible.map((r) => (
          <div
            key={r.id}
            className="card recording-item"
            role="button"
            tabIndex={0}
            onClick={() => navigate(`/r/${r.id}`)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "BUTTON") {
                navigate(`/r/${r.id}`);
              }
            }}
          >
            <div className="recording-avatar">
              <SpeakerIcon size={15} />
            </div>
            <div className="recording-main">
              <div className="recording-title-row">
                <span className="recording-title">{r.title}</span>
                <span className={`badge badge-${r.status}`}>{r.status}</span>
                {r.duration_s != null && <span className="badge">{fmtClock(r.duration_s)}</span>}
              </div>
              <div className="recording-meta">
                {r.interviewee && <strong style={{ fontWeight: 500 }}>{r.interviewee} · </strong>}
                {fmtDate(r.created_at)} · {fmtBytes(r.size_bytes)}
                {r.language && ` · ${langLabel(r.language)}`}
              </div>
            </div>
            <div className="recording-actions" onClick={(e) => e.stopPropagation()}>
              {r.status === "done" && (
                <a
                  href={`/api/recordings/${r.id}/export?format=srt`}
                  download
                  title="Download SRT"
                  aria-label="Download SRT"
                >
                  <button type="button" className="icon-btn">
                    <DownloadIcon size={15} />
                  </button>
                </a>
              )}
              <button
                type="button"
                className="icon-btn danger"
                title="Delete"
                aria-label="Delete recording"
                onClick={() => void remove(r.id)}
              >
                <TrashIcon size={15} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <div ref={sentinelRef} style={{ height: 1 }} />
      {recordings && visibleCount < recordings.length && (
        <p className="muted" style={{ textAlign: "center", marginTop: 16 }}>
          loading {recordings.length - visibleCount} more recordings…
        </p>
      )}

      <Footer />
    </div>
  );
}
