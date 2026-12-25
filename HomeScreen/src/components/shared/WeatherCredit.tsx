import Text from './ReadingText';
import {useTheme} from '../../theme/ThemeContext';

/** OpenWeather's plans require this wording wherever people read the forecast. */
export default function WeatherCredit() {
  const theme = useTheme();
  return <Text style={{color: theme.colors.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 8}}>Weather data provided by OpenWeather</Text>;
}
