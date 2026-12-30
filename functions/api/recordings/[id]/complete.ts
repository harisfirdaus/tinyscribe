import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../../lib/env";
import { HttpError, errorResponse, json, requireUser } from "../../../lib/auth";
import { getRecordingRow } from "../../../lib/db";

export const onRequestPost: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    const head = await ctx.env.BUCKET.head(row.r2_key);
    if (!head) {
      return json({ error: "object not found in R2" }, 400);
    }

    const body = (await ctx.request.json().catch(() => ({}))) as { duration_s?: number };
    const duration =
      typeof body.duration_s === "number" && body.duration_s > 0 ? body.duration_s : row.duration_s;

    await ctx.env.DB.prepare(
      "UPDATE recordings SET duration_s = ?, status = 'pending', updated_at = ? WHERE id = ?"
    )
      .bind(duration, Date.now(), row.id)
      .run();

    return json({ ok: true, size_bytes: head.size });
  } catch (err) {
    return errorResponse(err);
  }
};
