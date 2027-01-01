import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  peaks: Float32Array | null;
  duration: number;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  playing: boolean;
  onSeek: (time: number) => void;
};

function fmtTime(s: number): string {
  if (!isFinite(s)) return "0:00";
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export default function Waveform({ peaks, duration, audioRef, playing, onSeek }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !peaks) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (canvas.width !== Math.round(w * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const style = getComputedStyle(canvas);
    const playedColor = style.getPropertyValue("--primary").trim() || "#292524";
    const restColor = style.getPropertyValue("--muted-soft").trim() || "#a8a29e";

    const t = audioRef.current?.currentTime ?? 0;
    const progress = duration > 0 ? Math.min(1, Math.max(0, t / duration)) : 0;

    const barW = 3;
    const gap = 1;
    const n = Math.max(1, Math.floor(w / (barW + gap)));
    for (let i = 0; i < n; i++) {
      const from = Math.floor((i / n) * peaks.length);
      const to = Math.max(from + 1, Math.floor(((i + 1) / n) * peaks.length));
      let m = 0;
      for (let j = from; j < to && j < peaks.length; j++) m = Math.max(m, peaks[j]);
      const v = Math.max(m, 0.04);
      const bh = Math.max(2, v * (h - 10));
      const x = i * (barW + gap);
      const y = (h - bh) / 2;
      ctx.fillStyle = i / n < progress ? playedColor : restColor;
      ctx.fillRect(x, y, barW, bh);
    }
    // playhead
    ctx.fillStyle = playedColor;
    ctx.fillRect(progress * (w - 2), 0, 2, h);
  }, [peaks, duration, audioRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [peaks, draw]);

  useEffect(() => {
    if (!playing) {
      draw();
      return;
    }
    let raf = 0;
    const loop = () => {
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, draw]);

  const timeAt = (clientX: number): { x: number; t: number } | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return null;
    const x = clientX - rect.left;
    const ratio = Math.min(1, Math.max(0, x / rect.width));
    return { x, t: ratio * duration };
  };

  return (
    <div
      className="waveform"
      ref={wrapRef}
      onPointerDown={(e) => {
        const hit = timeAt(e.clientX);
        if (!hit) return;
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onSeek(hit.t);
      }}
      onPointerMove={(e) => {
        const hit = timeAt(e.clientX);
        if (hit) setHover(hit);
        if (draggingRef.current && hit) onSeek(hit.t);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onPointerLeave={() => setHover(null)}
    >
      {peaks ? (
        <canvas ref={canvasRef} />
      ) : (
        <div className="wave-skeleton" />
      )}
      {hover && peaks && (
        <div className="wave-tooltip" style={{ left: hover.x }}>
          {fmtTime(hover.t)}
        </div>
      )}
    </div>
  );
}
