import {randomBytes} from "node:crypto";
import {db, decryptCalendarLinks, invalidateDashboardCache, recordUserQuota, runUserTransaction} from "../utils/db";
import {encryptToken} from "../utils/crypto";
import {normalizeFeedUrl} from "../utils/feedConfig";
import {logSafeError} from "../utils/safeLog";
import type {CalendarLink} from "../types";
import {CALENDAR_DOWNLOAD, downloadFeed, plainFeedText} from "./feedService";
import type {CalendarItem} from "./googleCalendar";
import {parseCalendar} from "./icsCalendar";
import type {ParsedCalendar} from "./icsCalendar";

export const MAX_CALENDAR_LINKS = 8;
export const CALENDAR_COLORS = ["#33b679", "#f6bf26", "#8e24aa", "#f4511e", "#039be5", "#e67c73", "#0b8043", "#7986cb"];
const DAY_MS = 86400000;
const FRESH_MS = 30 * 60000;
/** Saved events cover the dashboard's 14 days for this long during an outage. */
const MAX_AGE_MS = 7 * DAY_MS;

/** What the companion site may see. The address is a password for a private calendar, so only its host is shown. */
export interface CalendarLinkSummary {id: string; name: string; color: string; host: string; status: "ok" | "unavailable" | "waiting"}
interface SavedCalendar {events: ParsedCalendar["events"]; zone: string; fetchedAtMs: number; failed: boolean}

export class CalendarLinkError extends Error {}

