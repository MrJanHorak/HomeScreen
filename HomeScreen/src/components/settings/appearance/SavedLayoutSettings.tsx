import Text from '../../shared/ReadingText';
import {useEffect, useState} from 'react';
import { View} from 'react-native';
import {useAuth} from '../../../context/AuthContext';
import {getSavedDashboardLayouts} from '../../../services/api';
import {useAppearance, useTheme} from '../../../theme/ThemeContext';
import {normalizeAppearance} from '../../../theme/appearance';
import {applyLayout, currentLayout, guestLayout, isGuestLayout, READY_LAYOUTS} from '../../../../../server/functions/src/utils/layouts';
import type {ReadyLayoutId} from '../../../../../server/functions/src/utils/layouts';
import type {SavedDesign} from '../../../../../server/functions/src/utils/appearanceLibrary';
import Option from './AppearanceOption';
import LayoutPreview from './LayoutPreview';
import {styles} from './appearanceStyles';

export default function SavedLayoutSettings() {
  const theme = useTheme();
  const {guest, profileId} = useAuth();
  const {appearance, ready, selectLayout, ownLayout, restoreOwnLayout, applySavedLayout} = useAppearance();
  const [designs, setDesigns] = useState<SavedDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setDesigns([]); setError(''); setLoading(true);
    if (!ready || guest) return () => {active = false;};
    void getSavedDashboardLayouts().then((next) => {if (active) setDesigns(next);})
      .catch((failure) => {if (active) setError(failure instanceof Error ? failure.message : 'Could not load saved layouts.');})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [ready, guest, profileId, refresh]);
  const active = currentLayout(appearance);
  const start = guest ? guestLayout(appearance) : null;
  const atStart = Boolean(start) && isGuestLayout(appearance);
  const copy = {color: theme.colors.textSecondary};
  return <>
    <Text style={[styles.description, copy]}>Moves your cards without changing colors, fonts or photos. Cards a layout leaves out are hidden, and you can show them again in Cards. Morning paper adds a headlines card if you have none; change its source there too.</Text>
    <View style={styles.options}>
      {start && <Option label='Starting layout' subtitle='Headlines, weather and what you were watching'
        preview={<LayoutPreview cards={start.cards} appearance={start}/>}
        selected={atStart} disabled={!ready} onPress={() => applySavedLayout(start)}/>}
      {ownLayout && !(atStart || start && isGuestLayout({...appearance, ...ownLayout})) && <Option label='My arrangement' subtitle='The way you placed your cards. Kept here until the app restarts'
        preview={<LayoutPreview cards={ownLayout.cards} appearance={{...appearance, ...ownLayout}}/>}
        selected={!active} disabled={!ready} onPress={restoreOwnLayout}/>}
      {(Object.keys(READY_LAYOUTS) as ReadyLayoutId[]).map((id) => {
        const arranged = applyLayout(appearance, id);
        return <Option key={id} label={READY_LAYOUTS[id].label} subtitle={READY_LAYOUTS[id].description}
          preview={<LayoutPreview cards={arranged.cards} appearance={arranged}/>}
          selected={active === id} disabled={!ready} onPress={() => selectLayout(id)}/>;
      })}
    </View>
    {!guest && <>
    <Text style={[styles.heading, {color: theme.colors.textPrimary}]}>Saved companion layouts</Text>
    <Text style={[styles.description, copy]}>Saved designs from Dashboard Studio. Selecting one applies its cards, placement, colors, and background to your linked TVs.</Text>
    <View style={styles.options}>
      {designs.map((design) => {
        const normalized = normalizeAppearance(design.appearance);
        const saved = {...normalized, widgetLayout: normalized.widgetLayout || null};
        const current = {...appearance, widgetLayout: appearance.widgetLayout || null};
        return <Option key={design.id} label={design.name} accessibilityLabel={`Apply saved layout ${design.name}`}
          selected={JSON.stringify(current) === JSON.stringify(saved)} disabled={!ready || loading}
          preview={<LayoutPreview cards={saved.cards} appearance={saved}/>}
          onPress={() => applySavedLayout(design.appearance)}/>;
      })}
    </View>
    {loading && <Text style={[styles.description, copy]}>Loading saved layouts…</Text>}
    {!loading && !error && !designs.length && <Text style={[styles.description, copy]}>No saved layouts yet. Use Save design on the companion site to add one.</Text>}
    {error && <Text accessibilityRole='alert' style={[styles.description, copy]}>{error}</Text>}
    <Option label='Refresh saved layouts' disabled={!ready || loading} onPress={() => setRefresh((value) => value + 1)}/>
    </>}
  </>;
}
