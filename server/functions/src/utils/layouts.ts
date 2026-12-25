import type {CardStyles} from "./cardStyle";
import {DASHBOARD_CARD_IDS} from "./dashboardLayout";
import type {DashboardCardId, DashboardGridLayout} from "./dashboardLayout";
import {FEED_CATALOG, FEED_PRESETS} from "./feedConfig";
import {legacyWidgetProjection, validWidgetLayout, widgetsFromLegacy} from "./widgets";
import type {Widget, WidgetGrid, WidgetLayout} from "./widgets";

export interface LayoutCard {id: DashboardCardId; visible: boolean; size: "standard" | "wide"}
export type RowLayoutId = "balanced" | "agenda" | "wellness" | "calm";
/** Shown cards in reading order. A name ending in "+" takes twice the row width. */
const ROWS: Record<RowLayoutId, string[]> = {
  balanced: ["weather", "schedule+", "todo", "media", "meal"],
  agenda: ["schedule+", "todo+", "weather", "meal"],
  calm: ["weather", "schedule+", "meal", "todo+"],
  // Built around Activity, which version 1 leaves out. It stays valid for saved designs
  // and returns to READY_LAYOUTS together with the Activity card.
  wellness: ["activity+", "weather+", "schedule", "todo", "meal"],
};
/** Every card, with the ones a layout leaves out kept as hidden choices. */
export function rowLayoutCards(id: RowLayoutId): LayoutCard[] {
  const shown = ROWS[id].map((entry): LayoutCard => ({id: entry.replace("+", "") as DashboardCardId, visible: true, size: entry.endsWith("+") ? "wide" : "standard"}));
  return [...shown, ...DASHBOARD_CARD_IDS.filter((card) => !shown.some((item) => item.id === card))
    .map((card): LayoutCard => ({id: card, visible: false, size: "standard"}))];
}

/** "poll" and "feed" use one the person already has. */
type Slot = DashboardCardId | "poll" | "feed";
type Placement = [slot: Slot, x: number, y: number, width: number, height: number];
interface ReadyLayout {
  label: string;
  description: string;
  /** Automatic rows, or exact places on the 12 by 6 grid. Uncovered grid space shows the background. */
  rows?: RowLayoutId;
  grid?: readonly Placement[];
}
export const READY_LAYOUTS = {
  balanced: {label: "Balanced", description: "Five cards, with the schedule prominent", rows: "balanced"},
  agenda: {label: "Agenda", description: "Schedule and tasks first", rows: "agenda"},
  calm: {label: "Calm", description: "Four roomy cards with less to scan", rows: "calm"},
  calendar: {label: "Calendar wall", description: "One large schedule, with the rest beside it",
    grid: [["schedule", 0, 0, 8, 6], ["weather", 8, 0, 4, 2], ["todo", 8, 2, 4, 2], ["meal", 8, 4, 4, 2]]},
  photo: {label: "Photo first", description: "Three cards along the bottom of your background",
    grid: [["weather", 0, 4, 4, 2], ["schedule", 4, 4, 4, 2], ["meal", 8, 4, 4, 2]]},
  movie: {label: "Movie night", description: "Continue watching first, with your poll beside it",
    grid: [["media", 0, 0, 8, 4], ["poll", 8, 0, 4, 4], ["meal", 0, 4, 6, 2], ["weather", 6, 4, 6, 2]]},
  kitchen: {label: "Kitchen", description: "Meals and tasks large enough to read while cooking",
    grid: [["meal", 0, 0, 6, 4], ["todo", 6, 0, 6, 4], ["schedule", 0, 4, 8, 2], ["weather", 8, 4, 4, 2]]},
  side: {label: "Side panel", description: "Cards on the right, background on the left",
    grid: [["weather", 8, 0, 4, 2], ["schedule", 8, 2, 4, 2], ["todo", 8, 4, 4, 2]]},
  paper: {label: "Morning paper", description: "Headlines first, with your day around them",
    grid: [["feed", 0, 0, 8, 4], ["weather", 8, 0, 4, 2], ["schedule", 8, 2, 4, 2], ["todo", 0, 4, 6, 2], ["meal", 6, 4, 6, 2]]},
} as const satisfies Record<string, ReadyLayout>;
export type ReadyLayoutId = keyof typeof READY_LAYOUTS;

/** The appearance fields a layout sets. Colors, fonts, card looks and photos are never part of one. */
interface Arranged {
  layout: string;
  cards: LayoutCard[];
  grid: DashboardGridLayout | null;
  cardStyles: CardStyles;
  widgetLayout?: WidgetLayout | null;
}
/** One fixed id, so choosing the layout again reuses the feed card it added before. */
const STARTER_FEED: Widget = {id: `feed_${"0".repeat(31)}1`, kind: "feed", feed: {...FEED_PRESETS[0], itemCount: 5}, visible: true, size: "standard"};
const MAX_WIDGETS = 24;

const widgetsOf = (appearance: Arranged): WidgetLayout =>
  appearance.widgetLayout || widgetsFromLegacy(appearance.cards, appearance.grid, appearance.cardStyles);

