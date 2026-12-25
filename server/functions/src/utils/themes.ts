import type {CardStyles} from "./cardStyle";
import type {Look} from "./look";
import {normalizeLook} from "./look";
import {legacyWidgetProjection} from "./widgets";
import type {WidgetLayout} from "./widgets";

/** The appearance fields a theme sets. Layout, reading and ambient choices are never part of a theme. */
interface Themed {
  palette: string;
  customAccent: string;
  background: string;
  backgroundColor: string;
  look?: Look;
}
export interface DashboardTheme {
  label: string;
  description: string;
  accent: string;
  background: "solid" | "photo";
  backgroundColor: string;
  look: Look;
}
export const THEMES = {
  aurora: {label: "Aurora", description: "Cool teal over a deep night blue", accent: "#5EEAD4", background: "solid", backgroundColor: "#0B1230",
    look: {font: "nunito", card: "glass", radius: 24, surface: "#1B2B4B", blend: "#0F3D44"}},
  fireside: {label: "Fireside", description: "Warm amber, like a room lit by a fire", accent: "#FFB86B", background: "solid", backgroundColor: "#1C100C",
    look: {font: "lora", card: "solid", radius: 14, surface: "#3A2419", blend: "#40200F"}},
  garden: {label: "Garden", description: "Soft greens with rounded cards", accent: "#B5E48C", background: "solid", backgroundColor: "#0D1F18",
    look: {font: "nunito", card: "gradient", radius: 28, surface: "#1B3A2D", blend: "#1D3B22"}},
  studio: {label: "Studio", description: "Black, white and thin lines", accent: "#F4F4F5", background: "solid", backgroundColor: "#0A0A0B",
    look: {font: "grotesk", card: "outline", radius: 4, surface: "#1C1C1F", blend: null}},
  playroom: {label: "Playroom", description: "Bright and bouncy for the whole family", accent: "#FFD84D", background: "solid", backgroundColor: "#25104F",
    look: {font: "fredoka", card: "solid", radius: 32, surface: "#45237A", blend: "#5A1A52"}},
  gallery: {label: "Gallery", description: "Your photo first, with no cards in the way", accent: "#F2D6A2", background: "photo", backgroundColor: "#14110E",
    look: {font: "lora", card: "none", radius: null, surface: "#2B2620", blend: null}},
} as const satisfies Record<string, DashboardTheme>;
export type ThemeId = keyof typeof THEMES;

export function applyTheme<T extends Themed>(appearance: T, id: ThemeId): T {
  const theme: DashboardTheme = THEMES[id];
  // A photo theme keeps the person's own photo when they already chose one.
  const background = theme.background === "photo" && appearance.background === "google-photo" ? "google-photo" : theme.background;
  return {...appearance, palette: "custom", customAccent: theme.accent, background, backgroundColor: theme.backgroundColor, look: {...theme.look}};
}

/** The theme in use, or null once any part of it has been changed. */
export function currentTheme(appearance: Themed): ThemeId | null {
  const look = normalizeLook(appearance.look);
  return (Object.keys(THEMES) as ThemeId[]).find((id) => {
    const themed = applyTheme(appearance, id);
    return appearance.palette === "custom" && appearance.background === themed.background &&
      appearance.customAccent.toUpperCase() === themed.customAccent && appearance.backgroundColor.toUpperCase() === themed.backgroundColor &&
      (Object.keys(look) as (keyof Look)[]).every((key) => look[key] === themed.look?.[key]);
  }) || null;
}

interface Styled {cardStyles: CardStyles; widgetLayout?: WidgetLayout | null}
/** Cards with their own style do not follow the theme until it is cleared. */
export function styledCardCount(appearance: Styled): number {
  return appearance.widgetLayout ? appearance.widgetLayout.widgets.filter((widget) => widget.visible && widget.style).length : Object.keys(appearance.cardStyles).length;
}
export function clearCardStyles<T extends Styled>(appearance: T): T {
  if (!appearance.widgetLayout) return {...appearance, cardStyles: {}};
  const widgetLayout = {...appearance.widgetLayout, widgets: appearance.widgetLayout.widgets.map((widget) => {
    const plain = {...widget};
    delete plain.style;
    return plain;
  })};
  return {...appearance, widgetLayout, cardStyles: legacyWidgetProjection(widgetLayout).cardStyles};
}
