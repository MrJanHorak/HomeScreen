import { HourlyForecastItem, UserLocation, WeatherForecastItem, WeatherSummary } from "../types";
import * as crypto from "crypto";
import {Timestamp} from "firebase-admin/firestore";
import {db} from "../utils/db";
import {logSafeError} from "../utils/safeLog";
import {fetchMetNorway} from "./metNorway";
import type {Place} from "./metNorway";

function mapWeatherIcon(weatherMain: string, iconCode: string): string {
  const isNight = iconCode.endsWith("n");
  const main = weatherMain.toLowerCase();

  if (main.includes("clear")) {
    return isNight ? "moon" : "sun";
  }
  if (main.includes("cloud")) {
    return isNight ? "cloud-moon" : "cloud-sun";
  }
  if (main.includes("rain") || main.includes("drizzle") || main.includes("thunderstorm")) {
    return "cloud-rain";
  }
  if (main.includes("snow")) {
    return "snowflake";
  }
  if (/fog|mist|haze|smoke/.test(main)) {
    return "fog";
  }
  return isNight ? "moon" : "sun";
}

function getWindDirection(degrees: number): string {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const index = Math.round(degrees / 45) % 8;
  return directions[index] || "N";
}

export interface OpenWeatherCurrent {
  name?: string;
  dt?: number;
  timezone?: number;
  coord?: {lat: number; lon: number};
  sys?: {country?: string};
  main?: {temp?: number; feels_like?: number; humidity?: number; pressure?: number};
  weather?: {main: string; icon: string}[];
  wind?: {speed?: number; deg?: number};
}

export interface OpenWeatherForecast {
  city?: {timezone?: number};
  list?: {dt: number; main?: {temp?: number}; weather?: {main: string; icon: string}[]; pop?: number}[];
}

type Provider = NonNullable<WeatherSummary["provider"]>;

/** Current conditions and the forecast age separately, so a forecast is not paid for every time. */
interface StoredWeather {
  provider: Provider;
  current: OpenWeatherCurrent;
  currentAtMs: number;
  currentUntilMs: number;
  forecast: OpenWeatherForecast | null;
  forecastUntilMs: number;
}

const MINUTE = 60 * 1000;
const CURRENT_MS = 30 * MINUTE;
const FORECAST_MS = 60 * MINUTE;
const FORECAST_RETRY_MS = 10 * MINUTE;
/** When both providers fail, conditions this recent are still worth showing with their time. */
const STALE_MS = 3 * 60 * MINUTE;

function openWeatherQuery(location?: UserLocation | string): string {
  if (typeof location === "string" && location.trim()) return `q=${encodeURIComponent(location.trim())}`;
  if (location && typeof location === "object") {
    if (location.lat !== undefined && location.lon !== undefined) return `lat=${location.lat}&lon=${location.lon}`;
    if (location.city) return `q=${encodeURIComponent(location.city)}`;
  }
  return "q=New+York";
}

/** Each call counts toward the plan, so ask only for the part that has expired. */
async function askOpenWeather<T>(part: "weather" | "forecast", location?: UserLocation | string): Promise<T | null> {
  const apiKey = process.env.OPENWEATHER_API_KEY;
  if (!apiKey) return null;
  try {
    const response = await fetch(`https://api.openweathermap.org/data/2.5/${part}?${openWeatherQuery(location)}&appid=${apiKey}&units=imperial`,
      {signal: AbortSignal.timeout(10_000)});
    if (!response.ok) throw Object.assign(new Error("OpenWeather request failed"), {status: response.status});
    return await response.json() as T;
  } catch (error) {
    logSafeError(`Error fetching OpenWeather ${part}`, error);
    return null;
  }
}

/** Keep only what the summary uses; the full answers are several times larger. */
function trimCurrent(data: OpenWeatherCurrent): OpenWeatherCurrent {
  const {name, dt, timezone, coord, sys, main, weather, wind} = data;
  return JSON.parse(JSON.stringify({name, dt, timezone, coord, sys: sys && {country: sys.country}, main: main &&
    {temp: main.temp, feels_like: main.feels_like, humidity: main.humidity, pressure: main.pressure},
  weather: weather?.slice(0, 1).map(({main, icon}) => ({main, icon})), wind: wind && {speed: wind.speed, deg: wind.deg}}));
}

function trimForecast(data: OpenWeatherForecast): OpenWeatherForecast {
  return JSON.parse(JSON.stringify({city: data.city && {timezone: data.city.timezone},
    list: Array.isArray(data.list) ? data.list.map(({dt, main, weather, pop}) => ({dt, main: {temp: main?.temp},
      weather: weather?.slice(0, 1).map(({main, icon}) => ({main, icon})), pop})) : []}));
}

/** The backup needs coordinates. They are known once the main provider has found the city. */
function knownPlace(saved: StoredWeather | null, location?: UserLocation | string): Place | null {
  if (saved?.current.coord) {
    return {...saved.current.coord, name: saved.current.name, country: saved.current.sys?.country, timezone: saved.current.timezone};
  }
  if (typeof location === "object" && typeof location.lat === "number" && typeof location.lon === "number") {
    return {lat: location.lat, lon: location.lon, name: location.city};
  }
  return null;
}

