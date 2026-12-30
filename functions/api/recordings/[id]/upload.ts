import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../../lib/env";
import { HttpError, errorResponse, json, requireUser } from "../../../lib/auth";
import { getRecordingRow } from "../../../lib/db";

export const onRequestPut: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    if (!ctx.request.body) {
      return json({ error: "empty request body" }, 400);
    }

    await ctx.env.BUCKET.put(row.r2_key, ctx.request.body, {
      httpMetadata: { contentType: row.mime },
    });

    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
};
