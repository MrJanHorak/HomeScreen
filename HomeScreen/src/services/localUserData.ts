import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearDashboardCache } from './dashboardCache';
import {clearFeedCache} from './feedCache';
import {
  STORAGE_KEY_ACTIVE_LOC,
  STORAGE_KEY_LOCATIONS,
} from './weatherLocationService';

export const appearanceKey = (uid: string) => `@tv_appearance_v1:${uid}`;
/** Settings kept on this TV for one account, or for the TV itself before it has one. */
export const profileKeys = (uid: string) => [
  appearanceKey(uid),
  `@tv_favorite_apps_v1:${uid}`,
  `tv-watch-next-preferences-v1:${uid}`,
  `${STORAGE_KEY_LOCATIONS}:${uid}`,
  `${STORAGE_KEY_ACTIVE_LOC}:${uid}`,
];

/** Remove TV-local preferences when an account is signed out or revoked. */
export async function clearLocalUserData(uid: string): Promise<void> {
  await clearDashboardCache(uid);
  await clearFeedCache(uid);
  await AsyncStorage.multiRemove([
    ...profileKeys(uid),
    // Old releases used keys shared by every person on the TV.
    STORAGE_KEY_LOCATIONS,
    STORAGE_KEY_ACTIVE_LOC,
    'tv-watch-next-preferences-v1',
  ]);
}
