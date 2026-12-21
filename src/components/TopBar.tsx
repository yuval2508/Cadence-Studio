import { Download } from 'lucide-react';
import { StudioTab } from '../types/studio';

interface TopBarProps {
  activeTab: StudioTab;
  onSelectTab: (tab: StudioTab) => void;
  onOpenExport: () => void;
  isRecording: boolean;
}

const NAV_ITEMS: Array<{ id: StudioTab; label: string }> = [
  { id: 'visuals', label: 'Visuals' },
  { id: 'lyrics', label: 'Lyrics' },
  { id: 'backdrop', label: 'Backdrop' },
  { id: 'templates', label: 'Templates' },
];

export function TopBar({ activeTab, onSelectTab, onOpenExport, isRecording }: TopBarProps) {
  return (
    <header className="h-14 border-b border-white/[0.08] bg-[#09090B] px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-element brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('visuals')}
        className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F2B705] focus-visible:outline-offset-4 rounded-sm"
      >
        Cadence Studio
      </button>

      {/* Zone 2: Clean single-line text navigation */}
      <nav aria-label="Studio panels" className="flex items-center gap-7">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#F2B705] ${
                isActive ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#F2B705]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#F2B705] text-[#09090B] hover:bg-[#f7c52e] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isRecording ? 'Recording...' : 'Export Video'}</span>
        </button>
      </div>
    </header>
  );
}
