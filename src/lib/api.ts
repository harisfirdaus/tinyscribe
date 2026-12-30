import type { Recording } from "./types";

async function unwrap<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  list(): Promise<Recording[]> {
    return fetch("/api/recordings").then((r) => unwrap<{ recordings: Recording[] }>(r)).then((d) => d.recordings);
  },

  get(id: string): Promise<Recording> {
    return fetch(`/api/recordings/${id}`).then((r) => unwrap<Recording>(r));
  },

  createUpload(file: File): Promise<{ id: string }> {
    return fetch("/api/uploads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: file.name, mime: file.type || "application/octet-stream", size: file.size }),
    }).then((r) => unwrap<{ id: string }>(r));
  },

  uploadAudio(id: string, file: File, onProgress?: (p: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", `/api/recordings/${id}/upload`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
      };
      xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`upload failed (${xhr.status})`)));
      xhr.onerror = () => reject(new Error("network error during upload"));
      xhr.send(file);
    });
  },

  complete(id: string, durationS?: number): Promise<unknown> {
    return fetch(`/api/recordings/${id}/complete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(durationS ? { duration_s: durationS } : {}),
    }).then((r) => unwrap<unknown>(r));
  },

  saveTranscript(
    id: string,
    payload: {
      text: string;
      words: { w: string; s: number; e: number }[];
      segments: { text: string; start: number; end: number }[];
      duration_s: number;
      model_version: string;
    }
  ): Promise<unknown> {
    return fetch(`/api/recordings/${id}/transcript`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => unwrap<unknown>(r));
  },

  setStatus(id: string, status: "processing" | "failed", error?: string): Promise<unknown> {
    return fetch(`/api/recordings/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, error: error ?? null }),
    }).then((r) => unwrap<unknown>(r));
  },

  saveMeta(
    id: string,
    meta: {
      title?: string;
      interviewee?: string;
      interviewee_role?: string;
      interview_date?: string;
      event_name?: string;
      language?: string;
    }
  ): Promise<Recording> {
    return fetch(`/api/recordings/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(meta),
    }).then((r) => unwrap<Recording>(r));
  },

  remove(id: string): Promise<unknown> {
    return fetch(`/api/recordings/${id}`, { method: "DELETE" }).then((r) => unwrap<unknown>(r));
  },
};
