import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared module-scope Gemini client for multimodal audio + lyric alignment
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe fallback
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'audio/webm',
]);

function normalizeMimeType(rawMime: string | undefined): string {
  const cleaned = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (cleaned === 'audio/mpeg') return 'audio/mp3';
  if (cleaned === 'audio/x-wav' || cleaned === 'audio/wave') return 'audio/wav';
  if (cleaned === 'audio/x-m4a' || cleaned === 'audio/m4a' || cleaned === 'video/mp4') {
    return 'audio/mp4';
  }
  if (ALLOWED_AUDIO_MIMES.has(cleaned)) return cleaned;
  return 'audio/mp3';
}

interface RawTimedLine {
  time?: number;
  endTime?: number;
  text?: string;
  section?: string;
}

function sanitizeTimedLines(
  lines: RawTimedLine[],
  durationSec: number
): Array<{ time: number; endTime?: number; text: string; section?: string }> {
  const maxDur = Number.isFinite(durationSec) && durationSec > 2 ? durationSec : 600;
  const cleaned: Array<{ time: number; endTime?: number; text: string; section?: string }> = [];

  for (const item of lines) {
    if (!item || typeof item.text !== 'string') continue;
    // Strip any square-bracket section markers or stage directions from displayed lyric text
    const text = item.text.replace(/\[[^\]]*\]/g, '').replace(/\s{2,}/g, ' ').trim();
    if (!text) continue;

    const rawTime = typeof item.time === 'number' && Number.isFinite(item.time) ? item.time : 0;
    const clamped = Math.max(0, Math.min(maxDur - 0.3, rawTime));
    const rawEnd =
      typeof item.endTime === 'number' && Number.isFinite(item.endTime) ? item.endTime : undefined;
    const clampedEnd =
      rawEnd !== undefined && rawEnd > clamped + 0.35
        ? Number(Math.min(maxDur, rawEnd).toFixed(2))
        : undefined;
    const section =
      typeof item.section === 'string' && item.section.trim()
        ? item.section.replace(/[\[\]]/g, '').trim()
        : undefined;

    cleaned.push({
      time: Number(clamped.toFixed(2)),
      endTime: clampedEnd,
      text,
      section,
    });
  }

  cleaned.sort((a, b) => a.time - b.time);

  // Ensure strictly non-overlapping progression and clamp endTime before next line
  for (let i = 0; i < cleaned.length; i++) {
    if (i > 0 && cleaned[i].time <= cleaned[i - 1].time) {
      cleaned[i].time = Number(Math.min(maxDur - 0.2, cleaned[i - 1].time + 0.35).toFixed(2));
    }
    if (i < cleaned.length - 1 && cleaned[i].endTime !== undefined) {
      const nextStart = cleaned[i + 1].time;
      if (cleaned[i].endTime! > nextStart - 0.05) {
        cleaned[i].endTime = Number(
          Math.max(cleaned[i].time + 0.4, nextStart - 0.08).toFixed(2)
        );
      }
    }
  }

  return cleaned;
}

const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    instrumental: {
      type: 'boolean',
      description: 'True only if the entire audio has no sung or spoken vocals.',
    },
    lines: {
      type: 'array',
      description: 'Chronological list of sung lyric lines with accurate start and end times in seconds.',
      items: {
        type: 'object',
        properties: {
          time: {
            type: 'number',
            description: 'Exact start timestamp in seconds when the first word of this line begins.',
          },
          endTime: {
            type: 'number',
            description:
              'Exact end timestamp in seconds when the last word of this line finishes being sung (before any pause or instrumental gap).',
          },
          text: {
            type: 'string',
            description: 'Clean sung lyric line with no square brackets or section labels.',
          },
          section: {
            type: 'string',
            description: 'Optional song section name like Verse 1, Chorus, or Bridge.',
          },
        },
        required: ['time', 'endTime', 'text'],
      },
    },
  },
  required: ['instrumental', 'lines'],
};

