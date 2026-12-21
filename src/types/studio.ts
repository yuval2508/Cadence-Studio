export type TrackMode = 'instrumental' | 'lyrical';

export type AspectRatio = '16:9' | '9:16';

export type StudioTab = 'visuals' | 'lyrics' | 'backdrop' | 'templates';

export type VisualizerStyle =
  | 'radial-aura'
  | 'studio-spectrum'
  | 'colorful-bars'
  | 'silk-waveform'
  | 'vinyl-session'
  | 'horizon-grid';

export type LyricStyle =
  | 'editorial-serif'
  | 'karaoke-sweep'
  | 'minimal-lower'
  | 'stacked-scroll'
  | 'bold-kinetic';

export type TitlePlacement = 'bottom-left' | 'top-left' | 'centered' | 'hidden';

export interface LyricLine {
  id: string;
  time: number; // start time in seconds
  endTime?: number; // exact sung end time in seconds
  text: string;
  section?: string;
}

export interface BackdropOption {
  id: string;
  name: string;
  mood: string;
  src: string | null; // null means procedural dark canvas
  fallbackGradient: string;
}

export interface VisualConfig {
  mode: TrackMode;
  aspectRatio: AspectRatio;
  visualizer: VisualizerStyle;
  lyricStyle: LyricStyle;
  backdropId: string;
  customBackdropUrl: string | null;
  customCoverUrl: string | null;
  accentColor: string;
  trackTitle: string;
  artistName: string;
  subtitleText: string;
  titlePlacement: TitlePlacement;
  showProgressBar: boolean;
  reactivity: number; // 0.3 to 1.8
  backdropDim: number; // 0.1 to 0.85
  backdropBlur: number; // 0 to 16 px
  filmGrain: number; // 0 to 1
  bassZoom: number; // 0 to 1
  lyricSize: number; // 0.75 to 1.4
  lyricPositionY: number; // 0.25 to 0.82
  karaokeSpeed: number; // 0.65 to 1.5 (1.0 = natural line timing)
}

export interface DemoTrack {
  id: string;
  title: string;
  artist: string;
  subtitle: string;
  mode: TrackMode;
  bpm: number;
  duration: number;
  genre: string;
  defaultBackdropId: string;
  defaultVisualizer: VisualizerStyle;
  defaultLyricStyle: LyricStyle;
  defaultAccent: string;
  lyrics: LyricLine[];
}

export interface StudioTemplate {
  id: string;
  name: string;
  category: TrackMode;
  description: string;
  patch: Partial<VisualConfig>;
}

export interface SavedPreset {
  id: string;
  name: string;
  createdAt: string;
  config: VisualConfig;
}

export interface AudioFrameMetrics {
  frequencyData: Uint8Array;
  timeDomainData: Uint8Array;
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  energy: number; // 0..1
}
