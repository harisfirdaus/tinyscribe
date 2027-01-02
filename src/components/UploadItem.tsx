import { useRef, useState } from "react";
import { api } from "../lib/api";
import { decodeToPcm16k } from "../lib/audio";
import { spawnTranscriber } from "../lib/transcriber";
import type { Transcript } from "../lib/types";

type UploadState = "idle" | "uploading" | "finishing" | "transcribing" | "done" | "error";

export type DemoUploadPayload = {
  file: File;
  url: string;
  transcript: Transcript;
  duration: number;
  lang: string;
  modelFile: string;
};

export default function UploadItem({
  onDone,
  demo,
  lang = "id",
  onDemoResult,
}: {
  onDone?: () => void;
  demo?: boolean;
  lang?: string;
  onDemoResult?: (p: DemoUploadPayload) => void;
}) {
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
      if (demo) {
        setState("transcribing");
        const { pcm, duration } = await decodeToPcm16k(file);
        const result = await spawnTranscriber(pcm, lang, (p) => setProgress(p.progress));
        if (result.transcript.words.length === 0) {
          throw new Error(
            "Transcription is empty (0 words). This browser's audio decoder probably failed on this file — try Chrome."
          );
        }
        onDemoResult?.({
          file,
          url: URL.createObjectURL(file),
          transcript: result.transcript,
          duration,
          lang: result.lang,
          modelFile: result.modelFile,
        });
        setState("done");
        return;
      }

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
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  };

  return (
    <div className="upload-pane">
      <div className="upload-row">
        <input
          ref={inputRef}
          type="file"
          accept="audio/*,video/mp4,video/webm,.mp3,.m4a,.wav,.ogg,.webm,.mp4"
          disabled={state === "uploading" || state === "finishing" || state === "transcribing"}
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
          disabled={state === "uploading" || state === "finishing" || state === "transcribing"}
          onClick={() => inputRef.current?.click()}
        >
          Choose audio…
        </button>
        <span className="muted">{demo ? "transcribed right here, nothing uploaded" : "mp3, m4a, wav, ogg, webm — max 100 MB"}</span>
      </div>
      {(state === "uploading" || state === "finishing" || state === "transcribing") && (
        <div style={{ marginTop: 12 }}>
          <div className="muted">
            {state === "uploading" && `uploading ${filename}…`}
            {state === "finishing" && `finalizing ${filename}…`}
            {state === "transcribing" && `transcribing ${filename}… ${Math.round(progress * 100)}%`}
          </div>
          <div className="progress-bar" style={{ marginTop: 6 }}>
            <div style={{ width: `${state === "finishing" ? 100 : Math.round(progress * 100)}%` }} />
          </div>
        </div>
      )}
      {state === "done" && (
        <div className="muted" style={{ marginTop: 10 }}>
          {demo ? "done — see the result below" : "upload complete. open the recording to transcribe."}
        </div>
      )}
      {error && <div className="error-text" style={{ marginTop: 10 }}>{error}</div>}
    </div>
  );
}
