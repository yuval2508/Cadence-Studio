import { AudioFrameMetrics, LyricLine, VisualConfig } from '../types/studio';
import { computeEffectiveLineEnd, estimateWordWeight, formatTimecode } from '../utils/lrc';

export interface RenderContextState {
  particles: Array<{ x: number; y: number; r: number; vx: number; vy: number; alpha: number }>;
  peakCaps: Float32Array;
  vinylAngle: number;
  grainCanvas: HTMLCanvasElement | null;
}

export function createRenderState(): RenderContextState {
  const particles = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 2.4,
    vx: (Math.random() - 0.5) * 0.00025,
    vy: -0.00018 - Math.random() * 0.00035,
    alpha: 0.15 + Math.random() * 0.45,
  }));

  let grainCanvas: HTMLCanvasElement | null = null;
  if (typeof document !== 'undefined') {
    grainCanvas = document.createElement('canvas');
    grainCanvas.width = 160;
    grainCanvas.height = 160;
    const gctx = grainCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(160, 160);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 28;
      }
      gctx.putImageData(img, 0, 0);
    }
  }

  return {
    particles,
    peakCaps: new Float32Array(64),
    vinylAngle: 0,
    grainCanvas,
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  config: VisualConfig;
  metrics: AudioFrameMetrics;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  lyrics: LyricLine[];
  backdropImg: HTMLImageElement | null;
  coverImg: HTMLImageElement | null;
  state: RenderContextState;
  showSafeZones: boolean;
  elapsedSec: number;
}

