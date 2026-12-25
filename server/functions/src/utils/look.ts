import type {ReadingPreference} from "./reading";

/**
 * Decorative choices, kept apart from reading preferences. Every field is optional on
 * the wire: older TVs ignore this object, and the backend keeps it when they save.
 */
export interface Look {
  font: LookFont;
}
export const LOOK_FONTS = {
  system: {label: "System font", css: "system-ui, sans-serif", native: null},
  nunito: {label: "Nunito", css: "Nunito, sans-serif", native: "Nunito"},
  lora: {label: "Lora", css: "Lora, serif", native: "Lora"},
  grotesk: {label: "Space Grotesk", css: "'Space Grotesk', sans-serif", native: "SpaceGrotesk"},
  fredoka: {label: "Fredoka", css: "Fredoka, sans-serif", native: "Fredoka"},
} as const;
export type LookFont = keyof typeof LOOK_FONTS;
export const DEFAULT_LOOK: Look = {font: "system"};

const isFont = (value: unknown): value is LookFont => Object.keys(LOOK_FONTS).includes(value as string);
const FIELDS: {[K in keyof Look]: (value: unknown) => value is Look[K]} = {font: isFont};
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

/** OpenDyslexic is an accessibility choice, so it always wins over a decorative font. */
export function displayFont(reading: ReadingPreference, look: Look): {native: string | null; css: string} {
  return reading.font === "opendyslexic" ? {native: "OpenDyslexic", css: "OpenDyslexic, sans-serif"} : LOOK_FONTS[look.font];
}
