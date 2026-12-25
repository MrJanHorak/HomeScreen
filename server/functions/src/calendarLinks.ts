import {onRequest, Request} from "firebase-functions/v2/https";
import type {Response} from "express";
import {recordUserQuota} from "./utils/db";
import {authenticatedIdentity} from "./utils/requestAuth";
import {logSafeError} from "./utils/safeLog";
import {validTimeZone} from "./utils/zonedTime";
import {addCalendarLink, CALENDAR_COLORS, CalendarLinkError, listCalendarLinks, removeCalendarLink, updateCalendarLink} from "./services/calendarLinks";

/** Calendars published by link, managed only by the signed-in owner on the companion site. */
export async function handleCalendarLinks(req: Request, res: Response): Promise<void> {
  res.set("Cache-Control", "private, no-store");
  if (req.method === "OPTIONS") {
    res.status(204).send(""); return;
  }
  if (!["GET", "POST"].includes(req.method)) {
    res.status(405).json({error: "Method not allowed"}); return;
  }
  const identity = await authenticatedIdentity(req);
  if (!identity) {
    res.status(401).json({error: "Valid Firebase ID token required"}); return;
  }
  if (!identity.owner) {
    res.status(403).json({error: "Sign in with Google on the companion site to manage calendars."}); return;
  }
  const uid = identity.userId;
  try {
    let eventCount: number | undefined;
    if (req.method === "POST") {
      const {action, id, ...input} = req.body || {};
      if (!["add", "update", "remove"].includes(action)) {
        res.status(400).json({error: "Unsupported calendar action."}); return;
      }
      if (!await recordUserQuota(uid, "calendar_link_changes", 20, 10 * 60000)) {
        res.status(429).json({error: "Please wait a few minutes before changing calendars again."}); return;
      }
      if (action === "add") eventCount = await addCalendarLink(uid, input, validTimeZone(input.timeZone) ? input.timeZone : "UTC");
      else if (action === "update") await updateCalendarLink(uid, id, input);
      else await removeCalendarLink(uid, id);
    }
    res.status(200).json({calendars: await listCalendarLinks(uid), colors: CALENDAR_COLORS, ...(eventCount === undefined ? {} : {eventCount})});
  } catch (error) {
    if (error instanceof CalendarLinkError) {
      res.status(400).json({error: error.message}); return;
    }
    logSafeError("Calendar link request failed", error);
    res.status(500).json({error: "Could not update your calendars. Try again later."});
  }
}
export const calendarLinksHandler = onRequest({cors: true, maxInstances: 5, timeoutSeconds: 30, secrets: ["TOKEN_ENCRYPTION_KEY"]}, handleCalendarLinks);
