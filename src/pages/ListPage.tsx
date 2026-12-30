import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import type { Recording } from "../lib/types";
import UploadItem from "../components/UploadItem";
import RecorderCard from "../components/RecorderCard";
import Footer from "../components/Footer";
import ThemeToggle from "../components/ThemeToggle";
import { langLabel } from "../lib/models";

const PAGE_SIZE = 20;

function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function fmtDate(ms: number): string {
  return new Date(ms).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export default function ListPage() {
  const [recordings, setRecordings] = useState<Recording[] | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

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

      <RecorderCard onSaved={refresh} />

      <UploadItem onDone={refresh} />

      {error && <p className="error-text">{error}</p>}
      {!recordings && !error && <p className="muted">loading…</p>}

      {recordings && recordings.length === 0 && (
        <p className="muted">No recordings yet. Upload audio to get started.</p>
      )}

      <div className="recording-list">
        {visible.map((r) => (
          <div key={r.id} className="card recording-item">
            <Link to={`/r/${r.id}`} style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 500, display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {r.title}
                </span>
                <span className={`badge badge-${r.status}`}>{r.status}</span>
              </div>
              <div className="recording-meta">
                {r.interviewee && <strong style={{ fontWeight: 500 }}>{r.interviewee} · </strong>}
                {fmtDate(r.created_at)} · {fmtBytes(r.size_bytes)}
                {r.duration_s != null && ` · ${Math.round(r.duration_s)}s`}
                {r.language && ` · ${langLabel(r.language)}`}
              </div>
            </Link>
            {r.status === "done" && (
              <a href={`/api/recordings/${r.id}/export?format=srt`} download>
                <button type="button">SRT</button>
              </a>
            )}
            <button type="button" className="danger" onClick={() => remove(r.id)}>
              Delete
            </button>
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
