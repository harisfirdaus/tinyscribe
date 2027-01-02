# TinyScribe

[![Try the live demo](https://img.shields.io/badge/▶-Try_the_live_demo-143d2c)](https://tinyscribe.pages.dev/demo)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/harisfirdaus/tinyscribe)

Self-hosted audio transcription that runs **100% in the browser** — powered by [TinyASR](https://github.com/dkaraush/tinyasr) (quantized INT4 models, ~30 MB per language, on-demand) and [Silero VAD](https://github.com/snakers4/silero-vad). Audio is stored in **Cloudflare R2**, transcripts in **D1**; the server never touches an AI API.

Features: upload or record audio live, on-device transcription with word-level timestamps, karaoke-style playback highlighting, click-a-word-to-seek, speaker/event metadata, TXT/SRT export, 75 languages with auto-detect, dark/light mode. PRD: [PRD.md](PRD.md).

## Deploy

### Live demo

`/demo` is a self-contained playground: record or upload audio, transcribe it fully in the browser (in-memory results only, nothing is stored). It needs no D1/R2 — but if you protect your deployment with Cloudflare Access, add a **Bypass** policy for the path `/demo*` so visitors can try it.

### One-click (Deploy to Cloudflare)

1. Click the button — Cloudflare clones the repo, provisions **D1 + R2**, builds and deploys.
2. In the Cloudflare dashboard, open **Zero Trust → Access → Applications** and protect the generated `*.pages.dev` domain with an email policy (recommended — the API has no other auth). To keep the `/demo` playground public, add a higher-priority **Bypass** policy for `/demo*`.
3. Open the site: the D1 schema is bootstrapped automatically on the first API request.

### Manual (wrangler CLI)

```bash
npm install
wrangler login
wrangler d1 create tinyscribe       # paste the id into wrangler.toml
wrangler r2 bucket create tinyscribe
wrangler pages project create tinyscribe --production-branch main
wrangler d1 migrations apply tinyscribe --remote   # or rely on the auto-bootstrap
npm run deploy
```

Local development:

```bash
wrangler d1 migrations apply tinyscribe --local
npm run dev          # vite (5173), proxies /api → 8788
npm run dev:api      # wrangler pages dev (8788), run in a second terminal
```

No auth header is required on localhost.

## Browser support

| Browser | Experience |
|---|---|
| **Chrome** (desktop & Android) | **Recommended.** Multi-threaded WASM (4 helpers), fastest inference, most robust audio decoder. |
| **Edge** | Works, with limitations: runs single-threaded (slower), and some AAC files fail to decode in Edge (Windows Media Foundation) — those recordings are marked `failed` with a hint to retry in Chrome. Playback and reading transcripts are fine. |
| **Firefox / Safari** | Not tested; Safari lacks SharedArrayBuffer in some setups. |

Rule of thumb: **transcribe in Chrome** — playback and reading transcripts work everywhere. For experiments you can force the thread count with `?threads=1..4`.

## Structure

```
functions/          # Pages Functions (API)
  api/_middleware.ts# schema bootstrap for every /api request
  api/uploads.ts    # insert record + PUT audio via Function to R2
  api/recordings/   # CRUD, audio proxy (range requests), TXT/SRT export
  lib/              # auth (Cloudflare Access), db helpers, schema bootstrap, srt
src/                # SPA (React + Vite)
  pages/            # ListPage (record + upload + list), DetailPage (player + transcript)
  components/       # Player (word highlighting), RecorderCard, UploadItem, ThemeToggle, Footer
  lib/              # api client, audio decode, model catalog, transcriber client
  worker/           # Web Worker — tinyasr WASM engine (file mode + live streaming + tinylid)
public/tinyasr/     # vendored tinyasr wasm builds, VAD, paragraph & LID models
migrations/         # D1 migrations
wrangler.toml       # binding D1 (DB) + R2 (BUCKET)
DESIGN.md           # design tokens (ElevenLabs-based) used by the UI
```

## License

MIT for this project's code. The TinyASR models and library are **GPL-3.0 or later** — if you distribute an app with them, release your source accordingly.
