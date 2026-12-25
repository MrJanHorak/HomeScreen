import AsyncStorage from '@react-native-async-storage/async-storage';
import type {DashboardSummaryResponse, SavedLocation, Weather} from '../../../shared/src/types';
import {connectedLayout} from '../../../server/functions/src/utils/layouts';
import {normalizeAppearance} from '../theme/appearance';
import {appearanceKey, clearLocalUserData, profileKeys} from './localUserData';

/** Storage name for a TV that has no account. Its settings never leave the TV. */
export const GUEST_PROFILE = 'guest';

/** "America/New_York" names a nearby large city, so weather works without asking for a location. */
export function cityFromTimeZone(timeZone: string | undefined): string {
  const [area, ...rest] = (timeZone || '').split('/');
  const city = rest[rest.length - 1]?.replace(/_/g, ' ');
  return city && /^(Africa|America|Asia|Atlantic|Australia|Europe|Indian|Pacific)$/.test(area) ? city : 'New York';
}
export function guestLocations(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): SavedLocation[] {
  const city = cityFromTimeZone(timeZone);
  return [{id: 'loc-nearby', name: city, query: city, isDefault: true}];
}

/** The dashboard's usual shape, with only the parts that need no account filled in. */
export function guestSummary(weather: Weather, savedLocations: SavedLocation[]): DashboardSummaryResponse {
  return {
    schedule: [], upcomingEvents: [], tasks: [], weather, savedLocations,
    meals: {status: 'not_connected', items: []},
    health: {steps: 0, stepGoal: 10000, distance: 0, distanceGoal: 8, calories: 0, activeMinutes: null, progress: 0},
    sources: {calendar: {status: 'not_connected'}, tasks: {status: 'not_connected'}},
    updatedAt: new Date().toISOString(),
  };
}

const adopted = new Set<string>();
/** True when this account just took over the TV's own settings, so they may become its first design. */
export const adoptedGuestData = (uid: string) => adopted.has(uid);

/** Keep what the person set up when they connect. Settings the account already has on this TV win. */
export async function adoptGuestData(uid: string): Promise<void> {
  const from = profileKeys(GUEST_PROFILE);
  const to = profileKeys(uid);
  const saved = new Map(await AsyncStorage.multiGet([...from, ...to]));
  const moves = from.flatMap((key, index): [string, string][] => {
    const value = saved.get(key);
    if (!value || saved.get(to[index])) return [];
    return [[to[index], key === appearanceKey(GUEST_PROFILE)
      ? JSON.stringify(connectedLayout(normalizeAppearance(JSON.parse(value)))) : value]];
  });
  if (moves.length) await AsyncStorage.multiSet(moves);
  if (moves.some(([key]) => key === appearanceKey(uid))) adopted.add(uid);
  await clearLocalUserData(GUEST_PROFILE);
}
