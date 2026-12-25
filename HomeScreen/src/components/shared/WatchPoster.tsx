import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeContext';
import { accentTint } from '../../theme/tvTheme';

interface WatchPosterProps {
  uri?: string | null;
  width: number;
  height: number;
}

export default function WatchPoster({ uri, width, height }: WatchPosterProps) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  if (uri && !failed) {
    return (
      <Image
        source={{ uri }}
        onError={() => setFailed(true)}
        resizeMode='cover'
        style={{ width, height, borderRadius: 10 }}
      />
    );
  }
  return (
    <View style={[styles.placeholder, { width, height, backgroundColor: accentTint(theme, 0.12) }]}>
      <MaterialCommunityIcons
        name='movie-open-play-outline'
        size={Math.min(width, height) * 0.45}
        color={theme.colors.focusRing}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
