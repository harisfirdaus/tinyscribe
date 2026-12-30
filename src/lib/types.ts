export type Word = { w: string; s: number; e: number };
export type Segment = { text: string; start: number; end: number };
export type Transcript = {
  text: string;
  words: Word[];
  segments: Segment[];
};

export type RecordingStatus = "pending" | "processing" | "done" | "failed";

export type Recording = {
  id: string;
  title: string;
  mime: string;
  size_bytes: number;
  duration_s: number | null;
  language: string | null;
  status: RecordingStatus;
  error: string | null;
  model_version: string | null;
  transcript: Transcript | null;
  interviewee: string | null;
  interviewee_role: string | null;
  interview_date: string | null;
  event_name: string | null;
  created_at: number;
  updated_at: number;
};

export const MODEL_ID = "id-ms";
export const MODEL_LABEL = "Indonesia / Melayu";
export const MODEL_VERSION = "tinyasr-id-ms-v1";
export const MODEL_URL =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/id-ms.tzf.gz";
