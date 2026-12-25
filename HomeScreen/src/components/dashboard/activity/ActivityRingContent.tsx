import Text from '../../shared/ReadingText';
import { View} from 'react-native';
import {useTheme} from '../../../theme/ThemeContext';
import {activitySummaryHeight, cardTypography} from '../shared/cardContentLayout';
import TVProgressRing from '../../shared/TVProgressRing';
import ActivityStats from './ActivityStats';
import {ActivityWeeklySummary} from './ActivityWeeklyCard';
import CardHeader from '../shared/CardHeader';
import type {ActivitySummaryProps} from './types';
import {goalProgress} from '../../../helpers/goalProgress';

export default function ActivityRingContent({health, width, height, scale, title}: ActivitySummaryProps) {
  const theme = useTheme();
  const type = cardTypography(height, scale);
  const weekly = health.weekly || [];
  const hasWeekly = weekly.length > 0;
  const enlarged = width / scale >= 300 && height / scale >= 260 && !hasWeekly;
  const progress = goalProgress(health.steps, health.stepGoal);
  // Reserve the weekly total before giving the remaining space to the ring.
  const summaryReserve = activitySummaryHeight(height - type.header - type.gap * 2 - 74 * scale, scale, hasWeekly);
  const ringSize = Math.min(
    (enlarged ? 120 : 82) * scale,
    width * 0.3,
    height - type.header - type.gap - 17 * scale,
    summaryReserve ? height - type.header - type.gap * 2 - summaryReserve - 16 * scale : Infinity,
  );
  const summaryHeight = activitySummaryHeight(
    height - type.header - type.gap * 2 - Math.max(ringSize + 16 * scale, 74 * scale),
    scale,
    hasWeekly,
  );

  return (
    <View testID="adaptive-activity" style={{height, width, gap: type.gap, overflow: 'hidden'}}>
      <CardHeader id="activity" title={title} scale={scale} height={type.header} badge='Today' />
      <View style={{flexDirection: 'row', alignItems: 'center', gap: 6 * scale}}>
        <View style={{width: ringSize + 12 * scale, alignItems: 'center', gap: 3 * scale}}>
          <TVProgressRing progress={progress} size={ringSize} strokeWidth={6 * scale} />
          <Text numberOfLines={1} style={{
            color: theme.colors.textSecondary, fontSize: 10 * scale, lineHeight: 13 * scale,
          }}>
            Goal {health.stepGoal.toLocaleString()}
          </Text>
        </View>
        <View style={{flex: 1, minWidth: 0}}>
          <ActivityStats
            steps={health.steps}
            distance={health.distance}
            distanceUnit={health.distanceUnit}
            calories={health.calories}
            activeMinutes={health.activeMinutes}
            estimatedRestingCalories={health.estimatedRestingCalories}
            dense
            enlarged={enlarged}
          />
        </View>
      </View>
      {summaryHeight > 0 && (
        <ActivityWeeklySummary weekly={weekly} scale={scale} width={width} stepGoal={health.stepGoal} showAverage={summaryHeight >= 62 * scale} />
      )}
    </View>
  );
}
