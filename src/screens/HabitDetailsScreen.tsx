import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  Share,
  Keyboard,
  type LayoutChangeEvent,
} from 'react-native';
import { appAlert } from '../services/alertService';
import { Text } from '../components/common/AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import dayjs from 'dayjs';
import { useTheme } from '../theme/ThemeContext';
import { useHabitStore } from '../store/useHabitStore';
import { useShallow } from 'zustand/react/shallow';
import { fetchCheckinsForHabit } from '../services/database';
import type { HabitCheckin } from '../types/habit';
import { Header } from '../components/common/Header';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { ProgressBar } from '../components/common/ProgressBar';
import { HabitHeatmap } from '../components/details/HabitHeatmap';
import { HabitStatGrid } from '../components/details/HabitStatGrid';
import { StreakMilestoneCard } from '../components/details/StreakMilestoneCard';
import { HabitConsistencyCard } from '../components/details/HabitConsistencyCard';
import { HabitNotesSection } from '../components/details/HabitNotesSection';
import { QuickQuantityModal } from '../components/home/QuickQuantityModal';
import {
  calculateHabitStats,
  getHabitCategory,
  getHabitStreakStatus,
  calculateStreakMilestone,
  calculateHabitConsistencyPattern,
  formatHabitStatsForShare,
  getHabitCheckinNotes,
  formatArabicDate,
  exportSingleHabitToCsv,
  calculateTotalLoggedUnits,
  formatHabitFrequencyLabel,
  isQuantitativeHabit,
  toArabicNumerals,
} from '../utils/habitUtils';
import { exportCsvViaShare } from '../services/backupService';

interface HabitDetailsScreenProps {
  route: any;
  navigation: any;
}

