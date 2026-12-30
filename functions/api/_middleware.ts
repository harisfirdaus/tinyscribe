import type { PagesFunction } from "@cloudflare/workers-types";
import { ensureSchema } from "../lib/schema";
import type { Env } from "../lib/env";

export const onRequest: PagesFunction<Env> = async (ctx) => {
  await ensureSchema(ctx.env.DB);
  return ctx.next();
};