async function refreshWeather(saved: StoredWeather | null, now: number, location?: UserLocation | string): Promise<StoredWeather | null> {
  const main = saved?.provider === "openweather" ? saved : null;
  const [current, forecast] = await Promise.all([
    main && now < main.currentUntilMs ? undefined : askOpenWeather<OpenWeatherCurrent>("weather", location),
    main && now < main.forecastUntilMs ? undefined : askOpenWeather<OpenWeatherForecast>("forecast", location),
  ]);
  if (current === undefined || Number.isFinite(current?.main?.temp)) {
    return {
      provider: "openweather",
      ...(current ? {current: trimCurrent(current), currentAtMs: now, currentUntilMs: now + CURRENT_MS} :
        {current: main!.current, currentAtMs: main!.currentAtMs, currentUntilMs: main!.currentUntilMs}),
      // A forecast outage must not discard current conditions or a forecast that still reaches ahead.
      ...(forecast ? {forecast: trimForecast(forecast), forecastUntilMs: now + FORECAST_MS} :
        {forecast: main?.forecast || null,
          forecastUntilMs: forecast === undefined ? main!.forecastUntilMs : now + FORECAST_RETRY_MS}),
    };
  }
  const place = knownPlace(saved, location);
  if (!place) return null;
  try {
    const backup = await fetchMetNorway(place, now);
    return {provider: "met", current: backup.current, currentAtMs: now, currentUntilMs: backup.untilMs,
      forecast: backup.forecast, forecastUntilMs: backup.untilMs};
  } catch (error) {
    logSafeError("Error fetching MET Norway weather", error);
    return null;
  }
}

function summarize(saved: StoredWeather, now: number): WeatherSummary {
  return {...buildWeatherSummary(saved.current, saved.forecast, now),
    fetchedAt: new Date(saved.currentAtMs).toISOString(), provider: saved.provider};
}

/** The free forecast contains future three-hour samples, not full-day extrema. */
export function buildWeatherSummary(
  currentData: OpenWeatherCurrent, forecastData: OpenWeatherForecast | null, nowMs = Date.now()
): WeatherSummary {
  if (!Number.isFinite(currentData.main?.temp)) throw new Error("Current weather temperature is missing");
  const weatherMain = currentData.weather?.[0]?.main || "Clear";
  const iconCode = currentData.weather?.[0]?.icon || "01d";
  const temp = Math.round(currentData.main!.temp!);
  const humidity = currentData.main?.humidity ?? 50;
  const windSpeed = Math.round(currentData.wind?.speed ?? 0);
  const windDirection = getWindDirection(currentData.wind?.deg ?? 0);

  // Extract daily forecast (aggregating 3-hour slices)
  const forecast: WeatherForecastItem[] = [];
  const hourly: HourlyForecastItem[] = [];
  let todayRange: {high: number; low: number} | undefined;
  const utcOffsetSeconds = currentData.timezone ?? forecastData?.city?.timezone ?? 0;
  const todayKey = new Date(nowMs + utcOffsetSeconds * 1000).toISOString().slice(0, 10);
  if (forecastData?.list && Array.isArray(forecastData.list)) {
    const dailyMap: Record<string, { day: string; high: number; low: number; conditions: string[]; icons: string[] }> = {};

    for (const item of [...forecastData.list].sort((a, b) => a.dt - b.dt)) {
      // A cached upstream forecast may still include past or malformed samples.
      if (!Number.isFinite(item.dt) || item.dt * 1000 < nowMs ||
        typeof item.main?.temp !== "number" || !Number.isFinite(item.main.temp)) continue;
      const localDate = new Date((item.dt + utcOffsetSeconds) * 1000);
      const dateKey = localDate.toISOString().slice(0, 10);
      const dayStr = localDate.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
      const itemTemp = item.main.temp;
      const itemCondition = item.weather?.[0]?.main || "Clear";
      const itemIcon = item.weather?.[0]?.icon || "01d";

      if (hourly.length < 7) {
        hourly.push({
          time: localDate.toLocaleTimeString("en-US", { hour: "numeric", timeZone: "UTC" }),
          temp: Math.round(itemTemp ?? temp),
          icon: mapWeatherIcon(itemCondition, itemIcon),
          pop: item.pop === undefined ? "" : `${Math.round(item.pop * 100)}%`,
        });
      }

      if (!dailyMap[dateKey]) {
        dailyMap[dateKey] = {
          day: dayStr,
          high: itemTemp,
          low: itemTemp,
          conditions: [itemCondition],
          icons: [itemIcon],
        };
      } else {
        dailyMap[dateKey].high = Math.max(dailyMap[dateKey].high, itemTemp);
        dailyMap[dateKey].low = Math.min(dailyMap[dateKey].low, itemTemp);
        dailyMap[dateKey].conditions.push(itemCondition);
        dailyMap[dateKey].icons.push(itemIcon);
      }
    }

    if (dailyMap[todayKey]) {
      todayRange = {high: Math.round(dailyMap[todayKey].high), low: Math.round(dailyMap[todayKey].low)};
    }
    // Take first 4 days excluding today.
    for (const [dateKey, values] of Object.entries(dailyMap)) {
      if (dateKey === todayKey) continue;
      if (forecast.length >= 4) break;

      const primaryCondition = values.conditions[Math.floor(values.conditions.length / 2)] || "Clear";
      const primaryIcon = values.icons[Math.floor(values.icons.length / 2)] || "01d";

      forecast.push({
        day: values.day,
        condition: primaryCondition,
        icon: mapWeatherIcon(primaryCondition, primaryIcon),
        high: Math.round(values.high),
        low: Math.round(values.low),
      });
    }
  }

  return {
    ...(currentData.name && {location: currentData.name}),
    fetchedAt: new Date(nowMs).toISOString(),
    ...(typeof currentData.dt === "number" && Number.isFinite(currentData.dt) && currentData.dt > 0 &&
      {observedAt: new Date(currentData.dt * 1000).toISOString()}),
    timezoneOffset: utcOffsetSeconds,
    ...(currentData.coord && Number.isFinite(currentData.coord.lat) && Number.isFinite(currentData.coord.lon) &&
      {resolvedLocation: {name: currentData.name || "Weather location", ...currentData.coord,
        ...(currentData.sys?.country && {country: currentData.sys.country})}}),
    temp: `${temp}°`,
    condition: weatherMain,
    temperature: temp,
    ...(typeof currentData.main?.feels_like === "number" && {feelsLike: Math.round(currentData.main.feels_like)}),
    conditionIcon: mapWeatherIcon(weatherMain, iconCode),
    humidity,
    windSpeed,
    windDirection,
    ...(typeof currentData.main?.pressure === "number" && {pressure: currentData.main.pressure}),
    ...(todayRange && {high: todayRange.high, low: todayRange.low, highLowPeriod: "rest_of_day" as const}),
    forecast,
    hourly,
  };
}

