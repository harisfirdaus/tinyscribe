import { useEffect, useRef, useState } from "react";
import type { Transcript } from "../lib/types";
import { computePeaks, decodeToPcm16k } from "../lib/audio";
import { CheckIcon, CopyIcon, PauseIcon, PlayIcon, TargetIcon } from "./icons";
import Waveform from "./Waveform";

function fmtTime(s: number): string {
  if (!isFinite(s)) return "0:00";
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`
    : `${m}:${String(sec).padStart(2, "0")}`;
}

function findActiveWordIndex(words: { s: number; e: number }[], time: number): number {
  let lo = 0;
  let hi = words.length - 1;
  let result = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (time < w.s) {
      hi = mid - 1;
    } else if (time > w.e) {
      result = mid;
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return result;
}

export default function Player({
  audioSrc,
  transcript,
  recordingId,
}: {
  audioSrc: string;
  transcript: Transcript | null;
  recordingId?: string;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const activeRef = useRef<HTMLSpanElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(-1);
  const [follow, setFollow] = useState(true);
  const [copied, setCopied] = useState(false);
  const [peaks, setPeaks] = useState<Float32Array | null>(null);
  const [decodedDuration, setDecodedDuration] = useState(0);
  const [metaDuration, setMetaDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const followRef = useRef(true);

  const duration = isFinite(metaDuration) && metaDuration > 0 ? metaDuration : decodedDuration;

  useEffect(() => {
    followRef.current = follow;
  }, [follow]);

  useEffect(() => {
    setActive(-1);
    setFollow(true);
  }, [transcript]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const off = () => setFollow(false);
    el.addEventListener("wheel", off, { passive: true });
    el.addEventListener("touchmove", off, { passive: true });
    return () => {
      el.removeEventListener("wheel", off);
      el.removeEventListener("touchmove", off);
    };
  }, []);

  useEffect(() => {
    if (active >= 0 && followRef.current && activeRef.current) {
      activeRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [active]);

  useEffect(() => {
    let alive = true;
    setPeaks(null);
    setDecodedDuration(0);
    const cacheKey = recordingId ? `tinyscribe.peaks.${recordingId}` : null;
    if (cacheKey) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setPeaks(new Float32Array(JSON.parse(cached)));
          return;
        }
      } catch {
        /* fall through to compute */
      }
    }
    fetch(audioSrc)
      .then((r) => r.blob())
      .then((b) => decodeToPcm16k(b))
      .then(({ pcm, duration: d }) => {
        if (!alive) return;
        const arr = computePeaks(pcm);
        setPeaks(arr);
        setDecodedDuration(d);
        if (cacheKey) {
          try {
            localStorage.setItem(
              cacheKey,
              JSON.stringify(Array.from(arr, (v) => Math.round(v * 1000) / 1000))
            );
          } catch {
            /* storage full — peaks will just be recomputed next time */
          }
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [audioSrc, recordingId]);

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime);
    if (!transcript || transcript.words.length === 0) return;
    const idx = findActiveWordIndex(transcript.words, audio.currentTime);
    setActive((prev) => (prev === idx ? prev : idx));
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  const seekTo = (t: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = t;
    setCurrentTime(t);
  };

  const seekToWord = (s: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = s;
    void audio.play();
  };

  let wordCursor = 0;

  const copyTranscript = async () => {
    try {
      await navigator.clipboard.writeText(transcript!.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      void navigator.clipboard;
    }
  };

  return (
    <div className="detail-layout">
      <div className="audio-wrap">
        <div className="player-row">
          <button
            type="button"
            className="icon-btn play-btn"
            onClick={togglePlay}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
          </button>
          <span className="player-time">{fmtTime(currentTime)}</span>
          <Waveform
            peaks={peaks}
            duration={duration}
            audioRef={audioRef}
            playing={playing}
            onSeek={seekTo}
          />
          <span className="player-time muted">{fmtTime(duration)}</span>
        </div>
        <audio
          ref={audioRef}
          className="native-audio"
          src={audioSrc}
          preload="metadata"
          onTimeUpdate={onTimeUpdate}
          onLoadedMetadata={(e) => setMetaDuration(e.currentTarget.duration)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
      </div>
      {transcript && (
        <div className="transcript-scroll" ref={scrollRef}>
          <div className="transcript card">
            <div className="transcript-head">
              <button
                type="button"
                className={`icon-btn${follow ? " on" : ""}`}
                title={follow ? "Follow playback (on)" : "Follow playback (off)"}
                aria-label={follow ? "Disable follow playback" : "Enable follow playback"}
                onClick={() => setFollow((v) => !v)}
              >
                <TargetIcon size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Copy transcript"
                aria-label="Copy transcript to clipboard"
                onClick={() => void copyTranscript()}
              >
                {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
              </button>
            </div>
          <div className="transcript-text">
            {transcript.segments.map((seg, si) => {
            const segWords: { word: { w: string; s: number; e: number }; index: number }[] = [];
            while (
              wordCursor < transcript.words.length &&
              transcript.words[wordCursor].s < seg.end + 0.001 &&
              transcript.words[wordCursor].e > seg.start - 0.001
            ) {
              segWords.push({ word: transcript.words[wordCursor], index: wordCursor });
              wordCursor++;
            }
            const render = segWords.length > 0 ? segWords : null;
            return (
              <p className="segment" key={si}>
                {render
                  ? render.map(({ word, index }) => (
                      <span
                        key={index}
                        ref={index === active ? activeRef : undefined}
                        className={`word${index === active ? " active" : ""}`}
                        onClick={() => seekToWord(word.s)}
                      >
                        {word.w}{" "}
                      </span>
                    ))
                  : seg.text}
              </p>
            );
          })}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
