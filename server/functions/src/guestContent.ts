import {onRequest, Request} from "firebase-functions/v2/https";
import type {Response} from "express";
import {recordCodeRequest} from "./utils/db";
import {FEED_PRESETS} from "./utils/feedConfig";
import {sharedFeed} from "./feeds";
import {fetchLocalWeather} from "./services/weatherService";
import {logSafeError} from "./utils/safeLog";

const HOUR = 60 * 60 * 1000;
const PER_HOME = 240;
const LOOKUPS_PER_DAY = 2000;
const MAX_FEEDS = 12;
const CATALOG = new Set(FEED_PRESETS.map(({url}) => url));

/**
 * Weather and built-in headlines for a TV that has no account. Nothing about the household is stored.
 * Anyone can call this, so it reads only listed feeds and limits both one address and all paid lookups together.
 */
export async function handleGuestContent(req: Request, res: Response): Promise<void> {
  res.set("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.status(204).send(""); return;
  }
  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({error: "Method not allowed"}); return;
  }
  const city = typeof req.query.city === "string" ? req.query.city.trim() : "";
  const urls: unknown = req.body?.urls;
  if (req.method === "GET" && (!city || city.length > 100)) {
    res.status(400).json({error: "A city name is required"}); return;
  }
  if (req.method === "POST" && (!Array.isArray(urls) || !urls.length || urls.length > MAX_FEEDS || !urls.every((url) => CATALOG.has(url)))) {
    res.status(400).json({error: `Choose up to ${MAX_FEEDS} of the built-in news sources.`}); return;
  }
  try {
    if (!await recordCodeRequest(req.ip || "unknown", "guest", PER_HOME, HOUR)) {
      res.status(429).json({error: "Too many requests. Try again later."}); return;
    }
    if (req.method === "GET") {
      res.status(200).json(await fetchLocalWeather(city, () => recordCodeRequest("everyone", "guest-weather", LOOKUPS_PER_DAY, 24 * HOUR)));
    } else {
      res.status(200).json({feeds: await Promise.all([...new Set(urls as string[])].map(sharedFeed))});
    }
  } catch (error) {
    logSafeError("Guest content failed", error);
    res.status(503).json({error: "Could not load this right now. Try again later."});
  }
}
export const guestContentHandler = onRequest({cors: true, maxInstances: 5, timeoutSeconds: 30, secrets: ["OPENWEATHER_API_KEY"]}, handleGuestContent);