/** Match city strings and legacy city objects, ignoring unrelated unit preferences. */
export function weatherCacheKey(location?: UserLocation | string): string {
  const query = typeof location === "object" && location.lat !== undefined && location.lon !== undefined ?
    `coordinates:${location.lat},${location.lon}` :
    (typeof location === "string" ? location : location?.city) || "New York";
  return crypto.createHash("sha256").update(`v3:imperial:${query.trim().toLowerCase().replace(/\s*,\s*/g, ",").replace(/\s+/g, " ")}`).digest("hex");
}

const pending = new Map<string, Promise<WeatherSummary>>();

/**
 * Weather can be shared between users without storing an identifying city in the document ID.
 * mayLookUp is asked only when the shared cache has no fresh answer, just before the paid lookup.
 */
export async function fetchLocalWeather(location?: UserLocation | string, mayLookUp?: () => Promise<boolean>): Promise<WeatherSummary> {
  const key = weatherCacheKey(location);
  // A refused lookup must never become the answer for someone who is allowed one.
  const slot = mayLookUp ? `limited:${key}` : key;
  const existing = pending.get(slot);
  if (existing) return existing;
  const request = fetchCachedWeather(key, location, mayLookUp);
  pending.set(slot, request);
  try {
    return await request;
  } finally {
    pending.delete(slot);
  }
}

async function fetchCachedWeather(key: string, location?: UserLocation | string, mayLookUp?: () => Promise<boolean>): Promise<WeatherSummary> {
  const ref = db.collection("weather_cache").doc(key);
  const now = Date.now();
  let saved: StoredWeather | null = null;
  try {
    const data = (await ref.get()).data() as StoredWeather | undefined;
    if (data?.current && now >= data.currentAtMs) saved = data;
  } catch {
    // Weather still works if the shared cache is unavailable.
  }
  if (saved && now < saved.currentUntilMs && now < saved.forecastUntilMs) return summarize(saved, now);
  const recent = saved && now - saved.currentAtMs < STALE_MS ? saved : null;
  if (mayLookUp && !await mayLookUp()) return recent ? summarize(recent, now) : {temp: "--", condition: "Unavailable"};

  const fresh = await refreshWeather(saved, now, location);
  if (!fresh) {
    // Do not present sample conditions as live weather.
    return recent ? summarize(recent, now) : {temp: "--", condition: process.env.OPENWEATHER_API_KEY ? "Unknown" : "Unavailable"};
  }
  try {
    // Kept for a week so the backup still knows where the city is after a long outage.
    await ref.set({...fresh, deleteAt: Timestamp.fromMillis(now + 7 * 24 * 60 * MINUTE)});
  } catch {
    // A cache failure must not hide a successful weather lookup.
  }
  return summarize(fresh, now);
}
