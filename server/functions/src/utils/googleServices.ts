import type {GoogleTokens} from "../types";
import {ACTIVITY_SCOPES} from "./people";
import {activityEnabled} from "./features";

/** Each part of the dashboard that reads Google asks for its own permission and keeps its own credentials. */
const SERVICES = {
  calendar: {field: "googleCalendar", scopes: ["https://www.googleapis.com/auth/calendar.readonly"]},
  tasks: {field: "googleTasks", scopes: ["https://www.googleapis.com/auth/tasks"]},
  activity: {field: "googleActivity", scopes: ACTIVITY_SCOPES},
} as const;
export type GoogleService = keyof typeof SERVICES;
export const googleServiceField = (service: GoogleService) => SERVICES[service].field;
export const googleServiceScopes = (service: GoogleService): readonly string[] => SERVICES[service].scopes;

/** Google's restricted activity permissions are requested only while Activity is switched on. */
export function availableGoogleServices(): GoogleService[] {
  return activityEnabled() ? ["calendar", "tasks", "activity"] : ["calendar", "tasks"];
}
export const validGoogleService = (value: unknown): value is GoogleService =>
  availableGoogleServices().some((service) => service === value);

export const coversService = (scope: string | null | undefined, service: GoogleService): boolean =>
  googleServiceScopes(service).every((needed) => scope?.split(" ").includes(needed));

type StoredCredentials = GoogleTokens | undefined;
/**
 * A service's stored, still encrypted credentials. Accounts connected before each service had its own
 * permission keep one shared set in `google`, which goes on working for whatever it covered.
 */
export function storedGoogleService(user: Record<string, unknown> | undefined, service: GoogleService): StoredCredentials {
  const own = user?.[googleServiceField(service)] as StoredCredentials;
  if (own?.refreshToken) return own;
  const shared = user?.google as StoredCredentials;
  return shared?.refreshToken && (!shared.scope || coversService(shared.scope, service)) ? shared : undefined;
}
