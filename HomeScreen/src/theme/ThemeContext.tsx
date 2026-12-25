import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import useReadingFonts from './useReadingFonts';
import {normalizeReading} from '../../../server/functions/src/utils/reading';
import type {ReadingPreference} from '../../../server/functions/src/utils/reading';
import {displayFont, normalizeLook} from '../../../server/functions/src/utils/look';
import type {Look} from '../../../server/functions/src/utils/look';
import {applyLayout, currentLayout, withoutActivity} from '../../../server/functions/src/utils/layouts';
import type {ReadyLayoutId} from '../../../server/functions/src/utils/layouts';
import {applyTheme, clearCardStyles} from '../../../server/functions/src/utils/themes';
import type {ThemeId} from '../../../server/functions/src/utils/themes';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {markStartup} from '../services/startupTiming';
import { AppState, Platform } from 'react-native';
import {validWidgetLayout, legacyWidgetProjection} from '../../../server/functions/src/utils/widgets';
import type {WidgetLayout} from '../../../server/functions/src/utils/widgets';
import {
  getSavedGooglePhoto,
  getSavedGooglePhotos,
  getUserAppearance,
  saveUserAppearance,
} from '../services/api';
import type { SelectedPhoto } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { adoptedGuestData } from '../services/guestProfile';
import {ACTIVITY_ENABLED} from '../config/features';
import {
  AmbientPreference,
  CardId,
  DashboardAppearance,
  DEFAULT_APPEARANCE,
  GUEST_APPEARANCE,
  normalizeAppearance,
} from './appearance';
import {
  PaletteChoice,
  themeForPalette,
  TVTheme,
  TVThemeType,
} from './tvTheme';

const ThemeContext = createContext<TVThemeType>(TVTheme);

interface AppearanceContextValue {
  appearance: DashboardAppearance;
  ready: boolean;
  selectLayout: (id: ReadyLayoutId) => void;
  /** The person's own arrangement, kept until the app restarts so ready-made layouts are safe to try. */
  ownLayout: OwnLayout | null;
  restoreOwnLayout: () => void;
  selectPalette: (palette: PaletteChoice) => void;
  setReadingPreference: (reading: ReadingPreference) => void;
  setLook: (changes: Partial<Look>) => void;
  selectTheme: (theme: ThemeId) => void;
  followThemeOnAllCards: () => void;
  setCustomAccent: (accent: string) => void;
  setBackground: (background: DashboardAppearance['background']) => void;
  setBackgroundColor: (color: string) => void;
  photoDataUrl: string | null;
  ambientPhotos: SelectedPhoto[];
  setGooglePhotos: (photos: SelectedPhoto[], useAsBackground: boolean) => void;
  setAmbientPreference: (changes: Partial<AmbientPreference>) => void;
  moveCard: (id: CardId, direction: -1 | 1) => void;
  toggleCard: (id: CardId) => void;
  toggleCardSize: (id: CardId) => void;
  resetAppearance: () => void;
  setWidgetLayout: (layout: WidgetLayout) => void;
  applySavedLayout: (appearance: unknown) => void;
}

