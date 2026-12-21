import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Monitor, Shield, Smartphone } from 'lucide-react';
import { StudioAudioEngine } from './audio/audioEngine';
import { prepareAudioForAnalysis } from './audio/audioCompressor';
import { BackdropPanel } from './components/BackdropPanel';
import { ExportModal, ExportQuality } from './components/ExportModal';
import { LyricsPanel } from './components/LyricsPanel';
import { SynchronizedLyricDisplay } from './components/SynchronizedLyricDisplay';
import { TemplatesPanel } from './components/TemplatesPanel';
import { TopBar } from './components/TopBar';
import { TransportBar } from './components/TransportBar';
import { VisualsPanel } from './components/VisualsPanel';
import { BACKDROPS, DEFAULT_CONFIG, DEMO_TRACKS } from './data/presets';
import { createRenderState, renderStudioFrame } from './renderer/canvasRenderer';
import {
  LyricLine,
  SavedPreset,
  StudioTab,
  StudioTemplate,
  VisualConfig,
  VisualizerStyle,
} from './types/studio';
import {
  distributePlainLyrics,
  lyricsToRawScript,
  parseLrcContent,
  stripSquareBrackets,
} from './utils/lrc';

const PRESETS_STORAGE_KEY = 'cadence_studio_saved_presets_v1';

