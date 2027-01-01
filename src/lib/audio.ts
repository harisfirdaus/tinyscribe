export type DecodedAudio = {
  pcm: Float32Array;
  duration: number;
};

export function computePeaks(pcm: Float32Array, buckets = 1200): Float32Array {
  const out = new Float32Array(buckets);
  const size = Math.max(1, Math.floor(pcm.length / buckets));
  let globalMax = 0;
  for (let i = 0; i < buckets; i++) {
    const from = i * size;
    const to = Math.min(pcm.length, from + size);
    let m = 0;
    for (let j = from; j < to; j++) {
      const v = Math.abs(pcm[j]);
      if (v > m) m = v;
    }
    out[i] = m;
    if (m > globalMax) globalMax = m;
  }
  if (globalMax > 0) {
    for (let i = 0; i < buckets; i++) out[i] /= globalMax;
  }
  return out;
}

export async function decodeToPcm16k(file: Blob): Promise<DecodedAudio> {
  const arrayBuffer = await file.arrayBuffer();
  const decodeCtx = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer);
  } finally {
    void decodeCtx.close();
  }

  const targetLength = Math.max(1, Math.ceil((decoded.duration * 16000) | 0));
  const offline = new OfflineAudioContext(1, targetLength, 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const rendered = await offline.startRendering();

  return { pcm: rendered.getChannelData(0), duration: decoded.duration };
}
