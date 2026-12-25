import React, {createContext, useContext} from 'react';
import {TVTheme, themeForPalette} from '../src/theme/tvTheme';
import type {TVThemeType} from '../src/theme/tvTheme';
import './readingFixture.css';
import {DEFAULT_APPEARANCE} from '../src/theme/appearance';
import type {ReactNode} from 'react';
import type {useDashboard as useDashboardContract} from '../src/context/DashboardContext';
import type {useWatchNext as useWatchNextContract} from '../src/hooks/useWatchNext';
import type {PollView} from '../../server/functions/src/utils/polls';
import type {DashboardAppearance} from '../src/theme/appearance';
import type {PeopleActivityFeed} from '../../shared/src/people';
import type {FeedResult} from '../../server/functions/src/utils/feedConfig';
import type {WidgetLayout} from '../../server/functions/src/utils/widgets';

export type FixtureDashboard = Pick<ReturnType<typeof useDashboardContract>,
  'isLoading' | 'activeLocation' | 'savedLocations' | 'getWeatherForLoc' | 'setActiveLocation' |
  'meals' | 'schedule' | 'upcomingEvents' | 'tasks' | 'weather' | 'health'> &
  Partial<Pick<ReturnType<typeof useDashboardContract>, 'sources' | 'isCached'>>;
export type FixtureWatch = Pick<ReturnType<typeof useWatchNextContract>, 'status' | 'items'>;

interface FixtureState {
  data: FixtureDashboard;
  watch: FixtureWatch;
  compact: boolean;
  polls?: Record<string, PollView>;
  appearance?: DashboardAppearance;
  people?: PeopleActivityFeed['people'];
  feeds?: Record<string, FeedResult>;
  setWidgetLayout?: (layout: WidgetLayout) => void;
}

const Fixture = createContext<FixtureState | null>(null);
export const FixtureProvider = Fixture.Provider;

function useFixture(): FixtureState {
  const value = useContext(Fixture);
  if (!value) throw new Error('Card tests need a FixtureProvider.');
  return value;
}

export function useDashboard() {return useFixture().data;}
export function usePeople() {return {people: useFixture().people || [], error: null};}
export function useWatchNext() {return useFixture().watch;}
const ScopedTheme = createContext<TVThemeType | null>(null);
export function useTheme() {
  const scoped = useContext(ScopedTheme);
  const appearance = useFixture().appearance || DEFAULT_APPEARANCE;
  return scoped || {...themeForPalette(appearance.palette, appearance.customAccent, appearance.backgroundColor, appearance.background, appearance.reading, appearance.look), fontsReady: true};
}
export function useAppearance() {const fixture = useFixture(); return {appearance: fixture.appearance || DEFAULT_APPEARANCE, ready: true, setWidgetLayout: fixture.setWidgetLayout || (() => undefined)};}
export function useFeeds() {return {feeds: useFixture().feeds || {}, loading: false, offline: false, refresh: () => undefined};}
export function usePolls() {return {rounds: useFixture().polls || {}, loading: false, stale: false, offsetMs: 0, updatedAtMs: Date.now(), setVisible: () => undefined};}
export const usePollVisibility = () => () => undefined;
export function CardThemeProvider({children, theme}: {children: ReactNode; theme: TVThemeType}) {return <ScopedTheme.Provider value={theme}>{children}</ScopedTheme.Provider>;}
export default function useCompactTVLayout() {return useFixture().compact;}
