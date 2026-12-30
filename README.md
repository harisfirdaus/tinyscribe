# TinyScribe

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR_USERNAME/tinyscribe)

Self-hosted audio transcription that runs **100% in the browser** — powered by [TinyASR](https://github.com/dkaraush/tinyasr) (quantized INT4 models, ~30 MB per language, on-demand) and [Silero VAD](https://github.com/snakers4/silero-vad). Audio is stored in **Cloudflare R2**, transcripts in **D1**; the server never touches an AI API.

Features: upload or record audio live, on-device transcription with word-level timestamps, karaoke-style playback highlighting, click-a-word-to-seek, speaker/event metadata, TXT/SRT export, 75 languages with auto-detect, dark/light mode. PRD: [PRD.md](PRD.md).

## Deploy

### One-click (Deploy to Cloudflare)

1. Replace `YOUR_USERNAME` in the button above with your GitHub username (after pushing this repo).
2. Click the button — Cloudflare clones the repo, provisions **D1 + R2**, builds and deploys.
3. In the Cloudflare dashboard, open **Zero Trust → Access → Applications** and protect the generated `*.pages.dev` domain with an email policy (recommended — the API has no other auth).
4. Open the site: the D1 schema is bootstrapped automatically on the first API request.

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

## Browser notes

- **Chrome** (desktop & Android): multi-threaded WASM (4 helpers), fastest.
- **Edge**: single-threaded by default (Edge helper-thread quirk); some AAC files fail to decode in Edge (Windows Media Foundation) — such recordings are marked `failed` with a suggestion to use Chrome. Playback & reading transcripts is fine in Edge.
- Force thread count with `?threads=1..4`.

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
