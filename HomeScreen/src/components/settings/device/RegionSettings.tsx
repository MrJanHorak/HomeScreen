import {StyleSheet, View} from 'react-native';
import Text from '../../shared/ReadingText';
import Option from '../appearance/AppearanceOption';
import SettingsPanel from '../shared/SettingsPanel';
import {useRegion} from '../../../context/RegionContext';
import type {ClockPreference, UnitPreference} from '../../../helpers/regionFormat';

const CLOCKS: {value: ClockPreference; label: string}[] = [
  {value: 'auto', label: 'Automatic'}, {value: '12', label: '12-hour'}, {value: '24', label: '24-hour'}];
const UNITS: {value: UnitPreference; label: string}[] = [
  {value: 'auto', label: 'Automatic'}, {value: 'us', label: '°F, miles'}, {value: 'metric', label: '°C, kilometers'}];

export default function RegionSettings() {
  const {preference, format, ready, error, setPreference} = useRegion();
  return <SettingsPanel>
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole='header'>Time and units</Text>
      <Text style={styles.description}>Saved on this TV. Automatic follows the TV's own region.</Text>
      <Text style={styles.label}>Clock</Text>
      <View style={styles.options}>{CLOCKS.map(({value, label}) => <Option compact key={value} label={label}
        accessibilityLabel={`Clock, ${label}`} selected={preference.clock === value} disabled={!ready}
        onPress={() => setPreference({clock: value})}/>)}</View>
      <Text style={styles.label}>Units</Text>
      <View style={styles.options}>{UNITS.map(({value, label}) => <Option compact key={value} label={label}
        accessibilityLabel={`Units, ${label}`} selected={preference.units === value} disabled={!ready}
        onPress={() => setPreference({units: value})}/>)}</View>
      <Text style={styles.description}>{`Now showing ${format.hour12 ? '5:30 PM' : '17:30'}, ${format.celsius ? '°C' : '°F'} and ${format.miles ? 'miles' : 'kilometers'}.`}</Text>
      {error && <Text accessibilityRole='alert' style={styles.description}>{error}</Text>}
    </View>
  </SettingsPanel>;
}

const styles = StyleSheet.create({
  section: {gap: 8}, title: {fontSize: 20, fontWeight: '700'}, label: {fontSize: 18, fontWeight: '600', marginTop: 2},
  description: {fontSize: 15, lineHeight: 21}, options: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
});
