import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Columns, useLayout } from '../layout';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { actionsOf, useActivity } from '../activity';
import { DaySheet, Flame, LevelLadder, StreakCalendar } from '../components/Streak';
import { tap } from '../components/ui';
import { useConfig } from '../config';
import { flameColor, flameTitle, todayFace } from '../streakStyle';
import { colors, formatBytes } from '../theme';

/** Streak, today's goal, calendar heatmap and the level ladder. */
export function Progress({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const { wide, content } = useLayout();
  const a = useActivity();
  const { config } = useConfig();
  const [pick, setPick] = useState<string | null>(null);
  const done = actionsOf(a.today);
  const goal = config.dailyGoal;
  const face = todayFace(a.streak, done, goal);
  const color = flameColor(a.streak);

  const fill = useSharedValue(0);
  useEffect(() => {
    fill.value = withTiming(Math.min(1, done / goal), { duration: 900, easing: Easing.out(Easing.cubic) });
  }, [done, goal, fill]);
  const barStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));

  const avg = a.activeDays ? Math.round((a.totals.wiped + a.totals.kept) / a.activeDays) : 0;
  const stats = [
    { label: 'Wiped', value: a.totals.wiped.toLocaleString(), icon: 'close-circle' as const, c: colors.del },
    { label: 'Kept', value: a.totals.kept.toLocaleString(), icon: 'heart' as const, c: colors.keep },
    { label: 'Deleted', value: a.totals.deleted.toLocaleString(), icon: 'trash' as const, c: colors.del2 },
    { label: 'Freed', value: formatBytes(a.totals.freed), icon: 'cloud-done' as const, c: colors.keep2 },
    { label: 'Active days', value: String(a.activeDays), icon: 'calendar' as const, c: colors.accent },
    { label: 'Swipes per day', value: String(avg), icon: 'speedometer' as const, c: colors.gold },
  ];

  return (
    <View style={[styles.root, { paddingTop: insets.top + (wide ? 18 : 8) }]}>
      <View style={[styles.header, wide && { paddingHorizontal: 28 }]}>
        {!wide && (
        <Pressable onPress={() => { tap(); onBack(); }} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        )}
        <Text style={styles.title}>Progress</Text>
      </View>

      <ScrollView contentContainerStyle={[{ padding: 16, gap: 14, paddingBottom: insets.bottom + 30 }, wide && styles.page, wide && content < 820 && { maxWidth: 640 }]}>
        <Columns n={wide && content >= 820 ? 2 : 1} gap={16}>
        <Animated.View entering={FadeInDown.springify()}>
          <LinearGradient colors={['#2A1406', '#1A0B1E']} style={[styles.hero, { borderColor: color }]}>
            <View style={styles.heroRow}>
              <Flame streak={a.streak} size={72} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.streakNum, { color }]}>{a.streak}</Text>
                <Text style={styles.streakLabel}>day streak · {flameTitle(a.streak)}</Text>
              </View>
              <View style={styles.faceBox}>
                <Text style={{ fontSize: 34 }}>{face.emoji}</Text>
                <Text style={styles.faceLabel}>{face.label}</Text>
              </View>
            </View>
            <View style={styles.goalRow}>
              <Text style={styles.goalText}>
                Today {Math.min(done, goal)} / {goal}
              </Text>
              <Text style={styles.best}>Best {a.best} days</Text>
            </View>
            <View style={styles.bar}>
              <Animated.View style={[styles.barFill, barStyle]}>
                <LinearGradient colors={['#FF8A3D', '#FF2E9A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
              </Animated.View>
            </View>
            <Text style={styles.hint}>
              {a.todayDone ? 'Goal met. Your flame is safe until tomorrow.' : `Swipe ${goal - Math.min(done, goal)} more today to keep the flame alive.`}
            </Text>
          </LinearGradient>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).springify()}>
          <StreakCalendar onPick={setPick} />
        </Animated.View>

        {config.levels && (
          <Animated.View entering={FadeInDown.delay(160).springify()}>
            <LevelLadder />
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(240).springify()} style={styles.statGrid}>
          {stats.map((s) => (
            <View key={s.label} style={styles.stat}>
              <Ionicons name={s.icon} size={20} color={s.c} />
              <Text style={styles.statValue}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </Animated.View>
        </Columns>
      </ScrollView>

      <DaySheet dayK={pick} onClose={() => setPick(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 28, fontWeight: '900' },
  page: { padding: 28, paddingTop: 20, width: '100%', maxWidth: 1180 },
  hero: { borderRadius: 28, padding: 18, borderWidth: 1.5 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  streakNum: { fontSize: 56, fontWeight: '900', lineHeight: 60 },
  streakLabel: { color: colors.text, fontSize: 14, fontWeight: '800' },
  faceBox: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 18, padding: 10, minWidth: 84 },
  faceLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', marginTop: 2, textAlign: 'center' },
  goalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  goalText: { color: colors.text, fontWeight: '800' },
  best: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  bar: { height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 8, overflow: 'hidden' },
  barFill: { height: 12, borderRadius: 6, overflow: 'hidden' },
  hint: { color: colors.muted, fontSize: 12, marginTop: 10 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    width: '31%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: { color: colors.text, fontSize: 18, fontWeight: '900' },
  statLabel: { color: colors.muted, fontSize: 11, fontWeight: '700' },
});
