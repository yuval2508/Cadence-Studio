import React, { useRef } from 'react';
import { Pause, Play, RotateCcw, Upload, Volume2, VolumeX } from 'lucide-react';
import { DEMO_TRACKS } from '../data/presets';
import { LyricLine, TrackMode } from '../types/studio';
import { formatTimecode } from '../utils/lrc';

interface TransportBarProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  mode: TrackMode;
  lyrics: LyricLine[];
  activeSourceLabel: string;
  selectedDemoId: string | null;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (vol: number) => void;
  onUploadAudio: (file: File) => void;
  onSelectDemo: (demoId: string) => void;
}

export function TransportBar({
  isPlaying,
  currentTime,
  duration,
  volume,
  mode,
  lyrics,
  activeSourceLabel,
  selectedDemoId,
  onTogglePlay,
  onRestart,
  onSeek,
  onVolumeChange,
  onUploadAudio,
  onSelectDemo,
}: TransportBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(pct * duration);
  };

  return (
    <div className="border-t border-white/[0.08] bg-[#101014] px-6 py-4 space-y-3 shrink-0">
      {/* Interactive Scrub Timeline with Lyric Cue Markers */}
      <div className="flex items-center gap-4">
        <span className="font-mono text-xs tabular-nums text-zinc-300 w-11 shrink-0">
          {formatTimecode(currentTime)}
        </span>

        <div
          role="slider"
          tabIndex={0}
          aria-label="Audio timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          onClick={handleScrub}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') onSeek(currentTime + 3);
            if (e.key === 'ArrowLeft') onSeek(currentTime - 3);
          }}
          className="relative flex-1 h-7 flex items-center cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#F2B705] rounded"
        >
          {/* Track rail */}
          <div className="w-full h-1.5 rounded-full bg-white/[0.1] overflow-hidden relative">
            <div
              className="h-full bg-[#F2B705] transition-[width] duration-75"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Lyric cue ticks on the timeline when in Lyrical mode */}
          {mode === 'lyrical' &&
            duration > 0 &&
            lyrics.map((line) => {
              const leftPct = (line.time / duration) * 100;
              if (leftPct < 0 || leftPct > 100) return null;
              return (
                <span
                  key={line.id}
                  title={`${formatTimecode(line.time)} — ${line.text}`}
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-[2px] h-3.5 bg-white/45 rounded-full"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

          {/* Playhead knob */}
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#F2B705] border-2 border-[#09090B] shadow transition-transform group-hover:scale-125"
            style={{ left: `${progressPct}%` }}
          />
        </div>

        <span className="font-mono text-xs tabular-nums text-zinc-500 w-11 text-right shrink-0">
          {formatTimecode(duration)}
        </span>
      </div>

      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Left: Playback & Volume */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="w-10 h-10 rounded-lg bg-white text-[#09090B] hover:bg-zinc-200 flex items-center justify-center transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#F2B705]"
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart track"
            className="w-10 h-10 rounded-lg border border-white/[0.1] bg-[#16161B] text-zinc-300 hover:text-white hover:border-white/[0.2] flex items-center justify-center transition-colors shrink-0"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2 pl-2">
            <button
              type="button"
              onClick={() => onVolumeChange(volume > 0 ? 0 : 0.85)}
              aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
              className="text-zinc-400 hover:text-white transition-colors"
            >
              {volume === 0 ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              aria-label="Audio volume"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-20"
            />
          </div>

          <span className="hidden xl:inline-block pl-3 text-xs text-zinc-400 truncate max-w-[240px]">
            {activeSourceLabel}
          </span>
        </div>

        {/* Right: Demo Track Selector + Audio File Upload */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="demo-track-select" className="text-xs text-zinc-400 whitespace-nowrap">
              Demo Track
            </label>
            <select
              id="demo-track-select"
              value={selectedDemoId || 'custom'}
              onChange={(e) => {
                if (e.target.value !== 'custom') {
                  onSelectDemo(e.target.value);
                }
              }}
              className="h-9 rounded-lg border border-white/[0.1] bg-[#16161B] px-3 text-xs font-medium text-zinc-200 focus-visible:outline-2 focus-visible:outline-[#F2B705]"
            >
              {selectedDemoId === null && <option value="custom">Uploaded Audio</option>}
              {DEMO_TRACKS.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title} ({track.mode === 'lyrical' ? 'Lyrical' : 'Instrumental'})
                </option>
              ))}
            </select>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadAudio(file);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-white/[0.12] bg-[#18181E] text-xs font-medium text-white hover:bg-[#22222A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F2B705]"
          >
            <Upload className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
            <span>Upload Song</span>
          </button>
        </div>
      </div>
    </div>
  );
}