export const HabitDetailsScreen: React.FC<HabitDetailsScreenProps> = ({ route, navigation }) => {
  const insets = useSafeAreaInsets();
  const { theme, spacing, radius, typography, touchTarget } = useTheme();
  const {
    habits,
    checkins,
    toggleCheckin,
    incrementCheckin,
    decrementCheckin,
    updateCheckinNote,
    deleteCheckinNote,
    setHabitCount,
    toggleHabitActive,
    deleteHabit,
    archiveHabit,
    restoreHabit,
    togglePinHabit,
  } = useHabitStore(
    useShallow((state) => ({
      habits: state.habits,
      checkins: state.checkins,
      toggleCheckin: state.toggleCheckin,
      incrementCheckin: state.incrementCheckin,
      decrementCheckin: state.decrementCheckin,
      setHabitCount: state.setHabitCount,
      updateCheckinNote: state.updateCheckinNote,
      deleteCheckinNote: state.deleteCheckinNote,
      toggleHabitActive: state.toggleHabitActive,
      deleteHabit: state.deleteHabit,
      archiveHabit: state.archiveHabit,
      restoreHabit: state.restoreHabit,
      togglePinHabit: state.togglePinHabit,
    }))
  );

  const habitId = route.params?.habitId;
  const habit = habits.find((h) => h.id === habitId);

  const todayStr = dayjs().format('YYYY-MM-DD');
  const initialDate = route.params?.date as string | undefined;
  const [selectedDate, setSelectedDate] = useState<string>(
    initialDate && dayjs(initialDate).isValid() ? initialDate : todayStr
  );
  const [isQuantityModalVisible, setIsQuantityModalVisible] = useState(false);
  const [habitHistoricalCheckins, setHabitHistoricalCheckins] = useState<HabitCheckin[]>([]);

  const targetHabitId = habit?.id ?? '';

  const activeCheckin = useMemo(
    () =>
      targetHabitId
        ? checkins.find((c) => c.habitId === targetHabitId && c.date === selectedDate)
        : undefined,
    [checkins, targetHabitId, selectedDate]
  );

  useEffect(() => {
    if (!targetHabitId) return;
    let isMounted = true;
    fetchCheckinsForHabit(targetHabitId).then((records) => {
      if (isMounted) {
        setHabitHistoricalCheckins(records);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [targetHabitId]);

  // Merge full historical database checkins with live store checkins for instant reactivity
  const effectiveHabitCheckins = useMemo(() => {
    if (!targetHabitId) return [];
    const map = new Map<string, HabitCheckin>();
    for (let i = 0; i < habitHistoricalCheckins.length; i++) {
      const c = habitHistoricalCheckins[i];
      map.set(c.date, c);
    }
    for (let i = 0; i < checkins.length; i++) {
      const c = checkins[i];
      if (c.habitId === targetHabitId) {
        map.set(c.date, c);
      }
    }
    return Array.from(map.values());
  }, [habitHistoricalCheckins, checkins, targetHabitId]);

  const completedDates = useMemo(
    () => new Set(effectiveHabitCheckins.filter((c) => c.completed).map((c) => c.date)),
    [effectiveHabitCheckins]
  );

  const stats = useMemo(
    () => (habit ? calculateHabitStats(habit, effectiveHabitCheckins) : null),
    [habit, effectiveHabitCheckins]
  );

  const totalLoggedUnits = useMemo(
    () => (targetHabitId ? calculateTotalLoggedUnits(targetHabitId, effectiveHabitCheckins) : 0),
    [targetHabitId, effectiveHabitCheckins]
  );

  const category = useMemo(() => (habit ? getHabitCategory(habit.icon) : null), [habit]);

  const streakStatus = useMemo(
    () => (habit ? getHabitStreakStatus(habit, effectiveHabitCheckins, selectedDate) : null),
    [habit, effectiveHabitCheckins, selectedDate]
  );

  const milestoneInfo = useMemo(
    () => calculateStreakMilestone(stats?.currentStreak ?? 0),
    [stats?.currentStreak]
  );

  const consistencyPattern = useMemo(
    () =>
      habit ? calculateHabitConsistencyPattern(habit, effectiveHabitCheckins, todayStr) : null,
    [habit, effectiveHabitCheckins, todayStr]
  );

  const allHabitNotes = useMemo(
    () => (targetHabitId ? getHabitCheckinNotes(effectiveHabitCheckins, targetHabitId) : []),
    [effectiveHabitCheckins, targetHabitId]
  );

  const handleShare = useCallback(async () => {
    if (!habit || !stats) return;
    try {
      const latestNote = allHabitNotes.length > 0 ? allHabitNotes[0].note : undefined;
      const shareMessage = formatHabitStatsForShare(habit, stats, milestoneInfo, latestNote);
      await Share.share({ message: shareMessage });
    } catch {
      // Gracefully handle dismissed share dialog
    }
  }, [habit, stats, milestoneInfo, allHabitNotes]);

  const handleExportCsv = useCallback(async () => {
    if (!habit) return;
    try {
      const csv = exportSingleHabitToCsv(habit, effectiveHabitCheckins);
      const success = await exportCsvViaShare(csv, `سجل عادة - ${habit.name}`);
      if (!success) {
        appAlert('تنبيه', 'تعذر فتح نافذة مشاركة الملف، يرجى المحاولة لاحقًا.');
      }
    } catch {
      appAlert('خطأ', 'حدث خطأ أثناء إعداد ملف التصدير.');
    }
  }, [habit, effectiveHabitCheckins]);

  // The app draws edge-to-edge, so Android does not shrink the window when the
  // keyboard opens and the note field would sit behind it. Pad the scroll
  // content by the keyboard height and scroll the notes section into view when
  // its field gets focus.
  const scrollRef = useRef<ScrollView>(null);
  const notesSectionY = useRef(0);
  const pendingNotesScroll = useRef(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const scrollToNotes = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, notesSectionY.current - spacing.base),
      animated: true,
    });
  }, [spacing.base]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      setKeyboardHeight(event.endCoordinates.height);
      if (pendingNotesScroll.current) {
        pendingNotesScroll.current = false;
        // Scroll again once the keyboard padding is laid out.
        requestAnimationFrame(scrollToNotes);
      }
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollToNotes]);

  const handleNotesComposerFocus = useCallback(() => {
    pendingNotesScroll.current = true;
    scrollToNotes();
  }, [scrollToNotes]);

  const handleNotesLayout = useCallback((event: LayoutChangeEvent) => {
    notesSectionY.current = event.nativeEvent.layout.y;
  }, []);

  if (!habit || !stats || !category || !streakStatus || !consistencyPattern) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Header title="تفاصيل العادة" onBackPress={() => navigation.goBack()} />
        <View style={styles.notFoundCenter}>
          <Text style={[typography.body, { color: theme.textSecondary }]}>
            لم يتم العثور على العادة
          </Text>
        </View>
      </View>
    );
  }

  const isArchived = Boolean(habit.archivedAt);
  const isViewingToday = selectedDate === todayStr;
  const activeCount = activeCheckin ? activeCheckin.count : 0;
  const isCompletedOnDate = Boolean(activeCheckin?.completed);

  const handleArchiveConfirm = () => {
    appAlert(
      'أرشفة العادة',
      `هل تريد نقل عادة "${habit.name}" إلى الأرشيف؟ سيتم إيقاف التذكيرات مع الاحتفاظ بكافة السجلات والإحصائيات.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'أرشفة',
          onPress: async () => {
            navigation.goBack();
            await archiveHabit(habit.id, true);
          },
        },
      ]
    );
  };

  const handleRestore = async () => {
    await restoreHabit(habit.id);
  };

  const handleDeleteConfirm = () => {
    appAlert(
      'حذف العادة',
      `هل أنت متأكد من حذف عادة "${habit.name}" نهائيًا؟ سيتم حذف كافة السجلات التابعة لها ولا يمكن التراجع.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف نهائي',
          style: 'destructive',
          onPress: async () => {
            navigation.goBack();
            await deleteHabit(habit.id);
          },
        },
      ]
    );
  };

  const habitColor = habit.color || theme.primary;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Header
        title="التفاصيل"
        subtitle={habit.name}
        onBackPress={() => navigation.goBack()}
        rightAction={
          <View style={styles.headerRightActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={habit.isPinned ? 'إلغاء تثبيت العادة' : 'تثبيت العادة في البداية'}
              onPress={() => togglePinHabit(habit.id)}
              style={({ pressed }) => [
                styles.headerActionBtn,
                {
                  minWidth: touchTarget,
                  minHeight: touchTarget,
                  opacity: pressed ? 0.6 : 1,
                  marginLeft: 4,
                },
              ]}
            >
              <Ionicons
                name={habit.isPinned ? 'pin' : 'pin-outline'}
                size={20}
                color={habit.isPinned ? theme.primary : theme.text}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="مشاركة إنجاز العادة"
              onPress={handleShare}
              style={({ pressed }) => [
                styles.headerActionBtn,
                {
                  minWidth: touchTarget,
                  minHeight: touchTarget,
                  opacity: pressed ? 0.6 : 1,
                  marginLeft: 4,
                },
              ]}
            >
              <Ionicons name="share-social-outline" size={20} color={theme.text} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تعديل العادة"
              onPress={() => navigation.navigate('AddEditHabit', { habitId: habit.id })}
              style={({ pressed }) => [
                styles.headerActionBtn,
                {
                  minWidth: touchTarget,
                  minHeight: touchTarget,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons name="pencil-outline" size={20} color={theme.text} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.base,
          paddingBottom: insets.bottom + 40 + keyboardHeight,
        }}
      >
        {/* Archived Banner if applicable */}
        {isArchived ? (
          <View
            style={[
              styles.archivedBanner,
              {
                backgroundColor: theme.cardSecondary,
                borderColor: theme.border,
                marginBottom: spacing.sm,
              },
            ]}
          >
            <Ionicons name="archive-outline" size={18} color={theme.textSecondary} />
            <Text
              style={[
                typography.sub,
                { color: theme.textSecondary, marginRight: 8, flex: 1, textAlign: 'right' },
              ]}
            >
              هذه العادة في الأرشيف (تم إيقاف تذكيراتها اليومية)
            </Text>
          </View>
        ) : null}

        {/* Habit Summary Card */}
        <Card style={[styles.heroCard, { marginBottom: spacing.base }]}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroTitles}>
              <View
                style={{
                  flexDirection: 'row-reverse',
                  alignItems: 'center',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <Text style={[typography.h2, { color: theme.text, textAlign: 'right' }]}>
                  {habit.name}
                </Text>
                <View
                  style={[
                    styles.categoryTag,
                    {
                      backgroundColor: theme.cardSecondary,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      typography.caption,
                      { color: theme.textSecondary, fontSize: 11, fontWeight: '600' },
                    ]}
                  >
                    {category}
                  </Text>
                </View>
              </View>
              {habit.description ? (
                <Text
                  style={[
                    typography.sub,
                    { color: theme.textSecondary, marginTop: 4, textAlign: 'right' },
                  ]}
                >
                  {habit.description}
                </Text>
              ) : null}

              <Text
                style={[
                  typography.caption,
                  { color: theme.textMuted, marginTop: 6, textAlign: 'right' },
                ]}
              >
                {formatHabitFrequencyLabel(habit)}
                {' • '}
                الهدف: {toArabicNumerals(habit.targetCount)} {habit.unit}
                {isArchived ? ' • مؤرشفة' : !habit.isActive ? ' • متوقفة مؤقتًا' : ''}
              </Text>
            </View>

            <View style={styles.heroIconSide}>
              <View
                style={[
                  styles.heroIconBox,
                  {
                    backgroundColor: habit.color ? `${habit.color}18` : theme.cardSecondary,
                    borderRadius: radius.md,
                  },
                ]}
              >
                <Ionicons
                  name={(habit.icon as any) || 'ellipse-outline'}
                  size={26}
                  color={habit.color || theme.text}
                />
              </View>
            </View>
          </View>

          {/* Date Viewing Indicator (when inspecting past date) */}
          {!isViewingToday && (
            <View
              style={[
                styles.dateViewingBadge,
                {
                  backgroundColor: theme.cardSecondary,
                  borderColor: theme.border,
                  borderRadius: radius.md,
                },
              ]}
            >
              <View style={{ flexDirection: 'row-reverse', alignItems: 'center' }}>
                <Ionicons name="calendar-outline" size={15} color={theme.primary} />
                <Text
                  style={[
                    typography.caption,
                    { color: theme.text, marginRight: 6, fontWeight: '600' },
                  ]}
                >
                  سجل تاريخ: {formatArabicDate(selectedDate)}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="العودة لتاريخ اليوم"
                onPress={() => setSelectedDate(todayStr)}
                style={({ pressed }) => [
                  styles.returnTodayBtn,
                  {
                    backgroundColor: theme.primaryLight,
                    borderRadius: radius.sm,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: theme.primary, fontWeight: '600', fontSize: 11 },
                  ]}
                >
                  العودة لتاريخ اليوم
                </Text>
              </Pressable>
            </View>
          )}

          {/* Clean Date Check Toggle (if not archived) */}
          {!isArchived ? (
            isQuantitativeHabit(habit) ? (
              <View
                style={{
                  marginTop: spacing.md,
                  paddingTop: spacing.sm,
                  borderTopWidth: 1,
                  borderTopColor: theme.border,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row-reverse',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 6,
                  }}
                >
                  <Text style={[typography.subMedium, { color: theme.text }]}>
                    {isViewingToday ? 'إنجاز اليوم' : `إنجاز ${formatArabicDate(selectedDate)}`}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      {
                        color: isCompletedOnDate
                          ? habit.color || theme.primary
                          : theme.textSecondary,
                        fontWeight: isCompletedOnDate ? '700' : '500',
                      },
                    ]}
                  >
                    {activeCount} من {habit.targetCount} {habit.unit} (
                    {Math.min(100, Math.round((activeCount / habit.targetCount) * 100))}%)
                  </Text>
                </View>

                <View style={{ marginBottom: spacing.sm }}>
                  <ProgressBar
                    progress={Math.min(100, Math.max(0, (activeCount / habit.targetCount) * 100))}
                    height={5}
                    color={habit.color || theme.primary}
                  />
                </View>

                <View style={{ flexDirection: 'row-reverse', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      title={
                        isCompletedOnDate
                          ? `تعديل الكمية (${activeCount} ${habit.unit})`
                          : activeCount > 0
                            ? `متابعة التسجيل (${activeCount}/${habit.targetCount})`
                            : 'تسجيل كمية اليوم'
                      }
                      iconName="create-outline"
                      variant={isCompletedOnDate ? 'outline' : 'primary'}
                      style={
                        isCompletedOnDate
                          ? {
                              borderColor: habitColor,
                              backgroundColor: theme.isDark ? `${habitColor}22` : `${habitColor}14`,
                            }
                          : {
                              backgroundColor: habitColor,
                              borderColor: habitColor,
                            }
                      }
                      textStyle={{
                        color: isCompletedOnDate ? habitColor : '#FFFFFF',
                        fontWeight: '600',
                      }}
                      iconColor={isCompletedOnDate ? habitColor : '#FFFFFF'}
                      onPress={() => setIsQuantityModalVisible(true)}
                    />
                  </View>

                  <View
                    style={{
                      flexDirection: 'row-reverse',
                      alignItems: 'center',
                      marginRight: 8,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="زيادة إنجاز التاريخ المحدد"
                      onPress={() => incrementCheckin(habit.id, selectedDate)}
                      style={({ pressed }) => [
                        styles.stepperBtn,
                        {
                          backgroundColor: theme.cardSecondary,
                          borderColor: theme.border,
                          opacity: pressed ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="add" size={20} color={theme.text} />
                    </Pressable>

                    <Pressable
                      disabled={activeCount <= 0}
                      accessibilityRole="button"
                      accessibilityLabel="إنقاص إنجاز التاريخ المحدد"
                      onPress={() => decrementCheckin(habit.id, selectedDate)}
                      style={({ pressed }) => [
                        styles.stepperBtn,
                        {
                          backgroundColor: theme.cardSecondary,
                          borderColor: theme.border,
                          marginRight: 6,
                          opacity: activeCount <= 0 ? 0.3 : pressed ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Ionicons name="remove" size={20} color={theme.text} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : (
              <View style={{ marginTop: spacing.md }}>
                <Button
                  title={
                    isCompletedOnDate
                      ? isViewingToday
                        ? 'مكتملة اليوم'
                        : 'مكتملة بهذا التاريخ'
                      : isViewingToday
                        ? 'تسجيل إنجاز اليوم'
                        : 'تسجيل إنجاز لهذا التاريخ'
                  }
                  iconName={isCompletedOnDate ? 'checkmark-circle' : 'checkmark-outline'}
                  variant={isCompletedOnDate ? 'outline' : 'primary'}
                  style={
                    isCompletedOnDate
                      ? {
                          borderColor: habitColor,
                          backgroundColor: theme.isDark ? `${habitColor}22` : `${habitColor}14`,
                        }
                      : {
                          backgroundColor: habitColor,
                          borderColor: habitColor,
                        }
                  }
                  textStyle={{
                    color: isCompletedOnDate ? habitColor : '#FFFFFF',
                    fontWeight: '600',
                  }}
                  iconColor={isCompletedOnDate ? habitColor : '#FFFFFF'}
                  onPress={() => toggleCheckin(habit.id, selectedDate)}
                />
              </View>
            )
          ) : null}

          {streakStatus.status !== 'pending' && (
            <View
              style={[
                styles.streakStatusCard,
                {
                  backgroundColor:
                    streakStatus.status === 'completed'
                      ? habit.color
                        ? theme.isDark
                          ? `${habit.color}22`
                          : `${habit.color}14`
                        : theme.primaryLight
                      : theme.cardSecondary,
                  borderColor:
                    streakStatus.status === 'completed'
                      ? habit.color
                        ? theme.isDark
                          ? `${habit.color}45`
                          : `${habit.color}35`
                        : theme.primary
                      : theme.border,
                  borderRadius: radius.md,
                  marginTop: spacing.md,
                },
              ]}
            >
              <Ionicons
                name={streakStatus.iconName as any}
                size={18}
                color={
                  streakStatus.status === 'completed'
                    ? habit.color || theme.primary
                    : theme.textSecondary
                }
                style={{ marginLeft: 8 }}
              />
              <Text
                style={[
                  typography.caption,
                  {
                    color:
                      streakStatus.status === 'completed'
                        ? habit.color || theme.primary
                        : theme.textSecondary,
                    fontWeight: '600',
                    flex: 1,
                    textAlign: 'right',
                  },
                ]}
              >
                {streakStatus.message}
              </Text>
            </View>
          )}
        </Card>

        {/* 4 Stats Grid */}
        <HabitStatGrid
          stats={stats}
          habitColor={habit.color}
          unit={habit.unit}
          totalLoggedUnits={isQuantitativeHabit(habit) ? totalLoggedUnits : undefined}
          frequency={habit.frequency}
        />

        {/* Behavioral Psychology Streak Milestone Tier */}
        <StreakMilestoneCard
          milestoneInfo={milestoneInfo}
          habitColor={habit.color}
          frequency={habit.frequency}
        />

        {/* Daily Reflection Notes & Habit Diary */}
        <View onLayout={handleNotesLayout}>
          <HabitNotesSection
            habit={habit}
            selectedDate={selectedDate}
            currentCheckin={activeCheckin}
            allNotes={allHabitNotes}
            onSaveNote={async (date, note) => {
              await updateCheckinNote(habit.id, date, note);
            }}
            onDeleteNote={async (date) => {
              await deleteCheckinNote(habit.id, date);
            }}
            onComposerFocus={handleNotesComposerFocus}
          />
        </View>

        {/* Day-of-Week Consistency Pattern */}
        <HabitConsistencyCard consistencyPattern={consistencyPattern} habitColor={habit.color} />

        {/* Heatmap Calendar */}
        <HabitHeatmap
          habit={habit}
          checkins={checkins}
          completedDates={completedDates}
          habitColor={habit.color}
          createdAt={habit.createdAt}
          selectedDate={selectedDate}
          onSelectDate={(dateStr) => {
            if (selectedDate === dateStr) {
              if (!isArchived) {
                toggleCheckin(habit.id, dateStr);
              }
            } else {
              setSelectedDate(dateStr);
            }
          }}
          onToggleDate={(dateStr) => {
            if (!isArchived) {
              setSelectedDate(dateStr);
              toggleCheckin(habit.id, dateStr);
            }
          }}
          readOnly={isArchived}
        />

        {/* Quiet Actions */}
        <View style={styles.actionsContainer}>
          {isArchived ? (
            <>
              <Button
                title="استعادة العادة من الأرشيف"
                iconName="arrow-undo-outline"
                variant="primary"
                onPress={handleRestore}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title="نسخ كعادة جديدة نشطة"
                iconName="copy-outline"
                variant="outline"
                onPress={() => navigation.navigate('AddEditHabit', { duplicateFromId: habit.id })}
                style={{ marginBottom: spacing.sm }}
              />
            </>
          ) : (
            <>
              <Button
                title={habit.isPinned ? 'إلغاء تثبيت العادة' : 'تثبيت العادة في البداية'}
                iconName={habit.isPinned ? 'pin-outline' : 'pin'}
                variant="outline"
                onPress={() => togglePinHabit(habit.id)}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title="تكرار العادة كعادة جديدة"
                iconName="copy-outline"
                variant="outline"
                onPress={() => navigation.navigate('AddEditHabit', { duplicateFromId: habit.id })}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title={habit.isActive ? 'إيقاف مؤقت للعادة' : 'استئناف العادة'}
                iconName={habit.isActive ? 'pause-outline' : 'play-outline'}
                variant="outline"
                onPress={() => toggleHabitActive(habit.id)}
                style={{ marginBottom: spacing.sm }}
              />
              <Button
                title="أرشفة العادة"
                iconName="archive-outline"
                variant="outline"
                onPress={handleArchiveConfirm}
                style={{ marginBottom: spacing.sm }}
              />
            </>
          )}

          <Button
            title="تصدير سجل العادة والملاحظات (CSV)"
            iconName="download-outline"
            variant="outline"
            onPress={handleExportCsv}
            style={{ marginBottom: spacing.sm }}
          />

          <Button
            title={isArchived ? 'حذف نهائي للعادة' : 'حذف العادة'}
            iconName="trash-outline"
            variant="destructive"
            onPress={handleDeleteConfirm}
          />
        </View>
      </ScrollView>

      {/* Quick Quantity Input Modal */}
      <QuickQuantityModal
        visible={isQuantityModalVisible}
        habit={habit}
        date={selectedDate}
        currentCount={activeCount}
        onClose={() => setIsQuantityModalVisible(false)}
        onSave={async (count) => {
          await setHabitCount(habit.id, count, selectedDate);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  notFoundCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightActions: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
  },
  headerActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEditBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    padding: 16,
  },
  heroTopRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
  },
  heroTitles: {
    flex: 1,
    paddingLeft: 12,
  },
  heroIconSide: {
    paddingTop: 2,
  },
  heroIconBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsContainer: {
    marginTop: 4,
  },
  archivedBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  stepperBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  streakStatusCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  dateViewingBadge: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    marginTop: 12,
  },
  returnTodayBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
});
