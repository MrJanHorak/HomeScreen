import {createRoot} from 'react-dom/client';
import {View} from 'react-native';
import DashboardLayout from '../src/components/dashboard/DashboardLayout';
import HeaderBar from '../src/components/dashboard/header/HeaderBar';
import TVScreenWrapper from '../src/components/layout/TVScreenWrapper';
import {normalizeAppearance} from '../src/theme/appearance';
import photo from '../assets/media/wp8860764-nasa-4k-wallpapers.jpg';
import {FixtureProvider} from './fixtureHooks';
import type {FixtureDashboard, FixtureWatch} from './fixtureHooks';

/** The whole dashboard in one appearance: ?appearance={"palette":"plum","look":{"card":"outline"}} */
const params = new URLSearchParams(location.search);
const appearance = normalizeAppearance(JSON.parse(params.get('appearance') || '{}'));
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
  <FixtureProvider value={{data, watch, compact: window.innerHeight < 700, appearance}}>
    <TVScreenWrapper backgroundImage={appearance.background === 'photo' ? {uri: photo as unknown as string} : undefined} backgroundZoom={appearance.backgroundZoom}>
      <View style={{flex: 1}}>
        <HeaderBar onOpenSettings={() => undefined}/>
        <DashboardLayout cards={appearance.cards} grid={appearance.grid} widgetLayout={appearance.widgetLayout} onOpen={() => undefined}/>
      </View>
    </TVScreenWrapper>
  </FixtureProvider>);
