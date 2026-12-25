/** Browser fixtures cover Activity unless the page asks for the version 1 setup with ?noActivity. */
export const ACTIVITY_ENABLED = !new URLSearchParams(location.search).has('noActivity');
