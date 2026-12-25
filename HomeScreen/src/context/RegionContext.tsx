import React, {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {AppState} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {DEFAULT_REGION_PREFERENCE, US_FORMAT, deviceLocale, normalizeRegionPreference, resolveRegionFormat} from '../helpers/regionFormat';
import type {RegionPreference} from '../helpers/regionFormat';

const STORAGE_KEY = '@tv_region_v1';
const RegionContext = createContext({preference: DEFAULT_REGION_PREFERENCE, format: US_FORMAT, ready: true,
  error: null as string | null, setPreference: (_changes: Partial<RegionPreference>) => {}});

/** Clock and unit choices belong to this TV. Automatic follows the device's own region. */
export function RegionProvider({children}: {children: React.ReactNode}) {
  const [preference, setSaved] = useState(DEFAULT_REGION_PREFERENCE);
  const [locale, setLocale] = useState(deviceLocale);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (live && stored) setSaved(normalizeRegionPreference(JSON.parse(stored)));
    }).catch(() => {if (live) setError('Time and unit choices could not be loaded.');})
      .finally(() => {if (live) setReady(true);});
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') setLocale(deviceLocale());
    });
    return () => {live = false; app.remove();};
  }, []);
  const setPreference = useCallback((changes: Partial<RegionPreference>) => {
    if (!ready) return;
    const next = normalizeRegionPreference({...preference, ...changes});
    setSaved(next);
    setError(null);
    writes.current = writes.current.then(() => AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)))
      .catch(() => setError('Changed for now, but could not be saved for next time.'));
  }, [preference, ready]);
  const format = useMemo(() => resolveRegionFormat(preference, locale), [preference, locale]);
  const value = useMemo(() => ({preference, format, ready, error, setPreference}), [preference, format, ready, error, setPreference]);
  return <RegionContext.Provider value={value}>{children}</RegionContext.Provider>;
}

export const useRegion = () => useContext(RegionContext);
