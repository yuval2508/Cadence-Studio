import { LyricLine } from '../types/studio';

export function formatTimecode(seconds: number, includeCentis = false): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe - Math.floor(safe)) * 100);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (includeCentis) {
    return `${mm}:${ss}.${String(centis).padStart(2, '0')}`;
  }
  return `${mm}:${ss}`;
}

export function parseTimecode(input: string): number | null {
  const trimmed = input.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?$/);
  if (!match) {
    const asNum = Number(trimmed);
    return Number.isFinite(asNum) && asNum >= 0 ? asNum : null;
  }
  const mins = parseInt(match[1], 10);
  const secs = parseInt(match[2], 10);
  const fracStr = match[3] || '0';
  const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
  return mins * 60 + secs + frac;
}

const LRC_TIME_TAG_REGEX = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
const LRC_META_TAG_REGEX = /^\[(ti|ar|al|au|by|offset|length|re|ve):.*\]$/i;
const PURE_BRACKET_LINE_REGEX = /^\[([^\]]+)\]$/;
const INLINE_BRACKETS_REGEX = /\[[^\]]*\]/g;

const INSTRUMENTAL_SECTION_REGEX =
  /\b(intro|instrumental|interlude|solo|break|outro|drop|build|fade|pause|music|guitar|piano|synth|beat)\b/i;

export interface ParsedScriptItem {
  text: string;
  section?: string;
  gapBeforeUnits: number; // relative pause weight before this line based on [Section] cues
}

/**
 * Cleans raw pasted lyrics:
 * - Recognizes standalone [Verse 1], [Chorus], [Intro], [Instrumental Break] lines
 *   so they are NEVER displayed as sung lyrics, while keeping their section name and
 *   estimating natural musical pauses for intro/solo/bridge/outro markers.
 * - Strips inline square brackets like [whispered] or [echo] from lyric text.
 */
export function parseStructuredLyricScript(rawText: string): ParsedScriptItem[] {
  const rawLines = rawText.split(/\r?\n/);
  const items: ParsedScriptItem[] = [];
  let currentSection: string | undefined;
  let pendingGapUnits = 0;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      // Blank line between stanzas implies a natural musical breath
      if (items.length > 0) {
        pendingGapUnits = Math.max(pendingGapUnits, 0.75);
      }
      continue;
    }

    if (LRC_META_TAG_REGEX.test(trimmed)) continue;

    // Standalone [Section] line, e.g. [Verse 1], [Chorus], [Instrumental Break]
    const bracketMatch = trimmed.match(PURE_BRACKET_LINE_REGEX);
    if (bracketMatch) {
      const label = bracketMatch[1].trim();
      if (INSTRUMENTAL_SECTION_REGEX.test(label)) {
        // Intro / Instrumental / Solo / Break gets extra time spacing
        pendingGapUnits += /intro/i.test(label) ? 2.2 : 2.6;
      } else {
        currentSection = label;
        if (items.length > 0) {
          pendingGapUnits = Math.max(pendingGapUnits, 1.15);
        }
      }
      continue;
    }

    // Strip any inline [notes] or [ad-lib] brackets from the sung text
    const cleanedText = trimmed
      .replace(LRC_TIME_TAG_REGEX, '')
      .replace(INLINE_BRACKETS_REGEX, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!cleanedText) continue;

    items.push({
      text: cleanedText,
      section: currentSection,
      gapBeforeUnits: pendingGapUnits,
    });
    pendingGapUnits = 0;
  }

  return items;
}

export function stripSquareBrackets(text: string): string {
  return text.replace(INLINE_BRACKETS_REGEX, '').replace(/\s{2,}/g, ' ').trim();
}

