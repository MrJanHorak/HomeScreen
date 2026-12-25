import {StyleSheet, View} from 'react-native';
import {MaterialCommunityIcons} from '@expo/vector-icons';
import Text from '../../shared/ReadingText';
import {useAuth} from '../../../context/AuthContext';
import {useTheme} from '../../../theme/ThemeContext';
import Option from '../appearance/AppearanceOption';
import SettingsPanel from './SettingsPanel';

/** What an account would add here, on a TV that has none. */
export default function ConnectPrompt({title, text, icon = 'cellphone-link'}: {
  title: string; text: string; icon?: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const theme = useTheme();
  const {connect} = useAuth();
  return <SettingsPanel>
    <View style={styles.heading}>
      <MaterialCommunityIcons name={icon} size={24} color={theme.colors.focusRing}/>
      <Text style={[styles.title, {color: theme.colors.textPrimary}]}>{title}</Text>
    </View>
    <Text style={[styles.text, {color: theme.colors.textSecondary}]}>{text}</Text>
    <View style={styles.action}><Option label='Connect a phone' compact onPress={connect}/></View>
  </SettingsPanel>;
}

const styles = StyleSheet.create({
  heading: {flexDirection: 'row', alignItems: 'center', gap: 10},
  title: {fontSize: 20, fontWeight: '700', flexShrink: 1},
  text: {fontSize: 15, lineHeight: 22, marginTop: 10, maxWidth: 720},
  action: {marginTop: 14, alignSelf: 'flex-start'},
});
