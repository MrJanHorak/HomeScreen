/**
 * Activity is left out of version 1: Google treats its permissions as restricted, which adds
 * a longer review. The code stays in place; set ACTIVITY_ENABLED=true to use it.
 */
export function activityEnabled(): boolean {
  return process.env.ACTIVITY_ENABLED === "true";
}
/**
 * Google Health is where Activity moves when Google Fit ends. Its connection and reader are kept and tested,
 * but not deployed: export them from index.ts when Activity returns. See docs/reviews/activity-migration-2026-10-28.md.
 */
export function googleHealthEnabled(): boolean {
  return activityEnabled() && process.env.GOOGLE_HEALTH_OAUTH_ENABLED === "true";
}
