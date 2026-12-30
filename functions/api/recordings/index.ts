import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../lib/env";
import { errorResponse, json, requireUser } from "../../lib/auth";
import { toRecording, type RecordingRow } from "../../lib/db";

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const url = new URL(ctx.request.url);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? 100) || 100, 200);
    const offset = Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0);

    const { results } = await ctx.env.DB.prepare(
      "SELECT * FROM recordings ORDER BY created_at DESC LIMIT ? OFFSET ?"
    )
      .bind(limit, offset)
      .all<RecordingRow>();

    return json({ recordings: (results ?? []).map(toRecording) });
  } catch (err) {
    return errorResponse(err);
  }
};