export function renderStudioFrame(params: RenderFrameParams) {
  const {
    ctx,
    width,
    height,
    config,
    metrics,
    currentTime,
    duration,
    isPlaying,
    lyrics,
    backdropImg,
    coverImg,
    state,
    showSafeZones,
    elapsedSec,
  } = params;

  const isPortrait = height > width;
  const minDim = Math.min(width, height);
  const react = config.reactivity;
  const bass = Math.min(1.5, metrics.bass * react);
  const energy = Math.min(1.5, metrics.energy * react);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // 1. Backdrop Layer
  drawBackdrop(ctx, width, height, backdropImg, config, bass, elapsedSec);

  // 2. Ambient Floating Dust Motes
  drawParticles(ctx, width, height, state, config.accentColor, energy, isPlaying);

  // 3. Visualizer Layer (subtle opacity balance when lyrics are active)
  ctx.save();
  const isLyrical = config.mode === 'lyrical';
  if (isLyrical && config.visualizer === 'radial-aura') {
    ctx.globalAlpha = 0.55;
  } else if (isLyrical && config.visualizer === 'vinyl-session') {
    ctx.globalAlpha = 0.72;
  }

  switch (config.visualizer) {
    case 'radial-aura':
      drawRadialAura(ctx, width, height, minDim, config, metrics, coverImg, backdropImg, bass, elapsedSec);
      break;
    case 'studio-spectrum':
      drawStudioSpectrum(ctx, width, height, config, metrics, state, isPortrait, isLyrical);
      break;
    case 'colorful-bars':
      drawColorfulBars(ctx, width, height, config, metrics, state, elapsedSec, isPortrait, isLyrical);
      break;
    case 'silk-waveform':
      drawSilkWaveform(ctx, width, height, config, metrics, elapsedSec, isLyrical);
      break;
    case 'vinyl-session':
      drawVinylSession(ctx, width, height, minDim, config, metrics, coverImg, backdropImg, state, isPlaying, isLyrical);
      break;
    case 'horizon-grid':
      drawHorizonGrid(ctx, width, height, config, metrics, elapsedSec, isLyrical);
      break;
  }
  ctx.restore();

  // 4. Synchronized Lyrics Layer (Lyrical Mode)
  if (isLyrical) {
    drawLyricsLayer(ctx, width, height, config, lyrics, currentTime, bass, isPortrait);
  }

  // 5. Track Identity & Progress Overlay
  drawTrackMetadata(ctx, width, height, config, currentTime, duration, isPortrait);

  // 6. Film Grain Texture
  if (config.filmGrain > 0.02 && state.grainCanvas) {
    ctx.save();
    ctx.globalAlpha = config.filmGrain * 0.45;
    ctx.globalCompositeOperation = 'overlay';
    const pattern = ctx.createPattern(state.grainCanvas, 'repeat');
    if (pattern) {
      const ox = (Math.floor(elapsedSec * 24) * 37) % 160;
      const oy = (Math.floor(elapsedSec * 24) * 53) % 160;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pattern;
      ctx.fillRect(ox, oy, width + 160, height + 160);
    }
    ctx.restore();
  }

  // 7. Optional YouTube Safe-Zone Overlay (Preview Only)
  if (showSafeZones) {
    drawYouTubeSafeZones(ctx, width, height, isPortrait);
  }

  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  img: HTMLImageElement | null,
  config: VisualConfig,
  bass: number,
  elapsedSec: number
) {
  if (img && img.complete && img.naturalWidth > 0) {
    const baseScale = 1.03 + Math.sin(elapsedSec * 0.25) * 0.015 + bass * 0.055 * config.bassZoom;
    const imgRatio = img.naturalWidth / img.naturalHeight;
    const canvasRatio = width / height;

    let drawW = width;
    let drawH = height;
    if (imgRatio > canvasRatio) {
      drawH = height * baseScale;
      drawW = drawH * imgRatio;
    } else {
      drawW = width * baseScale;
      drawH = drawW / imgRatio;
    }

    const dx = (width - drawW) / 2;
    const dy = (height - drawH) / 2;

    ctx.save();
    if (config.backdropBlur > 0) {
      ctx.filter = `blur(${config.backdropBlur * (width / 1280)}px)`;
    }
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
  } else {
    // Rich studio matte procedural gradient
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      width * 0.05,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.78
    );
    grad.addColorStop(0, hexToRgba(config.accentColor, 0.14 + bass * 0.08));
    grad.addColorStop(0.45, '#131319');
    grad.addColorStop(1, '#070709');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Measured contrast scrim + radial vignette
  ctx.fillStyle = `rgba(6, 6, 9, ${config.backdropDim})`;
  ctx.fillRect(0, 0, width, height);

  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    Math.min(width, height) * 0.24,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.74
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: RenderContextState,
  accent: string,
  energy: number,
  isPlaying: boolean
) {
  const speedMul = isPlaying ? 1 + energy * 2.2 : 0.4;
  ctx.save();
  for (const p of state.particles) {
    p.x += p.vx * speedMul;
    p.y += p.vy * speedMul;
    if (p.y < -0.02) {
      p.y = 1.02;
      p.x = Math.random();
    }
    if (p.x < -0.02) p.x = 1.02;
    if (p.x > 1.02) p.x = -0.02;

    const px = p.x * width;
    const py = p.y * height;
    const radius = p.r * (width / 1280) * (1 + energy * 0.5);
    ctx.fillStyle = hexToRgba(accent, p.alpha * (0.45 + energy * 0.5));
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRadialAura(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  minDim: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  coverImg: HTMLImageElement | null,
  backdropImg: HTMLImageElement | null,
  bass: number,
  elapsedSec: number
) {
  const cx = width * 0.5;
  const cy = height * (config.mode === 'lyrical' ? 0.48 : 0.47);
  const baseRadius = minDim * (config.mode === 'lyrical' ? 0.2 : 0.215);
  const pulseRadius = baseRadius * (1 + bass * 0.09);

  // Soft outer ambient glow
  const glow = ctx.createRadialGradient(cx, cy, pulseRadius * 0.6, cx, cy, pulseRadius * 2.1);
  glow.addColorStop(0, hexToRgba(config.accentColor, 0.2 + bass * 0.16));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, pulseRadius * 2.1, 0, Math.PI * 2);
  ctx.fill();

  // Frequency radial bars (mirrored left-right for aesthetic symmetry)
  const bars = 88;
  const freq = metrics.frequencyData;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(elapsedSec * 0.04);

  for (let i = 0; i < bars; i++) {
    const mirrorIdx = i < bars / 2 ? i : bars - 1 - i;
    const bin = Math.floor((mirrorIdx / (bars / 2)) * 96) + 2;
    const raw = (freq[bin] || 0) / 255;
    const barLen = Math.max(4, Math.pow(raw, 1.15) * minDim * 0.16 * config.reactivity);
    const angle = (i / bars) * Math.PI * 2 - Math.PI / 2;

    const x1 = Math.cos(angle) * (pulseRadius + 6);
    const y1 = Math.sin(angle) * (pulseRadius + 6);
    const x2 = Math.cos(angle) * (pulseRadius + 6 + barLen);
    const y2 = Math.sin(angle) * (pulseRadius + 6 + barLen);

    ctx.strokeStyle = hexToRgba(config.accentColor, 0.32 + raw * 0.68);
    ctx.lineWidth = Math.max(2, (minDim / 720) * 2.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();

  // Subtle concentric guide ring
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = Math.max(1.5, minDim * 0.002);
  ctx.beginPath();
  ctx.arc(cx, cy, pulseRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Center medallion (only full artwork in instrumental mode; subtle ring in lyrical mode)
  if (config.mode === 'instrumental') {
    const art = coverImg || backdropImg;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, pulseRadius - 3, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (art && art.complete && art.naturalWidth > 0) {
      const size = (pulseRadius - 3) * 2;
      const ratio = art.naturalWidth / art.naturalHeight;
      let sw = size;
      let sh = size;
      if (ratio > 1) sw = size * ratio;
      else sh = size / ratio;
      ctx.drawImage(art, cx - sw / 2, cy - sh / 2, sw, sh);
      ctx.fillStyle = 'rgba(9, 9, 11, 0.28)';
      ctx.fillRect(cx - pulseRadius, cy - pulseRadius, size, size);
    } else {
      ctx.fillStyle = '#121216';
      ctx.fill();
    }

    // Center monogram
    const initials = (config.trackTitle || 'CS')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `600 ${Math.round(pulseRadius * 0.36)}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, cx, cy);
    ctx.restore();
  }
}

function drawStudioSpectrum(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  state: RenderContextState,
  isPortrait: boolean,
  isLyrical: boolean
) {
  const barCount = isPortrait ? 40 : 64;
  const marginX = width * 0.1;
  const totalW = width - marginX * 2;
  const step = totalW / barCount;
  const barW = Math.max(3, step * 0.56);
  const baselineY = height * (isLyrical ? 0.84 : 0.72);
  const maxBarH = height * (isLyrical ? 0.18 : 0.34);

  const freq = metrics.frequencyData;

  for (let i = 0; i < barCount; i++) {
    // Symmetric low frequencies toward center
    const distFromCenter = Math.abs(i - (barCount - 1) / 2) / (barCount / 2);
    const bin = Math.min(120, Math.floor(distFromCenter * 82) + 2);
    const norm = Math.min(1, ((freq[bin] || 0) / 255) * config.reactivity);
    const barH = Math.max(4, Math.pow(norm, 1.15) * maxBarH);

    // Smooth peak cap decay
    const prevPeak = state.peakCaps[i] || 0;
    state.peakCaps[i] = barH > prevPeak ? barH : Math.max(barH, prevPeak - height * 0.0022);

    const x = marginX + i * step + (step - barW) / 2;

    // Main upward bar
    const grad = ctx.createLinearGradient(0, baselineY - barH, 0, baselineY);
    grad.addColorStop(0, hexToRgba(config.accentColor, 0.95));
    grad.addColorStop(1, hexToRgba(config.accentColor, 0.25));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, baselineY - barH, barW, barH, [3, 3, 0, 0]);
    ctx.fill();

    // Subtle peak cap
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(x, baselineY - state.peakCaps[i] - 4, barW, 2);

    // Subtle floor reflection
    const reflH = barH * 0.26;
    const reflGrad = ctx.createLinearGradient(0, baselineY + 3, 0, baselineY + 3 + reflH);
    reflGrad.addColorStop(0, hexToRgba(config.accentColor, 0.22));
    reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = reflGrad;
    ctx.fillRect(x, baselineY + 3, barW, reflH);
  }

  // Horizon hairline
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(marginX, baselineY + 1);
  ctx.lineTo(width - marginX, baselineY + 1);
  ctx.stroke();
}

function drawColorfulBars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  state: RenderContextState,
  elapsedSec: number,
  isPortrait: boolean,
  isLyrical: boolean
) {
  const barCount = isPortrait ? 34 : 56;
  const marginX = width * 0.085;
  const totalW = width - marginX * 2;
  const step = totalW / barCount;
  const barW = Math.max(4, step * 0.62);
  const baselineY = height * (isLyrical ? 0.85 : 0.74);
  const maxBarH = height * (isLyrical ? 0.2 : 0.42);
  const freq = metrics.frequencyData;

  ctx.save();

  // Subtle ambient spectral glow along the baseline
  const horizonGlow = ctx.createLinearGradient(marginX, baselineY, width - marginX, baselineY);
  horizonGlow.addColorStop(0, 'rgba(251, 113, 133, 0.22)');
  horizonGlow.addColorStop(0.28, 'rgba(250, 204, 21, 0.22)');
  horizonGlow.addColorStop(0.54, 'rgba(52, 211, 153, 0.22)');
  horizonGlow.addColorStop(0.78, 'rgba(56, 189, 248, 0.22)');
  horizonGlow.addColorStop(1, 'rgba(167, 139, 250, 0.22)');

  const floorWash = ctx.createLinearGradient(0, baselineY - maxBarH * 0.35, 0, baselineY + maxBarH * 0.25);
  floorWash.addColorStop(0, 'rgba(0,0,0,0)');
  floorWash.addColorStop(0.55, 'rgba(255,255,255,0.06)');
  floorWash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = floorWash;
  ctx.fillRect(marginX, baselineY - maxBarH * 0.35, totalW, maxBarH * 0.6);

  for (let i = 0; i < barCount; i++) {
    const t = i / (barCount - 1);
    // Logarithmic frequency spread across left-to-right bars for rich full-range movement
    const bin = Math.min(126, Math.floor(Math.pow(t, 1.35) * 96) + 2);
    const raw = (freq[bin] || 0) / 255;
    // Slight weighting so high frequencies stay visually lively alongside bass
    const weighted = raw * (0.88 + t * 0.35) * config.reactivity;
    const norm = Math.min(1, weighted);
    const barH = Math.max(6, Math.pow(norm, 1.08) * maxBarH);

    // Smooth peak cap decay
    const prevPeak = state.peakCaps[i] || 0;
    state.peakCaps[i] = barH > prevPeak ? barH : Math.max(barH, prevPeak - height * 0.0026);

    const x = marginX + i * step + (step - barW) / 2;

    // Smooth chromatic hue progression across the bar spectrum with gentle drift
    const hue = (345 + t * 285 + elapsedSec * 14) % 360;
    const topColor = `hsla(${hue}, 92%, 66%, 0.98)`;
    const midColor = `hsla(${(hue + 18) % 360}, 88%, 55%, 0.88)`;
    const baseColor = `hsla(${(hue + 34) % 360}, 82%, 42%, 0.35)`;

    const barGrad = ctx.createLinearGradient(0, baselineY - barH, 0, baselineY);
    barGrad.addColorStop(0, topColor);
    barGrad.addColorStop(0.55, midColor);
    barGrad.addColorStop(1, baseColor);

    ctx.shadowColor = `hsla(${hue}, 95%, 60%, ${0.25 + norm * 0.4})`;
    ctx.shadowBlur = 14 * (width / 1280);
    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.roundRect(x, baselineY - barH, barW, barH, [4, 4, 1, 1]);
    ctx.fill();

    // Luminous floating peak cap
    ctx.shadowBlur = 8;
    ctx.fillStyle = `hsla(${hue}, 100%, 86%, 0.95)`;
    ctx.beginPath();
    ctx.roundRect(x, baselineY - state.peakCaps[i] - 6, barW, 3, 2);
    ctx.fill();

    // Soft mirrored color reflection below baseline
    ctx.shadowBlur = 0;
    const reflH = barH * 0.28;
    const reflGrad = ctx.createLinearGradient(0, baselineY + 4, 0, baselineY + 4 + reflH);
    reflGrad.addColorStop(0, `hsla(${hue}, 90%, 60%, 0.28)`);
    reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = reflGrad;
    ctx.beginPath();
    ctx.roundRect(x, baselineY + 4, barW, reflH, [1, 1, 3, 3]);
    ctx.fill();
  }

  // Colored horizon hairline
  ctx.shadowBlur = 0;
  ctx.strokeStyle = horizonGlow;
  ctx.lineWidth = Math.max(1.5, width / 900);
  ctx.beginPath();
  ctx.moveTo(marginX, baselineY + 1);
  ctx.lineTo(width - marginX, baselineY + 1);
  ctx.stroke();

  ctx.restore();
}

function drawSilkWaveform(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  elapsedSec: number,
  isLyrical: boolean
) {
  const timeData = metrics.timeDomainData;
  const centerY = height * (isLyrical ? 0.78 : 0.52);
  const ampScale = height * (isLyrical ? 0.09 : 0.17) * config.reactivity;

  const layers = [
    { color: hexToRgba(config.accentColor, 0.85), width: 3, phase: 0, gain: 1.0 },
    { color: 'rgba(255,255,255,0.45)', width: 1.8, phase: 1.4, gain: 0.68 },
    { color: hexToRgba(config.accentColor, 0.3), width: 1.2, phase: 2.9, gain: 1.25 },
  ];

  ctx.save();
  for (const layer of layers) {
    ctx.beginPath();
    const samples = 96;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const x = t * width;
      const idx = Math.min(timeData.length - 1, Math.floor(t * (timeData.length - 1)));
      const sample = (timeData[idx] - 128) / 128;
      // Taper edges gracefully so waveform breathes in the center
      const envelope = Math.sin(t * Math.PI);
      const harmonic =
        Math.sin(t * Math.PI * 5 + elapsedSec * 1.8 + layer.phase) *
        (0.14 + metrics.mid * 0.42);
      const y = centerY + (sample * 1.35 + harmonic) * envelope * ampScale * layer.gain;

      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = layer.width * (width / 1280);
    ctx.shadowColor = hexToRgba(config.accentColor, 0.45);
    ctx.shadowBlur = 14;
    ctx.stroke();
  }
  ctx.restore();
}

function drawVinylSession(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  minDim: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  coverImg: HTMLImageElement | null,
  backdropImg: HTMLImageElement | null,
  state: RenderContextState,
  isPlaying: boolean,
  isLyrical: boolean
) {
  if (isPlaying) {
    state.vinylAngle += 0.014;
  }

  const cx = isLyrical ? width * 0.5 : width * 0.5;
  const cy = isLyrical ? height * 0.48 : height * 0.48;
  const radius = minDim * (isLyrical ? 0.25 : 0.31);

  // Subtle frequency arc behind record
  const freq = metrics.frequencyData;
  const arcBars = 64;
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < arcBars; i++) {
    const bin = Math.floor((i / arcBars) * 80) + 2;
    const raw = (freq[bin] || 0) / 255;
    const len = raw * minDim * 0.075 * config.reactivity;
    const angle = (i / arcBars) * Math.PI * 2;
    ctx.strokeStyle = hexToRgba(config.accentColor, 0.2 + raw * 0.6);
    ctx.lineWidth = Math.max(2, minDim * 0.003);
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * (radius + 8), Math.sin(angle) * (radius + 8));
    ctx.lineTo(Math.cos(angle) * (radius + 8 + len), Math.sin(angle) * (radius + 8 + len));
    ctx.stroke();
  }

  // Record outer shadow
  ctx.shadowColor = 'rgba(0,0,0,0.72)';
  ctx.shadowBlur = 45;
  ctx.fillStyle = '#0c0c0f';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Spinning platter group
  ctx.save();
  ctx.rotate(state.vinylAngle);

  // Subtle micro-grooves
  for (let r = radius * 0.44; r < radius * 0.96; r += Math.max(3, radius * 0.028)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Center label artwork
  const labelR = radius * 0.36;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, labelR, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const art = coverImg || backdropImg;
  if (art && art.complete && art.naturalWidth > 0) {
    const s = labelR * 2;
    const ratio = art.naturalWidth / art.naturalHeight;
    let sw = s;
    let sh = s;
    if (ratio > 1) sw = s * ratio;
    else sh = s / ratio;
    ctx.drawImage(art, -sw / 2, -sh / 2, sw, sh);
  } else {
    ctx.fillStyle = config.accentColor;
    ctx.fill();
  }
  ctx.restore();

  // Label ring & spindle hole
  ctx.strokeStyle = hexToRgba(config.accentColor, 0.75);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, labelR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Static specular sheen across vinyl
  const sheen = ctx.createLinearGradient(-radius, -radius, radius, radius);
  sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawHorizonGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  metrics: AudioFrameMetrics,
  elapsedSec: number,
  isLyrical: boolean
) {
  const rows = 9;
  const freq = metrics.frequencyData;
  const startY = height * (isLyrical ? 0.66 : 0.44);
  const endY = height * 0.94;

  ctx.save();
  for (let r = 0; r < rows; r++) {
    const depth = r / (rows - 1); // 0 = far horizon, 1 = foreground
    const baseY = startY + Math.pow(depth, 1.35) * (endY - startY);
    const amp = (14 + depth * 56) * config.reactivity * (width / 1280);

    ctx.beginPath();
    const cols = 48;
    for (let c = 0; c <= cols; c++) {
      const t = c / cols;
      const x = t * width;
      const centerBell = Math.pow(Math.sin(t * Math.PI), 1.4);
      const bin = Math.min(110, Math.floor(Math.abs(t - 0.5) * 140) + r * 3);
      const energyVal = (freq[bin] || 0) / 255;
      const undulation = Math.sin(t * 9 + elapsedSec * 1.1 + r * 0.9) * 0.22;
      const y = baseY - (energyVal * 0.85 + Math.max(0, undulation)) * centerBell * amp;

      if (c === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }

    ctx.strokeStyle = hexToRgba(config.accentColor, 0.16 + depth * 0.62);
    ctx.lineWidth = (1 + depth * 1.4) * (width / 1280);
    ctx.stroke();

    // Subtle dark fill underneath each ridge for topographic occlusion
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
    ctx.closePath();
    ctx.fillStyle = `rgba(9, 9, 12, ${0.22 + depth * 0.16})`;
    ctx.fill();
  }
  ctx.restore();
}

function drawLyricsLayer(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  lyrics: LyricLine[],
  currentTime: number,
  bass: number,
  isPortrait: boolean
) {
  if (lyrics.length === 0) return;

  const sorted = [...lyrics].sort((a, b) => a.time - b.time);
  let activeIdx = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].time <= currentTime) {
      activeIdx = i;
    } else {
      break;
    }
  }

  // If before first line, preview first line gently when within 1.5s, or stay clean
  if (activeIdx === -1) {
    const first = sorted[0];
    if (first && first.time - currentTime < 1.2) {
      const alpha = Math.max(0, 1 - (first.time - currentTime) / 1.2) * 0.55;
      ctx.save();
      ctx.globalAlpha = alpha;
      drawSingleCenteredLyric(ctx, width, height, first.text, config, isPortrait, 0.95);
      ctx.restore();
    }
    return;
  }

  const active = sorted[activeIdx];
  const prev = activeIdx > 0 ? sorted[activeIdx - 1] : null;
  const next = activeIdx < sorted.length - 1 ? sorted[activeIdx + 1] : null;

  const effectiveEnd = computeEffectiveLineEnd(active, next, config.karaokeSpeed);
  const lineDuration = Math.max(0.45, effectiveEnd - active.time);
  const lineElapsed = currentTime - active.time;
  const lineProgress = Math.max(0, Math.min(1, lineElapsed / lineDuration));

  // If there is a long instrumental break after this line ends, fade it out softly instead of freezing it
  const postEndSilence = currentTime - effectiveEnd;
  const hasLongGapAfter = !next || next.time - effectiveEnd > 3.2;
  const tailFade =
    hasLongGapAfter && postEndSilence > 1.6
      ? Math.max(0, 1 - (postEndSilence - 1.6) / 1.1)
      : 1;
  if (tailFade <= 0.01) return;

  // Smooth entry easing
  const enterT = Math.min(1, lineElapsed / 0.35);
  const easeOut = 1 - Math.pow(1 - enterT, 3);
  const yCenter = height * config.lyricPositionY;
  const scaleFactor = (isPortrait ? width / 760 : width / 1280) * config.lyricSize;
  const maxTextWidth = width * (isPortrait ? 0.84 : 0.72);

  ctx.save();
  ctx.globalAlpha *= tailFade;

  if (config.lyricStyle === 'editorial-serif') {
    const fontSize = Math.round(54 * scaleFactor);
    ctx.font = `600 ${fontSize}px "Playfair Display", Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, active.text, maxTextWidth);
    const lineH = fontSize * 1.28;
    const totalH = lines.length * lineH;

    // Soft readability glow scrim behind text
    const scrim = ctx.createRadialGradient(width / 2, yCenter, 10, width / 2, yCenter, maxTextWidth * 0.65);
    scrim.addColorStop(0, 'rgba(5,5,8,0.62)');
    scrim.addColorStop(1, 'rgba(5,5,8,0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, yCenter - totalH * 1.4, width, totalH * 2.8);

    const driftY = (1 - easeOut) * 16;
    ctx.globalAlpha = easeOut;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#FAF8F5';

    lines.forEach((line, idx) => {
      const y = yCenter - totalH / 2 + lineH * (idx + 0.5) + driftY;
      ctx.fillText(line, width / 2, y);
    });

    if (next) {
      ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.42 * easeOut;
      ctx.font = `400 ${Math.round(22 * scaleFactor)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#E4E4E7';
      ctx.fillText(next.text, width / 2, yCenter + totalH / 2 + 34 * scaleFactor);
    }
  } else if (config.lyricStyle === 'karaoke-sweep') {
    const fontSize = Math.round(46 * scaleFactor);
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, active.text, maxTextWidth);
    const lineH = fontSize * 1.32;
    const totalH = lines.length * lineH;

    // Build syllable-weighted word timing spans across all wrapped visual lines
    const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
    const allWordWeights = lineWords.flat().map((w) => estimateWordWeight(w));
    const totalWeight = Math.max(
      0.01,
      allWordWeights.reduce((acc, w) => acc + w, 0)
    );
    const spaceW = ctx.measureText(' ').width;

    let weightCursor = 0;

    lines.forEach((line, idx) => {
      const y = yCenter - totalH / 2 + lineH * (idx + 0.5);
      const lineW = ctx.measureText(line).width;
      const startX = width / 2 - lineW / 2;

      // Dim base lyric
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillText(line, width / 2, y);

      // Map current phrase progress onto exact pixel width of the active word on this line
      const wordsInLine = lineWords[idx];
      let xCursor = startX;
      let sweepEndX = startX;

      for (let wIdx = 0; wIdx < wordsInLine.length; wIdx++) {
        const word = wordsInLine[wIdx];
        const wordW = ctx.measureText(word).width;
        const wWeight = estimateWordWeight(word);
        const segStart = weightCursor / totalWeight;
        const segEnd = (weightCursor + wWeight) / totalWeight;
        weightCursor += wWeight;

        const wordRight = xCursor + wordW + (wIdx < wordsInLine.length - 1 ? spaceW : 0);

        if (lineProgress >= segEnd) {
          sweepEndX = wordRight;
        } else if (lineProgress > segStart) {
          const wordFrac = (lineProgress - segStart) / Math.max(0.0001, segEnd - segStart);
          sweepEndX = xCursor + wordW * wordFrac;
        }

        xCursor = wordRight;
      }

      const clipW = Math.max(0, Math.min(lineW + 12, sweepEndX - startX));
      if (clipW > 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(startX - 4, y - lineH * 0.65, clipW + 6, lineH * 1.3);
        ctx.clip();
        ctx.fillStyle = config.accentColor;
        ctx.fillText(line, width / 2, y);
        ctx.restore();
      }
    });

    if (next) {
      ctx.font = `500 ${Math.round(21 * scaleFactor)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillText(next.text, width / 2, yCenter + totalH / 2 + 36 * scaleFactor);
    }
  } else if (config.lyricStyle === 'minimal-lower') {
    const fontSize = Math.round(32 * scaleFactor);
    ctx.font = `500 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, active.text, maxTextWidth);
    const lineH = fontSize * 1.36;
    const totalH = lines.length * lineH;
    const bottomY = Math.max(height * 0.62, Math.min(height * 0.82, yCenter + height * 0.16));

    // Clean cinema subtitle band
    const padX = 28 * scaleFactor;
    const padY = 14 * scaleFactor;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.globalAlpha = easeOut;
    ctx.fillStyle = 'rgba(9, 9, 12, 0.72)';
    ctx.beginPath();
    ctx.roundRect(
      width / 2 - maxLineW / 2 - padX,
      bottomY - totalH / 2 - padY,
      maxLineW + padX * 2,
      totalH + padY * 2,
      8
    );
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    lines.forEach((line, idx) => {
      const y = bottomY - totalH / 2 + lineH * (idx + 0.5);
      ctx.fillText(line, width / 2, y);
    });
  } else if (config.lyricStyle === 'stacked-scroll') {
    const activeSize = Math.round(44 * scaleFactor);
    const sideSize = Math.round(27 * scaleFactor);
    const drift = (1 - easeOut) * 28 * scaleFactor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Previous line above
    if (prev) {
      ctx.font = `500 ${sideSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      ctx.fillText(prev.text, width / 2, yCenter - 78 * scaleFactor + drift * 0.5, maxTextWidth);
    }

    // Active line centered with glow
    ctx.font = `700 ${activeSize}px "Plus Jakarta Sans", sans-serif`;
    const lines = wrapText(ctx, active.text, maxTextWidth);
    const lineH = activeSize * 1.26;
    const totalH = lines.length * lineH;
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#FFFFFF';
    lines.forEach((line, idx) => {
      const y = yCenter - totalH / 2 + lineH * (idx + 0.5) + drift * 0.4;
      ctx.fillText(line, width / 2, y);
    });
    ctx.shadowBlur = 0;

    // Next line below
    if (next) {
      ctx.font = `500 ${sideSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.fillText(next.text, width / 2, yCenter + totalH / 2 + 54 * scaleFactor + drift * 0.5, maxTextWidth);
    }
  } else if (config.lyricStyle === 'bold-kinetic') {
    const punch = 1 + bass * 0.055;
    const fontSize = Math.round(60 * scaleFactor * punch);
    ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, active.text, maxTextWidth);
    const lineH = fontSize * 1.15;
    const totalH = lines.length * lineH;

    ctx.globalAlpha = easeOut;
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 28;
    ctx.fillStyle = '#FFFFFF';

    lines.forEach((line, idx) => {
      const y = yCenter - totalH / 2 + lineH * (idx + 0.5) + (1 - easeOut) * 20;
      ctx.fillText(line, width / 2, y);
    });

    // Subtle accent underline synced to line duration
    const barW = Math.min(220 * scaleFactor, maxTextWidth * 0.35);
    const barY = yCenter + totalH / 2 + 24 * scaleFactor;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(width / 2 - barW / 2, barY, barW, 3);
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(width / 2 - barW / 2, barY, barW * lineProgress, 3);
  }

  ctx.restore();
}

function drawSingleCenteredLyric(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  config: VisualConfig,
  isPortrait: boolean,
  scaleMod: number
) {
  const scaleFactor = (isPortrait ? width / 760 : width / 1280) * config.lyricSize * scaleMod;
  ctx.font = `500 ${Math.round(38 * scaleFactor)}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FAF8F5';
  ctx.fillText(text, width / 2, height * config.lyricPositionY, width * 0.76);
}

function drawTrackMetadata(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: VisualConfig,
  currentTime: number,
  duration: number,
  isPortrait: boolean
) {
  const scale = isPortrait ? width / 720 : width / 1280;
  const padX = Math.round(56 * scale);
  const padY = Math.round(48 * scale);

  ctx.save();

  if (config.titlePlacement !== 'hidden') {
    const titleSize = Math.round(30 * scale);
    const artistSize = Math.round(16 * scale);

    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 16;

    if (config.titlePlacement === 'bottom-left') {
      const yBase = height - padY - (config.showProgressBar ? 26 * scale : 0);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      ctx.font = `600 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(config.trackTitle || 'Untitled Track', padX, yBase - artistSize * 1.45);

      ctx.font = `400 ${artistSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(244, 244, 245, 0.72)';
      const subLine = [config.artistName, config.subtitleText].filter(Boolean).join('  ·  ');
      ctx.fillText(subLine, padX, yBase);
    } else if (config.titlePlacement === 'top-left') {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      ctx.font = `600 ${Math.round(24 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(config.trackTitle || 'Untitled Track', padX, padY);

      ctx.font = `400 ${Math.round(14 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(244, 244, 245, 0.68)';
      const subLine = [config.artistName, config.subtitleText].filter(Boolean).join('  ·  ');
      ctx.fillText(subLine, padX, padY + 32 * scale);
    } else if (config.titlePlacement === 'centered') {
      const yTop = height * (config.mode === 'lyrical' ? 0.14 : 0.79);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = `600 ${Math.round(28 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(config.trackTitle || 'Untitled Track', width / 2, yTop);

      ctx.font = `400 ${Math.round(15 * scale)}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = 'rgba(244, 244, 245, 0.68)';
      const subLine = [config.artistName, config.subtitleText].filter(Boolean).join('  ·  ');
      ctx.fillText(subLine, width / 2, yTop + 32 * scale);
    }
  }

  // Clean architectural progress bar at very bottom
  if (config.showProgressBar) {
    const barY = height - Math.round(32 * scale);
    const barW = width - padX * 2;
    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(padX, barY, barW, Math.max(2, 2.5 * scale));

    ctx.fillStyle = config.accentColor;
    ctx.fillRect(padX, barY, barW * progress, Math.max(2, 2.5 * scale));

    // Right-aligned tabular timecode
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `400 ${Math.round(13 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(244,244,245,0.68)';
    ctx.fillText(
      `${formatTimecode(currentTime)} / ${formatTimecode(duration)}`,
      width - padX,
      barY - 10 * scale
    );
  }

  ctx.restore();
}

function drawYouTubeSafeZones(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isPortrait: boolean
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(242, 183, 5, 0.55)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1.5;

  if (isPortrait) {
    // YouTube Shorts right rail (buttons) + bottom caption zone
    const rightRailW = width * 0.16;
    const bottomZoneH = height * 0.22;
    ctx.fillStyle = 'rgba(242, 183, 5, 0.08)';
    ctx.fillRect(width - rightRailW, height * 0.42, rightRailW, height * 0.36);
    ctx.fillRect(0, height - bottomZoneH, width, bottomZoneH);
    ctx.strokeRect(width * 0.05, height * 0.08, width * 0.78, height * 0.68);
  } else {
    // YouTube 16:9 bottom player scrubber margin + 5% title safe frame
    const bottomZoneH = height * 0.12;
    ctx.fillStyle = 'rgba(242, 183, 5, 0.07)';
    ctx.fillRect(0, height - bottomZoneH, width, bottomZoneH);
    ctx.strokeRect(width * 0.05, height * 0.05, width * 0.9, height * 0.83);
  }
  ctx.restore();
}
