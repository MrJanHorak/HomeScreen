import ICAL from "ical.js";
import type {calendar_v3 as CalendarV3} from "googleapis";
import {createHash} from "node:crypto";
import {plainFeedText} from "./feedService";
import {validTimeZone, zonedInstant} from "../utils/zonedTime";

type CalendarEvent = CalendarV3.Schema$Event;
const DAY_MS = 86400000;
const MAX_EVENTS = 400;
/** Bounds for one file, so a hostile or broken repeat rule cannot hold the server. */
const MAX_REPEATS = 20000;
const MAX_PARSE_MS = 4000;
/** Reminders such as a school bell have no end time; give them a slot long enough to be shown. */
const DEFAULT_DURATION_MS = 30 * 60000;

/** Accept a zone name directly or behind a vendor prefix, such as "/example.org/Europe/Berlin". */
function namedZone(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const parts = value.replace(/^"|"$/g, "").split("/").filter(Boolean);
  for (let start = 0; start < parts.length; start++) {
    const name = parts.slice(start).join("/");
    if (validTimeZone(name)) return name;
  }
  return null;
}

const dateKey = (time: ICAL.Time) => `${String(time.year).padStart(4, "0")}-${String(time.month).padStart(2, "0")}-${String(time.day).padStart(2, "0")}`;

function instant(time: ICAL.Time, property: ICAL.Property | null, defaultZone: string): number {
  if (time.zone === ICAL.Timezone.utcTimezone) return time.toUnixTime() * 1000;
  const zone = namedZone(property?.getParameter("tzid"));
  // A custom zone described inside the file, such as Outlook's "Eastern Standard Time".
  if (!zone && time.zone && time.zone !== ICAL.Timezone.localTimezone) return time.toUnixTime() * 1000;
  return zonedInstant(Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second), zone || defaultZone);
}

function durationMs(event: ICAL.Event, defaultZone: string): number {
  const start = event.component.getFirstProperty("dtstart"); const end = event.component.getFirstProperty("dtend");
  const from = event.startDate;
  if (end) {
    const to = event.endDate;
    return from.isDate ? Date.parse(dateKey(to)) - Date.parse(dateKey(from)) : instant(to, end, defaultZone) - instant(from, start, defaultZone);
  }
  return event.component.getFirstProperty("duration") ? event.duration.toSeconds() * 1000 : 0;
}

export interface ParsedCalendar {name: string; events: CalendarEvent[]}

/** Read an iCalendar file and return its events between two instants, in the shape Google Calendar uses. */
export function parseCalendar(text: string, from: number, to: number, defaultZone: string): ParsedCalendar {
  const source = text.replace(/^\uFEFF/, "").trimStart();
  if (!/^BEGIN:VCALENDAR/i.test(source)) throw new Error("This link did not return a calendar.");
  const parsed = ICAL.parse(source);
  const roots = (typeof parsed[0] === "string" ? [parsed] : parsed) as unknown[][];
  const deadline = Date.now() + MAX_PARSE_MS;
  const events: CalendarEvent[] = [];
  let name = "";
  for (const root of roots) {
    const calendar = new ICAL.Component(root as never);
    name ||= plainFeedText(calendar.getFirstPropertyValue("x-wr-calname") || calendar.getFirstPropertyValue("name"), 80);
    const zone = namedZone(calendar.getFirstPropertyValue("x-wr-timezone")) || defaultZone;
    const groups = new Map<string, {master?: ICAL.Component; changes: ICAL.Component[]}>();
    calendar.getAllSubcomponents("vevent").forEach((component, index) => {
      const uid = String(component.getFirstPropertyValue("uid") || `event-${index}`);
      const group = groups.get(uid) || {changes: []};
      if (component.hasProperty("recurrence-id")) group.changes.push(component);
      else group.master = component;
      groups.set(uid, group);
    });

    const add = (item: ICAL.Event, start: ICAL.Time, uid: string) => {
      if (String(item.component.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED") return;
      const length = durationMs(item, zone);
      let begin: number; let end: number; let times: Pick<CalendarEvent, "start" | "end">;
      if (start.isDate) {
        // Compare with a day to spare on each side; the dashboard trims to local dates.
        begin = Date.parse(dateKey(start)); end = begin + Math.max(DAY_MS, length);
        times = {start: {date: dateKey(start)}, end: {date: new Date(end).toISOString().slice(0, 10)}};
      } else {
        begin = instant(start, item.component.getFirstProperty("dtstart"), zone); end = begin + (length > 0 ? length : DEFAULT_DURATION_MS);
        if (!Number.isFinite(begin) || !Number.isFinite(end)) return;
        times = {start: {dateTime: new Date(begin).toISOString()}, end: {dateTime: new Date(end).toISOString()}};
      }
      if (end <= from || begin >= to || events.length >= MAX_EVENTS) return;
      events.push({id: createHash("sha256").update(`${uid}|${begin}`).digest("hex").slice(0, 24), iCalUID: uid.slice(0, 255),
        summary: plainFeedText(item.summary, 300) || "Busy", ...times});
    };

    for (const [uid, {master, changes}] of groups) {
      if (Date.now() > deadline || events.length >= MAX_EVENTS) break;
      try {
        if (!master) {
          for (const change of changes) add(new ICAL.Event(change), new ICAL.Event(change).startDate, uid);
          continue;
        }
        const event = new ICAL.Event(master, {exceptions: changes, strictExceptions: true});
        if (!event.isRecurring()) {
          add(event, event.startDate, uid); continue;
        }
        const length = durationMs(event, zone);
        const repeats = event.iterator();
        for (let count = 0, next = repeats.next(); next && count < MAX_REPEATS; count++, next = repeats.next()) {
          // Wall time is within a day of UTC in every zone, which is close enough to know when to stop.
          if (Date.UTC(next.year, next.month - 1, next.day) > to + DAY_MS || (count % 200 === 0 && Date.now() > deadline)) break;
          // Years of past repeats need no further work, unless one of them was moved.
          if (!changes.length && Date.UTC(next.year, next.month - 1, next.day) + length + 2 * DAY_MS < from) continue;
          const occurrence = event.getOccurrenceDetails(next);
          add(occurrence.item, occurrence.startDate, uid);
        }
      } catch {
        // Skip an event with invalid dates or an unsupported rule and keep the rest of the calendar.
      }
    }
  }
  return {name, events};
}
