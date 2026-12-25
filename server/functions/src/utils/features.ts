/**
 * Activity is left out of version 1: Google treats its permissions as restricted, which adds
 * a longer review. The code stays in place; set ACTIVITY_ENABLED=true to use it.
 */
export function activityEnabled(): boolean {
  return process.env.ACTIVITY_ENABLED === "true";
}
/** The separate Google Health test tools belong to Activity and need both settings. */
export function healthTestEnabled(): boolean {
  return activityEnabled() && process.env.GOOGLE_HEALTH_OAUTH_ENABLED === "true";
}