function widgetFor(slot: Slot, widgets: Widget[]): Widget {
  if (slot !== "poll" && slot !== "feed") {
    return widgets.find((widget) => widget.id === slot) || {id: slot, kind: slot, visible: true, size: "standard"};
  }
  const own = widgets.filter((widget) => widget.kind === slot);
  const found = own.find((widget) => widget.visible) || own[0];
  if (found) return found;
  // Without a poll the schedule takes its place; without a feed the first listed source is added.
  return slot === "feed" && widgets.length < MAX_WIDGETS ? STARTER_FEED : widgetFor(slot === "poll" ? "schedule" : "media", widgets);
}

/** Rearrange the cards. Cards the layout leaves out are hidden, never removed, and keep their own style. */
export function applyLayout<T extends Arranged>(appearance: T, id: ReadyLayoutId): T {
  return arrange(appearance, READY_LAYOUTS[id], widgetsOf(appearance).widgets);
}
function arrange<T extends Arranged>(appearance: T, ready: Pick<ReadyLayout, "rows" | "grid">, widgets: Widget[]): T {
  let shown: Widget[];
  let grid: WidgetGrid | null = null;
  if (ready.grid) {
    shown = ready.grid.map(([slot]) => widgetFor(slot, widgets));
    grid = {version: 1, columns: 12, rows: 6, items: ready.grid.map(([, x, y, width, height], index) => ({id: shown[index].id, x, y, width, height}))};
  } else {
    shown = rowLayoutCards(ready.rows || "balanced").filter((card) => card.visible).map((card) => ({...widgetFor(card.id, widgets), size: card.size}));
  }
  const widgetLayout: WidgetLayout = {version: 1, grid, widgets: [
    ...shown.map((widget) => ({...widget, visible: true})),
    ...widgets.filter((widget) => !shown.some((item) => item.id === widget.id)).map((widget) => ({...widget, visible: false})),
  ]};
  if (!validWidgetLayout(widgetLayout)) return appearance;
  return {...appearance, layout: ready.rows || "custom", widgetLayout, ...legacyWidgetProjection(widgetLayout)};
}

/** Every card on a TV without an account works at once: no calendar, tasks or meals to connect first. */
const GUEST_GRID: readonly Placement[] = [["feed", 0, 0, 7, 6], ["weather", 7, 0, 5, 3], ["media", 7, 3, 5, 3]];
const GUEST_SOURCE = FEED_CATALOG.find(({title}) => title === "NASA News") || FEED_CATALOG[0];
const GUEST_FEED: Widget = {...STARTER_FEED, feed: {url: GUEST_SOURCE.url, title: GUEST_SOURCE.title, itemCount: 5}};

export function guestLayout<T extends Arranged>(appearance: T): T {
  const {widgets} = widgetsOf(appearance);
  return arrange(appearance, {grid: GUEST_GRID}, widgets.some((widget) => widget.kind === "feed") ? widgets : [...widgets, GUEST_FEED]);
}
export const isGuestLayout = (appearance: Arranged): boolean =>
  arrangement(widgetsOf(appearance)) === arrangement(widgetsOf(guestLayout(appearance)));
/** After connecting, an untouched starting layout keeps its headlines and gains the calendar, tasks and meals. One the person arranged stays theirs. */
export function connectedLayout<T extends Arranged>(appearance: T): T {
  return isGuestLayout(appearance) ? applyLayout(appearance, "paper") : appearance;
}

/** Which cards show and where, ignoring hidden cards and styling. */
function arrangement({widgets, grid}: WidgetLayout): string {
  return grid ? grid.items.map((item) => [item.id, item.x, item.y, item.width, item.height].join()).sort().join("|") :
    widgets.filter((widget) => widget.visible).map((widget) => `${widget.id}:${widget.size}`).join("|");
}
/** The ready-made layout in use, or null for a person's own arrangement. */
export function currentLayout(appearance: Arranged): ReadyLayoutId | null {
  const now = arrangement(widgetsOf(appearance));
  return (Object.keys(READY_LAYOUTS) as ReadyLayoutId[]).find((id) => arrangement(widgetsOf(applyLayout(appearance, id))) === now) || null;
}

/** What to show while Activity is switched off. The saved design keeps its activity cards until the person edits it. */
export function withoutActivity<T extends Arranged>(appearance: T): T {
  const isActivity = (id: string) => id === "activity" || id.startsWith("activity_");
  const {cards, grid, widgetLayout} = appearance;
  if (!cards.some((card) => isActivity(card.id) && card.visible) &&
    !widgetLayout?.widgets.some((widget) => widget.kind === "activity" && widget.visible)) return appearance;
  const hide = <V extends {id: string; visible: boolean}>(items: V[]) => items.map((item) => isActivity(item.id) ? {...item, visible: false} : item);
  const next = {...appearance, cards: hide(cards), grid: grid && {...grid, items: grid.items.filter((item) => !isActivity(item.id))},
    ...(widgetLayout && {widgetLayout: {...widgetLayout, widgets: hide(widgetLayout.widgets),
      grid: widgetLayout.grid && {...widgetLayout.grid, items: widgetLayout.grid.items.filter((item) => !isActivity(item.id))}}})};
  const left = widgetLayout ? hide(widgetLayout.widgets) : hide(cards);
  return left.some((item) => item.visible) ? next : applyLayout(next, "balanced");
}
