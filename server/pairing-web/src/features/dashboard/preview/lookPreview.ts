import {cardLookColors, normalizeLook, surfaceColors} from '../../../../../functions/src/utils/look';
import {normalizeReading, readingColors} from '../../../../../functions/src/utils/reading';
import {PALETTE_COLORS} from '../appearanceModel';
import type {Appearance} from '../appearanceModel';

export function previewAccent(appearance: Appearance): string {
  return readingColors(normalizeReading(appearance.reading))?.accent ||
    (appearance.palette === 'custom' ? appearance.customAccent : PALETTE_COLORS[appearance.palette].accent);
}

function customSurface(appearance: Appearance) {
  const {surface} = normalizeLook(appearance.look);
  return appearance.palette === 'custom' && surface ? surfaceColors(surface, appearance.backgroundColor) : null;
}

/** The background color or blend. The built-in photo is not bundled with this site, so its theme color stands in. */
export function previewBackground(appearance: Appearance): string {
  const scheme = readingColors(normalizeReading(appearance.reading));
  if (scheme) return scheme.background;
  if (appearance.background !== 'solid') return customSurface(appearance) ? appearance.backgroundColor : PALETTE_COLORS[appearance.palette].background;
  const {blend} = normalizeLook(appearance.look);
  return blend ? `linear-gradient(135deg, ${appearance.backgroundColor}, ${blend})` : appearance.backgroundColor;
}

/** Surface for cards that follow the theme, or null when the standard glass preview applies. */
export function previewLook(appearance: Appearance) {
  if (readingColors(normalizeReading(appearance.reading))) return null;
  const custom = customSurface(appearance);
  const colors = cardLookColors(normalizeLook(appearance.look).card, custom?.surface || PALETTE_COLORS[appearance.palette].surface, previewAccent(appearance));
  if (!colors) return custom && {background: custom.glassSurfaceFocused, border: 'rgba(255, 255, 255, .2)'};
  return {
    background: colors.gradient ? `linear-gradient(135deg, ${colors.gradient.join(', ')})` : colors.background,
    border: colors.border,
  };
}
