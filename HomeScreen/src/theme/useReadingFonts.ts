import {useEffect, useState} from 'react';
import {loadAsync} from 'expo-font';
import {readingFonts} from './readingFonts';

/** Load only the font in use. Text keeps the system font until it is ready. */
export default function useReadingFonts(family: string | null): [boolean, Error | null] {
  const [loaded, setLoaded] = useState<string | null>(null);
  const [failed, setFailed] = useState<{family: string; error: Error} | null>(null);
  useEffect(() => {
    if (!family) return;
    let active = true;
    loadAsync(readingFonts[family])
      .then(() => {if (active) {setLoaded(family); setFailed(null);}})
      .catch((reason) => {if (active) setFailed({family, error: reason instanceof Error ? reason : new Error('Font could not load')});});
    return () => {active = false;};
  }, [family]);
  return [!family || loaded === family, failed && failed.family === family ? failed.error : null];
}
