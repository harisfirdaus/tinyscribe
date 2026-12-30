import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../lib/env";
import { HttpError, errorResponse, json, requireUser } from "../../lib/auth";
import { getRecordingRow, toRecording } from "../../lib/db";

export const onRequestGet: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const row = await getRecordingRow(ctx.env, ctx.params.id as string);
    if (!row) throw new HttpError(404, "not found");
    return json(toRecording(row));
  } catch (err) {
    return errorResponse(err);
  }
};

export const onRequestPatch: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    const body = (await ctx.request.json()) as {
      title?: string;
      status?: "pending" | "processing" | "done" | "failed";
      error?: string | null;
      duration_s?: number;
      language?: string;
      interviewee?: string | null;
      interviewee_role?: string | null;
      interview_date?: string | null;
      event_name?: string | null;
    };

    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : row.title;
    const status = body.status ?? row.status;
    const error = body.error ?? row.error;
    const duration =
      typeof body.duration_s === "number" && body.duration_s > 0 ? body.duration_s : row.duration_s;
    const language = typeof body.language === "string" ? body.language : row.language;

    const cleanMeta = (v: string | null | undefined, maxLen: number): string | null => {
      if (typeof v !== "string") return null;
      const t = v.trim();
      return t ? t.slice(0, maxLen) : null;
    };
    const interviewee =
      body.interviewee === undefined ? row.interviewee : cleanMeta(body.interviewee, 160);
    const intervieweeRole =
      body.interviewee_role === undefined ? row.interviewee_role : cleanMeta(body.interviewee_role, 160);
    const eventName =
      body.event_name === undefined ? row.event_name : cleanMeta(body.event_name, 200);
    let interviewDate: string | null = row.interview_date;
    if (body.interview_date !== undefined) {
      if (body.interview_date === null || body.interview_date === "") {
        interviewDate = null;
      } else if (/^\d{4}-\d{2}-\d{2}$/.test(body.interview_date.trim())) {
        interviewDate = body.interview_date.trim();
      } else {
        return json({ error: "interview_date must be YYYY-MM-DD" }, 400);
      }
    }

    await ctx.env.DB.prepare(
      `UPDATE recordings
       SET title = ?, status = ?, error = ?, duration_s = ?, language = ?,
           interviewee = ?, interviewee_role = ?, interview_date = ?, event_name = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        title, status, error, duration, language,
        interviewee, intervieweeRole, interviewDate, eventName,
        Date.now(), row.id
      )
      .run();

    const updated = await getRecordingRow(ctx.env, row.id);
    return json(toRecording(updated!));
  } catch (err) {
    return errorResponse(err);
  }
};

export const onRequestDelete: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    await ctx.env.BUCKET.delete(row.r2_key);
    await ctx.env.DB.prepare("DELETE FROM recordings WHERE id = ?").bind(row.id).run();
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
};
