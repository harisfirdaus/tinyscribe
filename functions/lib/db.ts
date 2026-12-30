import type { Env } from "./env";

export type TranscriptWord = { w: string; s: number; e: number };
export type TranscriptSegment = { text: string; start: number; end: number };
export type Transcript = {
  text: string;
  words: TranscriptWord[];
  segments: TranscriptSegment[];
};

export type RecordingRow = {
  id: string;
  title: string;
  r2_key: string;
  mime: string;
  size_bytes: number;
  duration_s: number | null;
  language: string | null;
  status: "pending" | "processing" | "done" | "failed";
  error: string | null;
  model_version: string | null;
  transcript: string | null;
  interviewee: string | null;
  interviewee_role: string | null;
  interview_date: string | null;
  event_name: string | null;
  created_at: number;
  updated_at: number;
};

export type Recording = Omit<RecordingRow, "transcript"> & {
  transcript: Transcript | null;
};

export function parseTranscript(raw: string | null): Transcript | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as Transcript;
    if (!Array.isArray(t.words) || !Array.isArray(t.segments)) return null;
    return t;
  } catch {
    return null;
  }
}

export function toRecording(row: RecordingRow): Recording {
  const { transcript, ...rest } = row;
  return { ...rest, transcript: parseTranscript(transcript) };
}

export async function getRecordingRow(env: Env, id: string): Promise<RecordingRow | null> {
  const row = await env.DB.prepare("SELECT * FROM recordings WHERE id = ?").bind(id).first<RecordingRow>();
  return row ?? null;
}

export function touchNow(): number {
  return Date.now();
}
