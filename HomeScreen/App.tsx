import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
import { ThemeProvider, useAppearance } from './src/theme/ThemeContext';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { DashboardProvider } from './src/context/DashboardContext';
import TVScreenWrapper from './src/components/layout/TVScreenWrapper';
import HomeScreen from './src/screens/HomeScreen';
import PairingScreen from './src/screens/PairingScreen';
import { WatchNextProvider } from './src/hooks/useWatchNext';
import { FavoriteAppsProvider } from './src/hooks/useFavoriteApps';
import ExitConfirmationModal from './src/components/layout/ExitConfirmationModal';
import {PollsProvider} from './src/context/PollsContext';
import {PeopleProvider} from './src/context/PeopleContext';
import {FeedsProvider} from './src/context/FeedsContext';
import {NarrationProvider} from './src/accessibility/NarrationContext';
import {MotionProvider} from './src/accessibility/MotionContext';
import {RegionProvider} from './src/context/RegionContext';
import {markStartup} from './src/services/startupTiming';

import backgroundImage from './assets/media/wp8860764-nasa-4k-wallpapers.jpg';

function StartupScreen() {
  return (
    <View style={styles.startup} accessibilityLabel="HomeScreen is loading">
      <Image source={require('./assets/homescreen-splash.png')} style={styles.startupMark} />
      <Text style={styles.startupTitle}>HomeScreen</Text>
      <ActivityIndicator size="large" color="#38BDF8" style={styles.startupSpinner} />
    </View>
  );
}

function Root() {
  const { profileId, initializing } = useAuth();
  const { ready } = useAppearance();
  if (initializing || (profileId && !ready)) return <StartupScreen />;

  // A TV without an account has its own profile, so only connecting one shows the pairing screen.
  return profileId ? (
    <DashboardProvider key={profileId}>
      <WatchNextProvider>
        <FavoriteAppsProvider>
          <PeopleProvider><PollsProvider><FeedsProvider><HomeScreen /></FeedsProvider></PollsProvider></PeopleProvider>
        </FavoriteAppsProvider>
      </WatchNextProvider>
    </DashboardProvider>
  ) : (
    <PairingScreen />
  );
}

function ThemedScreen() {
  const { appearance, photoDataUrl, ready } = useAppearance();
  const {profileId, initializing, cancelConnect} = useAuth();
  const connecting = !initializing && !profileId;
  const [showExitConfirmation, setShowExitConfirmation] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (connecting) cancelConnect();
      else setShowExitConfirmation(true);
      return true;
    });
    return () => subscription.remove();
  }, [connecting, cancelConnect]);

  // Avoid decoding the default photo while the account's saved background loads.
  const backgroundReady = !initializing && (!profileId || ready);
  const selectedBackground = !backgroundReady ? undefined : appearance.background === 'google-photo' && photoDataUrl
    ? { uri: photoDataUrl }
    : appearance.background === 'photo' ? backgroundImage : undefined;
  return (
    <>
      <StatusBar hidden />
      <TVScreenWrapper backgroundImage={selectedBackground} backgroundZoom={appearance.backgroundZoom}>
        <Root />
      </TVScreenWrapper>
      {Platform.OS === 'android' && (
        <ExitConfirmationModal
          visible={showExitConfirmation}
          onCancel={() => setShowExitConfirmation(false)}
          onExit={() => {
            setShowExitConfirmation(false);
            BackHandler.exitApp();
          }}
        />
      )}
    </>
  );
}

export default function App() {
  useEffect(() => {markStartup('app-effect');}, []);
  return (
    <AuthProvider>
      <ThemeProvider>
        <RegionProvider><MotionProvider><NarrationProvider><ThemedScreen /></NarrationProvider></MotionProvider></RegionProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  startup: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  startupMark: { width: 150, height: 150 },
  startupTitle: { marginTop: 8, color: '#F0F9FF', fontSize: 28, fontWeight: '700' },
  startupSpinner: { marginTop: 28 },
});
