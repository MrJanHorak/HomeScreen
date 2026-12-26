import Pressable from './NarratedPressable';
import Text from './ReadingText';
import { ReactNode, useMemo, useState } from 'react';
import {StyleSheet, ViewStyle, TextStyle, Platform} from 'react-native';
import {
  CardThemeProvider,
  useAppearance,
  useTheme,
} from '../../theme/ThemeContext';
import {readingColors} from '../../../../server/functions/src/utils/reading';
import {cardLookColors} from '../../../../server/functions/src/utils/look';
import GradientFill from './GradientFill';
import type { CardId } from '../../theme/appearance';
import {
  cardInk,
  cardSurface,
} from '../../../../server/functions/src/utils/cardStyle';
import useCompactTVLayout from '../../hooks/useCompactTVLayout';
import type {CardStyle} from '../../../../server/functions/src/utils/cardStyle';
import {useMotion} from '../../accessibility/MotionContext';
import {useRememberedFocus} from '../../navigation/ScreenFocus';

interface TVCardProps {
  title?: string;
  onPress?: () => void;
  children?: ReactNode;
  style?: ViewStyle;
  accessibilityLabel?: string;
  cardId?: CardId;
  widgetStyle?: CardStyle;
  focusId?: string;
}

export default function TVCard({
  title,
  onPress,
  children,
  style,
  accessibilityLabel,
  cardId,
  widgetStyle,
  focusId,
}: TVCardProps) {
  const theme = useTheme();
  const {reduced} = useMotion();
  const focus = useRememberedFocus(focusId);
  const { appearance } = useAppearance();
  const compact = useCompactTVLayout();
  const [isFocused, setIsFocused] = useState(false);
  const custom = widgetStyle || (cardId ? appearance.cardStyles[cardId] : undefined);
  const readingScheme = readingColors(theme.reading);
  // A reading color mode takes precedence over translucent custom surfaces.
  const customSurface = custom && !custom.useThemeSurface && !readingScheme;
  const look = customSurface || readingScheme
    ? null
    : cardLookColors(theme.look.card, theme.colors.surface, theme.colors.focusRing);
  // Focus changes decorate the shell; only appearance changes affect content ink.
  const cardTheme = useMemo(() => {
    const ink = customSurface
      ? cardInk(custom, theme.colors.background, theme.colors.focusRing, theme.reading.textColor)
      : null;
    return ink
      ? {
        ...theme,
        colors: {
          ...theme.colors,
          textPrimary: ink.primary,
          textFocused: ink.primary,
          textSecondary: ink.secondary,
          focusRing: ink.accent,
          accent: ink.accent,
          glassBorder: ink.border,
          glassBorderTop: ink.border,
          glassSubtle: ink.subtle,
          glassHighlight: ink.subtle,
          glassChip: ink.subtle,
        },
      }
      : theme;
  }, [custom, customSurface, theme]);

  const containerStyle: ViewStyle = {
    backgroundColor:
      customSurface
        ? cardSurface(custom, isFocused)
        : look
          ? isFocused ? theme.colors.surfaceFocused : look.background
        : Platform.OS === 'web'
          ? isFocused
            ? theme.colors.glassSurfaceFocused
            : theme.colors.glassSurface
          : isFocused
            ? theme.colors.surfaceFocused
            : theme.colors.modalSurface,
    borderColor: isFocused
      ? theme.colors.focusRing
      : look ? look.border : cardTheme.colors.glassBorder,
    transform: [{ scale: isFocused && !reduced ? theme.tvAnimation.focusScale : 1.0 }],
    shadowColor: isFocused ? theme.colors.focusRing : '#000',
    shadowOpacity: isFocused ? 0.5 : look?.flat ? 0 : 0.35,
    shadowRadius: isFocused ? 24 : 16,
    shadowOffset: { width: 0, height: isFocused ? 12 : 8 },
    ...Platform.select({
      android: {
        // Elevation shadows bleed through translucent surfaces on Android TV.
        // zIndex preserves focus stacking.
        elevation: 0,
        zIndex: isFocused ? 1 : 0,
        // TV graphics chips are slow at blurring, and every card used to blur a large area.
        // A sharp ring marks the selected card without any blur.
        ...(Number(Platform.Version) >= 28 && {
          boxShadow: isFocused ? `0 0 0 4px ${theme.colors.focusGlow}` : 'none',
        }),
      },
      web: {
        ...(!look && {backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)'}),
        boxShadow: isFocused
          ? `0 0 30px ${theme.colors.focusGlow}, 0 20px 40px rgba(0, 0, 0, 0.5), inset 0 1px 1px rgba(255, 255, 255, 0.3)`
          : look ? look.flat ? 'none' : '0 12px 32px rgba(0, 0, 0, 0.35)'
          : '0 12px 32px rgba(0, 0, 0, 0.35), inset 0 1px 1px rgba(255, 255, 255, 0.15)',
        transition: reduced ? 'none' :
          'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.22s ease, border-color 0.2s ease, background-color 0.2s ease',
        outline: 'none',
      } as any,
    }),
  };

  return (
    <Pressable
      ref={focus.ref}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      onFocus={() => {setIsFocused(true); focus.onFocus();}}
      onBlur={() => setIsFocused(false)}
      onPress={onPress}
      style={[
        styles.card,
        compact && styles.compactCard,
        containerStyle,
        style,
        theme.look.radius !== null && {borderRadius: theme.look.radius},
        look && theme.look.card === 'outline' && {borderWidth: 2},
        custom && {
          borderWidth: isFocused
            ? Math.max(2, custom.borderWidth ?? 1.5)
            : (custom.borderWidth ?? 1.5),
          borderRadius: custom.borderRadius ?? theme.look.radius ?? (compact ? 16 : 20),
        },
      ]}
    >
      {look?.gradient && <GradientFill from={look.gradient[0]} to={look.gradient[1]} />}
      {title && !children ? (
        <Text
          style={[
            styles.title,
            {
              color: isFocused
                ? cardTheme.colors.textFocused
                : cardTheme.colors.textPrimary,
            },
          ]}
        >
          {title}
        </Text>
      ) : (
        <CardThemeProvider theme={cardTheme}>{children}</CardThemeProvider>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 22,
    borderRadius: 20,
    borderWidth: 1.5,
    minHeight: 140,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  title: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '600',
  },
  compactCard: { padding: 12, borderRadius: 16, minHeight: 0 },
});
