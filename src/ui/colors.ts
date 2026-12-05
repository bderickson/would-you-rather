import type { Rng } from '../game/rng';

export interface Swatch {
  bg: string;
  fg: string;
}

const LIGHT = '#ffffff';
const DARK = '#111111';

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

/** WCAG contrast ratio between two #rrggbb colors (1–21). */
export function contrastRatio(fg: string, bg: string): number {
  const [hi, lo] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function swatch(bg: string): Swatch {
  return { bg, fg: contrastRatio(LIGHT, bg) >= contrastRatio(DARK, bg) ? LIGHT : DARK };
}

/** Top / bottom background pairs. Bold, saturated, deliberately not the cream-and-terracotta look. */
const PAIRS: [string, string][] = [
  ['#ff6b2c', '#0f9d8a'],
  ['#6c3cff', '#ffc21a'],
  ['#e8336d', '#1f6fff'],
  ['#ff4d4d', '#2ec4b6'],
  ['#8338ec', '#3ddc97'],
  ['#ff8fab', '#3a0ca3'],
  ['#fb5607', '#3a86ff'],
  ['#06d6a0', '#ef476f'],
  ['#ffbe0b', '#d00070'],
  ['#118ab2', '#ff9f1c'],
  ['#9b5de5', '#00f5d4'],
];

export const COLOR_PAIRS: [Swatch, Swatch][] = PAIRS.map(([top, bottom]) => [swatch(top), swatch(bottom)]);

/** Random pair index, never the same as the previous one. */
export function nextPairIndex(prev: number | null, rng: Rng): number {
  if (prev === null) return Math.floor(rng() * COLOR_PAIRS.length);
  const n = Math.floor(rng() * (COLOR_PAIRS.length - 1));
  return n >= prev ? n + 1 : n;
}
