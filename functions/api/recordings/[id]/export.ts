import type { PagesFunction } from "@cloudflare/workers-types";
import type { Env } from "../../../lib/env";
import { HttpError, errorResponse, requireUser } from "../../../lib/auth";
import { getRecordingRow, parseTranscript } from "../../../lib/db";
import { toSrt, toTxt } from "../../../lib/srt";

export const onRequestGet: PagesFunction<Env, "id"> = async (ctx) => {
  try {
    requireUser(ctx.request);
    const id = ctx.params.id as string;
    const row = await getRecordingRow(ctx.env, id);
    if (!row) throw new HttpError(404, "not found");

    const transcript = parseTranscript(row.transcript);
    if (!transcript) throw new HttpError(404, "transcript not available");

    const url = new URL(ctx.request.url);
    const format = (url.searchParams.get("format") ?? "txt").toLowerCase();
    if (format !== "txt" && format !== "srt") {
      throw new HttpError(400, "format must be txt or srt");
    }

    const body = format === "srt" ? toSrt(transcript) : toTxt(transcript);
    const safeTitle = row.title.replace(/[^\w.\- ]+/g, "_").replace(/\.\w+$/, "") || row.id;

    let finalBody = body;
    if (format === "txt") {
      const meta: string[] = [];
      if (row.interviewee) {
        meta.push(`Speaker: ${row.interviewee}${row.interviewee_role ? ` — ${row.interviewee_role}` : ""}`);
      }
      if (row.event_name) meta.push(`Event: ${row.event_name}`);
      if (row.interview_date) meta.push(`Date: ${row.interview_date}`);
      if (meta.length > 0) {
        finalBody = meta.join("\n") + "\n\n" + body;
      }
    }

    return new Response(finalBody, {
      status: 200,
      headers: {
        "content-type": format === "srt" ? "application/x-subrip; charset=utf-8" : "text/plain; charset=utf-8",
        "content-disposition": `attachment; filename="${safeTitle}.${format}"`,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
};
