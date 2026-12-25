import {View} from 'react-native';
import Text from '../../shared/ReadingText';
import {useAppearance, useTheme} from '../../../theme/ThemeContext';
import {normalizeReading} from '../../../../../server/functions/src/utils/reading';
import {applyTheme, currentTheme, styledCardCount, THEMES} from '../../../../../server/functions/src/utils/themes';
import type {ThemeId} from '../../../../../server/functions/src/utils/themes';
import Option from './AppearanceOption';
import LayoutPreview from './LayoutPreview';
import {styles} from './appearanceStyles';

/** One choice sets colors, font, card look and background together. */
export default function ThemeSettings() {
  const {appearance, ready, selectTheme, followThemeOnAllCards} = useAppearance();
  const theme = useTheme();
  const active = currentTheme(appearance);
  const styled = styledCardCount(appearance);
  const reading = normalizeReading(appearance.reading);
  const copy = [styles.description, {color: theme.colors.textSecondary}];
  return <View style={styles.section}>
    <Text style={[styles.title, {color: theme.colors.textPrimary}]}>Themes</Text>
    <Text style={copy}>Sets the colors, font, card look and background together. Your layout and cards stay where they are, and you can change any part afterwards.</Text>
    {(reading.colors !== 'theme' || reading.font === 'opendyslexic') && <Text style={copy}>Your Fonts & reading choices stay on and take priority over a theme’s colors and font.</Text>}
    <View style={styles.options}>
      {(Object.keys(THEMES) as ThemeId[]).map((id) => <Option key={id} label={THEMES[id].label} subtitle={THEMES[id].description}
        preview={<LayoutPreview cards={appearance.cards} appearance={applyTheme(appearance, id)}/>}
        selected={active === id} disabled={!ready} onPress={() => selectTheme(id)}/>)}
    </View>
    {styled > 0 && <>
      <Text style={[...copy, {marginTop: 14}]}>{styled === 1 ? '1 card has its own style and does' : `${styled} cards have their own style and do`} not follow the theme.</Text>
      <Option label='Use the theme on all cards' disabled={!ready} onPress={followThemeOnAllCards}/>
    </>}
  </View>;
}