const QUICK_VISUALIZERS: Array<{ id: VisualizerStyle; label: string }> = [
  { id: 'radial-aura', label: 'Radial' },
  { id: 'studio-spectrum', label: 'Bars' },
  { id: 'colorful-bars', label: 'Color Bars' },
  { id: 'silk-waveform', label: 'Waveform' },
  { id: 'vinyl-session', label: 'Vinyl' },
  { id: 'horizon-grid', label: 'Horizon' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('visuals');
  const [config, setConfig] = useState<VisualConfig>(DEFAULT_CONFIG);
  const [lyrics, setLyrics] = useState<LyricLine[]>(DEMO_TRACKS[1].lyrics);
  const [selectedDemoId, setSelectedDemoId] = useState<string | null>(DEMO_TRACKS[0].id);
  const [activeSourceLabel, setActiveSourceLabel] = useState<string>(
    `${DEMO_TRACKS[0].title} · ${DEMO_TRACKS[0].genre}`
  );

  // Playback UI state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(DEMO_TRACKS[0].duration);
  const [volume, setVolume] = useState(0.85);
  const [showSafeZones, setShowSafeZones] = useState(false);

  // Export state
  const [exportOpen, setExportOpen] = useState(false);
  const [exportQuality, setExportQuality] = useState<ExportQuality>('1080p');
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);

  // Uploaded audio & lyrics extraction / auto-sync state
  const uploadedFileRef = useRef<File | null>(null);
  const lastRawLyricsScriptRef = useRef<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isExtractingLyrics, setIsExtractingLyrics] = useState(false);
  const [isSyncingLyrics, setIsSyncingLyrics] = useState(false);
  const [extractionNotice, setExtractionNotice] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);

  // Saved local presets
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(() => {
    try {
      const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as SavedPreset[]) : [];
    } catch {
      return [];
    }
  });

  // Engine, Canvas & Recording Refs
  const audioRef = useRef<StudioAudioEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderStateRef = useRef(createRenderState());
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartPerfRef = useRef<number>(0);

  // Live refs so requestAnimationFrame reads latest state without restarting loop
  const configRef = useRef(config);
  configRef.current = config;
  const lyricsRef = useRef(lyrics);
  lyricsRef.current = lyrics;
  const showSafeZonesRef = useRef(showSafeZones);
  showSafeZonesRef.current = showSafeZones;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;

  const canvasResolution = useMemo(() => {
    if (config.aspectRatio === '9:16') {
      return exportQuality === '1080p'
        ? { width: 1080, height: 1920 }
        : { width: 720, height: 1280 };
    }
    return exportQuality === '1080p'
      ? { width: 1920, height: 1080 }
      : { width: 1280, height: 720 };
  }, [config.aspectRatio, exportQuality]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    audioRef.current?.pause();
    setIsPlaying(false);
    setIsRecording(false);
  }, []);

  // Initialize audio engine once
  useEffect(() => {
    const engine = new StudioAudioEngine();
    engine.loadDemo(DEMO_TRACKS[0].id);
    engine.setOnEnded(() => {
      setIsPlaying(false);
      if (isRecordingRef.current) {
        stopRecording();
      }
    });
    audioRef.current = engine;

    return () => {
      engine.dispose();
      audioRef.current = null;
    };
  }, [stopRecording]);

  // Persist local presets
  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(savedPresets));
    } catch {
      // Ignore storage quota issues
    }
  }, [savedPresets]);

  // Preload active backdrop image
  useEffect(() => {
    const src =
      config.customBackdropUrl ||
      BACKDROPS.find((b) => b.id === config.backdropId)?.src ||
      null;

    if (!src) {
      backdropImgRef.current = null;
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      backdropImgRef.current = img;
    };
    img.onerror = () => {
      backdropImgRef.current = null;
    };
    img.src = src;
  }, [config.backdropId, config.customBackdropUrl]);

  // Preload custom cover art
  useEffect(() => {
    if (!config.customCoverUrl) {
      coverImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      coverImgRef.current = img;
    };
    img.onerror = () => {
      coverImgRef.current = null;
    };
    img.src = config.customCoverUrl;
  }, [config.customCoverUrl]);

  // Main 60fps animation & canvas rendering loop
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = 0;
    const bootTime = performance.now();

    const tick = (now: number) => {
      const engine = audioRef.current;
      const canvas = canvasRef.current;

      if (engine && canvas) {
        const ctx = canvas.getContext('2d');
        const curTime = engine.getCurrentTime();
        const curDur = engine.getDuration();
        const playing = engine.isPlaying();
        const metrics = engine.getAudioMetrics();

        if (ctx) {
          renderStudioFrame({
            ctx,
            width: canvas.width,
            height: canvas.height,
            config: configRef.current,
            metrics,
            currentTime: curTime,
            duration: curDur,
            isPlaying: playing,
            lyrics: lyricsRef.current,
            backdropImg: backdropImgRef.current,
            coverImg: coverImgRef.current,
            state: renderStateRef.current,
            // Never bake preview safe zones into recorded exports
            showSafeZones: showSafeZonesRef.current && !isRecordingRef.current,
            elapsedSec: (now - bootTime) * 0.001,
          });
        }

        // Throttle React UI timecode updates to ~15Hz for smooth performance
        if (now - lastUiSync > 65) {
          lastUiSync = now;
          setCurrentTime(curTime);
          setDuration(curDur);
          if (isRecordingRef.current) {
            setRecordElapsed((now - recordStartPerfRef.current) * 0.001);
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleUpdateConfig = useCallback((patch: Partial<VisualConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTogglePlay = async () => {
    const engine = audioRef.current;
    if (!engine) return;
    if (engine.isPlaying()) {
      engine.pause();
      setIsPlaying(false);
    } else {
      await engine.play();
      setIsPlaying(true);
    }
  };

  const handleRestart = async () => {
    const engine = audioRef.current;
    if (!engine) return;
    engine.seek(0);
    setCurrentTime(0);
    if (!engine.isPlaying()) {
      await engine.play();
      setIsPlaying(true);
    }
  };

  const handleSeek = (time: number) => {
    audioRef.current?.seek(time);
    setCurrentTime(time);
  };

  const handleVolumeChange = (v: number) => {
    setVolume(v);
    audioRef.current?.setVolume(v);
  };

  const handleSelectDemo = (demoId: string) => {
    const track = DEMO_TRACKS.find((d) => d.id === demoId);
    if (!track || !audioRef.current) return;

    audioRef.current.loadDemo(track.id);
    uploadedFileRef.current = null;
    setUploadedFileName(null);
    setExtractionNotice(null);
    setIsPlaying(false);
    setSelectedDemoId(track.id);
    setCurrentTime(0);
    setDuration(track.duration);
    setActiveSourceLabel(`${track.title} · ${track.genre}`);

    setConfig((prev) => ({
      ...prev,
      mode: track.mode,
      trackTitle: track.title,
      artistName: track.artist,
      subtitleText: track.subtitle,
      backdropId: track.defaultBackdropId,
      customBackdropUrl: null,
      visualizer: track.defaultVisualizer,
      lyricStyle: track.defaultLyricStyle,
      accentColor: track.defaultAccent,
    }));

    if (track.mode === 'lyrical') {
      setLyrics(track.lyrics);
    }
  };

  const handleUploadAudio = async (file: File) => {
    if (!audioRef.current) return;
    const { duration: loadedDur } = await audioRef.current.loadFile(file);
    uploadedFileRef.current = file;
    setUploadedFileName(file.name);
    setExtractionNotice(null);
    setIsPlaying(false);
    setSelectedDemoId(null);
    setCurrentTime(0);
    setDuration(loadedDur);
    setActiveSourceLabel(file.name);

    const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    setConfig((prev) => ({
      ...prev,
      trackTitle: cleanTitle,
      subtitleText: prev.mode === 'lyrical' ? 'Official Lyric Video' : 'Official Audio',
    }));
    return loadedDur;
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('Failed to read prepared audio data.'));
      reader.readAsDataURL(blob);
    });

  const handleChangeLyrics = (lines: LyricLine[], rawScript?: string) => {
    setLyrics(lines);
    if (rawScript !== undefined) {
      lastRawLyricsScriptRef.current = rawScript;
    }
  };

  const handleExtractLyrics = async (fileOverride?: File) => {
    let targetFile = fileOverride || uploadedFileRef.current;
    let targetDuration = duration;

    if (fileOverride) {
      const loadedDur = await handleUploadAudio(fileOverride);
      if (loadedDur) targetDuration = loadedDur;
      targetFile = fileOverride;
    }

    if (!targetFile) {
      setExtractionNotice({
        type: 'info',
        message: 'Upload an audio track first to extract lyrics.',
      });
      return;
    }

    setIsExtractingLyrics(true);
    setExtractionNotice({
      type: 'info',
      message: 'Preparing audio and listening for vocals...',
    });

    try {
      const prepared = await prepareAudioForAnalysis(targetFile, targetDuration);

      const response = await fetch('/api/extract-lyrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Audio-Mime': prepared.mimeType,
          'X-Track-Duration': String(prepared.durationSec),
        },
        body: prepared.blob,
      });

      const payload = (await response.json()) as {
        instrumental?: boolean;
        lines?: Array<{ time: number; endTime?: number; text: string; section?: string }>;
        rawText?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || 'Could not extract lyrics from this song.');
      }

      if (payload.instrumental && (!payload.lines || payload.lines.length === 0) && !payload.rawText) {
        setExtractionNotice({
          type: 'info',
          message:
            'No sung vocals were detected. If your song has vocals, paste your lyrics and click Auto-Sync Lyrics.',
        });
        return;
      }

      let parsed: LyricLine[] = [];
      if (Array.isArray(payload.lines) && payload.lines.length > 0) {
        parsed = payload.lines
          .map((item, idx) => ({
            id: `ext-${Date.now()}-${idx}`,
            time: Number(item.time.toFixed(2)),
            endTime:
              typeof item.endTime === 'number' && item.endTime > item.time + 0.35
                ? Number(item.endTime.toFixed(2))
                : undefined,
            text: stripSquareBrackets(item.text),
            section: item.section,
          }))
          .filter((item) => item.text.length > 0);
      } else if (payload.rawText?.trim()) {
        const text = payload.rawText.trim();
        const hasTimestamps = /\[\d{1,2}:\d{2}/.test(text);
        parsed = hasTimestamps
          ? parseLrcContent(text)
          : distributePlainLyrics(
              text,
              prepared.durationSec,
              prepared.vocalStartSec,
              prepared.vocalEndSec
            );
      }

      if (parsed.length === 0) {
        setExtractionNotice({
          type: 'info',
          message:
            'No lyric lines could be extracted. Paste your lyrics below and click Auto-Sync Lyrics.',
        });
        return;
      }

      lastRawLyricsScriptRef.current = lyricsToRawScript(parsed);
      setLyrics(parsed);
      setConfig((prev) => ({
        ...prev,
        mode: 'lyrical',
        subtitleText:
          prev.subtitleText === 'Official Audio' || prev.subtitleText === 'Instrumental Session'
            ? 'Official Lyric Video'
            : prev.subtitleText,
      }));
      setExtractionNotice({
        type: 'success',
        message: `Extracted ${parsed.length} synced lyric lines from ${targetFile.name}.`,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to extract lyrics from the song.';
      setExtractionNotice({
        type: 'error',
        message: `${message} You can also paste your lyrics and use Auto-Sync Lyrics.`,
      });
    } finally {
      setIsExtractingLyrics(false);
    }
  };

  const handleAutoSyncLyrics = async (rawLyricsOverride?: string) => {
    const scriptToSync =
      rawLyricsOverride?.trim() ||
      lastRawLyricsScriptRef.current?.trim() ||
      lyricsToRawScript(lyrics);

    if (!scriptToSync) {
      setExtractionNotice({
        type: 'info',
        message: 'Paste or add lyrics first before running Auto-Sync.',
      });
      return;
    }

    const targetFile = uploadedFileRef.current;

    // If user is on a built-in demo track (no uploaded file), apply smart bracket-aware distribution locally
    if (!targetFile) {
      const distributed = distributePlainLyrics(scriptToSync, duration);
      if (distributed.length > 0) {
        setLyrics(distributed);
        setConfig((prev) => ({ ...prev, mode: 'lyrical' }));
        setExtractionNotice({
          type: 'success',
          message: `Aligned ${distributed.length} lines across the track using section markers. Upload your song file for vocal-matched audio sync.`,
        });
      }
      return;
    }

    setIsSyncingLyrics(true);
    setExtractionNotice({
      type: 'info',
      message: 'Listening to song structure & syncing lyrics to vocals...',
    });

    try {
      const prepared = await prepareAudioForAnalysis(targetFile, duration);
      const audioBase64 = await blobToBase64(prepared.blob);

      const response = await fetch('/api/sync-lyrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: prepared.mimeType,
          duration: prepared.durationSec,
          rawLyrics: scriptToSync,
        }),
      });

      const payload = (await response.json()) as {
        lines?: Array<{ time: number; endTime?: number; text: string; section?: string }>;
        error?: string;
      };

      if (!response.ok || !Array.isArray(payload.lines) || payload.lines.length === 0) {
        // Graceful local vocal-window fallback so user is never stuck unable to sync
        const fallbackLines = distributePlainLyrics(
          scriptToSync,
          prepared.durationSec,
          prepared.vocalStartSec,
          prepared.vocalEndSec
        );
        if (fallbackLines.length > 0) {
          setLyrics(fallbackLines);
          setConfig((prev) => ({ ...prev, mode: 'lyrical' }));
          setExtractionNotice({
            type: 'info',
            message: `Applied smart audio-window timing to ${fallbackLines.length} lines (bracket tags used for song pacing). Fine-tune with Shift or Tap-to-Sync if needed.`,
          });
          return;
        }
        throw new Error(payload.error || 'Auto-sync could not align these lyrics.');
      }

      const synced: LyricLine[] = payload.lines
        .map((item, idx) => ({
          id: `sync-${Date.now()}-${idx}`,
          time: Number(item.time.toFixed(2)),
          endTime:
            typeof item.endTime === 'number' && item.endTime > item.time + 0.35
              ? Number(item.endTime.toFixed(2))
              : undefined,
          text: stripSquareBrackets(item.text),
          section: item.section,
        }))
        .filter((item) => item.text.length > 0);

      setLyrics(synced);
      setConfig((prev) => ({ ...prev, mode: 'lyrical' }));
      setExtractionNotice({
        type: 'success',
        message: `Auto-synced ${synced.length} lyric lines to ${targetFile.name}. Use Shift or Tap-to-Sync to fine-tune.`,
      });
    } catch (err: unknown) {
      // Fallback to local audio-window + bracket-aware pacing
      try {
        const prepared = await prepareAudioForAnalysis(targetFile, duration);
        const fallbackLines = distributePlainLyrics(
          scriptToSync,
          prepared.durationSec,
          prepared.vocalStartSec,
          prepared.vocalEndSec
        );
        if (fallbackLines.length > 0) {
          setLyrics(fallbackLines);
          setConfig((prev) => ({ ...prev, mode: 'lyrical' }));
          setExtractionNotice({
            type: 'info',
            message: `Synced ${fallbackLines.length} lines using audio energy and section cues. Use the +/-0.5s shift or Tap-to-Sync to fine-tune.`,
          });
          return;
        }
      } catch {
        // fall through to error
      }
      const message =
        err instanceof Error ? err.message : 'Failed to auto-sync lyrics with the song.';
      setExtractionNotice({ type: 'error', message });
    } finally {
      setIsSyncingLyrics(false);
    }
  };

  const handleModeSwitch = (nextMode: 'instrumental' | 'lyrical') => {
    setConfig((prev) => ({
      ...prev,
      mode: nextMode,
      subtitleText:
        nextMode === 'lyrical'
          ? prev.subtitleText === 'Instrumental Session' || prev.subtitleText === 'Ambient Cut'
            ? 'Official Lyric Video'
            : prev.subtitleText
          : prev.subtitleText === 'Official Lyric Video'
            ? 'Instrumental Session'
            : prev.subtitleText,
    }));
    if (nextMode === 'lyrical' && lyrics.length === 0) {
      setLyrics(DEMO_TRACKS[1].lyrics);
    }
  };

  const handleApplyTemplate = (tpl: StudioTemplate) => {
    setConfig((prev) => ({
      ...prev,
      ...tpl.patch,
      customBackdropUrl: null,
    }));
    if (tpl.category === 'lyrical' && lyrics.length <= 1) {
      setLyrics(DEMO_TRACKS[1].lyrics);
    }
  };

  const handleSavePreset = (name: string) => {
    const newPreset: SavedPreset = {
      id: `preset-${Date.now()}`,
      name,
      createdAt: new Date().toISOString(),
      config: { ...config },
    };
    setSavedPresets((prev) => [newPreset, ...prev]);
  };

  const handleDownloadThumbnail = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${(config.trackTitle || 'cadence-visual').toLowerCase().replace(/\s+/g, '-')}-thumbnail.png`;
    a.click();
  };

  const handleStartRecording = async () => {
    const canvas = canvasRef.current;
    const engine = audioRef.current;
    if (!canvas || !engine) return;

    setExportError(null);

    if (typeof MediaRecorder === 'undefined') {
      setExportError('Video recording is not supported in this browser. Try Chrome, Edge, or Firefox.');
      return;
    }

    try {
      const videoStream = canvas.captureStream(exportFps);
      const audioStream = engine.getRecordingStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combined = new MediaStream(tracks);

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
      ];
      const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = new MediaRecorder(
        combined,
        mimeType
          ? { mimeType, videoBitsPerSecond: exportQuality === '1080p' ? 8_000_000 : 4_500_000 }
          : undefined
      );

      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: mimeType || 'video/webm' });
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const slug = (configRef.current.trackTitle || 'cadence-video')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-');
          a.download = `${slug}-${configRef.current.aspectRatio === '9:16' ? 'shorts' : 'youtube'}.webm`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
        }
      };

      recorderRef.current = recorder;
      engine.seek(0);
      setCurrentTime(0);
      recordStartPerfRef.current = performance.now();
      setRecordElapsed(0);
      setIsRecording(true);

      recorder.start(250);
      await engine.play();
      setIsPlaying(true);
    } catch {
      setIsRecording(false);
      setExportError('Unable to start canvas video recording. Please check browser media permissions.');
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#09090B] text-[#F4F4F5] lg:overflow-hidden">
      {/* Strict 3-Zone Top Bar */}
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenExport={() => setExportOpen(true)}
        isRecording={isRecording}
      />

      {/* Main Workspace Grid */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left/Center Stage: Toolbar + High-DPI Video Canvas + Lyric Monitor + Transport */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#09090B]">
          {/* Studio Stage Toolbar */}
          <div className="px-6 py-3 border-b border-white/[0.07] bg-[#0D0D10] flex flex-wrap items-center justify-between gap-4 shrink-0">
            {/* Instrumental vs. Lyrical Mode Segmented Control */}
            <div className="flex items-center gap-3">
              <div
                role="tablist"
                aria-label="Track visual mode"
                className="inline-flex items-center p-0.5 rounded-lg bg-[#16161C] border border-white/[0.07]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.mode === 'instrumental'}
                  onClick={() => handleModeSwitch('instrumental')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.mode === 'instrumental'
                      ? 'bg-[#262630] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Instrumental
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={config.mode === 'lyrical'}
                  onClick={() => handleModeSwitch('lyrical')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.mode === 'lyrical'
                      ? 'bg-[#262630] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Lyrical Video
                </button>
              </div>

              {/* Quick Audio-Reactive Visualizer Switcher */}
              <div className="hidden xl:flex items-center gap-1 p-0.5 rounded-lg bg-[#141419] border border-white/[0.06]">
                {QUICK_VISUALIZERS.map((viz) => (
                  <button
                    key={viz.id}
                    type="button"
                    onClick={() => handleUpdateConfig({ visualizer: viz.id })}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      config.visualizer === viz.id
                        ? 'bg-[#23232C] text-[#F2B705]'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {viz.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right: YouTube Aspect Ratio & Safe-Zone Overlay */}
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#16161C] border border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => handleUpdateConfig({ aspectRatio: '16:9' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.aspectRatio === '16:9'
                      ? 'bg-[#262630] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>16:9 Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleUpdateConfig({ aspectRatio: '9:16' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.aspectRatio === '9:16'
                      ? 'bg-[#262630] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>9:16 Shorts</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowSafeZones((prev) => !prev)}
                aria-pressed={showSafeZones}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  showSafeZones
                    ? 'border-[#F2B705]/60 bg-[#F2B705]/10 text-[#F2B705]'
                    : 'border-white/[0.08] bg-[#141418] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Safe Zones</span>
              </button>
            </div>
          </div>

          {/* Focal Canvas Stage */}
          <div className="flex-1 min-h-[340px] flex flex-col items-center justify-center p-6 relative overflow-hidden">
            <div
              className={`relative rounded-xl overflow-hidden border border-white/[0.1] bg-black shadow-2xl flex items-center justify-center ${
                config.aspectRatio === '9:16'
                  ? 'h-full max-h-[640px] aspect-[9/16]'
                  : 'w-full max-w-[980px] aspect-video'
              }`}
            >
              <canvas
                ref={canvasRef}
                width={canvasResolution.width}
                height={canvasResolution.height}
                onClick={handleTogglePlay}
                className="w-full h-full object-contain cursor-pointer block"
              />

              {/* Subtle unboxed canvas metadata strip below/inside corner only when recording */}
              {isRecording && (
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded bg-black/80 border border-rose-500/50 text-xs font-mono tabular-nums text-rose-300">
                  Recording {Math.floor(recordElapsed)}s
                </div>
              )}
            </div>

            {/* Quiet unboxed format metadata below canvas */}
            <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
              <span>{config.mode === 'lyrical' ? 'Lyrical Video' : 'Instrumental Visual'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {canvasResolution.width} × {canvasResolution.height}
              </span>
              <span aria-hidden="true">·</span>
              <span>Click preview to {isPlaying ? 'pause' : 'play'}</span>
            </div>
          </div>

          {/* Dedicated Synchronized Lyric Monitor (visible in Lyrical mode) */}
          {config.mode === 'lyrical' && (
            <SynchronizedLyricDisplay
              lyrics={lyrics}
              currentTime={currentTime}
              accentColor={config.accentColor}
              karaokeSpeed={config.karaokeSpeed}
              onSeek={handleSeek}
            />
          )}

          {/* Audio Transport & Scrubbable Timeline */}
          <TransportBar
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            mode={config.mode}
            lyrics={lyrics}
            activeSourceLabel={activeSourceLabel}
            selectedDemoId={selectedDemoId}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onUploadAudio={handleUploadAudio}
            onSelectDemo={handleSelectDemo}
          />
        </main>

        {/* Right Inspector Sidebar */}
        <aside className="w-full lg:w-[348px] xl:w-[376px] border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#101014] flex flex-col shrink-0 min-h-0">
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'visuals' && (
              <VisualsPanel config={config} onUpdate={handleUpdateConfig} />
            )}
            {activeTab === 'lyrics' && (
              <LyricsPanel
                config={config}
                lyrics={lyrics}
                currentTime={currentTime}
                duration={duration}
                isPlaying={isPlaying}
                uploadedFileName={uploadedFileName}
                isExtractingLyrics={isExtractingLyrics}
                isSyncingLyrics={isSyncingLyrics}
                extractionNotice={extractionNotice}
                onUpdateConfig={handleUpdateConfig}
                onChangeLyrics={handleChangeLyrics}
                onSeek={handleSeek}
                onExtractLyrics={(file) => {
                  void handleExtractLyrics(file);
                }}
                onAutoSyncLyrics={(rawLyrics) => {
                  void handleAutoSyncLyrics(rawLyrics);
                }}
              />
            )}
            {activeTab === 'backdrop' && (
              <BackdropPanel config={config} onUpdate={handleUpdateConfig} />
            )}
            {activeTab === 'templates' && (
              <TemplatesPanel
                config={config}
                savedPresets={savedPresets}
                onApplyTemplate={handleApplyTemplate}
                onSavePreset={handleSavePreset}
                onLoadPreset={(preset) => setConfig({ ...preset.config })}
                onDeletePreset={(id) =>
                  setSavedPresets((prev) => prev.filter((p) => p.id !== id))
                }
              />
            )}
          </div>
        </aside>
      </div>

      {/* Export Dialog */}
      <ExportModal
        isOpen={exportOpen}
        onClose={() => {
          if (!isRecording) setExportOpen(false);
        }}
        aspectRatio={config.aspectRatio}
        trackTitle={config.trackTitle}
        duration={duration}
        currentTime={currentTime}
        quality={exportQuality}
        fps={exportFps}
        isRecording={isRecording}
        recordElapsed={recordElapsed}
        exportError={exportError}
        onChangeQuality={setExportQuality}
        onChangeFps={setExportFps}
        onStartRecording={handleStartRecording}
        onStopRecording={stopRecording}
        onDownloadThumbnail={handleDownloadThumbnail}
      />
    </div>
  );
}