const SYNC_SCHEMA = {
  type: 'object',
  properties: {
    lines: {
      type: 'array',
      description: 'Every sung lyric line aligned to its exact sung start and end times in seconds.',
      items: {
        type: 'object',
        properties: {
          time: {
            type: 'number',
            description: 'Start time in seconds when the first word of this line begins being sung.',
          },
          endTime: {
            type: 'number',
            description:
              'End time in seconds when the last word of this line finishes being sung (stopping before breaths or instrumental breaks).',
          },
          text: {
            type: 'string',
            description: 'The clean lyric text without any square brackets.',
          },
          section: {
            type: 'string',
            description: 'Optional song section derived from square-bracket headers like Verse 1 or Chorus.',
          },
        },
        required: ['time', 'endTime', 'text'],
      },
    },
  },
  required: ['lines'],
};

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);

  // 1. Extract Lyrics + Timestamps directly from Song Audio
  app.post(
    '/api/extract-lyrics',
    express.raw({
      type: '*/*',
      limit: '25mb',
    }),
    async (req, res) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(500).json({
            error: 'GEMINI_API_KEY is not configured. Check your Settings > Secrets panel.',
          });
        }

        const audioBuffer = req.body;
        if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
          return res.status(400).json({ error: 'No audio file data received.' });
        }

        const mimeType = normalizeMimeType(
          (req.headers['x-audio-mime'] as string | undefined) || req.headers['content-type']
        );
        const durationSec = Number(req.headers['x-track-duration']) || 180;
        const base64Audio = audioBuffer.toString('base64');

        const prompt = [
          `Listen carefully to this entire song (total length approximately ${durationSec.toFixed(1)} seconds).`,
          'Transcribe all sung or spoken lyrics line-by-line with both the exact start timestamp ("time") AND the exact finish timestamp ("endTime") in seconds for each line.',
          'Rules:',
          '- Break lyrics into natural, readable YouTube lyric-video phrases (one phrase per entry).',
          '- Set "time" to when the first word of the line starts and "endTime" to when the final word of the line finishes (do NOT stretch endTime across silent pauses or instrumental breaks, so karaoke word highlighting stays tight to the vocals).',
          '- Never include square-bracket labels like [Verse], [Chorus], or [Instrumental] inside the "text" field; place the section label in the optional "section" field instead.',
          '- Only set "instrumental": true if there are truly no sung or spoken vocals anywhere in the audio.',
        ].join('\n');

        let lines: Array<{ time: number; endTime?: number; text: string; section?: string }> = [];
        let instrumental = false;

        try {
          const interaction = await ai.interactions.create({
            model: 'gemini-helium',
            input: [
              {
                type: 'audio',
                mime_type: mimeType,
                data: base64Audio,
              },
              {
                type: 'text',
                text: prompt,
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: EXTRACT_SCHEMA,
            },
            generation_config: { thinking_level: 'low' },
            store: false,
          });

          const rawJson = interaction.output_text?.trim() || '';
          if (rawJson) {
            const parsed = JSON.parse(rawJson) as {
              instrumental?: boolean;
              lines?: RawTimedLine[];
            };
            instrumental = Boolean(parsed.instrumental);
            lines = sanitizeTimedLines(parsed.lines || [], durationSec);
          }
        } catch (primaryErr) {
          console.error('Primary gemini-helium lyric extraction failed, trying fallback:', primaryErr);
        }

        // Fallback to gemini-3.5-transcribe if primary model returned nothing without confirming instrumental
        if (!instrumental && lines.length === 0) {
          try {
            const fallback = await audioAi.interactions.create({
              model: 'gemini-3.5-transcribe',
              input: [
                {
                  type: 'audio',
                  mime_type: mimeType,
                  data: base64Audio,
                },
                {
                  type: 'text',
                  text: 'Transcribe all sung or spoken lyrics from this audio, one lyric line per line.',
                },
              ],
              store: false,
            });

            const rawText = (fallback.output_text || '').trim();
            if (rawText) {
              return res.json({
                instrumental: false,
                lines: [],
                rawText,
              });
            }
          } catch (fallbackErr) {
            console.error('Fallback gemini-3.5-transcribe failed:', fallbackErr);
          }
        }

        if (instrumental || lines.length === 0) {
          return res.json({
            instrumental: true,
            lines: [],
            rawText: '',
          });
        }

        return res.json({
          instrumental: false,
          lines,
        });
      } catch (err: unknown) {
        console.error('Lyrics extraction error:', err);
        const message =
          err instanceof Error ? err.message : 'Failed to extract lyrics from the audio file.';
        return res.status(500).json({ error: message });
      }
    }
  );

  // 2. Auto-Sync User-Provided Lyrics (with [Verse]/[Chorus]/[Intro] bracket guidance) to Song Audio
  app.post(
    '/api/sync-lyrics',
    express.json({ limit: '35mb' }),
    async (req, res) => {
      try {
        if (!process.env.GEMINI_API_KEY) {
          return res.status(500).json({
            error: 'GEMINI_API_KEY is not configured. Check your Settings > Secrets panel.',
          });
        }

        const { audioBase64, mimeType: rawMime, duration, rawLyrics } = req.body as {
          audioBase64?: string;
          mimeType?: string;
          duration?: number;
          rawLyrics?: string;
        };

        if (!audioBase64 || typeof audioBase64 !== 'string') {
          return res.status(400).json({ error: 'Audio data is required to auto-sync lyrics.' });
        }
        if (!rawLyrics || typeof rawLyrics !== 'string' || !rawLyrics.trim()) {
          return res.status(400).json({ error: 'Please provide lyrics text to synchronize.' });
        }

        const mimeType = normalizeMimeType(rawMime);
        const durationSec = typeof duration === 'number' && duration > 0 ? duration : 180;

        const prompt = [
          `Listen carefully to this song (total duration: ${durationSec.toFixed(1)} seconds) and align the provided lyrics to the exact sung start ("time") and sung finish ("endTime") timestamps in seconds.`,
          '',
          'CRITICAL RULES FOR KARAOKE TIMING & SQUARE BRACKETS:',
          '- Set "time" to the exact second the singer begins the first word of each line, and "endTime" to the exact second the singer finishes the last word of that line (stopping BEFORE breaths, pauses, or instrumental breaks so karaoke sweep matches the vocal speed).',
          '- Any text inside square brackets like [Intro], [Verse 1], [Pre-Chorus], [Chorus], [Bridge], [Instrumental Break], [Guitar Solo], [Outro], or [whispered] describes the song structure or performance direction.',
          '- Use those square-bracket descriptions to locate the matching song sections in the audio (for example, wait through an [Intro] or [Instrumental Break] before placing the next verse, and match [Chorus] to when the chorus hits).',
          '- NEVER include square-bracket headers or bracketed descriptions inside the output "text" field — exclude standalone bracket lines from the lyric lines and strip any inline [...] notes from "text".',
          '- Put the active song section name (like "Verse 1" or "Chorus") in the optional "section" field.',
          '- Preserve the exact wording and order of the user\'s sung lyric lines.',
          `- Every "time" and "endTime" must be in seconds between 0 and ${durationSec.toFixed(1)}, in ascending chronological order.`,
          '',
          'USER LYRICS TO SYNC:',
          rawLyrics.trim(),
        ].join('\n');

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            {
              type: 'audio',
              mime_type: mimeType,
              data: audioBase64,
            },
            {
              type: 'text',
              text: prompt,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: SYNC_SCHEMA,
          },
          generation_config: { thinking_level: 'low' },
          store: false,
        });

        const rawJson = interaction.output_text?.trim() || '{}';
        const parsed = JSON.parse(rawJson) as { lines?: RawTimedLine[] };
        const syncedLines = sanitizeTimedLines(parsed.lines || [], durationSec);

        if (syncedLines.length === 0) {
          return res.status(422).json({
            error: 'Could not align any lyric lines to the audio. Check that your lyrics contain non-bracket text.',
          });
        }

        return res.json({ lines: syncedLines });
      } catch (err: unknown) {
        console.error('Lyrics auto-sync error:', err);
        const message =
          err instanceof Error ? err.message : 'Failed to auto-sync lyrics with the audio track.';
        return res.status(500).json({ error: message });
      }
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cadence Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
