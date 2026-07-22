// Client-side audio splitter: decodes an audio file, downsamples to 16 kHz
// mono, and emits ~5-minute WAV chunks well under Groq's 25MB per-request cap.

const TARGET_SAMPLE_RATE = 16000;
const CHUNK_SECONDS = 300; // 5 minutes -> ~9.6 MB per WAV chunk

type Ctor = typeof AudioContext;
function getAudioContextCtor(): Ctor {
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  const C = w.AudioContext ?? w.webkitAudioContext;
  if (!C) throw new Error("Web Audio API not supported in this browser");
  return C;
}

function downsampleToMono(buffer: AudioBuffer, targetRate: number): Float32Array {
  const channels = buffer.numberOfChannels;
  const src = new Float32Array(buffer.length);
  const tmp = new Float32Array(buffer.length);
  buffer.copyFromChannel(src, 0);
  if (channels > 1) {
    buffer.copyFromChannel(tmp, 1);
    for (let i = 0; i < src.length; i++) src[i] = (src[i] + tmp[i]) / 2;
  }
  if (buffer.sampleRate === targetRate) return src;
  const ratio = buffer.sampleRate / targetRate;
  const outLen = Math.floor(src.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const idx = i * ratio;
    const lo = Math.floor(idx);
    const hi = Math.min(lo + 1, src.length - 1);
    const frac = idx - lo;
    out[i] = src[lo] * (1 - frac) + src[hi] * frac;
  }
  return out;
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export async function splitAudioIntoChunks(file: File): Promise<File[]> {
  const Ctx = getAudioContextCtor();
  const ctx = new Ctx();
  try {
    const arrayBuf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const mono = downsampleToMono(decoded, TARGET_SAMPLE_RATE);
    const samplesPerChunk = TARGET_SAMPLE_RATE * CHUNK_SECONDS;
    const chunks: File[] = [];
    const total = Math.ceil(mono.length / samplesPerChunk);
    for (let i = 0; i < total; i++) {
      const slice = mono.subarray(i * samplesPerChunk, (i + 1) * samplesPerChunk);
      const blob = encodeWav(slice, TARGET_SAMPLE_RATE);
      chunks.push(new File([blob], `chunk-${i + 1}.wav`, { type: "audio/wav" }));
    }
    return chunks;
  } finally {
    if (ctx.state !== "closed") await ctx.close().catch(() => {});
  }
}