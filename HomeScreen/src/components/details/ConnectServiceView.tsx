import {StyleSheet, View} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Text from '../shared/ReadingText';
import {useTheme} from '../../theme/ThemeContext';
import {companionSiteUrl} from '../../services/companionSite';
import {useDetailLayout} from '../shared/DetailLayout';

/** An empty Google card explains what it would show and sends people to the phone to allow it. */
export default function ConnectServiceView({service}: {service: 'Google Calendar' | 'Google Tasks'}) {
  const theme = useTheme();
  const {compact} = useDetailLayout();
  const url = companionSiteUrl('/calendars');
  const calendar = service === 'Google Calendar';
  const secondary = {color: theme.colors.textSecondary, fontSize: compact ? 16 : 22, lineHeight: compact ? 23 : 32};
  return <View style={[styles.container, {gap: compact ? 28 : 48}]}>
    {url && <View style={styles.qr}><QRCode value={url} size={compact ? 180 : 280} quietZone={8}/></View>}
    <View style={[styles.copy, {gap: compact ? 12 : 18}]}>
      <Text style={{color: theme.colors.textPrimary, fontSize: compact ? 24 : 34, fontWeight: '700'}}>{calendar ? 'Add your calendar from your phone' : 'Add your tasks from your phone'}</Text>
      <Text style={secondary}>{url ? `Scan the code, sign in with the Google account linked to this TV, then choose Connect next to ${service}.`
        : `Open Calendar & tasks on the companion site, then choose Connect next to ${service}.`}</Text>
      {calendar && <Text style={secondary}>School, sports, Apple and Outlook calendars can be added there too, without a Google permission.</Text>}
      {url && <Text selectable style={{color: theme.colors.textPrimary, fontSize: compact ? 16 : 22, fontWeight: '600'}}>{url}</Text>}
      <Text style={secondary}>{`${calendar ? 'Events appear' : 'Tasks appear'} here within a few minutes.`}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: {flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap'},
  qr: {padding: 8, borderRadius: 14, backgroundColor: '#FFFFFF'},
  copy: {flexShrink: 1, maxWidth: 720},
});
