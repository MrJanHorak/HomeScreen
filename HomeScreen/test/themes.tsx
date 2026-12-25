import {createRoot} from 'react-dom/client';
import {View} from 'react-native';
import DashboardLayout from '../src/components/dashboard/DashboardLayout';
import FavoriteAppsCarousel from '../src/components/dashboard/favorites/FavoriteAppsCarousel';
import HeaderBar from '../src/components/dashboard/header/HeaderBar';
import TVScreenWrapper from '../src/components/layout/TVScreenWrapper';
import {normalizeAppearance} from '../src/theme/appearance';
import {DEFAULT_BACKGROUND as photo} from '../src/theme/builtInPhotos';
import {FEED_PRESETS} from '../../server/functions/src/utils/feedConfig';
import type {FeedResult} from '../../server/functions/src/utils/feedConfig';
import {applyLayout} from '../../server/functions/src/utils/layouts';
import type {ReadyLayoutId} from '../../server/functions/src/utils/layouts';
import type {PollView} from '../../server/functions/src/utils/polls';
import {widgetsFromLegacy} from '../../server/functions/src/utils/widgets';
import {FixtureProvider} from './fixtureHooks';
import type {FixtureDashboard, FixtureWatch} from './fixtureHooks';

/** The whole dashboard in one appearance, optionally in a ready-made layout: ?layout=kitchen&appearance={"palette":"plum","look":{"card":"outline"}} */
const params = new URLSearchParams(location.search);
const poll: PollView = {id: 'a'.repeat(32), revision: 1, question: 'What should we watch Friday?', description: '', answerMode: 'mixed',
  options: [{id:'a',label:'Comedy'},{id:'b',label:'Adventure'},{id:'c',label:'Mystery'}], resultsVisibility:'live',protection:'browser',moderate:true,defaultDurationMinutes:60,
  total:12,pendingCount:1,writtenCount:1,results:[{id:'a',label:'Comedy',count:6},{id:'b',label:'Adventure',count:3},{id:'c',label:'Mystery',count:2}],
  state:'open',endsAtMs:Date.now()+3600000,timeZone:'America/New_York',joinUrl:'https://demo-polls.firebaseapp.com/vote/'+ 'a'.repeat(48)};
const pollWidget = {id: `poll_${'a'.repeat(32)}`, kind: 'poll' as const, roundId: poll.id, visible: false, size: 'standard' as const};
const chosen = normalizeAppearance(JSON.parse(params.get('appearance') || '{}'));
const layout = params.get('layout') as ReadyLayoutId | null;
const base = widgetsFromLegacy(chosen.cards, null, chosen.cardStyles);
const appearance = layout ? applyLayout({...chosen, widgetLayout: {...base, widgets: [...base.widgets, ...(params.has('poll') ? [pollWidget] : [])]}}, layout) : chosen;
const feeds: Record<string, FeedResult> = {[FEED_PRESETS[0].url]: {...FEED_PRESETS[0], updatedAtMs: Date.now(), stale: false, error: null,
  articles: ['Sample headline about the harbor bridge reopening', 'Second story from the science desk', 'Local garden wins a national award', 'Weekend trains return to normal', 'Library adds evening hours']
    .map((title, i) => ({id: String(i), title, summary: 'A short sample summary for this story.', url: null, publishedAtMs: Date.now() - (i + 1) * 3_600_000}))}};
const date = (days: number) => {const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;};
const home = {id: 'home', name: 'Home', query: 'Home'};
const weather = {temp: '68°', condition: 'Partly cloudy', conditionIcon: 'cloud-sun', location: 'Home', high: 72, low: 55, feelsLike: 66, humidity: 54, windSpeed: 6, windDirection: 'NW',
  forecast: ['Fri', 'Sat', 'Sun', 'Mon', 'Tue'].map((day, i) => ({day, high: 72 - i, low: 55 - i, condition: 'Clear', icon: 'sun'})),
  hourly: ['6 PM', '9 PM', '12 AM', '3 AM', '6 AM'].map((time, i) => ({time, temp: 68 - i * 2, pop: '10%', icon: 'moon'}))};
const data: FixtureDashboard = {
  isLoading: false, activeLocation: home, savedLocations: [home], getWeatherForLoc: () => weather, setActiveLocation: () => undefined, weather,
  meals: {status: 'ok', items: ['Vegetable curry', 'Baked salmon', 'Taco night', 'Homemade pizza'].map((title, i) => ({date: date(i), title, servings: '4', side: 'Green salad', note: ''}))},
  schedule: ['Team standup', 'Dentist appointment', 'Family dinner', 'Evening walk'].map((title, i) => ({id: String(i), title, time: `${i + 6}:30 PM`, endTime: `${i + 7}:15 PM`, category: 'Home', color: '', date: date(0)})),
  upcomingEvents: ['Farmers market', 'Movie night'].map((title, i) => ({id: `next${i}`, title, time: '11:00 AM', endTime: '', category: 'Home', color: '', date: date(i + 1)})),
  tasks: ['Water the garden', 'Pick up library books', 'Call the plumber', 'Order birthday gift'].map((title, i) => ({id: String(i), title, due: date(i)})),
  health: {status: 'ok', steps: 8123, stepGoal: 10000, distance: 3.6, distanceGoal: 5, calories: 1720, activeMinutes: 45, progress: 0.81, estimatedRestingCalories: 800,
    weekly: Array.from({length: 7}, (_, i) => ({date: date(i - 6), steps: 5000 + i * 500, distance: 3, calories: 1400, activeMinutes: 40}))},
};
const watch: FixtureWatch = {status: 'ready', items: ['The long way home', 'Garden stories', 'Night trains'].map((title, i) => ({id: i, title, appName: 'Streaming app', packageName: 'app', episodeTitle: 'Next episode', season: null, episode: null, lastEngagementMs: null, positionMs: 4000, durationMs: 10000, posterUri: null}))};
createRoot(document.getElementById('root')!).render(
  <FixtureProvider value={{data, watch, compact: window.innerHeight < 700, appearance, polls: {[poll.id]: poll}, feeds}}>
    <TVScreenWrapper backgroundImage={appearance.background === 'photo' ? {uri: photo as unknown as string} : undefined} backgroundZoom={appearance.backgroundZoom}>
      <View style={{flex: 1}}>
        <HeaderBar onOpenSettings={() => undefined}/>
        <DashboardLayout cards={appearance.cards} grid={appearance.grid} widgetLayout={appearance.widgetLayout} onOpen={() => undefined}/>
        <FavoriteAppsCarousel/>
        <View style={{height: 20}}/>
      </View>
    </TVScreenWrapper>
  </FixtureProvider>);
