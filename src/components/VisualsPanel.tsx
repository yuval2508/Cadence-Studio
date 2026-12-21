import { ACCENT_SWATCHES } from '../data/presets';
import { TitlePlacement, VisualConfig, VisualizerStyle } from '../types/studio';

interface VisualsPanelProps {
  config: VisualConfig;
  onUpdate: (patch: Partial<VisualConfig>) => void;
}

const VISUALIZER_OPTIONS: Array<{ id: VisualizerStyle; name: string; detail: string }> = [
  { id: 'radial-aura', name: 'Radial Aura', detail: 'Circular frequency halo & center artwork' },
  { id: 'studio-spectrum', name: 'Studio Spectrum', detail: 'Mirrored frequency bars with floor reflection' },
  { id: 'colorful-bars', name: 'Colorful Bars', detail: 'Multi-color spectrum EQ bars with luminous peak caps' },
  { id: 'silk-waveform', name: 'Silk Waveform', detail: 'Layered harmonic ribbons synced to audio' },
  { id: 'vinyl-session', name: 'Vinyl Session', detail: 'Spinning matte record platter & center label' },
  { id: 'horizon-grid', name: 'Horizon Grid', detail: 'Topographic frequency ridges at dusk' },
];

const PLACEMENT_OPTIONS: Array<{ id: TitlePlacement; label: string }> = [
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'top-left', label: 'Top Left' },
  { id: 'centered', label: 'Centered' },
  { id: 'hidden', label: 'Hidden' },
];

export function VisualsPanel({ config, onUpdate }: VisualsPanelProps) {
  return (
    <div className="space-y-6">
      {/* Section 1: Visualizer Scene */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Audio Visualizer</h2>
          <span className="text-xs text-zinc-500">6 scenes</span>
        </div>

        <div className="space-y-2">
          {VISUALIZER_OPTIONS.map((opt) => {
            const active = config.visualizer === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdate({ visualizer: opt.id })}
                className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                  active
                    ? 'border-[#F2B705] bg-[#F2B705]/10 text-white'
                    : 'border-white/[0.08] bg-[#141418] text-zinc-300 hover:border-white/[0.18] hover:text-white'
                }`}
              >
                <div className="text-xs font-semibold">{opt.name}</div>
                <div className="text-[11px] text-zinc-400 mt-0.5">{opt.detail}</div>
              </button>
            );
          })}
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Section 2: Accent Color */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Accent Tone</h2>
          <span className="font-mono text-xs text-zinc-500">{config.accentColor}</span>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {ACCENT_SWATCHES.map((swatch) => {
            const active = config.accentColor.toLowerCase() === swatch.value.toLowerCase();
            return (
              <button
                key={swatch.value}
                type="button"
                title={swatch.name}
                aria-label={`Select accent color ${swatch.name}`}
                onClick={() => onUpdate({ accentColor: swatch.value })}
                className={`w-8 h-8 rounded-full border-2 transition-transform ${
                  active
                    ? 'border-white scale-110'
                    : 'border-transparent hover:scale-105'
                }`}
                style={{ backgroundColor: swatch.value }}
              />
            );
          })}

          <label
            title="Custom accent color"
            className="w-8 h-8 rounded-full border border-white/20 bg-[#18181E] flex items-center justify-center text-[11px] text-zinc-300 cursor-pointer hover:border-white/40 overflow-hidden relative"
          >
            <span>+</span>
            <input
              type="color"
              aria-label="Pick custom accent color"
              value={config.accentColor}
              onChange={(e) => onUpdate({ accentColor: e.target.value })}
              className="opacity-0 absolute inset-0 cursor-pointer"
            />
          </label>
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Section 3: Track Title & Credits */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Track Credits</h2>

        <div className="space-y-2.5">
          <div>
            <label htmlFor="track-title" className="block text-xs text-zinc-400 mb-1">
              Song Title
            </label>
            <input
              id="track-title"
              type="text"
              value={config.trackTitle}
              onChange={(e) => onUpdate({ trackTitle: e.target.value })}
              placeholder="Enter song title"
              className="w-full h-9 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs text-white placeholder:text-zinc-600 focus:border-[#F2B705] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="artist-name" className="block text-xs text-zinc-400 mb-1">
                Artist
              </label>
              <input
                id="artist-name"
                type="text"
                value={config.artistName}
                onChange={(e) => onUpdate({ artistName: e.target.value })}
                placeholder="Artist name"
                className="w-full h-9 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs text-white placeholder:text-zinc-600 focus:border-[#F2B705] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="subtitle-text" className="block text-xs text-zinc-400 mb-1">
                Edition Label
              </label>
              <input
                id="subtitle-text"
                type="text"
                value={config.subtitleText}
                onChange={(e) => onUpdate({ subtitleText: e.target.value })}
                placeholder="Official Audio"
                className="w-full h-9 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs text-white placeholder:text-zinc-600 focus:border-[#F2B705] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs text-zinc-400 mb-1.5">Title Placement</span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-[#141418] border border-white/[0.06]">
              {PLACEMENT_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdate({ titlePlacement: p.id })}
                  className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    config.titlePlacement === p.id
                      ? 'bg-[#26262E] text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-xs text-zinc-300">Show bottom progress bar</span>
            <input
              type="checkbox"
              checked={config.showProgressBar}
              onChange={(e) => onUpdate({ showProgressBar: e.target.checked })}
              className="w-4 h-4 accent-[#F2B705] rounded"
            />
          </label>
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Section 4: Motion & Reactivity */}
      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-white">Motion &amp; Texture</h2>

        <div className="space-y-3.5">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-zinc-400">Audio Reactivity</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {Math.round(config.reactivity * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Audio reactivity"
              min={0.35}
              max={1.75}
              step={0.05}
              value={config.reactivity}
              onChange={(e) => onUpdate({ reactivity: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-zinc-400">Bass Camera Pulse</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {Math.round(config.bassZoom * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Bass camera pulse"
              min={0}
              max={1}
              step={0.05}
              value={config.bassZoom}
              onChange={(e) => onUpdate({ bassZoom: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-zinc-400">35mm Film Grain</span>
              <span className="font-mono tabular-nums text-zinc-300">
                {Math.round(config.filmGrain * 100)}%
              </span>
            </div>
            <input
              type="range"
              aria-label="Film grain"
              min={0}
              max={1}
              step={0.05}
              value={config.filmGrain}
              onChange={(e) => onUpdate({ filmGrain: parseFloat(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