type OwnLayout = Pick<DashboardAppearance, 'layout' | 'cards' | 'grid' | 'cardStyles' | 'widgetLayout'>;
const arrangementOf = ({layout, cards, grid, cardStyles, widgetLayout = null}: DashboardAppearance): OwnLayout =>
  ({layout, cards, grid, cardStyles, widgetLayout});

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { guest, profileId: uid } = useAuth();
  const initialAppearance = guest ? GUEST_APPEARANCE : DEFAULT_APPEARANCE;
  const [appearance, setAppearance] =
    useState<DashboardAppearance>(DEFAULT_APPEARANCE);
  const [fontsReady, fontError] = useReadingFonts(
    displayFont(normalizeReading(appearance.reading), normalizeLook(appearance.look)).native,
  );
  const [ownLayout, setOwnLayout] = useState<OwnLayout | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [ambientPhotos, setAmbientPhotos] = useState<SelectedPhoto[]>([]);
  const photoRevision = useRef(-1);
  const photoSelectionVersion = useRef(0);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);
  const syncedJson = useRef<string | null>(null);
  const pendingWrites = useRef(0);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const ready = uid !== null && hydratedFor === uid;

  useEffect(() => {
    let cancelled = false;
    const currentGeneration = ++generation.current;
    setHydratedFor(null);
    setOwnLayout(null);
    setAppearance(initialAppearance);
    setPhotoDataUrl(null);
    setAmbientPhotos([]);
    photoRevision.current = -1;
    syncedJson.current = null;
    if (!uid)
      return () => {
        cancelled = true;
      };
    void (async () => {
      let local = initialAppearance;
      markStartup('appearance-read');
      try {
        const stored = await AsyncStorage.getItem(`@tv_appearance_v1:${uid}`);
        if (stored) local = normalizeAppearance(JSON.parse(stored));
      } catch (error) {
        console.warn('Could not load local appearance settings:', error);
      }
      if (cancelled) return;
      markStartup('appearance-ready');
      // Root can mount the cached dashboard as soon as local settings are ready.
      // Remote appearance and photos must not hold startup behind the network.
      const localJson = JSON.stringify(local);
      syncedJson.current = localJson;
      setAppearance(local);
      setHydratedFor(uid);
      // Without an account there is nothing to sync; the TV's own copy is the design.
      if (guest) return;
      const adopted = adoptedGuestData(uid);
      try {
        const remote = await getUserAppearance();
        // A user may have edited settings while this startup request was pending.
        if (cancelled || pendingWrites.current || syncedJson.current !== localJson) return;
        if (remote.appearance) {
          if (
            Platform.OS === 'web' && !adopted &&
            !remote.seededFromWeb &&
            JSON.stringify(local) !== JSON.stringify(DEFAULT_APPEARANCE)
          ) {
            setAppearance(local);
            pendingWrites.current += 1;
            try {
              await saveUserAppearance(local);
              if (!cancelled && generation.current === currentGeneration)
                syncedJson.current = JSON.stringify(local);
            } finally {
              pendingWrites.current -= 1;
            }
          } else {
            const normalized = normalizeAppearance(remote.appearance);
            syncedJson.current = JSON.stringify(normalized);
            setAppearance(normalized);
          }
        } else {
          setAppearance(local);
          if (
            (Platform.OS === 'web' || adopted) &&
            JSON.stringify(local) !== JSON.stringify(DEFAULT_APPEARANCE)
          ) {
            pendingWrites.current += 1;
            try {
              await saveUserAppearance(local);
              if (!cancelled && generation.current === currentGeneration)
                syncedJson.current = JSON.stringify(local);
            } finally {
              pendingWrites.current -= 1;
            }
          } else {
            syncedJson.current = JSON.stringify(local);
          }
        }
      } catch (error) {
        console.warn('Could not sync appearance settings:', error);
      }
    })();
    if (!guest) void getSavedGooglePhoto()
      .then((dataUrl) => {
        if (!cancelled) setPhotoDataUrl(dataUrl);
      })
      .catch((error) =>
        console.warn('Could not load Google Photos background:', error),
      );
    if (!guest) void getSavedGooglePhotos()
      .then((photos) => {
        if (!cancelled) setAmbientPhotos(photos);
      })
      .catch((error) =>
        console.warn('Could not load Google Photos gallery:', error),
      );
    return () => {
      cancelled = true;
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !ready) return;
    const serialized = JSON.stringify(appearance);
    void AsyncStorage.setItem(`@tv_appearance_v1:${uid}`, serialized).catch(
      (error) => console.warn('Could not save appearance settings:', error),
    );
    if (
      guest || serialized === syncedJson.current ||
      (syncedJson.current === null &&
        serialized === JSON.stringify(DEFAULT_APPEARANCE))
    )
      return;
    const currentGeneration = generation.current;
    pendingWrites.current += 1;
    writeQueue.current = writeQueue.current
      .catch(() => undefined)
      .then(async () => {
        if (generation.current !== currentGeneration) return;
        await saveUserAppearance(appearance);
        if (generation.current === currentGeneration)
          syncedJson.current = serialized;
      })
      .catch((error) =>
        console.warn('Could not save shared appearance settings:', error),
      )
      .finally(() => {
        pendingWrites.current -= 1;
      });
  }, [appearance, ready, uid]);

  useEffect(() => {
    if (!uid || !ready || guest) return;
    const currentGeneration = generation.current;
    const timer = setInterval(() => {
      if (AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      if (pendingWrites.current) return;
      void getUserAppearance()
        .then((remote) => {
          if (generation.current !== currentGeneration || pendingWrites.current)
            return;
          if ((remote.photoUpdatedAtMs || 0) !== photoRevision.current) {
            const selectionVersion = photoSelectionVersion.current;
            void Promise.all([getSavedGooglePhoto(), getSavedGooglePhotos()])
              .then(([photo, photos]) => {
                if (
                  generation.current !== currentGeneration ||
                  photoSelectionVersion.current !== selectionVersion
                )
                  return;
                photoRevision.current = remote.photoUpdatedAtMs || 0;
                setPhotoDataUrl(photo);
                setAmbientPhotos(photos);
              })
              .catch((error) =>
                console.warn('Could not refresh shared photos:', error),
              );
          }
          if (!remote.appearance) return;
          const normalized = normalizeAppearance(remote.appearance);
          const serialized = JSON.stringify(normalized);
          if (serialized !== syncedJson.current) {
            syncedJson.current = serialized;
            setAppearance(normalized);
          }
        })
        .catch((error) =>
          console.warn('Could not refresh shared appearance settings:', error),
        );
    }, 45_000);
    return () => clearInterval(timer);
  }, [ready, uid]);

  // The dashboard, previews and editors all work from what is shown; saving a color keeps the stored cards.
  const shown = useMemo(() => ACTIVITY_ENABLED ? appearance : withoutActivity(appearance), [appearance]);
  const value = useMemo<AppearanceContextValue>(
    () => ({
      appearance: shown,
      ready,
      photoDataUrl,
      ambientPhotos,
      selectLayout: (id) => {
        if (!currentLayout(shown)) setOwnLayout(arrangementOf(shown));
        setAppearance(applyLayout(shown, id));
      },
      ownLayout: currentLayout(shown) ? ownLayout : arrangementOf(shown),
      restoreOwnLayout: () => {if (ownLayout && currentLayout(shown)) setAppearance({...shown, ...ownLayout});},
      setReadingPreference: (reading) => setAppearance((current) => ({...current, reading: normalizeReading(reading)})),
      setLook: (changes) => setAppearance((current) => ({...current, look: normalizeLook({...current.look, ...changes})})),
      selectTheme: (id) => setAppearance((current) => applyTheme(current, id)),
      followThemeOnAllCards: () => setAppearance(clearCardStyles),
      selectPalette: (palette) =>
        // A theme's card color belongs to that theme, not to the next palette.
        setAppearance((current) => ({ ...current, palette, look: normalizeLook({...current.look, surface: palette === 'custom' ? current.look?.surface : null}) })),
      setCustomAccent: (customAccent) =>
        setAppearance((current) => ({
          ...current,
          customAccent,
          palette: 'custom',
        })),
      setBackground: (background) =>
        setAppearance((current) => ({ ...current, background })),
      setBackgroundColor: (backgroundColor) =>
        setAppearance((current) => ({
          ...current,
          backgroundColor,
          background: 'solid',
          look: normalizeLook({...current.look, blend: null}),
        })),
      setGooglePhotos: (photos, useAsBackground) => {
        photoSelectionVersion.current++;
        if (!photos.length) return;
        setAmbientPhotos(photos);
        if (useAsBackground) setPhotoDataUrl(photos[0].dataUrl);
        setAppearance((current) => ({
          ...current,
          background: useAsBackground ? 'google-photo' : current.background,
          ambient: { ...current.ambient, photoSource: 'selected' },
        }));
      },
      setAmbientPreference: (changes) =>
        setAppearance((current) => ({
          ...current,
          ambient: { ...current.ambient, ...changes },
        })),
      moveCard: (id, direction) =>
        setAppearance((current) => {
          const cards = [...current.cards];
          const index = cards.findIndex((card) => card.id === id);
          const next = index + direction;
          if (index < 0 || next < 0 || next >= cards.length) return current;
          [cards[index], cards[next]] = [cards[next], cards[index]];
          return { ...current, layout: 'custom', grid: null, cards };
        }),
      toggleCard: (id) =>
        setAppearance((current) => {
          const card = current.cards.find((item) => item.id === id);
          if (
            !card ||
            (card.visible &&
              current.cards.filter((item) => item.visible).length === 1)
          )
            return current;
          return {
            ...current,
            layout: 'custom',
            grid: null,
            cards: current.cards.map((item) =>
              item.id === id ? { ...item, visible: !item.visible } : item,
            ),
          };
        }),
      toggleCardSize: (id) =>
        setAppearance((current) => ({
          ...current,
          layout: 'custom',
          grid: null,
          cards: current.cards.map((item) =>
            item.id === id
              ? { ...item, size: item.size === 'wide' ? 'standard' : 'wide' }
              : item,
          ),
        })),
      setWidgetLayout: (widgetLayout) => {
        if (validWidgetLayout(widgetLayout)) setAppearance((current) => ({...current, widgetLayout,
          ...legacyWidgetProjection(widgetLayout), layout: 'custom'}));
      },
      applySavedLayout: (saved) => {
        const normalized = normalizeAppearance(saved);
        setAppearance({...normalized, widgetLayout: normalized.widgetLayout || null});
      },
      resetAppearance: () => setAppearance((current) => ({...DEFAULT_APPEARANCE, ...(current.widgetLayout
        ? {widgetLayout: current.widgetLayout, ...legacyWidgetProjection(current.widgetLayout), layout: 'custom' as const} : {})})),
    }),
    [ambientPhotos, shown, ownLayout, photoDataUrl, ready],
  );

  const theme = useMemo(
    () => ({...themeForPalette(
        appearance.palette,
        appearance.customAccent,
        appearance.backgroundColor,
        appearance.background,
        normalizeReading(appearance.reading),
        normalizeLook(appearance.look),
      ), fontsReady, fontError: Boolean(fontError)}),
    [
      fontsReady, fontError, appearance.reading, appearance.look,
      appearance.palette,
      appearance.customAccent,
      appearance.backgroundColor,
      appearance.background,
    ],
  );
  return (
    <AppearanceContext.Provider value={value}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </AppearanceContext.Provider>
  );
}

export function useTheme(): TVThemeType {
  return useContext(ThemeContext);
}

/** Scope custom card colors to that card's content, leaving the page theme intact. */
export function CardThemeProvider({
  theme,
  children,
}: {
  theme: TVThemeType;
  children: React.ReactNode;
}) {
  return (
    <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const context = useContext(AppearanceContext);
  if (!context)
    throw new Error('useAppearance must be used within ThemeProvider');
  return context;
}
