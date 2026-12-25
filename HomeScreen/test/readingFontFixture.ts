import {useEffect, useState} from 'react';
import {readingFonts} from '../src/theme/readingFonts.web';

const loading: Record<string, Promise<void>> = {};
/** Vite fixture loader. The Expo app uses expo-font on every platform. */
export default function useReadingFonts(family: string | null): [boolean, Error | null] {
  const [loaded, setLoaded] = useState<string | null>(null), [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    if (!family) return;
    let active = true;
    loading[family] ??= Promise.all(Object.entries(readingFonts[family]).map(async ([name, source]) => {
      const face = await new FontFace(name, `url("${source}")`).load();
      document.fonts.add(face);
    })).then(() => undefined);
    void loading[family].then(() => {if (active) setLoaded(family);}).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason : new Error('Font could not load'));
    });
    return () => {active = false;};
  }, [family]);
  return [!family || loaded === family, error];
}
