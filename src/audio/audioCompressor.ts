export interface PreparedAudioPayload {
  blob: Blob;
  mimeType: string;
  durationSec: number;
  vocalStartSec: number;
  vocalEndSec: number;
}

function encodeMonoWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function detectActiveWindow(samples: Float32Array, sampleRate: number): {
  vocalStartSec: number;
  vocalEndSec: number;
} {
  const duration = samples.length / sampleRate;
  const frameSize = Math.floor(sampleRate * 0.25); // 250ms windows
  const numFrames = Math.floor(samples.length / frameSize);
  if (numFrames < 4) {
    return { vocalStartSec: Math.min(2, duration * 0.05), vocalEndSec: Math.max(2, duration - 2) };
  }

  const energies = new Float32Array(numFrames);
  let maxEnergy = 0;

  for (let f = 0; f < numFrames; f++) {
    let sum = 0;
    const base = f * frameSize;
    for (let i = 0; i < frameSize; i++) {
      const v = samples[base + i];
      sum += v * v;
    }
    const rms = Math.sqrt(sum / frameSize);
    energies[f] = rms;
    if (rms > maxEnergy) maxEnergy = rms;
  }

  const threshold = Math.max(0.015, maxEnergy * 0.16);
  let firstActive = 0;
  let lastActive = numFrames - 1;

  for (let f = 0; f < numFrames; f++) {
    if (energies[f] >= threshold) {
      firstActive = f;
      break;
    }
  }
  for (let f = numFrames - 1; f >= 0; f--) {
    if (energies[f] >= threshold) {
      lastActive = f;
      break;
    }
  }

  const vocalStartSec = Math.min(duration * 0.4, Math.max(0.5, firstActive * 0.25 + 0.5));
  const vocalEndSec = Math.max(vocalStartSec + 5, Math.min(duration - 0.5, lastActive * 0.25));
  return { vocalStartSec, vocalEndSec };
}

function guessAudioMime(file: File): string {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'mp3') return 'audio/mp3';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'ogg') return 'audio/ogg';
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  if (ext === 'flac') return 'audio/flac';
  return file.type || 'audio/mp3';
}

/**
 * Prepares an uploaded audio file for fast, reliable server-side transcription & lyric alignment.
 * - Keeps already-small compressed files (< 6 MB MP3/M4A/OGG/WebM) untouched for speed.
 * - Automatically downmixes/resamples large WAV/FLAC/MP3 files to lightweight 12–16 kHz mono WAV
 *   so 30–60 MB studio files stay well within Gemini API inline payload limits (~1.4–1.9 MB/min).
 * - Also estimates active audio start/end window for fallback local sync.
 */
export async function prepareAudioForAnalysis(
  file: File,
  fallbackDuration: number
): Promise<PreparedAudioPayload> {
  const guessedMime = guessAudioMime(file);
  const isCompressed =
    guessedMime === 'audio/mp3' ||
    guessedMime === 'audio/mpeg' ||
    guessedMime === 'audio/mp4' ||
    guessedMime === 'audio/ogg' ||
    guessedMime === 'audio/webm';

  // Try decoding audio for energy window analysis and optional size compression
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  try {
    const arrayBuffer = await file.arrayBuffer();
    const decodeCtx = new AudioCtx();
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
    void decodeCtx.close();

    const durationSec = audioBuffer.duration || fallbackDuration || 60;
    const ch0 = audioBuffer.getChannelData(0);
    const { vocalStartSec, vocalEndSec } = detectActiveWindow(ch0, audioBuffer.sampleRate);

    // If file is already compact compressed audio (<= 6.5 MB), send original bytes directly
    if (isCompressed && file.size <= 6.5 * 1024 * 1024) {
      return {
        blob: file,
        mimeType: guessedMime,
        durationSec,
        vocalStartSec,
        vocalEndSec,
      };
    }

    // Downsample to mono 12kHz (for long songs > 4 min) or 16kHz (standard songs)
    const targetRate = durationSec > 240 ? 11025 : 16000;
    const maxAnalysisSec = Math.min(durationSec, 480); // cap at 8 minutes to keep payload compact
    const frameCount = Math.floor(maxAnalysisSec * targetRate);
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const src = offline.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    const monoSamples = rendered.getChannelData(0);
    const wavBlob = encodeMonoWav(monoSamples, targetRate);

    return {
      blob: wavBlob,
      mimeType: 'audio/wav',
      durationSec,
      vocalStartSec,
      vocalEndSec,
    };
  } catch {
    // Fallback if decodeAudioData fails on an unusual codec
    return {
      blob: file,
      mimeType: guessedMime,
      durationSec: fallbackDuration || 60,
      vocalStartSec: Math.min(3, (fallbackDuration || 60) * 0.06),
      vocalEndSec: Math.max(8, (fallbackDuration || 60) - 3),
    };
  }
}
