import { useEffect, useRef } from 'react';
import { LyricLine } from '../types/studio';
import { computeEffectiveLineEnd, formatTimecode } from '../utils/lrc';

interface SynchronizedLyricDisplayProps {
  lyrics: LyricLine[];
  currentTime: number;
  accentColor: string;
  karaokeSpeed?: number;
  onSeek: (seconds: number) => void;
}

export function SynchronizedLyricDisplay({
  lyrics,
  currentTime,
  accentColor,
  karaokeSpeed = 1.0,
  onSeek,
}: SynchronizedLyricDisplayProps) {
  const activeItemRef = useRef<HTMLButtonElement | null>(null);
  const sorted = [...lyrics].sort((a, b) => a.time - b.time);

  let activeIdx = -1;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].time <= currentTime) {
      activeIdx = i;
    } else {
      break;
    }
  }

  useEffect(() => {
    if (activeItemRef.current) {
      activeItemRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    }
  }, [activeIdx]);

  if (sorted.length === 0) {
    return (
      <div className="border-t border-white/[0.08] bg-[#0D0D11] px-6 py-3 flex items-center justify-between text-xs text-zinc-500">
        <span>Synchronized Lyric Monitor — add or paste lyrics in the Lyrics panel to track line-by-line timing.</span>
      </div>
    );
  }

  return (
    <div className="border-t border-white/[0.08] bg-[#0C0C10] px-6 py-2.5 shrink-0">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-medium text-zinc-400">
          Synchronized Lyric Monitor
        </span>
        <span className="font-mono text-[11px] tabular-nums text-zinc-500">
          {activeIdx >= 0 ? `Line ${activeIdx + 1} of ${sorted.length}` : `Waiting for intro · ${sorted.length} lines`}
        </span>
      </div>

      <div
        role="region"
        aria-label="Synchronized lyrics line-by-line display"
        className="flex items-center gap-2 overflow-x-auto pb-1 scroll-smooth"
      >
        {sorted.map((line, idx) => {
          const isActive = idx === activeIdx;
          const isPast = activeIdx >= 0 && idx < activeIdx;
          const nextLine = idx < sorted.length - 1 ? sorted[idx + 1] : null;
          const effectiveEnd = computeEffectiveLineEnd(line, nextLine, karaokeSpeed);
          const lineProg = isActive
            ? Math.max(0, Math.min(1, (currentTime - line.time) / Math.max(0.45, effectiveEnd - line.time)))
            : isPast
              ? 1
              : 0;

          return (
            <button
              key={line.id}
              ref={isActive ? activeItemRef : null}
              type="button"
              onClick={() => onSeek(line.time)}
              className={`relative overflow-hidden text-left px-3 py-2 rounded-lg border transition-all shrink-0 max-w-[280px] ${
                isActive
                  ? 'border-white/25 bg-[#191920] text-white'
                  : isPast
                    ? 'border-white/[0.05] bg-[#111116] text-zinc-500 hover:text-zinc-300'
                    : 'border-white/[0.07] bg-[#121217] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="font-mono text-[10px] tabular-nums shrink-0"
                  style={{ color: isActive ? accentColor : undefined }}
                >
                  {formatTimecode(line.time)}
                </span>
                <span className="text-xs font-medium truncate">{line.text}</span>
              </div>

              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 bottom-0 h-[2px] transition-[width] duration-75"
                  style={{
                    width: `${Math.round(lineProg * 100)}%`,
                    backgroundColor: accentColor,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
