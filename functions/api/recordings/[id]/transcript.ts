import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../../lib/env";
import { HttpError, errorResponse, json, requireUser } from "../../../lib/auth";
import { getRecordingRow } from "../../../lib/db";

type IncomingTranscript = {
  text?: unknown;
  words?: unknown;
  segments?: unknown;
  duration_s?: number;
  model_version?: string;
};

function validate(t: IncomingTranscript): string | null {
  if (typeof t.text !== "string") return "text must be a string";
  if (!Array.isArray(t.words)) return "words must be an array";
  for (const w of t.words) {
    if (
      typeof w !== "object" || w === null ||
      typeof (w as { w?: unknown }).w !== "string" ||
      typeof (w as { s?: unknown }).s !== "number" ||
      typeof (w as { e?: unknown }).e !== "number"
    ) {
      return "word entries must be { w: string, s: number, e: number }";
    }
  }
  if (!Array.isArray(t.segments)) return "segments must be an array";
  for (const s of t.segments) {
    if (
      typeof s !== "object" || s === null ||
      typeof (s as { text?: unknown }).text !== "string" ||
      typeof (s as { start?: unknown }).start !== "number" ||
      typeof (s as { end?: unknown }).end !== "number"
    ) {
      return "segment entries must be { text: string, start: number, end: number }";
    }
  }
  return null;
}

export const onRequestPost: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    const body = (await ctx.request.json()) as IncomingTranscript;
    const problem = validate(body);
    if (problem) return json({ error: problem }, 400);

    const duration =
      typeof body.duration_s === "number" && body.duration_s > 0 ? body.duration_s : row.duration_s;
    const model = typeof body.model_version === "string" ? body.model_version : row.model_version;

    await ctx.env.DB.prepare(
      `UPDATE recordings
       SET transcript = ?, status = 'done', error = NULL, duration_s = ?, model_version = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(JSON.stringify({ text: body.text, words: body.words, segments: body.segments }), duration, model, Date.now(), row.id)
      .run();

    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
};
