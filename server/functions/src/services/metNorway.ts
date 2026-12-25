import type {OpenWeatherCurrent, OpenWeatherForecast} from "./weatherService";

/**
 * Backup forecast from the Norwegian Meteorological Institute: free worldwide, also for paid apps.
 * Its terms ask for an identifying User-Agent, at most four decimals, and no repeat before Expires.
 * https://docs.api.met.no/doc/TermsOfService
 */
const USER_AGENT = process.env.MET_USER_AGENT || "HomeScreen/1.0 https://github.com/MrJanHorak/HomeScreen";
const MIN_MS = 30 * 60 * 1000;
const MAX_MS = 3 * 60 * 60 * 1000;

export interface Place {
  lat: number;
  lon: number;
  name?: string;
  country?: string;
  /** Seconds from UTC. MET Norway does not supply it. */
  timezone?: number;
}

interface Period {
  summary?: {symbol_code?: string};
  details?: {probability_of_precipitation?: number};
}

export interface MetResponse {
  properties?: {timeseries?: {
    time: string;
    data: {
      instant: {details: {air_temperature?: number; relative_humidity?: number; air_pressure_at_sea_level?: number;
        wind_speed?: number; wind_from_direction?: number}};
      next_1_hours?: Period; next_6_hours?: Period; next_12_hours?: Period;
    };
  }[]};
}

export interface MetWeather {
  current: OpenWeatherCurrent;
  forecast: OpenWeatherForecast;
  untilMs: number;
}

const fahrenheit = (celsius: number): number => celsius * 9 / 5 + 32;

/** Symbols look like "partlycloudy_day", "rainandthunder" or "clearsky_night". */
function condition(symbol: string, seconds: number, timezone: number): {main: string; icon: string} {
  const [code, period] = symbol.split("_");
  const hour = new Date((seconds + timezone) * 1000).getUTCHours();
  const night = period ? period === "night" : hour < 6 || hour >= 20;
  const main = code.includes("thunder") ? "Thunderstorm" : /snow|sleet/.test(code) ? "Snow" :
    code.includes("rain") ? "Rain" : code.includes("fog") ? "Fog" : code.includes("cloud") ? "Clouds" : "Clear";
  return {main, icon: night ? "01n" : "01d"};
}

/** Restate the answer in the shape of the main provider, so one builder makes every summary. */
export function convertMetWeather(data: MetResponse, place: Place, nowMs: number): Omit<MetWeather, "untilMs"> {
  const timezone = place.timezone ?? Math.round(place.lon / 15) * 3600;
  const steps = (data.properties?.timeseries || []).map((step) => ({...step, dt: Date.parse(step.time) / 1000}))
    .filter((step) => Number.isFinite(step.dt) && Number.isFinite(step.data?.instant?.details?.air_temperature));
  const started = steps.filter((step) => step.dt * 1000 <= nowMs);
  const now = started[started.length - 1] || steps[0];
  if (!now || Math.abs(now.dt * 1000 - nowMs) > MAX_MS) throw new Error("MET Norway sent no forecast for this hour");

  const details = now.data.instant.details;
  const symbol = (now.data.next_1_hours || now.data.next_6_hours)?.summary?.symbol_code;
  if (!symbol) throw new Error("MET Norway sent no condition for this hour");
  const list = steps.flatMap((step) => {
    // The main provider reports every three hours; days beyond the short range come every six.
    if (new Date(step.dt * 1000).getUTCHours() % 3) return [];
    const period = step.data.next_6_hours || step.data.next_1_hours || step.data.next_12_hours;
    const code = period?.summary?.symbol_code;
    if (!code) return [];
    const chance = period?.details?.probability_of_precipitation;
    return [{dt: step.dt, main: {temp: fahrenheit(step.data.instant.details.air_temperature!)},
      weather: [condition(code, step.dt, timezone)],
      ...(typeof chance === "number" && {pop: chance / 100})}];
  });
  return {
    current: {
      ...(place.name && {name: place.name}), timezone, coord: {lat: place.lat, lon: place.lon},
      ...(place.country && {sys: {country: place.country}}),
      main: {temp: fahrenheit(details.air_temperature!),
        ...(typeof details.relative_humidity === "number" && {humidity: Math.round(details.relative_humidity)}),
        ...(typeof details.air_pressure_at_sea_level === "number" && {pressure: Math.round(details.air_pressure_at_sea_level)})},
      weather: [condition(symbol, now.dt, timezone)],
      wind: {speed: (details.wind_speed ?? 0) * 2.23694, deg: details.wind_from_direction ?? 0},
    },
    forecast: {list},
  };
}

export async function fetchMetNorway(place: Place, nowMs: number): Promise<MetWeather> {
  const response = await fetch("https://api.met.no/weatherapi/locationforecast/2.0/complete" +
    `?lat=${Number(place.lat.toFixed(4))}&lon=${Number(place.lon.toFixed(4))}`,
  {headers: {"User-Agent": USER_AGENT}, signal: AbortSignal.timeout(10_000)});
  if (!response.ok) throw Object.assign(new Error("MET Norway request failed"), {status: response.status});
  const expires = Date.parse(response.headers.get("expires") || "");
  const wait = Number.isFinite(expires) ? expires - nowMs : MIN_MS;
  return {...convertMetWeather(await response.json() as MetResponse, place, nowMs),
    untilMs: nowMs + Math.min(MAX_MS, Math.max(MIN_MS, wait))};
}
