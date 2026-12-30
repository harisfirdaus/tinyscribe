export type DecodedAudio = {
  pcm: Float32Array;
  duration: number;
};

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
