import {contrastRatio} from "./reading";
import type {ReadingPreference} from "./reading";

/**
 * Decorative choices, kept apart from reading preferences. Every field is optional on
 * the wire: older TVs ignore this object, and the backend keeps it when they save.
 */
export interface Look {
  font: LookFont;
  card: CardLook;
  /** Corner radius for cards without their own setting; null keeps the standard shape. */
  radius: number | null;
  /** Card color behind the custom palette; null keeps the standard navy. */
  surface: string | null;
  /** Second color that a solid background fades into; null keeps it plain. */
  blend: string | null;
}
export const LOOK_FONTS = {
  system: {label: "System font", css: "system-ui, sans-serif", native: null},
  nunito: {label: "Nunito", css: "Nunito, sans-serif", native: "Nunito"},
  lora: {label: "Lora", css: "Lora, serif", native: "Lora"},
  grotesk: {label: "Space Grotesk", css: "'Space Grotesk', sans-serif", native: "SpaceGrotesk"},
  fredoka: {label: "Fredoka", css: "Fredoka, sans-serif", native: "Fredoka"},
} as const;
export type LookFont = keyof typeof LOOK_FONTS;
export const CARD_LOOKS = {
  glass: {label: "Glass", description: "Tinted, slightly see-through"},
  solid: {label: "Solid", description: "Plain color, no border"},
  outline: {label: "Outline", description: "Accent-colored edge"},
  gradient: {label: "Gradient", description: "A hint of accent color"},
  none: {label: "No card", description: "Text straight on the background"},
} as const;
export const CARD_CORNERS = {
  standard: {label: "Standard", radius: null},
  square: {label: "Square", radius: 4},
  round: {label: "Extra round", radius: 32},
} as const;
export type CardLook = keyof typeof CARD_LOOKS;
export const DEFAULT_LOOK: Look = {font: "system", card: "glass", radius: null, surface: null, blend: null};

const isFont = (value: unknown): value is LookFont => Object.keys(LOOK_FONTS).includes(value as string);
const isColor = (value: unknown): value is string | null => value === null || (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value));
const FIELDS: {[K in keyof Look]: (value: unknown) => value is Look[K]} = {
  font: isFont,
  card: (value): value is CardLook => Object.keys(CARD_LOOKS).includes(value as string),
  radius: (value): value is number | null => value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 32),
  surface: isColor,
  blend: isColor,
};
const fields = Object.keys(FIELDS) as (keyof Look)[];

export function validLook(value: unknown): value is Partial<Look> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, item]) => fields.includes(key as keyof Look) && FIELDS[key as keyof Look](item));
}

/** Keep each recognized field, so one unknown choice from a newer app does not reset the rest. */
export function normalizeLook(value: unknown): Look {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(fields.map((key) => [key, FIELDS[key](input[key]) ? input[key] : DEFAULT_LOOK[key]])) as unknown as Look;
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}
export function mixColors(from: string, to: string, amount: number): string {
  const end = channels(to);
  return "#" + channels(from).map((channel, i) => Math.round(channel + (end[i] - channel) * amount).toString(16).padStart(2, "0")).join("");
}
export function withAlpha(hex: string, alpha: number): string {
  return `rgba(${channels(hex).join(", ")}, ${alpha})`;
}

/** Surfaces for a chosen card color. The card color is darkened first if light text would be hard to read on it. */
export function surfaceColors(color: string, background: string) {
  let surface = color;
  for (let step = 0; step < 12 && contrastRatio("#CBD5E1", mixColors(surface, "#FFFFFF", .1)) < 4.5; step++) surface = mixColors(surface, "#000000", .15);
  return {
    surface, surfaceFocused: mixColors(surface, "#FFFFFF", .1), surfaceOpacity: withAlpha(surface, .6),
    surfaceFocusedOpacity: withAlpha(mixColors(surface, "#FFFFFF", .1), .6),
    glassSurface: withAlpha(surface, .66), glassSurfaceFocused: withAlpha(mixColors(surface, "#FFFFFF", .1), .86),
    modalSurface: withAlpha(mixColors(surface, background, .35), .94), backgroundOverlay: withAlpha(background, .62),
    textSecondary: mixColors(surface, "#FFFFFF", .8),
  };
}

/** Shell colors for one card look, shared by the TV and its previews. Null keeps the caller's own glass surface. */
export function cardLookColors(card: CardLook, surface: string, accent: string):
  {background: string; border: string; gradient?: [string, string]; flat?: boolean} | null {
  switch (card) {
    case "solid": return {background: surface, border: "transparent"};
    case "outline": return {background: withAlpha(surface, .3), border: withAlpha(accent, .6), flat: true};
    case "gradient": return {background: surface, border: withAlpha(accent, .28), gradient: [mixColors(surface, accent, .2), surface]};
    case "none": return {background: "transparent", border: "transparent", flat: true};
    default: return null;
  }
}

/** OpenDyslexic is an accessibility choice, so it always wins over a decorative font. */
export function displayFont(reading: ReadingPreference, look: Look): {native: string | null; css: string} {
  return reading.font === "opendyslexic" ? {native: "OpenDyslexic", css: "OpenDyslexic, sans-serif"} : LOOK_FONTS[look.font];
}
