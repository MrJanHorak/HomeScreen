import Text from '../shared/ReadingText';
import {useTheme} from '../../theme/ThemeContext';
import {ACTIVITY_ENABLED} from '../../config/features';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  View,
} from 'react-native';
import { useDashboard } from '../../context/DashboardContext';
import type { AmbientPreference } from '../../theme/appearance';
import type { SelectedPhoto } from '../../services/api';
import type { CalendarEvent } from '../../../../shared/src/types';
import AmbientBackdrop from './AmbientBackdrop';
import {useMotion} from '../../accessibility/MotionContext';
import {useRegion} from '../../context/RegionContext';
import {formatClock} from '../../helpers/regionFormat';

const INFO_INTERVAL_MS = 90_000;

function minutesFromMidnight(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i.exec(time);
  if (!match) return null;
  const hour = match[3]
    ? (Number(match[1]) % 12) + (match[3].toUpperCase() === 'PM' ? 12 : 0)
    : Number(match[1]);
  return hour * 60 + Number(match[2]);
}

function nextEvent(
  today: CalendarEvent[],
  upcoming: CalendarEvent[],
  now: Date,
): string {
  const minute = now.getHours() * 60 + now.getMinutes();
  const event = today.find((item) => {
    const end = minutesFromMidnight(item.endTime);
    return end === null || end >= minute;
  });
  if (event) return `${event.time}  ·  ${event.title}`;
  const later = upcoming[0];
  if (!later) return 'Nothing coming up';
  const date = later.date
    ? new Intl.DateTimeFormat('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(`${later.date}T12:00:00Z`))
    : 'Coming up';
  return `${date}  ·  ${later.time}  ·  ${later.title}`;
}

interface Props {
  preference: AmbientPreference;
  selectedPhotos: SelectedPhoto[];
}

export default function AmbientScreen({ preference, selectedPhotos }: Props) {
  const theme = useTheme();
  const {reduced, foreground} = useMotion();
  const {format} = useRegion();
  const { sources, connect, weather, schedule, upcomingEvents, health, tasks, meals } =
    useDashboard();
  const [now, setNow] = useState(() => new Date());
  const [slot, setSlot] = useState(0);
  const [infoIndex, setInfoIndex] = useState(0);
  const infoOpacity = useRef(new Animated.Value(1)).current;
  const detailOpacity = useRef(new Animated.Value(1)).current;
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!foreground) return;
    const clock = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(clock);
  }, [foreground]);

  useEffect(() => {
    if (reduced || !foreground) {entrance.setValue(1); return;}
    Animated.timing(entrance, {
      toValue: 1,
      duration: 1200,
      useNativeDriver: true,
    }).start();
    return () => entrance.stopAnimation();
  }, [entrance, reduced, foreground]);

  useEffect(() => {
    if (!foreground) return;
    if (reduced) infoOpacity.setValue(1);
    const timer = setInterval(() => {
      if (reduced) {infoOpacity.setValue(1); setSlot((current) => (current + 1) % 4); return;}
      Animated.timing(infoOpacity, {
        toValue: 0,
        duration: 900,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setSlot((current) => (current + 1) % 4);
        Animated.timing(infoOpacity, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }).start();
      });
    }, INFO_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      infoOpacity.stopAnimation();
    };
  }, [infoOpacity, reduced, foreground]);

  useEffect(() => {
    if (!foreground) return;
    if (reduced) detailOpacity.setValue(1);
    const timer = setInterval(() => {
      if (reduced) {detailOpacity.setValue(1); setInfoIndex((current) => current + 1); return;}
      Animated.timing(detailOpacity, {
        toValue: 0,
        duration: 700,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (!finished) return;
        setInfoIndex((current) => current + 1);
        Animated.timing(detailOpacity, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }).start();
      });
    }, preference.infoCycleSeconds * 1000);
    return () => {
      clearInterval(timer);
      detailOpacity.stopAnimation();
    };
  }, [detailOpacity, preference.infoCycleSeconds, reduced, foreground]);

  const weatherText =
    weather && weather.temp !== '--'
      ? `${weather.temp}  ·  ${weather.condition}`
      : 'Weather unavailable';
  const details: Array<{ label: string; value: string }> = [];
  if (preference.info.weather)
    details.push({ label: 'WEATHER', value: weatherText });
  // Nothing is known about the day until an account and the service are connected.
  if (preference.info.calendar && !connect && sources?.calendar.status !== 'not_connected')
    details.push({
      label: 'NEXT UP',
      value: nextEvent(schedule, upcomingEvents, now),
    });
  if (
    ACTIVITY_ENABLED && preference.info.activity &&
    health?.status !== 'not_connected' &&
    health?.steps !== undefined
  ) {
    details.push({
      label: 'ACTIVITY',
      value: `${health.steps.toLocaleString()} steps today`,
    });
  }
  const pending = tasks.filter((task) => !task.completed);
  if (preference.info.tasks && !connect && sources?.tasks.status !== 'not_connected')
    details.push({
      label: 'TASKS',
      value: pending.length
        ? `${pending.length} to do  ·  ${pending[0].title}`
        : 'All caught up',
    });
  if (preference.info.meals && meals.status === 'ok' && meals.items.length) {
    details.push({ label: 'MEAL PLAN', value: meals.items[0].title });
  }
  const detail = details.length ? details[infoIndex % details.length] : null;

  return (
    <Animated.View
      style={[styles.root, { opacity: entrance }]}
      accessibilityLabel='Ambient mode'
    >
      <AmbientBackdrop preference={preference} selectedPhotos={selectedPhotos} />
      <Animated.View
        style={[
          styles.info,
          [styles.slot0, styles.slot1, styles.slot2, styles.slot3][slot],
          { opacity: infoOpacity },
        ]}
      >
        <Text style={[styles.date, {color: theme.colors.textSecondary}]} numberOfLines={1}>
          {now.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
          })}
        </Text>
        <Text style={[styles.time, {color: theme.colors.textPrimary}]} numberOfLines={1}>
          {formatClock(now, format.hour12)}
        </Text>
        {detail && (
          <Animated.View style={{ opacity: detailOpacity }}>
            <Text style={[styles.eventLabel, {color: theme.colors.textSecondary}]}>{detail.label}</Text>
            <Text style={[styles.event, {color: theme.colors.textPrimary}]} numberOfLines={2}>
              {detail.value}
            </Text>
          </Animated.View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#05080D',
    overflow: 'hidden',
  },
  info: {
    position: 'absolute',
    width: '42%',
    maxWidth: 690,
    minWidth: 280,
    padding: 24,
  },
  slot0: { left: '7%', top: '12%' },
  slot1: { right: '7%', top: '12%' },
  slot2: { right: '7%', bottom: '12%' },
  slot3: { left: '7%', bottom: '12%' },
  date: { color: '#D0D7DF', fontSize: 24, fontWeight: '500' },
  time: {
    color: '#F4F7FA',
    fontSize: 82,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    marginTop: 5,
  },
  eventLabel: {
    color: '#B4C2CF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 2,
    marginTop: 38,
  },
  event: {
    color: '#F4F7FA',
    fontSize: 25,
    lineHeight: 34,
    fontWeight: '500',
    marginTop: 8,
  },
});
