function pad(n: number, len = 2): string {
  return String(Math.floor(n)).padStart(len, "0");
}

function srtTimestamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const millis = ms % 1000;
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(millis, 3)}`;
}

export function toTxt(transcript: { text: string }): string {
  return transcript.text.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function toSrt(transcript: {
  segments: { text: string; start: number; end: number }[];
}): string {
  const lines: string[] = [];
  transcript.segments.forEach((seg, i) => {
    lines.push(String(i + 1));
    lines.push(`${srtTimestamp(seg.start)} --> ${srtTimestamp(seg.end)}`);
    lines.push(seg.text.trim());
    lines.push("");
  });
  return lines.join("\n");
}
