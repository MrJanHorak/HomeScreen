import type {Weather} from '../../../../shared/src/types';
import Text from './ReadingText';
import {useTheme} from '../../theme/ThemeContext';

const CREDITS = {
  // OpenWeather's plans require this wording and its address wherever people read the forecast.
  openweather: 'Weather data provided by OpenWeather · openweathermap.org',
  // CC BY 4.0 asks for the source, the licence and a note that the data was adapted.
  met: 'Weather data from MET Norway, adapted · api.met.no · CC BY 4.0',
};

/** Credits whoever supplied this forecast; without one, both possible sources. */
export default function WeatherCredit({weather}: {weather?: Weather}) {
  const theme = useTheme();
  const lines = weather ? [CREDITS[weather.provider || 'openweather']] : [CREDITS.openweather, `Backup: ${CREDITS.met}`];
  return <>{lines.map((line) => <Text key={line} style={{color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 8}}>{line}</Text>)}</>;
}
