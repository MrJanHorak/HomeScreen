import {cardLookColors, normalizeLook} from '../../../../../functions/src/utils/look';
import {normalizeReading, readingColors} from '../../../../../functions/src/utils/reading';
import {PALETTE_COLORS} from '../appearanceModel';
import type {Appearance} from '../appearanceModel';

export function previewAccent(appearance: Appearance): string {
  return readingColors(normalizeReading(appearance.reading))?.accent ||
    (appearance.palette === 'custom' ? appearance.customAccent : PALETTE_COLORS[appearance.palette].accent);
}

/** Surface for cards that follow the theme, or null when the standard glass preview applies. */
export function previewLook(appearance: Appearance) {
  if (readingColors(normalizeReading(appearance.reading))) return null;
  const colors = cardLookColors(normalizeLook(appearance.look).card, PALETTE_COLORS[appearance.palette].surface, previewAccent(appearance));
  return colors && {
    background: colors.gradient ? `linear-gradient(135deg, ${colors.gradient.join(', ')})` : colors.background,
    border: colors.border,
  };
}
