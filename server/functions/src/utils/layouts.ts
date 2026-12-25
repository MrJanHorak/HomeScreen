import {DASHBOARD_CARD_IDS} from "./dashboardLayout";
import type {DashboardCardId} from "./dashboardLayout";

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

export interface ReadyLayout {label: string; description: string; rows: RowLayoutId}
export const READY_LAYOUTS = {
  balanced: {label: "Balanced", description: "Five cards, with the schedule prominent", rows: "balanced"},
  agenda: {label: "Agenda", description: "Schedule and tasks first", rows: "agenda"},
  calm: {label: "Calm", description: "Four roomy cards with less to scan", rows: "calm"},
} as const satisfies Record<string, ReadyLayout>;
export type ReadyLayoutId = keyof typeof READY_LAYOUTS;
