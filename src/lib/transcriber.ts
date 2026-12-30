import type { Transcript } from "../lib/types";
import type { WorkerRequest, WorkerResponse } from "../worker/transcribe.worker";

export type TranscribeProgress = {
  stage: "loading-model" | "transcribing";
  progress: number;
  partialText?: string;
};

export type TranscribeResult = {
  transcript: Transcript;
  modelFile: string;
  lang: string;
};

export function spawnTranscriber(
  pcm: Float32Array,
  language: string,
  onProgress: (p: TranscribeProgress) => void,
  threadsOverride?: number,
  onInfo?: (text: string) => void,
): Promise<TranscribeResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("../worker/transcribe.worker.ts", import.meta.url), {
      type: "module",
    });

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.type === "info") {
        onInfo?.(msg.text);
      } else if (msg.type === "status") {
        onProgress({ stage: msg.stage, progress: msg.progress });
      } else if (msg.type === "partial") {
        onProgress({ stage: "transcribing", progress: 1, partialText: msg.text });
      } else if (msg.type === "done") {
        worker.terminate();
        resolve({ transcript: msg.transcript, modelFile: msg.modelFile, lang: msg.lang });
      } else if (msg.type === "error") {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };

    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message || "worker error"));
    };

    const req: WorkerRequest = {
      type: "transcribe",
      pcm: pcm.buffer as ArrayBuffer,
      language,
      ...(threadsOverride ? { threads: threadsOverride } : {}),
    };
    worker.postMessage(req, [pcm.buffer]);
  });
}
