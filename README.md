# Cadence Studio

**Cadence Studio** is a web application for creating YouTube-ready music visuals and synchronized lyric videos for both instrumental tracks and lyrical songs. It supports widescreen **16:9 YouTube videos** (up to 1080p) and vertical **9:16 YouTube Shorts**, with real-time WebM video export (including synced audio) and instant PNG thumbnail capture.

---

## What It Does

- **Instrumental & Lyrical Modes**: Switch seamlessly between atmospheric audio-reactive visuals for instrumental tracks and synchronized lyric video layouts for vocal songs.
- **6 Audio-Reactive Visualizers**:
  - **Radial Aura** — Circular frequency halo with center artwork or track monogram.
  - **Studio Spectrum** — Mirrored architectural frequency bars with peak caps and floor reflection.
  - **Colorful Bars** — Full-spectrum multi-color equalizer bars with luminous peak-hold caps and reflections.
  - **Silk Waveform** — Multi-layered glowing harmonic waveform ribbons driven by real-time audio samples.
  - **Vinyl Session** — Spinning matte vinyl platter with custom center label artwork and specular sheen.
  - **Horizon Grid** — Layered topographic frequency ridges receding into twilight.
- **Synchronized Lyric Video Engine**:
  - **5 Lyric Styles**: *Editorial Serif*, *Karaoke Sweep* (syllable-weighted word-by-word sweep synced to each line's sung duration), *Stacked Scroll*, *Cinema Subtitle*, and *Bold Kinetic*.
  - **Song Lyrics Extraction & Auto-Sync**: Automatically extract timed lyrics from uploaded audio files, or paste your own lyrics (with `[Intro]`, `[Verse]`, `[Chorus]`, `[Bridge]`, `[Instrumental Break]` markers used to locate song sections and hidden from the video) and auto-sync them to the track.
  - **Manual Fine-Tuning**: Edit per-line timestamps inline, shift all timings globally (`-1.0s` / `-0.5s` / `+0.5s` / `+1.0s`), adjust Karaoke Sweep pace, use live Tap-to-Sync, and import/export standard `.lrc` files.
- **Backdrops & Studio Presets**: Choose from curated 16:9 studio artworks, upload custom backgrounds or vinyl cover art, tune backdrop dimming, blur, 35mm film grain, and bass-reactive camera zoom, and save reusable visual presets locally.
- **YouTube Export & Safe Zones**: Preview YouTube 16:9 and Shorts UI safe zones, download a PNG cover thumbnail, or record and download a synced WebM video directly from the canvas.

---

## Project Structure & Basic Components

### Backend & Server
- `server.ts` — Express server integrating Vite middleware in development and exposing server-side API routes:
  - `POST /api/extract-lyrics` — Transcribes uploaded song audio into structured lyric lines with sung start and end timestamps.
  - `POST /api/sync-lyrics` — Aligns user-provided lyrics (using square-bracket section markers as structural cues) to uploaded song audio.

### Audio & Rendering Engine
- `src/audio/audioEngine.ts` — Web Audio API engine (`StudioAudioEngine`) supporting uploaded audio files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`) and built-in synthesized demo tracks, providing real-time FFT frequency data, time-domain waveform data, and a `MediaStreamAudioDestinationNode` for video recording.
- `src/audio/audioCompressor.ts` — Client-side audio preparation utility that downmixes/compresses large studio audio files to lightweight mono WAV before server analysis and detects active vocal energy windows.
- `src/renderer/canvasRenderer.ts` — High-DPI 2D Canvas renderer (`renderStudioFrame`) responsible for drawing backdrops, dust particles, all 6 audio-reactive visualizers, all 5 synchronized lyric styles, track credits, film grain, and optional YouTube safe-zone guides.

### UI Components
- `src/App.tsx` — Main studio workspace orchestrating playback state, the 60fps canvas render loop, MediaRecorder video export, audio uploads, lyrics extraction/auto-sync, and local preset persistence.
- `src/components/TopBar.tsx` — Top navigation bar for switching studio panels (`Visuals`, `Lyrics`, `Backdrop`, `Templates`) and opening the export dialog.
- `src/components/TransportBar.tsx` — Interactive scrubbable timeline with lyric cue markers, play/pause/restart controls, volume slider, demo track switcher, and song file uploader.
- `src/components/SynchronizedLyricDisplay.tsx` — Live horizontal line-by-line lyric monitor below the preview canvas that highlights active lines in real time and lets you click any line to jump playback.
- `src/components/VisualsPanel.tsx` — Controls for visualizer selection, accent color swatches, track title/artist metadata, placement, audio reactivity, bass zoom, and film grain.
- `src/components/LyricsPanel.tsx` — Controls for song lyrics extraction, Auto-Sync, bulk pasting, `.lrc` import/export, Tap-to-Sync, global timing shifts, inline line editing, and lyric typography/sweep pace.
- `src/components/BackdropPanel.tsx` — Curated studio artwork picker, custom background/cover art uploaders, contrast scrim dimming, and blur controls.
- `src/components/TemplatesPanel.tsx` — Filterable YouTube visual templates (Instrumental & Lyrical) and locally saved studio presets.
- `src/components/ExportModal.tsx` — Video resolution (`1080p` / `720p`) and framerate (`30 fps` / `60 fps`) settings, live WebM recording progress, and PNG thumbnail capture.

### Data, Types & Utilities
- `src/types/studio.ts` — Shared TypeScript interfaces for visual configuration, lyric cues, templates, and audio frame metrics.
- `src/data/presets.ts` — Built-in demo tracks, curated backdrop definitions, accent color swatches, and YouTube starter templates.
- `src/utils/lrc.ts` — `.lrc` parser/exporter, square-bracket section parser, syllable-weighted karaoke timing calculator, and timecode formatting helpers.

---

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Set `GEMINI_API_KEY` in your environment (see `.env.example`) to enable server-side lyrics extraction and audio auto-sync.
3. **Run in development**:
   ```bash
   npm run dev
   ```
   The app runs on `http://localhost:3000`.
4. **Build for production**:
   ```bash
   npm run build
   ```
