import { Camera, Film, Square, X } from 'lucide-react';
import { AspectRatio } from '../types/studio';
import { formatTimecode } from '../utils/lrc';

export type ExportQuality = '1080p' | '720p';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  aspectRatio: AspectRatio;
  trackTitle: string;
  duration: number;
  currentTime: number;
  quality: ExportQuality;
  fps: 30 | 60;
  isRecording: boolean;
  recordElapsed: number;
  exportError: string | null;
  onChangeQuality: (q: ExportQuality) => void;
  onChangeFps: (fps: 30 | 60) => void;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onDownloadThumbnail: () => void;
}

export function ExportModal({
  isOpen,
  onClose,
  aspectRatio,
  trackTitle,
  duration,
  quality,
  fps,
  isRecording,
  recordElapsed,
  exportError,
  onChangeQuality,
  onChangeFps,
  onStartRecording,
  onStopRecording,
  onDownloadThumbnail,
}: ExportModalProps) {
  if (!isOpen) return null;

  const dims =
    aspectRatio === '16:9'
      ? quality === '1080p'
        ? '1920 × 1080'
        : '1280 × 720'
      : quality === '1080p'
        ? '1080 × 1920'
        : '720 × 1280';

  const progressPct = duration > 0 ? Math.min(100, (recordElapsed / duration) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#121216] p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="export-modal-title" className="text-base font-semibold text-white">
              Export for YouTube
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              {trackTitle || 'Untitled Track'} · {aspectRatio} · {dims}
            </p>
          </div>

          <button
            type="button"
            disabled={isRecording}
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {!isRecording ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs text-zinc-400">Resolution</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
                  {(['1080p', '720p'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onChangeQuality(q)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                        quality === q
                          ? 'bg-[#23232B] text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs text-zinc-400">Frame Rate</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0B0E] border border-white/[0.08]">
                  {([30, 60] as const).map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => onChangeFps(rate)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
                        fps === rate
                          ? 'bg-[#23232B] text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {rate} fps
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              Recording captures the live canvas and synced audio track in real time as a
              YouTube-compatible WebM video ({formatTimecode(duration)} full length). You can also
              stop early to save a shorter preview clip.
            </p>

            {exportError && (
              <div className="p-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200">
                {exportError}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={onStartRecording}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#F2B705] text-[#09090B] text-xs font-semibold hover:bg-[#f7c52e] transition-colors"
              >
                <Film className="w-4 h-4" aria-hidden="true" />
                <span>Record &amp; Export Video (WebM)</span>
              </button>

              <button
                type="button"
                onClick={onDownloadThumbnail}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-white/[0.12] bg-[#18181E] text-xs font-medium text-zinc-100 hover:bg-[#22222A] transition-colors"
              >
                <Camera className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                <span>Download YouTube Thumbnail (PNG)</span>
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-white">Recording video with synced audio</span>
              <span className="font-mono tabular-nums text-[#F2B705]">
                {formatTimecode(recordElapsed)} / {formatTimecode(duration)}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-white/[0.1] overflow-hidden">
              <div
                className="h-full bg-[#F2B705] transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <p className="text-xs text-zinc-400">
              Keep this tab active while recording. Your video will download automatically when the
              track finishes, or stop now to save the captured clip.
            </p>

            <button
              type="button"
              onClick={onStopRecording}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-500 transition-colors"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop &amp; Download Clip</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
