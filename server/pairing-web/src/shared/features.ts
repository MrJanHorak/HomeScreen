/**
 * Activity is left out of version 1 because Google treats its permissions as restricted.
 * Build with VITE_ACTIVITY_ENABLED=true, and set ACTIVITY_ENABLED=true on the backend, to use it.
 */
export const ACTIVITY_ENABLED = import.meta.env.VITE_ACTIVITY_ENABLED === 'true';
