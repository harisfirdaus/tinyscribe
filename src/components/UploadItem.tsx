import { useRef, useState } from "react";
import { api } from "../lib/api";
import { decodeToPcm16k } from "../lib/audio";

type UploadState = "idle" | "uploading" | "finishing" | "done" | "error";

export default function UploadItem({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setState("uploading");
    setFilename(file.name);
    setProgress(0);
    setError(null);

    try {
      const { id } = await api.createUpload(file);
      await api.uploadAudio(id, file, (p) => setProgress(p));

      setState("finishing");
      let duration: number | undefined;
      try {
        const decoded = await decodeToPcm16k(file);
        duration = decoded.duration;
      } catch {
        duration = undefined;
      }
      await api.complete(id, duration);

      setState("done");
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  return (
    <div className="card" style={{ marginBottom: 24 }}>
      <div className="upload-row">
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,video/mp4,video/webm,.mp3,.m4a,.wav,.ogg,.webm,.mp4"
          disabled={state === "uploading" || state === "finishing"}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void upload(file);
          }}
        />
        <button
          type="button"
          className="primary"
          disabled={state === "uploading" || state === "finishing"}
          onClick={() => inputRef.current?.click()}
        >
          Choose audio…
        </button>
        <span className="muted">mp3, m4a, wav, ogg, webm — max 100 MB · transcribed in the browser</span>
      </div>
      {(state === "uploading" || state === "finishing") && (
        <div style={{ marginTop: 12 }}>
          <div className="muted">
            {state === "uploading" ? `uploading ${filename}…` : `finalizing ${filename}…`}
          </div>
          <div className="progress-bar" style={{ marginTop: 6 }}>
            <div style={{ width: `${state === "finishing" ? 100 : Math.round(progress * 100)}%` }} />
          </div>
        </div>
      )}
      {state === "done" && (
        <div className="muted" style={{ marginTop: 10 }}>
          upload complete. open the recording to transcribe.
        </div>
      )}
      {error && <div className="error-text" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}
