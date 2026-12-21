import { DEMO_TRACKS } from '../data/presets';
import { AudioFrameMetrics } from '../types/studio';

type AudioSourceType = 'demo' | 'file';

interface SynthTrackDef {
  bpm: number;
  duration: number;
  chords: number[][]; // MIDI note arrays per bar
  bass: number[]; // MIDI root notes per bar
  arpPattern: number[]; // indices into current chord
  style: 'lofi' | 'synthpop' | 'ambient';
}

const SYNTH_TRACKS: Record<string, SynthTrackDef> = {
  'midnight-rain': {
    bpm: 84,
    duration: 58,
    // Warm Dm9 -> G13 -> Cmaj9 -> A7alt jazz lo-fi loop
    chords: [
      [50, 57, 60, 64, 67],
      [55, 59, 62, 65, 69],
      [48, 55, 59, 62, 64],
      [45, 52, 55, 60, 64],
    ],
    bass: [38, 43, 36, 33],
    arpPattern: [1, 3, 2, 4, 2, 3, 1, 2],
    style: 'lofi',
  },
  'golden-static': {
    bpm: 96,
    duration: 60,
    // Indie synth-pop Fmaj7 -> G6 -> Em7 -> Am9
    chords: [
      [53, 57, 60, 64, 67],
      [55, 59, 62, 64, 67],
      [52, 55, 59, 62, 67],
      [57, 60, 64, 67, 71],
    ],
    bass: [41, 43, 40, 45],
    arpPattern: [0, 2, 4, 2, 1, 3, 4, 3],
    style: 'synthpop',
  },
  'nordic-drift': {
    bpm: 72,
    duration: 62,
    // Lush ambient Cm9 -> Abmaj7 -> Ebadd9 -> Bb6
    chords: [
      [48, 55, 58, 62, 67],
      [44, 51, 55, 60, 63],
      [51, 58, 62, 67, 70],
      [46, 53, 58, 62, 65],
    ],
    bass: [36, 32, 39, 34],
    arpPattern: [2, 4, 3, 1, 4, 2, 3, 0],
    style: 'ambient',
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private objectUrl: string | null = null;

  private sourceType: AudioSourceType = 'demo';
  private activeDemoId: string = DEMO_TRACKS[0].id;
  private volume = 0.85;
  private isPlayingState = false;

  // Demo virtual clock & scheduler
  private demoStartOffset = 0; // seconds into track
  private demoStartPerfMs = 0;
  private schedulerTimer: number | null = null;
  private lastScheduledStep = -1;

  // Reusable audio analysis buffers
  private freqBuffer = new Uint8Array(256);
  private timeBuffer = new Uint8Array(256);
  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;

  private onEndedCallback: (() => void) | null = null;

  public setOnEnded(cb: (() => void) | null) {
    this.onEndedCallback = cb;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.82;

      this.recordDest = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.analyser.connect(this.recordDest);

      this.freqBuffer = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeBuffer = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public loadDemo(demoId: string) {
    this.pause();
    this.sourceType = 'demo';
    this.activeDemoId = SYNTH_TRACKS[demoId] ? demoId : DEMO_TRACKS[0].id;
    this.demoStartOffset = 0;
    this.lastScheduledStep = -1;
  }

  public async loadFile(file: File): Promise<{ duration: number }> {
    this.pause();
    this.ensureContext();

    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }

    const url = URL.createObjectURL(file);
    this.objectUrl = url;

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.preload = 'auto';
      this.audioEl.addEventListener('ended', () => {
        this.isPlayingState = false;
        this.onEndedCallback?.();
      });
    }

    this.audioEl.src = url;
    this.audioEl.currentTime = 0;

    if (!this.mediaSourceNode && this.ctx && this.masterGain) {
      this.mediaSourceNode = this.ctx.createMediaElementSource(this.audioEl);
      this.mediaSourceNode.connect(this.masterGain);
    }

    this.sourceType = 'file';

    return new Promise((resolve) => {
      const el = this.audioEl!;
      const handleMeta = () => {
        el.removeEventListener('loadedmetadata', handleMeta);
        resolve({ duration: Number.isFinite(el.duration) ? el.duration : 180 });
      };
      if (el.readyState >= 1 && Number.isFinite(el.duration)) {
        resolve({ duration: el.duration });
      } else {
        el.addEventListener('loadedmetadata', handleMeta);
      }
    });
  }

  public async play() {
    this.ensureContext();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (this.sourceType === 'file' && this.audioEl) {
      if (this.audioEl.currentTime >= this.audioEl.duration - 0.1) {
        this.audioEl.currentTime = 0;
      }
      await this.audioEl.play();
      this.isPlayingState = true;
      return;
    }

    // Demo synth playback
    const track = SYNTH_TRACKS[this.activeDemoId] || SYNTH_TRACKS['midnight-rain'];
    if (this.demoStartOffset >= track.duration - 0.15) {
      this.demoStartOffset = 0;
    }
    this.demoStartPerfMs = performance.now();
    this.isPlayingState = true;
    this.lastScheduledStep = Math.floor((this.demoStartOffset * track.bpm) / 15) - 1;
    this.startDemoScheduler();
  }

  public pause() {
    if (!this.isPlayingState) return;
    if (this.sourceType === 'file' && this.audioEl) {
      this.audioEl.pause();
    } else {
      this.demoStartOffset = this.getCurrentTime();
      this.stopDemoScheduler();
    }
    this.isPlayingState = false;
  }

  public seek(seconds: number) {
    const duration = this.getDuration();
    const clamped = Math.max(0, Math.min(seconds, Math.max(0.1, duration)));

    if (this.sourceType === 'file' && this.audioEl) {
      this.audioEl.currentTime = clamped;
      return;
    }

    this.demoStartOffset = clamped;
    this.demoStartPerfMs = performance.now();
    const track = SYNTH_TRACKS[this.activeDemoId] || SYNTH_TRACKS['midnight-rain'];
    this.lastScheduledStep = Math.floor((clamped * track.bpm) / 15) - 1;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public isPlaying(): boolean {
    return this.isPlayingState;
  }

  public getSourceType(): AudioSourceType {
    return this.sourceType;
  }

  public getCurrentTime(): number {
    if (this.sourceType === 'file' && this.audioEl) {
      return this.audioEl.currentTime || 0;
    }
    const track = SYNTH_TRACKS[this.activeDemoId] || SYNTH_TRACKS['midnight-rain'];
    if (!this.isPlayingState) {
      return Math.min(this.demoStartOffset, track.duration);
    }
    const elapsed = (performance.now() - this.demoStartPerfMs) / 1000;
    return Math.min(this.demoStartOffset + elapsed, track.duration);
  }

  public getDuration(): number {
    if (this.sourceType === 'file' && this.audioEl && Number.isFinite(this.audioEl.duration)) {
      return this.audioEl.duration;
    }
    const track = SYNTH_TRACKS[this.activeDemoId] || SYNTH_TRACKS['midnight-rain'];
    return track.duration;
  }

  public getRecordingStream(): MediaStream | null {
    this.ensureContext();
    return this.recordDest ? this.recordDest.stream : null;
  }

  public getAudioMetrics(): AudioFrameMetrics {
    if (this.analyser && this.isPlayingState) {
      this.analyser.getByteFrequencyData(this.freqBuffer);
      this.analyser.getByteTimeDomainData(this.timeBuffer);

      let bassSum = 0;
      for (let i = 1; i < 12; i++) bassSum += this.freqBuffer[i];
      const rawBass = bassSum / (11 * 255);

      let midSum = 0;
      for (let i = 12; i < 64; i++) midSum += this.freqBuffer[i];
      const rawMid = midSum / (52 * 255);

      let trebleSum = 0;
      for (let i = 64; i < 140; i++) trebleSum += this.freqBuffer[i];
      const rawTreble = trebleSum / (76 * 255);

      this.smoothBass += (rawBass - this.smoothBass) * 0.28;
      this.smoothMid += (rawMid - this.smoothMid) * 0.22;
      this.smoothTreble += (rawTreble - this.smoothTreble) * 0.25;

      return {
        frequencyData: this.freqBuffer,
        timeDomainData: this.timeBuffer,
        bass: this.smoothBass,
        mid: this.smoothMid,
        treble: this.smoothTreble,
        energy: this.smoothBass * 0.5 + this.smoothMid * 0.35 + this.smoothTreble * 0.15,
      };
    }

    // Gentle idle breathing curve when paused so the canvas stays subtly poised
    const t = performance.now() * 0.001;
    const len = this.freqBuffer.length;
    for (let i = 0; i < len; i++) {
      const n = i / len;
      const wave =
        Math.sin(t * 1.4 + n * 10) * 0.5 +
        0.5 +
        Math.cos(t * 0.8 - n * 6) * 0.25;
      this.freqBuffer[i] = Math.max(0, Math.min(255, Math.floor((1 - n * 0.8) * wave * 28)));
      this.timeBuffer[i] = Math.floor(128 + Math.sin(t * 2.2 + n * Math.PI * 6) * 8);
    }

    this.smoothBass *= 0.9;
    this.smoothMid *= 0.9;
    this.smoothTreble *= 0.9;

    return {
      frequencyData: this.freqBuffer,
      timeDomainData: this.timeBuffer,
      bass: 0.06 + Math.sin(t * 1.3) * 0.02,
      mid: 0.05,
      treble: 0.03,
      energy: 0.05,
    };
  }

  private startDemoScheduler() {
    this.stopDemoScheduler();
    this.schedulerTimer = window.setInterval(() => {
      if (!this.isPlayingState || this.sourceType !== 'demo' || !this.ctx || !this.masterGain) {
        return;
      }
      const track = SYNTH_TRACKS[this.activeDemoId] || SYNTH_TRACKS['midnight-rain'];
      const currentTime = this.getCurrentTime();

      if (currentTime >= track.duration) {
        this.stopDemoScheduler();
        this.isPlayingState = false;
        this.demoStartOffset = track.duration;
        this.onEndedCallback?.();
        return;
      }

      const secPer16th = 60 / track.bpm / 4;
      const lookaheadSec = 0.14;
      const targetStep = Math.floor((currentTime + lookaheadSec) / secPer16th);

      while (this.lastScheduledStep < targetStep) {
        this.lastScheduledStep++;
        const stepTimeTrack = this.lastScheduledStep * secPer16th;
        if (stepTimeTrack < currentTime - 0.05 || stepTimeTrack > track.duration) continue;

        const deltaFromNow = Math.max(0.005, stepTimeTrack - currentTime);
        const audioWhen = this.ctx.currentTime + deltaFromNow;
        this.triggerSynthStep(track, this.lastScheduledStep, audioWhen, secPer16th);
      }
    }, 35);
  }

  private stopDemoScheduler() {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private triggerSynthStep(
    track: SynthTrackDef,
    step: number,
    when: number,
    secPer16th: number
  ) {
    if (!this.ctx || !this.masterGain) return;
    const stepInBar = step % 16;
    const barIndex = Math.floor(step / 16) % track.chords.length;
    const chord = track.chords[barIndex];
    const bassNote = track.bass[barIndex];

    // 1. Warm Chord Pad on beat 1 (and soft syncopated re-voicing for synthpop)
    if (stepInBar === 0 || (track.style === 'synthpop' && stepInBar === 8)) {
      const chordDur = track.style === 'ambient' ? secPer16th * 16 : secPer16th * 10;
      this.playWarmChord(chord, when, chordDur, track.style);
    }

    // 2. Deep Bass Pulse
    if (
      stepInBar === 0 ||
      (track.style === 'lofi' && stepInBar === 10) ||
      (track.style === 'synthpop' && (stepInBar === 4 || stepInBar === 8 || stepInBar === 12))
    ) {
      this.playBassNote(bassNote, when, secPer16th * (track.style === 'ambient' ? 14 : 5), track.style);
    }

    // 3. Melodic Pluck / Bell Arpeggio
    if (stepInBar % 2 === 0) {
      const arpIdx = (stepInBar / 2) % track.arpPattern.length;
      const note = chord[track.arpPattern[arpIdx] % chord.length] + (track.style === 'ambient' ? 12 : 0);
      const shouldPlay =
        track.style === 'synthpop' ||
        (track.style === 'lofi' && (stepInBar === 2 || stepInBar === 6 || stepInBar === 12 || stepInBar === 14)) ||
        (track.style === 'ambient' && (stepInBar === 0 || stepInBar === 6 || stepInBar === 12));

      if (shouldPlay) {
        this.playBellPluck(note, when, secPer16th * 3.5, track.style);
      }
    }

    // 4. Subtle Percussion (Kick / Rim / Shaker)
    if (track.style !== 'ambient') {
      if (stepInBar === 0 || (track.style === 'lofi' && stepInBar === 10) || (track.style === 'synthpop' && stepInBar === 8)) {
        this.playKick(when, track.style === 'synthpop' ? 0.52 : 0.44);
      }
      if (stepInBar === 4 || stepInBar === 12) {
        this.playSnareBrush(when, track.style === 'synthpop' ? 0.16 : 0.12);
      }
      if (stepInBar % 2 === 0) {
        this.playHiHat(when, stepInBar % 4 === 2 ? 0.055 : 0.025);
      }
    }
  }

  private playWarmChord(notes: number[], when: number, duration: number, style: SynthTrackDef['style']) {
    if (!this.ctx || !this.masterGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(style === 'ambient' ? 1100 : 1550, when);
    filter.frequency.exponentialRampToValueAtTime(style === 'ambient' ? 680 : 820, when + duration);

    const env = this.ctx.createGain();
    const peak = style === 'ambient' ? 0.13 : 0.1;
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(peak, when + (style === 'ambient' ? 0.65 : 0.06));
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    filter.connect(env);
    env.connect(this.masterGain);

    for (const midi of notes) {
      const osc = this.ctx.createOscillator();
      osc.type = style === 'synthpop' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), when);
      osc.detune.setValueAtTime((Math.random() - 0.5) * 9, when);
      osc.connect(filter);
      osc.start(when);
      osc.stop(when + duration + 0.05);
    }
  }

  private playBassNote(midi: number, when: number, duration: number, style: SynthTrackDef['style']) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = style === 'synthpop' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), when);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(280, when);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(0.28, when + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  private playBellPluck(midi: number, when: number, duration: number, style: SynthTrackDef['style']) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(midi), when);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(style === 'ambient' ? 0.07 : 0.09, when + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + duration + 0.05);
  }

  private playKick(when: number, level: number) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(level, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.24);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(when);
    osc.stop(when + 0.26);
  }

  private playSnareBrush(when: number, level: number) {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.14);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, when);
    filter.Q.setValueAtTime(0.9, when);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(level, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.14);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    noise.start(when);
  }

  private playHiHat(when: number, level: number) {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.045);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7500, when);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(level, when);
    env.gain.exponentialRampToValueAtTime(0.001, when + 0.045);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    noise.start(when);
  }

  public dispose() {
    this.pause();
    this.stopDemoScheduler();
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