export function parseLrcContent(raw: string): LyricLine[] {
  const lines = raw.split(/\r?\n/);
  const parsed: LyricLine[] = [];
  let currentSection: string | undefined;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || LRC_META_TAG_REGEX.test(trimmed)) continue;

    // Track standalone [Verse] / [Chorus] headers without adding them as displayed lines
    if (PURE_BRACKET_LINE_REGEX.test(trimmed) && !LRC_TIME_TAG_REGEX.test(trimmed)) {
      const label = trimmed.slice(1, -1).trim();
      if (!INSTRUMENTAL_SECTION_REGEX.test(label)) {
        currentSection = label;
      }
      continue;
    }

    const matches = [...trimmed.matchAll(LRC_TIME_TAG_REGEX)];
    if (matches.length === 0) continue;

    const text = trimmed
      .replace(LRC_TIME_TAG_REGEX, '')
      .replace(INLINE_BRACKETS_REGEX, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!text) continue;

    for (const match of matches) {
      const mins = parseInt(match[1], 10);
      const secs = parseInt(match[2], 10);
      const fracStr = match[3] || '0';
      const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
      const time = Number((mins * 60 + secs + frac).toFixed(2));
      parsed.push({
        id: `lrc-${time}-${Math.random().toString(36).slice(2, 7)}`,
        time,
        text,
        section: currentSection,
      });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

export function exportLrcContent(lyrics: LyricLine[], title: string, artist: string): string {
  const header = [
    `[ti:${title || 'Untitled Track'}]`,
    `[ar:${artist || 'Unknown Artist'}]`,
    `[by:Cadence Studio]`,
    '',
  ];

  const sorted = [...lyrics].sort((a, b) => a.time - b.time);
  const body = sorted.map((line) => `[${formatTimecode(line.time, true)}] ${line.text}`);
  return [...header, ...body].join('\n');
}

export function distributePlainLyrics(
  rawText: string,
  durationSeconds: number,
  vocalStartSec?: number,
  vocalEndSec?: number
): LyricLine[] {
  const items = parseStructuredLyricScript(rawText);
  if (items.length === 0) return [];

  const safeDuration = Math.max(12, durationSeconds || 60);
  const startSec =
    vocalStartSec !== undefined
      ? Math.max(0.5, Math.min(vocalStartSec, safeDuration * 0.45))
      : Math.min(3.5, safeDuration * 0.06);
  const endSec =
    vocalEndSec !== undefined
      ? Math.max(startSec + 6, Math.min(vocalEndSec, safeDuration - 1))
      : Math.max(startSec + 8, safeDuration - Math.min(4, safeDuration * 0.07));

  const usable = Math.max(6, endSec - startSec);

  // Weight each line by word count + any structural gap weight before it ([Intro], [Chorus], [Bridge], etc.)
  const lineWeights = items.map((item) => {
    const words = Math.max(2, item.text.split(/\s+/).length);
    return 0.65 + Math.min(1.6, words * 0.14);
  });

  const totalUnits = items.reduce(
    (acc, item, idx) => acc + item.gapBeforeUnits + lineWeights[idx],
    0
  );
  const secPerUnit = usable / Math.max(1, totalUnits);

  let cursor = startSec;
  return items.map((item, idx) => {
    cursor += item.gapBeforeUnits * secPerUnit;
    const timestamp = Number(Math.min(safeDuration - 0.5, cursor).toFixed(2));
    const slotDuration = lineWeights[idx] * secPerUnit;
    const estimatedEnd = Number(
      Math.min(safeDuration - 0.25, timestamp + Math.max(1.1, slotDuration * 0.86)).toFixed(2)
    );
    cursor += slotDuration;
    return {
      id: `line-${Date.now()}-${idx}`,
      time: timestamp,
      endTime: estimatedEnd,
      text: item.text,
      section: item.section,
    };
  });
}

export function estimateWordWeight(word: string): number {
  const letters = word.replace(/[^a-zA-Z\u00C0-\u024F\u0590-\u05FF\u0600-\u06FF0-9]/g, '');
  if (!letters) return 0.5;
  const vowelGroups = letters.toLowerCase().match(/[aeiouy\u00e0-\u00ff]+/g);
  const syllables = vowelGroups ? vowelGroups.length : Math.max(1, Math.round(letters.length / 2.8));
  const punctuationPause = /[,;:—-]$/.test(word) ? 0.55 : /[.!?]$/.test(word) ? 0.85 : 0;
  return Math.max(0.75, syllables * 0.85 + letters.length * 0.08 + punctuationPause);
}

/**
 * Computes the true sung end timestamp for a lyric line so karaoke sweep stays locked
 * to the vocal phrase instead of crawling across silent pauses or instrumental solos.
 */
export function computeEffectiveLineEnd(
  line: LyricLine,
  nextLine: LyricLine | null,
  karaokeSpeed = 1.0
): number {
  const safeSpeed = Math.max(0.5, Math.min(2.0, karaokeSpeed || 1.0));
  const nextTime = nextLine ? nextLine.time : null;

  // 1. Prefer explicit vocal endTime from audio extraction / auto-sync
  let baseDuration: number;
  if (typeof line.endTime === 'number' && line.endTime > line.time + 0.35) {
    baseDuration = line.endTime - line.time;
  } else {
    // 2. Estimate natural vocal phrase duration from syllable count
    const words = line.text.trim().split(/\s+/).filter(Boolean);
    const totalWeight = words.reduce((acc, w) => acc + estimateWordWeight(w), 0);
    const naturalDur = Math.max(1.1, Math.min(7.5, totalWeight * 0.33 + 0.35));

    if (nextTime !== null) {
      const gap = Math.max(0.5, nextTime - line.time);
      // If next line follows quickly, leave a brief natural breath margin;
      // if there is a long instrumental break, cap at natural singing duration
      if (gap <= naturalDur * 1.38) {
        baseDuration = Math.max(0.5, gap * 0.9);
      } else {
        baseDuration = naturalDur;
      }
    } else {
      baseDuration = naturalDur;
    }
  }

  // Apply user's Karaoke Sweep Pace adjustment (higher speed = shorter sweep duration)
  let adjustedDur = Math.max(0.45, baseDuration / safeSpeed);

  // Never sweep past the start of the next line
  if (nextTime !== null) {
    const maxBeforeNext = Math.max(0.4, nextTime - line.time - 0.08);
    adjustedDur = Math.min(adjustedDur, maxBeforeNext);
  }

  return line.time + adjustedDur;
}

export function lyricsToRawScript(lyrics: LyricLine[]): string {
  const sorted = [...lyrics].sort((a, b) => a.time - b.time);
  const out: string[] = [];
  let lastSection: string | undefined;

  for (const line of sorted) {
    if (line.section && line.section !== lastSection) {
      if (out.length > 0) out.push('');
      out.push(`[${line.section}]`);
      lastSection = line.section;
    }
    out.push(line.text);
  }
  return out.join('\n');
}
