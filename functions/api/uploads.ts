import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../lib/env";
import { errorResponse, json, requireUser } from "../lib/auth";

function sanitizeName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "audio";
  return base.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "audio";
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const body = (await ctx.request.json()) as {
      filename?: string;
      mime?: string;
      size?: number;
    };
    if (!body.filename || !body.mime || typeof body.size !== "number" || body.size <= 0) {
      return json({ error: "filename, mime, size are required" }, 400);
    }
    if (body.size > 100 * 1024 * 1024) {
      return json({ error: "file too large (max 100 MB)" }, 413);
    }

    const id = crypto.randomUUID();
    const clean = sanitizeName(body.filename);
    const r2Key = `audio/${id}/${clean}`;
    const now = Date.now();

    await ctx.env.DB.prepare(
      `INSERT INTO recordings (id, title, r2_key, mime, size_bytes, language, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
    )
      .bind(id, clean, r2Key, body.mime, body.size, "id", now, now)
      .run();

    return json({ id, r2Key });
  } catch (err) {
    return errorResponse(err);
  }
};
