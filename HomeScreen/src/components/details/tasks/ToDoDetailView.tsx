import Pressable from '../../shared/NarratedPressable';
import Text from '../../shared/ReadingText';
import React, { useState } from 'react';
import {View, StyleSheet, ScrollView, Platform} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeContext';
import {accentTint} from '../../../theme/tvTheme';
import { useDashboard } from '../../../context/DashboardContext';
import {useDetailLayout} from '../../shared/DetailLayout';
import {dashboardSourceNotice} from '../../../services/dashboardSourceNotice';
import {taskKey} from '../../../services/taskCompletion';

export default function ToDoDetailView() {
  const theme = useTheme();
  const {twoColumns, compact} = useDetailLayout();
  const { tasks, isLoading, completeTask, undoTask, taskError, sources, isCached, lastUpdated, canCompleteTasks } = useDashboard();
  const sourceNotice = dashboardSourceNotice('Tasks', sources?.tasks, isCached, lastUpdated);
  const uncertain = isCached || canCompleteTasks === false;
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'pending') return !t.completed || t.undoable;
    if (filter === 'completed') return t.completed;
    return true;
  });

  const pendingCount = tasks.filter((t) => !t.completed).length;
  const completedCount = tasks.filter((t) => t.completed).length;

  return (
    <View style={styles.container}>
      {sourceNotice && <Text testID='tasks-source-status' style={{color: theme.colors.textSecondary, fontSize: 16, marginBottom: 12}}>{sourceNotice}</Text>}
      {taskError && <Text accessibilityRole='alert' style={{color: theme.colors.textPrimary, fontSize: 16, marginBottom: 12}}>{taskError}</Text>}
      {/* Top Filter & Count Bar */}
      <View style={styles.topBar}>
        <View style={styles.filterPills}>
          <Pressable
            accessibilityState={{selected: filter === 'all'}}
            onPress={() => setFilter('all')}
            style={[
              styles.filterPill,
              filter === 'all' && [
                styles.activeFilterPill,
                { borderColor: theme.colors.focusRing, backgroundColor: accentTint(theme, 0.15) },
              ],
            ]}
          >
            <Text style={[styles.filterText, { color: filter === 'all' ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
              All ({tasks.length})
            </Text>
          </Pressable>

          <Pressable
            accessibilityState={{selected: filter === 'pending'}}
            onPress={() => setFilter('pending')}
            style={[
              styles.filterPill,
              filter === 'pending' && [
                styles.activeFilterPill,
                { borderColor: theme.colors.focusRing, backgroundColor: accentTint(theme, 0.15) },
              ],
            ]}
          >
            <Text style={[styles.filterText, { color: filter === 'pending' ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
              Pending ({pendingCount})
            </Text>
          </Pressable>

          <Pressable
            accessibilityState={{selected: filter === 'completed'}}
            onPress={() => setFilter('completed')}
            style={[
              styles.filterPill,
              filter === 'completed' && [
                styles.activeFilterPill,
                { borderColor: theme.colors.focusRing, backgroundColor: accentTint(theme, 0.15) },
              ],
            ]}
          >
            <Text style={[styles.filterText, { color: filter === 'completed' ? theme.colors.textPrimary : theme.colors.textSecondary }]}>
              Completed ({completedCount})
            </Text>
          </Pressable>
        </View>

        <View style={[styles.statsBadge, {backgroundColor: accentTint(theme, 0.1)}]}>
          <Text style={[styles.statsBadgeText, { color: theme.colors.focusRing }]}>
            {uncertain ? 'Tasks awaiting refresh' : pendingCount === 0 ? '🎉 All tasks done!' : `${pendingCount} ${pendingCount === 1 ? 'task' : 'tasks'} remaining`}
          </Text>
        </View>
      </View>

      {/* Task List */}
      <ScrollView style={styles.scrollList} showsVerticalScrollIndicator>
        <View style={[styles.taskWrapper, twoColumns && {flexDirection: 'row', flexWrap: 'wrap'}]}>
          {filteredTasks.length === 0 && (
            <Text style={[styles.dueText, { color: theme.colors.textSecondary }]}>
              {isLoading ? 'Loading tasks…' : sourceNotice || (filter === 'completed'
                ? 'Tasks you finish here stay listed until the next refresh.'
                : 'No pending tasks.')}
            </Text>
          )}
          {filteredTasks.map((task) => {
            // Undo stays available even if the connection drops, because nothing has been sent yet.
            const disabled = task.completed ? !task.undoable : uncertain;
            return <Pressable
              key={taskKey(task)}
              accessibilityRole='checkbox' accessibilityState={{checked: !!task.completed, disabled}}
              accessibilityLabel={[task.title, task.due, task.undoable ? 'Completed. Press Select to undo' : task.completed ? 'Completed' : uncertain ? 'Refresh before completing' : 'Mark complete'].filter(Boolean).join('. ')}
              onPress={() => {if (task.undoable) undoTask(task); else if (!disabled) completeTask(task);}}
              // A finished task keeps its focus; a disabled control would drop it on the TV.
              disabled={!task.completed && uncertain}
              style={({ pressed }) => [
                styles.taskCard,
                twoColumns && {width: '49%'},
                compact && {paddingVertical: 10, paddingHorizontal: 12, gap: 10},
                task.completed && !task.undoable && styles.taskCardCompleted,
                pressed && { opacity: 0.8 },
              ]}
            >
              <MaterialCommunityIcons
                name={task.completed ? 'check-circle' : 'checkbox-blank-circle-outline'}
                size={26}
                color={task.completed ? '#10B981' : theme.colors.focusRing}
                style={styles.checkIcon}
              />

              <View style={styles.taskMeta}>
                <Text
                  style={[
                    styles.taskTitle,
                    {
                      color: task.completed ? theme.colors.textSecondary : theme.colors.textPrimary,
                      textDecorationLine: task.completed ? 'line-through' : 'none',
                    },
                  ]}
                >
                  {task.title}
                </Text>
                {task.due && (
                  <View style={styles.dueRow}>
                    <MaterialCommunityIcons name="clock-outline" size={14} color={theme.colors.textSecondary} />
                    <Text style={[styles.dueText, { color: theme.colors.textSecondary }]}>
                      {task.due}
                    </Text>
                  </View>
                )}
              </View>
              {task.completed && <View style={[styles.undoBadge, {borderColor: task.undoable ? theme.colors.focusRing : 'transparent'}]}>
                <Text style={[styles.undoText, {color: task.undoable ? theme.colors.textPrimary : theme.colors.textSecondary}]}>{task.undoable ? 'Undo' : 'Done'}</Text>
              </View>}
            </Pressable>;
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  filterPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  filterPill: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  activeFilterPill: {
    borderWidth: 1.5,
  },
  filterText: {
    fontSize: 14,
    fontWeight: '600',
  },
  statsBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statsBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scrollList: {
    flex: 1,
  },
  taskWrapper: {
    gap: 10,
  },
  taskCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    gap: 16,
    ...Platform.select({
      web: {
        cursor: 'pointer',
        transition: 'all 0.15s ease',
      } as any,
    }),
  },
  taskCardCompleted: {
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    opacity: 0.65,
  },
  checkIcon: {
    marginRight: 4,
  },
  taskMeta: {
    flex: 1,
  },
  taskTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  dueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  dueText: {
    fontSize: 13,
  },
  undoBadge: {paddingHorizontal: 12, paddingVertical: 5, borderRadius: 9, borderWidth: 1.5},
  undoText: {fontSize: 14, fontWeight: '700'},
});