export function normalizeCalendarUrl(value: unknown): string | null {
  return typeof value === "string" ? normalizeFeedUrl(value.trim().replace(/^webcals?:\/\//i, "https://")) : null;
}
export function calendarName(value: unknown): string {
  return plainFeedText(value, 40);
}
const validColor = (value: unknown): value is string => typeof value === "string" && CALENDAR_COLORS.includes(value);
const userRef = (uid: string) => db.collection("users").doc(uid);
const cacheRef = (uid: string, id: string) => userRef(uid).collection("calendarCache").doc(id);

async function download(url: string, zone: string): Promise<ParsedCalendar> {
  const now = Date.now();
  const {xml} = await downloadFeed(url, 0, now + 10000, CALENDAR_DOWNLOAD);
  // Reach past the dashboard's two weeks, so saved events still help during a week-long outage.
  return parseCalendar(xml, now - 2 * DAY_MS, now + 24 * DAY_MS, zone);
}

/** Save only while the link still exists, so removing a calendar cannot leave its events behind. */
async function save(uid: string, id: string, value: SavedCalendar): Promise<void> {
  await runUserTransaction(uid, async (tx) => {
    const links: CalendarLink[] = (await tx.get(userRef(uid))).data()?.calendarLinks || [];
    if (links.some((link) => link.id === id)) tx.set(cacheRef(uid, id), value);
  });
}

async function readLink(uid: string, link: CalendarLink, zone: string): Promise<SavedCalendar["events"] | null> {
  const now = Date.now();
  const stored = (await cacheRef(uid, link.id).get()).data() as SavedCalendar | undefined;
  const saved = stored && stored.zone === zone && now - stored.fetchedAtMs < MAX_AGE_MS ? stored : undefined;
  if (saved && !saved.failed && now - saved.fetchedAtMs < FRESH_MS) return saved.events;
  try {
    if (!await recordUserQuota(uid, "calendar_downloads", 60, 3600000)) return saved?.events || null;
    const {events} = await download(link.url, zone);
    await save(uid, link.id, {events, zone, fetchedAtMs: now, failed: false});
    return events;
  } catch {
    // Never log the address or the publisher's response; either can expose a private calendar.
    logSafeError("Calendar link could not be read", new Error("unavailable"));
    await save(uid, link.id, saved ? {...saved, failed: true} : {events: [], zone, fetchedAtMs: 0, failed: true}).catch(() => undefined);
    return saved?.events || null;
  }
}

/** Events from every calendar link. One broken link leaves the others in place. */
export async function fetchLinkedCalendars(uid: string, links: CalendarLink[], zone: string): Promise<CalendarItem[]> {
  const results = await Promise.all(links.map((link) => readLink(uid, link, zone).catch(() => null)));
  if (links.length && results.every((events) => events === null)) throw new Error("Calendar links are unavailable.");
  return results.flatMap((events, index) => (events || []).map((event) => ({event,
    calendar: {id: `link-${links[index].id}`, summary: links[index].name, backgroundColor: links[index].color}})));
}

async function storedLinks(uid: string): Promise<CalendarLink[]> {
  return (await userRef(uid).get()).data()?.calendarLinks || [];
}
export async function listCalendarLinks(uid: string): Promise<CalendarLinkSummary[]> {
  const links = decryptCalendarLinks(await storedLinks(uid));
  const caches = await Promise.all(links.map((link) => cacheRef(uid, link.id).get()));
  return links.map(({id, name, color, url}, index) => {
    const saved = caches[index].data() as SavedCalendar | undefined;
    return {id, name, color, host: new URL(url).hostname, status: !saved ? "waiting" : saved.failed ? "unavailable" : "ok"};
  });
}

/** Check the calendar before saving it, so mistakes show up here and not as an empty TV. */
export async function addCalendarLink(uid: string, input: {url?: unknown; name?: unknown; color?: unknown}, zone: string): Promise<number> {
  const url = normalizeCalendarUrl(input.url);
  if (!url) throw new CalendarLinkError("Paste a calendar address that starts with https:// or webcal://.");
  const before = decryptCalendarLinks(await storedLinks(uid));
  if (before.length >= MAX_CALENDAR_LINKS) throw new CalendarLinkError(`Keep up to ${MAX_CALENDAR_LINKS} calendar links. Remove one first.`);
  if (before.some((link) => link.url === url)) throw new CalendarLinkError("That calendar is already on your list.");
  let calendar: ParsedCalendar;
  try {
    calendar = await download(url, zone);
  } catch {
    throw new CalendarLinkError("That address did not return a calendar. Copy the iCal or ICS address, not the page you see in the browser.");
  }
  const name = calendarName(input.name) || calendarName(calendar.name.includes("@") ? "" : calendar.name) || "Calendar";
  const color = validColor(input.color) ? input.color : CALENDAR_COLORS.find((item) => !before.some((link) => link.color === item)) || CALENDAR_COLORS[0];
  const link: CalendarLink = {id: randomBytes(8).toString("hex"), name, color, url: encryptToken(url)};
  await runUserTransaction(uid, async (tx) => {
    const links: CalendarLink[] = (await tx.get(userRef(uid))).data()?.calendarLinks || [];
    if (links.length >= MAX_CALENDAR_LINKS) throw new CalendarLinkError(`Keep up to ${MAX_CALENDAR_LINKS} calendar links. Remove one first.`);
    tx.set(userRef(uid), {calendarLinks: [...links, link]}, {merge: true});
    tx.set(cacheRef(uid, link.id), {events: calendar.events, zone, fetchedAtMs: Date.now(), failed: false} satisfies SavedCalendar);
  });
  await invalidateDashboardCache(uid);
  return calendar.events.length;
}

export async function updateCalendarLink(uid: string, id: unknown, input: {name?: unknown; color?: unknown}): Promise<void> {
  const name = calendarName(input.name);
  if (!name || !validColor(input.color)) throw new CalendarLinkError("Enter a name and choose one of the listed colors.");
  await runUserTransaction(uid, async (tx) => {
    const links: CalendarLink[] = (await tx.get(userRef(uid))).data()?.calendarLinks || [];
    if (!links.some((link) => link.id === id)) throw new CalendarLinkError("That calendar was already removed.");
    tx.set(userRef(uid), {calendarLinks: links.map((link) => link.id === id ? {...link, name, color: input.color} : link)}, {merge: true});
  });
  await invalidateDashboardCache(uid);
}

export async function removeCalendarLink(uid: string, id: unknown): Promise<void> {
  if (typeof id !== "string" || !/^[a-f0-9]{16}$/.test(id)) throw new CalendarLinkError("Choose a calendar to remove.");
  await runUserTransaction(uid, async (tx) => {
    const links: CalendarLink[] = (await tx.get(userRef(uid))).data()?.calendarLinks || [];
    tx.set(userRef(uid), {calendarLinks: links.filter((link) => link.id !== id)}, {merge: true});
    tx.delete(cacheRef(uid, id));
  });
  await invalidateDashboardCache(uid);
}
