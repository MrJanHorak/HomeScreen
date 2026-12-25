import {View} from 'react-native';
import Text from '../../shared/ReadingText';
import {useAppearance, useTheme} from '../../../theme/ThemeContext';
import {CARD_CORNERS, CARD_LOOKS, normalizeLook} from '../../../../../server/functions/src/utils/look';
import type {CardLook} from '../../../../../server/functions/src/utils/look';
import Option from './AppearanceOption';
import {styles} from './appearanceStyles';

/** Applies to cards that follow the theme; a card's own surface keeps priority. */
export default function CardLookSettings() {
  const {appearance, ready, setLook} = useAppearance();
  const theme = useTheme();
  const look = normalizeLook(appearance.look);
  return <>
    <Text style={[styles.heading, {color: theme.colors.textPrimary}]}>Card look</Text>
    <View style={styles.options}>
      {(Object.keys(CARD_LOOKS) as CardLook[]).map((id) => <Option key={id} label={CARD_LOOKS[id].label} subtitle={CARD_LOOKS[id].description}
        selected={look.card === id} disabled={!ready} onPress={() => setLook({card: id})}/>)}
    </View>
    <Text style={[styles.heading, {color: theme.colors.textPrimary}]}>Card corners</Text>
    <View style={styles.options}>
      {Object.entries(CARD_CORNERS).map(([id, {label, radius}]) => <Option key={id} label={label}
        selected={look.radius === radius} disabled={!ready} onPress={() => setLook({radius})}/>)}
    </View>
  </>;
}
