import { useRef, useState } from 'react';
import {
  AudioLines,
  Clock,
  Download,
  FileText,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { LyricLine, LyricStyle, VisualConfig } from '../types/studio';
import {
  distributePlainLyrics,
  exportLrcContent,
  formatTimecode,
  parseLrcContent,
  parseTimecode,
} from '../utils/lrc';

interface LyricsPanelProps {
  config: VisualConfig;
  lyrics: LyricLine[];
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  uploadedFileName: string | null;
  isExtractingLyrics: boolean;
  isSyncingLyrics: boolean;
  extractionNotice: { type: 'success' | 'info' | 'error'; message: string } | null;
  onUpdateConfig: (patch: Partial<VisualConfig>) => void;
  onChangeLyrics: (lines: LyricLine[], rawScript?: string) => void;
  onSeek: (seconds: number) => void;
  onExtractLyrics: (file?: File) => void;
  onAutoSyncLyrics: (rawLyricsOverride?: string) => void;
}

const LYRIC_STYLES: Array<{ id: LyricStyle; name: string; detail: string }> = [
  { id: 'editorial-serif', name: 'Editorial Serif', detail: 'Centered Playfair film title & next-line preview' },
  { id: 'karaoke-sweep', name: 'Karaoke Sweep', detail: 'Color sweep synced across each active phrase' },
  { id: 'stacked-scroll', name: 'Stacked Scroll', detail: '3-line scrolling stack with focus highlight' },
  { id: 'minimal-lower', name: 'Cinema Subtitle', detail: 'Clean high-contrast lower-third band' },
  { id: 'bold-kinetic', name: 'Bold Kinetic', detail: 'Bass-reactive display typography & beat bar' },
];

export function LyricsPanel({
  config,
  lyrics,
  currentTime,
  duration,
  uploadedFileName,
  isExtractingLyrics,
  isSyncingLyrics,
  extractionNotice,
  onUpdateConfig,
  onChangeLyrics,
  onSeek,
  onExtractLyrics,
  onAutoSyncLyrics,
}: LyricsPanelProps) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [rawPaste, setRawPaste] = useState('');
  const [syncIndex, setSyncIndex] = useState(0);
  const lrcInputRef = useRef<HTMLInputElement | null>(null);
  const extractAudioInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = isExtractingLyrics || isSyncingLyrics;
  const sortedLyrics = [...lyrics].sort((a, b) => a.time - b.time);

  // Active lyric index based on currentTime
  let activeLineId: string | null = null;
  for (const line of sortedLyrics) {
    if (line.time <= currentTime) activeLineId = line.id;
    else break;
  }

  const handleApplyPaste = (shouldAutoSync: boolean) => {
    const trimmed = rawPaste.trim();
    if (!trimmed) return;

    const hasLrcTags = /\[\d{1,2}:\d{2}/.test(trimmed);
    const parsed = hasLrcTags
      ? parseLrcContent(trimmed)
      : distributePlainLyrics(trimmed, duration);

    if (parsed.length > 0) {
      onChangeLyrics(parsed, trimmed);
      onUpdateConfig({ mode: 'lyrical' });
      setSyncIndex(0);
      setPasteOpen(false);
      setRawPaste('');

      if (shouldAutoSync) {
        onAutoSyncLyrics(trimmed);
      }
    }
  };

  const handleImportLrcFile = async (file: File) => {
    const text = await file.text();
    const hasLrcTags = /\[\d{1,2}:\d{2}/.test(text);
    const parsed = hasLrcTags ? parseLrcContent(text) : distributePlainLyrics(text, duration);
    if (parsed.length > 0) {
      onChangeLyrics(parsed, text);
      onUpdateConfig({ mode: 'lyrical' });
      setSyncIndex(0);
    }
  };

  const handleDownloadLrc = () => {
    const content = exportLrcContent(sortedLyrics, config.trackTitle, config.artistName);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(config.trackTitle || 'lyrics').toLowerCase().replace(/\s+/g, '-')}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStampCurrent = () => {
    if (sortedLyrics.length === 0) return;
    const clampedIdx = Math.min(syncIndex, sortedLyrics.length - 1);
    const target = sortedLyrics[clampedIdx];
    const newStart = Number(currentTime.toFixed(2));
    const prevSpan =
      typeof target.endTime === 'number' && target.endTime > target.time
        ? target.endTime - target.time
        : undefined;
    const next = sortedLyrics.map((line) =>
      line.id === target.id
        ? {
            ...line,
            time: newStart,
            endTime: prevSpan ? Number((newStart + prevSpan).toFixed(2)) : line.endTime,
          }
        : line
    );
    onChangeLyrics(next);
    setSyncIndex(Math.min(sortedLyrics.length - 1, clampedIdx + 1));
  };

  const handleShiftAll = (deltaSec: number) => {
    if (sortedLyrics.length === 0) return;
    const maxTime = Math.max(1, duration - 0.3);
    const shifted = sortedLyrics.map((line) => {
      const nextTime = Number(Math.max(0, Math.min(maxTime, line.time + deltaSec)).toFixed(2));
      const nextEnd =
        typeof line.endTime === 'number'
          ? Number(Math.max(nextTime + 0.4, Math.min(duration, line.endTime + deltaSec)).toFixed(2))
          : undefined;
      return {
        ...line,
        time: nextTime,
        endTime: nextEnd,
      };
    });
    onChangeLyrics(shifted);
  };

  const handleAddLine = () => {
    const newTime = Number(currentTime.toFixed(2));
    const created: LyricLine = {
      id: `line-${Date.now()}`,
      time: newTime,
      text: 'New lyric line',
    };
    onChangeLyrics([...lyrics, created]);
    onUpdateConfig({ mode: 'lyrical' });
  };

  const handleUpdateLineText = (id: string, text: string) => {
    onChangeLyrics(lyrics.map((l) => (l.id === id ? { ...l, text } : l)));
  };

  const handleUpdateLineTime = (id: string, rawVal: string) => {
    const parsed = parseTimecode(rawVal);
    if (parsed === null) return;
    const newStart = Number(parsed.toFixed(2));
    onChangeLyrics(
      lyrics.map((l) => {
        if (l.id !== id) return l;
        const prevSpan =
          typeof l.endTime === 'number' && l.endTime > l.time ? l.endTime - l.time : undefined;
        return {
          ...l,
          time: newStart,
          endTime: prevSpan ? Number((newStart + prevSpan).toFixed(2)) : l.endTime,
        };
      })
    );
  };

  const handleDeleteLine = (id: string) => {
    onChangeLyrics(lyrics.filter((l) => l.id !== id));
  };

  return (
    <div className="space-y-6">
      {/* Mode Prompt if currently Instrumental */}
      {config.mode === 'instrumental' && (
        <div className="p-3.5 rounded-lg border border-[#F2B705]/30 bg-[#F2B705]/[0.07] space-y-2.5">
          <p className="text-xs text-zinc-200 leading-relaxed">
            This project is currently set to Instrumental mode. Enable Lyrical mode to render synced
            lyrics directly onto the video canvas.
          </p>
          <button
            type="button"
            onClick={() => onUpdateConfig({ mode: 'lyrical' })}
            className="px-3 py-1.5 rounded-md bg-[#F2B705] text-[#09090B] text-xs font-semibold hover:bg-[#f7c52e] transition-colors"
          >
            Switch to Lyrical Mode
          </button>
        </div>
      )}

      {/* Extract & Auto-Sync Tools */}
      <section className="space-y-3">
        <div className="p-3.5 rounded-lg border border-white/[0.1] bg-[#141419] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-white">Song Lyric Sync &amp; Extraction</h2>
            {uploadedFileName && (
              <span className="text-[11px] text-zinc-400 truncate max-w-[140px]">
                {uploadedFileName}
              </span>
            )}
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Extract lyrics directly from your song, or paste your lyrics (tags like{' '}
            <span className="text-zinc-300">[Intro]</span>,{' '}
            <span className="text-zinc-300">[Verse]</span>,{' '}
            <span className="text-zinc-300">[Chorus]</span> are used to locate song parts and hidden
            from the video) and auto-sync them to the audio.
          </p>

          <input
            ref={extractAudioInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onExtractLyrics(file);
              }
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                if (uploadedFileName) {
                  onExtractLyrics();
                } else {
                  extractAudioInputRef.current?.click();
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-[#F2B705] text-[#09090B] text-xs font-semibold hover:bg-[#f7c52e] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isExtractingLyrics ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                  <span>Extracting...</span>
                </>
              ) : (
                <>
                  <AudioLines className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{uploadedFileName ? 'Extract Lyrics' : 'Upload & Extract'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isBusy || sortedLyrics.length === 0}
              onClick={() => onAutoSyncLyrics()}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-white/[0.14] bg-[#1C1C24] text-xs font-semibold text-white hover:bg-[#252530] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              {isSyncingLyrics ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#F2B705]" aria-hidden="true" />
                  <span>Syncing...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 text-[#F2B705]" aria-hidden="true" />
                  <span>Auto-Sync Lyrics</span>
                </>
              )}
            </button>
          </div>

          {extractionNotice && (
            <div
              className={`px-2.5 py-2 rounded-md text-[11px] leading-relaxed border ${
                extractionNotice.type === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : extractionNotice.type === 'success'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-white/[0.12] bg-white/[0.04] text-zinc-300'
              }`}
            >
              {extractionNotice.message}
            </div>
          )}
        </div>
      </section>

      {/* Synced Lyric Cue Sheet */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">Timed Lyrics</h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPasteOpen((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/[0.12] bg-[#18181F] text-[11px] font-medium text-zinc-100 hover:bg-[#22222C] transition-colors whitespace-nowrap"
            >
              <FileText className="w-3 h-3 text-[#F2B705]" aria-hidden="true" />
              <span>Paste Lyrics</span>
            </button>

            <input
              ref={lrcInputRef}
              type="file"
              accept=".lrc,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportLrcFile(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              title="Import .lrc or .txt file"
              onClick={() => lrcInputRef.current?.click()}
              className="p-1.5 rounded-md border border-white/[0.1] bg-[#16161B] text-zinc-300 hover:text-white transition-colors"
              aria-label="Import LRC file"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              title="Export .lrc file"
              onClick={handleDownloadLrc}
              className="p-1.5 rounded-md border border-white/[0.1] bg-[#16161B] text-zinc-300 hover:text-white transition-colors"
              aria-label="Export LRC file"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Bulk Paste Drawer */}
        {pasteOpen && (
          <div className="p-3 rounded-lg border border-white/[0.14] bg-[#141418] space-y-2.5">
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Paste full lyrics (including <span className="text-zinc-300">[Intro]</span>,{' '}
              <span className="text-zinc-300">[Verse 1]</span>,{' '}
              <span className="text-zinc-300">[Chorus]</span>,{' '}
              <span className="text-zinc-300">[Bridge]</span>) or timestamped LRC lines. Square
              brackets guide timing and stay hidden from the video.
            </p>
            <textarea
              rows={6}
              value={rawPaste}
              onChange={(e) => setRawPaste(e.target.value)}
              placeholder={'[Intro]\n\n[Verse 1]\nStreetlights flicker through the amber haze\nRadio hums in the quiet of the lane\n\n[Chorus]\nHold the signal in the golden static'}
              className="w-full p-2.5 rounded-md border border-white/[0.1] bg-[#0B0B0E] text-xs text-white placeholder:text-zinc-600 focus:border-[#F2B705] focus:outline-none resize-y"
            />
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rawPaste.trim()}
                onClick={() => handleApplyPaste(false)}
                className="px-3 py-1.5 rounded-md border border-white/[0.12] bg-[#1C1C24] text-xs font-medium text-zinc-100 hover:bg-[#252530] disabled:opacity-40"
              >
                Apply Only
              </button>
              <button
                type="button"
                disabled={!rawPaste.trim() || isBusy}
                onClick={() => handleApplyPaste(true)}
                className="px-3 py-1.5 rounded-md bg-[#F2B705] text-[#09090B] text-xs font-semibold hover:bg-[#f7c52e] disabled:opacity-40"
              >
                Apply &amp; Auto-Sync
              </button>
            </div>
          </div>
        )}

        {/* Live Tap-to-Sync & Global Offset Strip */}
        {sortedLyrics.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#15151A] border border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-[11px] text-zinc-400">
                  Tap-to-Sync · Line {Math.min(syncIndex + 1, sortedLyrics.length)} of{' '}
                  {sortedLyrics.length}
                </div>
                <div className="text-xs text-white truncate">
                  {sortedLyrics[Math.min(syncIndex, sortedLyrics.length - 1)]?.text}
                </div>
              </div>

              <button
                type="button"
                onClick={handleStampCurrent}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-[#09090B] text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Stamp {formatTimecode(currentTime)}</span>
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
              <span>Shift all timings</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleShiftAll(-1)}
                  className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#141418] hover:text-white font-mono tabular-nums"
                >
                  -1.0s
                </button>
                <button
                  type="button"
                  onClick={() => handleShiftAll(-0.5)}
                  className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#141418] hover:text-white font-mono tabular-nums"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  onClick={() => handleShiftAll(0.5)}
                  className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#141418] hover:text-white font-mono tabular-nums"
                >
                  +0.5s
                </button>
                <button
                  type="button"
                  onClick={() => handleShiftAll(1)}
                  className="px-2 py-0.5 rounded border border-white/[0.08] bg-[#141418] hover:text-white font-mono tabular-nums"
                >
                  +1.0s
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Editable Lyric Lines */}
        {sortedLyrics.length === 0 ? (
          <div className="py-8 text-center space-y-2 border border-dashed border-white/[0.1] rounded-lg">
            <p className="text-xs text-zinc-400">No lyrics added yet.</p>
            <button
              type="button"
              onClick={() => setPasteOpen(true)}
              className="px-3 py-1.5 rounded-md bg-[#18181E] text-xs font-medium text-white hover:bg-[#22222A]"
            >
              Paste Song Lyrics
            </button>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[290px] overflow-y-auto pr-1">
            {sortedLyrics.map((line, idx) => {
              const isActive = line.id === activeLineId;
              const isSyncTarget = idx === syncIndex;
              const prevSection = idx > 0 ? sortedLyrics[idx - 1].section : undefined;
              const showSectionHeader = Boolean(line.section && line.section !== prevSection);

              return (
                <div key={line.id} className="space-y-1">
                  {showSectionHeader && (
                    <div className="px-1 pt-1.5 text-[11px] font-medium text-zinc-500">
                      {line.section}
                    </div>
                  )}

                  <div
                    onClick={() => setSyncIndex(idx)}
                    className={`flex items-center gap-1.5 p-1.5 rounded-lg border transition-colors ${
                      isActive
                        ? 'border-[#F2B705]/70 bg-[#F2B705]/[0.08]'
                        : isSyncTarget
                          ? 'border-white/[0.2] bg-[#18181E]'
                          : 'border-white/[0.06] bg-[#131317] hover:border-white/[0.14]'
                    }`}
                  >
                    <button
                      type="button"
                      title="Play from this line"
                      aria-label={`Jump playback to ${formatTimecode(line.time)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSeek(line.time);
                      }}
                      className="p-1 text-zinc-500 hover:text-[#F2B705] transition-colors shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    </button>

                    <input
                      type="text"
                      aria-label={`Timestamp for line ${idx + 1}`}
                      defaultValue={formatTimecode(line.time, true)}
                      key={`${line.id}-${line.time}`}
                      onClick={(e) => e.stopPropagation()}
                      onBlur={(e) => handleUpdateLineTime(line.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          handleUpdateLineTime(line.id, e.currentTarget.value);
                          e.currentTarget.blur();
                        }
                      }}
                      className="w-[54px] font-mono text-[11px] tabular-nums text-zinc-300 bg-black/35 px-1.5 py-1 rounded border border-transparent focus:border-[#F2B705] focus:outline-none shrink-0"
                    />

                    <input
                      type="text"
                      aria-label={`Lyric line ${idx + 1}`}
                      value={line.text}
                      onChange={(e) => handleUpdateLineText(line.id, e.target.value)}
                      className="flex-1 min-w-0 bg-transparent text-xs text-zinc-100 focus:outline-none"
                    />

                    <button
                      type="button"
                      aria-label="Delete lyric line"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteLine(line.id);
                      }}
                      className="p-1 text-zinc-500 hover:text-rose-400 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={handleAddLine}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-white/[0.1] bg-[#141418] text-xs font-medium text-zinc-300 hover:text-white hover:border-white/[0.2] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add Line at {formatTimecode(currentTime)}</span>
        </button>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Lyric Animation Style */}
      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Lyric Presentation</h2>
          <span className="text-xs text-zinc-500">5 styles</span>
        </div>

        <div className="space-y-1.5">
          {LYRIC_STYLES.map((style) => {
            const active = config.lyricStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => onUpdateConfig({ lyricStyle: style.id, mode: 'lyrical' })}
                className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                  active
                    ? 'border-[#F2B705] bg-[#F2B705]/10 text-white'
                    : 'border-white/[0.08] bg-[#141418] text-zinc-300 hover:border-white/[0.18]'
                }`}
              >
                <div className="text-xs font-semibold">{style.name}</div>
                <div className="text-[11px] text-zinc-400 mt-0.5">{style.detail}</div>
              </button>
            );
          })}
        </div>

        {/* Typography Size, Vertical Position & Karaoke Sweep Pace */}
        <div className="grid grid-cols-2 gap-3 pt-2">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Text Scale</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {Math.round(config.lyricSize * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Lyric font size"
              min={0.75}
              max={1.35}
              step={0.05}
              value={config.lyricSize}
              onChange={(e) => onUpdateConfig({ lyricSize: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Vertical Pos</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {Math.round(config.lyricPositionY * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Lyric vertical position"
              min={0.25}
              max={0.8}
              step={0.02}
              value={config.lyricPositionY}
              onChange={(e) => onUpdateConfig({ lyricPositionY: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>

        <div className="pt-2">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-zinc-400">Karaoke Sweep Pace</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {(config.karaokeSpeed || 1).toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            aria-label="Karaoke sweep pace"
            min={0.65}
            max={1.5}
            step={0.05}
            value={config.karaokeSpeed || 1}
            onChange={(e) => onUpdateConfig({ karaokeSpeed: parseFloat(e.target.value) })}
            className="w-full"
          />
          <p className="text-[11px] text-zinc-500 mt-1">
            Adjusts word-by-word sweep speed relative to each line&apos;s sung duration.
          </p>
        </div>
      </section>
    </div>
  );
}
