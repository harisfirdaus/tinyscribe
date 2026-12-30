import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../../lib/env";
import { HttpError, errorResponse, requireUser } from "../../../lib/auth";
import { getRecordingRow } from "../../../lib/db";

export const onRequestGet: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    const rangeHeader = ctx.request.headers.get("range");
    const match = rangeHeader ? /bytes=(\d*)-(\d*)/.exec(rangeHeader) : null;
    let range: { start: number; end: number } | null = null;
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : Number.MAX_SAFE_INTEGER;
      if (start <= end && Number.isFinite(start)) {
        range = { start, end };
      }
    }

    const obj = await ctx.env.BUCKET.get(
      row.r2_key,
      range
        ? { range: { offset: range.start, length: range.end === Number.MAX_SAFE_INTEGER ? undefined : range.end - range.start + 1 } }
        : undefined
    );
    if (!obj) throw new HttpError(404, "audio object not found");

    const size = obj.size;
    const partial = range !== null && (range.start > 0 || range.end < size - 1);

    const headers: Record<string, string> = {
      "content-type": row.mime,
      "accept-ranges": "bytes",
      "cache-control": "private, max-age=0, must-revalidate",
    };

    if (partial && obj.body) {
      headers["content-range"] = `bytes ${range!.start}-${Math.min(range!.end, size - 1)}/${size}`;
      return new Response(obj.body, { status: 206, headers });
    }

    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    return errorResponse(err);
  }
};
