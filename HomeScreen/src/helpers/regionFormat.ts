import type {Activity, CalendarEvent, Weather} from '../../../shared/src/types';

export type ClockPreference = 'auto' | '12' | '24';
export type UnitPreference = 'auto' | 'us' | 'metric';
export interface RegionPreference {clock: ClockPreference; units: UnitPreference}
export interface RegionFormat {hour12: boolean; celsius: boolean; miles: boolean}

export const DEFAULT_REGION_PREFERENCE: RegionPreference = {clock: 'auto', units: 'auto'};
/** The feed's own units, so an unlocalized screen still shows correct labels. */
export const US_FORMAT: RegionFormat = {hour12: true, celsius: false, miles: true};

const FAHRENHEIT_REGIONS = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'LR']);
const MILES_REGIONS = new Set([...FAHRENHEIT_REGIONS, 'GB']);

/** Read the device's own locale. Saved choices always win over this. */
export function deviceLocale(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch {
    return 'en-US';
  }
}

function localeUsesHour12(locale: string): boolean {
  try {
    const afternoon = new Intl.DateTimeFormat(locale, {hour: 'numeric', timeZone: 'UTC', numberingSystem: 'latn'} as Intl.DateTimeFormatOptions)
      .format(new Date(Date.UTC(2026, 0, 1, 13)));
    return !afternoon.includes('13');
  } catch {
    return true;
  }
}

export function resolveRegionFormat(preference: RegionPreference, locale = deviceLocale()): RegionFormat {
  const region = /[-_]([A-Z]{2})(?:[-_]|$)/.exec(locale)?.[1];
  // A bare language tag has no country: assume the US only for English.
  const us = region ? FAHRENHEIT_REGIONS.has(region) : /^en\b/i.test(locale);
  const miles = region ? MILES_REGIONS.has(region) : us;
  return {
    hour12: preference.clock === 'auto' ? localeUsesHour12(locale) : preference.clock === '12',
    celsius: preference.units === 'auto' ? !us : preference.units === 'metric',
    miles: preference.units === 'auto' ? miles : preference.units === 'us',
  };
}

export function normalizeRegionPreference(value: unknown): RegionPreference {
  const saved = (value && typeof value === 'object' ? value : {}) as Partial<RegionPreference>;
  return {
    clock: saved.clock === '12' || saved.clock === '24' ? saved.clock : 'auto',
    units: saved.units === 'us' || saved.units === 'metric' ? saved.units : 'auto',
  };
}

function clockText(hour: number, minute: number | null, hour12: boolean): string {
  const minutes = minute === null ? '' : `:${String(minute).padStart(2, '0')}`;
  if (!hour12) return `${String(hour).padStart(2, '0')}${minutes || ':00'}`;
  return `${hour % 12 || 12}${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** The TV's local time. */
export function formatClock(date: Date, hour12: boolean): string {
  return clockText(date.getHours(), date.getMinutes(), hour12);
}

/** Feeds send "5:00 PM" or "3 PM". Words such as "All Day" and "Continues" pass through. */
export function localizeTimeText(value: string, hour12: boolean): string {
  const match = /^\s*(\d{1,2})(?::(\d{2}))?\s*([AP])\.?M\.?\s*$/i.exec(value || '');
  if (!match || hour12) return value;
  const hour = (Number(match[1]) % 12) + (match[3].toUpperCase() === 'P' ? 12 : 0);
  return clockText(hour, match[2] === undefined ? null : Number(match[2]), false);
}

const toCelsius = (fahrenheit: number) => Math.round((fahrenheit - 32) * 5 / 9) || 0;

/** The weather feed is always °F and mph. Convert a copy for display; never store the result. */
export function localizeWeather<T extends Weather>(weather: T, format: RegionFormat): T {
  const degrees = <V extends number | undefined>(value: V): V =>
    (format.celsius && typeof value === 'number' && Number.isFinite(value) ? toCelsius(value) : value) as V;
  const shown = parseFloat(weather.temp);
  return {
    ...weather,
    temp: format.celsius && Number.isFinite(shown) ? `${toCelsius(shown)}°` : weather.temp,
    temperature: degrees(weather.temperature),
    feelsLike: degrees(weather.feelsLike),
    high: degrees(weather.high),
    low: degrees(weather.low),
    windSpeed: !format.miles && Number.isFinite(weather.windSpeed) ? Math.round(weather.windSpeed! * 1.609344) : weather.windSpeed,
    windUnit: format.miles ? 'mph' : 'km/h',
    forecast: weather.forecast?.map((day) => ({...day, high: degrees(day.high), low: degrees(day.low)})),
    hourly: weather.hourly?.map((hour) => ({...hour, time: localizeTimeText(hour.time, format.hour12), temp: degrees(hour.temp)})),
  };
}

export function localizeEvents(events: CalendarEvent[], format: RegionFormat): CalendarEvent[] {
  if (format.hour12) return events;
  return events.map((event) => ({...event, time: localizeTimeText(event.time, false), endTime: localizeTimeText(event.endTime, false)}));
}

/** Activity feeds are always kilometers. */
export function localizeActivity(activity: Activity, format: RegionFormat): Activity {
  if (!format.miles) return {...activity, distanceUnit: 'km'};
  const miles = (kilometers: number) => Number((kilometers * 0.621371).toFixed(2));
  return {
    ...activity,
    distance: miles(activity.distance),
    distanceGoal: miles(activity.distanceGoal),
    distanceUnit: 'mi',
    weekly: activity.weekly?.map((day) => ({...day, distance: miles(day.distance)})),
  };
}
