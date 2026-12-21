import { useState } from 'react';
import { BookmarkPlus, Trash2 } from 'lucide-react';
import { YOUTUBE_TEMPLATES } from '../data/presets';
import { SavedPreset, StudioTemplate, TrackMode, VisualConfig } from '../types/studio';

interface TemplatesPanelProps {
  config: VisualConfig;
  savedPresets: SavedPreset[];
  onApplyTemplate: (template: StudioTemplate) => void;
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: SavedPreset) => void;
  onDeletePreset: (id: string) => void;
}

export function TemplatesPanel({
  config,
  savedPresets,
  onApplyTemplate,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
}: TemplatesPanelProps) {
  const [filter, setFilter] = useState<'all' | TrackMode>('all');
  const [presetName, setPresetName] = useState('');

  const filteredTemplates =
    filter === 'all'
      ? YOUTUBE_TEMPLATES
      : YOUTUBE_TEMPLATES.filter((t) => t.category === filter);

  const handleSave = () => {
    const clean = presetName.trim();
    if (!clean) return;
    onSavePreset(clean);
    setPresetName('');
  };

  return (
    <div className="space-y-6">
      {/* Filterable YouTube Templates */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">YouTube Templates</h2>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#141418] border border-white/[0.06]">
            {(['all', 'instrumental', 'lyrical'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2 py-1 text-[11px] font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-[#25252D] text-white'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {filteredTemplates.map((tpl) => {
            const isMatch =
              config.visualizer === tpl.patch.visualizer &&
              config.mode === tpl.patch.mode &&
              config.backdropId === tpl.patch.backdropId;

            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                  isMatch
                    ? 'border-[#F2B705] bg-[#F2B705]/10'
                    : 'border-white/[0.08] bg-[#141418] hover:border-white/[0.2]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">{tpl.name}</span>
                  <span className="text-[11px] text-zinc-400 whitespace-nowrap">
                    {tpl.category === 'lyrical' ? 'Lyrical' : 'Instrumental'} ·{' '}
                    {tpl.patch.aspectRatio || '16:9'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                  {tpl.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <hr className="border-white/[0.07]" />

      {/* Custom Local Presets */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-white">Saved Studio Looks</h2>
          <span className="text-xs text-zinc-500">{savedPresets.length} saved</span>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSave();
            }}
            placeholder="Name current look..."
            className="flex-1 h-9 px-3 rounded-lg border border-white/[0.1] bg-[#141418] text-xs text-white placeholder:text-zinc-600 focus:border-[#F2B705] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleSave}
            disabled={!presetName.trim()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#1F1F26] text-xs font-medium text-white hover:bg-[#2A2A34] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>

        {savedPresets.length === 0 ? (
          <p className="text-xs text-zinc-500 py-2">
            Save your favorite visualizer, backdrop, and lyric style combinations for future uploads.
          </p>
        ) : (
          <div className="space-y-1.5">
            {savedPresets.map((preset) => (
              <div
                key={preset.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-white/[0.08] bg-[#141418]"
              >
                <button
                  type="button"
                  onClick={() => onLoadPreset(preset)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-medium text-white truncate">{preset.name}</div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    {preset.config.mode === 'lyrical' ? 'Lyrical' : 'Instrumental'} ·{' '}
                    {preset.config.aspectRatio}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete preset ${preset.name}`}
                  onClick={() => onDeletePreset(preset.id)}
                  className="p-1.5 text-zinc-500 hover:text-rose-400 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
