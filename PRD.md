# PRD — TinyScribe

**Status:** Draft v1
**Tanggal:** 2026-12-28
**Fase:** Uji coba pribadi (personal trial)

---

## 1. Ringkasan

TinyScribe adalah aplikasi transkripsi audio yang seluruh proses AI-nya berjalan **di browser user** menggunakan library [tinyasr](https://github.com/dkaraush/tinyasr) (WASM, model INT4 ~30–38 MiB per bahasa). Server (Cloudflare) hanya bertugas sebagai penyimpanan: audio di **R2**, metadata & transkrip di **D1**. Autentikasi memakai **Cloudflare Access** karena fase ini masih uji coba pribadi.

**Value proposition:** transkripsi akurat tanpa biaya compute di sisi server, tanpa mengirim audio ke API pihak ketiga, dengan pengalaman playback yang menyoroti teks sesuai posisi audio yang sedang diputar (karaoke-style).

---

## 2. Tujuan & Non-Tujuan

### Tujuan (fase ini)

1. Upload audio, transkripsi di browser, simpan hasil permanen.
2. Halaman daftar rekaman + player audio dengan highlighting teks per kata.
3. Sepenuhnya berjalan di Cloudflare Pages + R2 + D1, tanpa backend eksternal.
4. Dipakai pribadi dengan Cloudflare Access (1–5 user).

### Non-Tujuan (untuk sekarang)

- Multi-tenant / billing / kuota.
- Sharing/publikasi transkrip.
- Live streaming transcription (mic real-time) — bisa jadi fase berikutnya.
- Translation, diarization (pemisahan pembicara).
- Mobile app native (hanya web, mobile-friendly).

---

## 3. Pengguna

**User tunggal (pemilik)** — diakses via Cloudflare Access (email OTP / IdP). Tidak ada registrasi mandiri; siapa pun yang lolos Access bisa masuk.

---

## 4. Arsitektur

```
Browser user
├─ Upload audio ──────────────► Pages Function ─────────► R2 (audio disimpan)
├─ Transkripsi (WASM worker)   [100% lokal di browser]
└─ Kirim hasil transkrip ─────► Pages Function ────────► D1 (metadata + transkrip)

Playback
└─ GET audio via Function proxy (range request) ◄── R2
```

### Komponen

| Komponen | Teknologi | Peran |
|---|---|---|
| Frontend | Cloudflare Pages (SPA, React/Vite) | UI upload, daftar, player |
| Transkripsi | tinyasr WASM di Web Worker | Inference lokal di browser |
| Storage audio | Cloudflare R2 | File audio (diproteksi) |
| Database | Cloudflare D1 (SQLite) | Metadata, transkrip (JSON per kata) |
| Auth | Cloudflare Access | Gate semua request |
| API | Pages Functions | Presigned URL, validasi transkrip, proxy audio, CRUD daftar |

### Catatan penting arsitektur

- **Transkripsi tidak menyentuh server.** Model tinyasr di-download sekali ke browser (Cache API/OPFS) lalu di-cache permanen; hanya hasil teks yang dikirim ke server.
- Karena transkripsi terjadi di client, server **tidak bisa memvalidasi isi audio vs transkrip** — ini diterima untuk fase pribadi.
- Audio yang di-upload belum tentu langsung ditranskripsi (upload bisa dari HP, transkripsi dari laptop). Transkripsi bisa dijalankan ulang kapan saja dari daftar.

---

## 5. Alur Utama

### 5.1 Upload + Transkripsi

1. User pilih file audio (mp3/m4a/wav/webm/ogg, maks ~100 MB).
2. Frontend buat record via Function, lalu upload file langsung ke Function (`PUT /api/recordings/:id/upload`, dengan progress bar) yang menuliskannya ke R2.
3. Setelah upload sukses, Function menyimpan record metadata ke D1 (status: `pending`).
4. Browser men-decode audio → PCM 16kHz mono (Web Audio API).
   - File besar: decode per-chunk dari R2 (range request) agar RAM aman.
5. Web Worker menjalankan tinyasr:
   - Pilih bahasa (default: auto/user-set, simpan preferensi di localStorage).
   - Transkripsi chunked sliding-window, progress di-report ke UI.
   - Output: teks penuh + array word-level timestamps.
6. Post-processing di worker: punctuation & capitalization (fitur bawaan tinyasr), segmentasi paragraf.
7. Kirim hasil ke Function → simpan ke D1, update status jadi `done`.

**Status record:** `pending` (belum transkrip) → `processing` (sedang jalan di suatu browser) → `done` / `failed` (dengan pesan error).

### 5.2 Daftar & Playback

1. Halaman utama: daftar rekaman (nama, durasi, bahasa, tanggal, status, badge ukuran).
2. Klik item → halaman detail: player + transkrip berdampingan.
3. Player memutar audio dari R2 via Function proxy (mendukung seek/range request).
4. `timeupdate` → binary search pada array word timestamps → kata aktif di-highlight, auto-scroll mengikuti pemutaran.
5. Interaksi tambahan: klik kata → seek ke posisi kata tersebut. Search teks di dalam transkrip → lompat ke posisi hasil.

---

## 6. Skema D1 (draft)

```sql
CREATE TABLE recordings (
  id          TEXT PRIMARY KEY,            -- nanoid
  title       TEXT NOT NULL,               -- nama file atau judul yang diedit user
  r2_key      TEXT NOT NULL,               -- key objek di R2
  mime        TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  duration_s  REAL,                        -- diisi setelah decode
  language    TEXT,                        -- kode bahasa model tinyasr
  status      TEXT NOT NULL DEFAULT 'pending',  -- pending|processing|done|failed
  error       TEXT,
  model_version TEXT,                      -- versi model tinyasr yang dipakai
  transcript  TEXT,                        -- JSON: { text, words: [{w,s,e}], segments: [...] }
  created_at  INTEGER NOT NULL,            -- epoch ms
  updated_at  INTEGER NOT NULL
);
```

Filesize transkrip untuk audio panjang (~1 jam) ± 0.5–2 MB JSON — masih OK untuk D1. (Kalau nanti bermasalah: pindah transkrip ke R2, D1 hanya metadata.)

---

## 7. Endpoint Pages Functions

Semua endpoint berada di belakang Cloudflare Access.

| Method | Path | Fungsi |
|---|---|---|
| POST | `/api/uploads` | Buat presigned PUT URL + insert record `pending` |
| POST | `/api/recordings/:id/complete` | Konfirmasi upload sukses (verifikasi objek ada di R2) |
| POST | `/api/recordings/:id/transcript` | Simpan hasil transkripsi dari browser |
| GET | `/api/recordings` | Daftar rekaman (paginasi sederhana) |
| GET | `/api/recordings/:id` | Detail + transkrip |
| PATCH | `/api/recordings/:id` | Edit judul, bahasa |
| DELETE | `/api/recordings/:id` | Hapus record + objek R2 |
| GET | `/api/recordings/:id/audio` | Proxy audio dari R2 (range request, `Cache-Control`) |
| GET | `/api/recordings/:id/export` | Ekspor transkrip: `?format=txt` atau `?format=srt` (dibuat dari word timestamps; srt digabung per segmen) |

Identitas user diambil dari header JWT Cloudflare Access (`Cf-Access-Jwt-Assertion`) — divalidasi di Function (sekalian jadi latihan kalau nanti ganti auth).

---

## 8. Detail Transkripsi di Browser

- **Worker**: WASM tinyasr jalan di Web Worker terpisah; UI thread hanya menerima progress (`{chunk, total, partialText}`).
- **Model caching**: model `.tzf` di-fetch sekali → disimpan di OPFS/Cache API; langkah "download model 30 MB" hanya terjadi sekali per browser, dengan indikator progress.
- **Audio pipeline**: decode `AudioContext.decodeAudioData` → resample ke 16kHz mono Float32 → potong per chunk (mis. 30 s, overlap sesuai rekomendasi tinyasr) → kirim chunk ke worker.
- **Mode transkripsi**: full-context second-pass (lebih akurat, beam=4) untuk file; streaming mode tidak dipakai di fase ini.
- **Bahasa**: dropdown pilihan bahasa dari daftar model tinyasr (mulai dari beberapa yang sering dipakai: id, en, ja, zh — sisanya menyusul). Auto-detect tidak dipakai di fase ini.
- **Fallback**: kalau perangkat user tidak kuat / WASM gagal, tampilkan pesan dan biarkan status tetap `pending` untuk dicoba di perangkat lain.

---

## 9. Non-Fungsional

| Aspek | Target |
|---|---|
| Biaya | ~$0 (R2 storage + D1 + Access free tier) |
| Privasi | Audio tidak pernah dikirim ke API AI eksternal; hanya disimpan di R2 milik sendiri |
| Performa UI | Transkripsi tidak memblok UI; playback smooth di file 1 jam |
| Ukuran bundle | Model di-cache terpisah, app shell < 500 KB gzip |
| Browser target | Chrome/Edge/Firefox terbaru (butuh WASM SIMD + Web Workers + OPFS) |

---

## 10. Milestone

1. **M1 — Kerangka**: Pages project + Access + D1 + R2 wiring; upload & list CRUD bekerja. ✅
2. **M2 — Transkripsi**: integrasi tinyasr worker, model caching, pipeline decode → transkrip → simpan ke D1. ✅
3. **M3 — Player**: halaman detail, proxy audio, word-level highlighting + klik-untuk-seek + search. ✅ (search belum)
4. **M4 — Polish**: retry transkripsi, error handling, edit judul, hapus, ekspor TXT/SRT, mobile-friendly. ✅ (debug toggle; search belum)

**Catatan implementasi:**
- Multi-thread (SharedArrayBuffer) diaktifkan via `_headers` (COOP/COEP credentialless); Edge default single-thread karena bug helper-thread Edge (didefer).
- Guard: hasil transkripsi 0 kata → status `failed` dengan pesan "coba Chrome" (kasus decoder AAC Windows/Media Foundation di Edge yang menghasilkan PCM rusak).
- Diagnostik per-chunk tersedia sebagai toggle "debug" di halaman detail.
- **Multi-bahasa (fase 2)**: 37 model tinyasr (~75 bahasa) tersedia via dropdown, di-download on-demand (~30 MB per bahasa, sekali) dan di-cache di browser; tinylid (~4 MB) untuk auto-detect bahasa dari audio (speech-only ≥2s, ambang keyakinan 60%, fallback Indonesia). Bahasa & model terpakai tersimpan di D1.
- Model `id-ms.tzf.gz` (~31 MB) di-fetch dari HuggingFace (fallback: GitHub Pages tinyasr), di-cache via Cache API.

---

## 10b. Fase 3 — Live Recording (planned)

Rekam audio langsung dari mic di browser, dengan transkrip real-time, lalu tersimpan permanen seperti rekaman upload biasa.

### Alur

1. Tombol **Record** → `getUserMedia` (izin mic).
2. Selama merekam:
   - PCM 16k dikirim real-time ke worker → **streaming session** tinyasr (`tinyasr_session_push`) → transkrip live tampil (partial updates, gaya demo resmi).
   - `MediaRecorder` merekam audio mic menjadi blob **webm/opus** di memori browser.
3. Saat **Stop**:
   - Blok audio → upload ke R2 + insert D1 via **jalur upload yang sudah ada** (muncul di daftar seperti rekaman biasa, replayable).
   - Transkrip live disimpan sebagai **draft**.
   - **Pass kedua (file-mode)** dijalankan atas audio yang sama (full-context, lebih akurat) → hasil final menggantikan draft di D1.

### Keputusan desain (terkunci)

| Keputusan | Nilai |
|---|---|
| Kualitas transkrip live | **Draft saja** (streaming greedy); final akurat via pass kedua setelah stop |
| Penyimpanan audio ke R2 | **Saat stop**, bukan live (upload R2 butuh file utuh; MediaRecorder tidak bisa stream bertahap) |
| Browser tertutup di tengah rekaman | Draft & audio **hilang** — diterima untuk tool pribadi |
| Ulang pass kedua | Selalu (kecuali user membatalkan sebelum selesai rekam) |

### Non-tujuan fase ini

- Live upload audio ke R2 saat merekam.
- Diarization (pemisahan pembicara).
- Perangkat input khusus (system audio, dsb.) — hanya mic default.

### Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| Pass kedua lambat di perangkat low-end | Status terlihat ("refining…"); user bisa menutup dan re-run dari detail (transkrip draft tetap tersimpan) |
| Tab di-background → browser men-throttle audio capture | Beri peringatan bila tab tidak foreground saat merekam |
| Izin mic ditolak | Pesan jelas + tetap bisa pakai jalur upload |

---

## 11. Risiko & Mitigasi

| Risiko | Mitigasi |
|---|---|
| File audio panjang → RAM browser membengkak saat decode | Decode + resample per-chunk dari R2 (range request), bukan decode sekaligus |
| Model 30 MB di-download ulang | Cache API/OPFS dengan versi model di key |
| Transkripsi lambat di HP low-end | Progress bar + estimasi; boleh ditunda dan dilanjutkan di perangkat lain |
| Tab ditutup saat transkripsi → hasil hilang | Simpan progress parsial ke localStorage/IndexedDB; bisa resume (fase 2) |
| Upload >100 MB lewat Function kena limit body | Diterima di fase ini (max 100 MB); nanti bisa chunked multipart atau SigV4 presigned |
| Transkrip tidak bisa divalidasi server | Diterima (fase pribadi); nanti bisa tambah hash audio untuk integritas |

---

## 12. Pertanyaan Terbuka

1. ~~Format audio target utama~~ → **Diputus**: terima apa adanya (mp3/m4a/wav/webm/ogg), decode via Web Audio API di client; transkode server-side tidak perlu.
2. Bahasa M2: hanya **Indonesia** — model `id-ms.tzf.gz` (31.3 MB, mencakup Indonesia + Melayu) dari HuggingFace TelegramMessenger/TinyASR. Bahasa lain menyusul.
3. ~~Ekspor transkrip~~ → **Diputus**: perlu — ekspor **TXT plain** dan **SRT** di fase pertama (VTT menyusul).
