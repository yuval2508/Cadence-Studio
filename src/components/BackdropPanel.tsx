import { useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { BACKDROPS } from '../data/presets';
import { VisualConfig } from '../types/studio';

interface BackdropPanelProps {
  config: VisualConfig;
  onUpdate: (patch: Partial<VisualConfig>) => void;
}

export function BackdropPanel({ config, onUpdate }: BackdropPanelProps) {
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const handleUploadImage = (file: File, target: 'backdrop' | 'cover') => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'backdrop') {
          onUpdate({ customBackdropUrl: reader.result, backdropId: 'custom' });
        } else {
          onUpdate({ customCoverUrl: reader.result });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Curated Studio Backdrops */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Studio Backdrops</h2>
          <span className="text-xs text-zinc-500">16:9 editorial stills</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {BACKDROPS.map((item) => {
            const isSelected = !config.customBackdropUrl && config.backdropId === item.id;
            const hasFailed = failedImages[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onUpdate({ backdropId: item.id, customBackdropUrl: null })}
                className={`group text-left rounded-lg overflow-hidden border transition-colors ${
                  isSelected
                    ? 'border-[#F2B705] ring-1 ring-[#F2B705]/40'
                    : 'border-white/[0.08] hover:border-white/[0.22]'
                }`}
              >
                <div
                  className="aspect-video w-full relative overflow-hidden"
                  style={{ background: item.fallbackGradient }}
                >
                  {item.src && !hasFailed && (
                    <img
                      src={item.src}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                  <div className="absolute inset-x-2 bottom-1.5">
                    <div className="text-[11px] font-semibold text-white truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-zinc-300/80 truncate">{item.mood}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Custom Uploads */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Custom Artwork</h2>

        <input
          ref={bgInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadImage(file, 'backdrop');
            e.target.value = '';
          }}
        />

        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadImage(file, 'cover');
            e.target.value = '';
          }}
        />

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => bgInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs font-medium text-zinc-200 hover:bg-[#1C1C22] transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
              <span>{config.customBackdropUrl ? 'Replace Background' : 'Upload Background'}</span>
            </button>

            {config.customBackdropUrl && (
              <button
                type="button"
                aria-label="Remove custom background"
                onClick={() =>
                  onUpdate({ customBackdropUrl: null, backdropId: 'rainy-window' })
                }
                className="p-2 rounded-lg border border-white/[0.1] bg-[#141418] text-zinc-400 hover:text-rose-400 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs font-medium text-zinc-200 hover:bg-[#1C1C22] transition-colors"
            >
              <ImagePlus className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>
                {config.customCoverUrl ? 'Replace Center Cover' : 'Upload Vinyl / Medallion Cover'}
              </span>
            </button>

            {config.customCoverUrl && (
              <button
                type="button"
                aria-label="Remove custom center cover"
                onClick={() => onUpdate({ customCoverUrl: null })}
                className="p-2 rounded-lg border border-white/[0.1] bg-[#141418] text-zinc-400 hover:text-rose-400 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Atmosphere Tuning */}
      <section className="space-y-3.5">
        <h2 className="text-sm font-semibold text-white">Backdrop Atmosphere</h2>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-zinc-400">Contrast Scrim Dimming</span>
            <span className="font-mono tabular-nums text-zinc-300">
              {Math.round(config.backdropDim * 100)}%
            </span>
          </div>
          <input
            type="range"
            aria-label="Backdrop dimming"
            min={0.1}
            max={0.85}
            step={0.02}
            value={config.backdropDim}
            onChange={(e) => onUpdate({ backdropDim: parseFloat(e.target.value) })}
            className="w-full"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="text-zinc-400">Lens Soft Blur</span>
            <span className="font-mono tabular-nums text-zinc-300">{config.backdropBlur}px</span>
          </div>
          <input
            type="range"
            aria-label="Backdrop blur"
            min={0}
            max={14}
            step={1}
            value={config.backdropBlur}
            onChange={(e) => onUpdate({ backdropBlur: parseInt(e.target.value, 10) })}
            className="w-full"
          />
        </div>
      </section>
    </div>
  );
}
