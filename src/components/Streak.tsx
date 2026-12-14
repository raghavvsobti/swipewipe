import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useState } from 'react';
import { dialogBox, dialogWrap, useLayout } from '../layout';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { actionsOf, dayKey, LEVELS, levelFor, useActivity, type Day } from '../activity';
import { useConfig } from '../config';
import { flameColor, flameTitle, GRADES, moodFor, todayFace } from '../streakStyle';
import { colors, formatBytes } from '../theme';
import { Celebration } from './Celebration';
import { GradientButton, tap } from './ui';

/** Flickering flame in the streak color. */
export function Flame({ streak, size = 28 }: { streak: number; size?: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(
      withSequence(withTiming(1, { duration: 520, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 620 })),
      -1,
    );
  }, [t]);
  const st = useAnimatedStyle(() => ({
    transform: [{ scaleY: 1 + t.value * 0.12 }, { scaleX: 1 - t.value * 0.05 }, { rotate: `${(t.value - 0.5) * 6}deg` }],
  }));
  return (
    <Animated.View style={st}>
      <Ionicons name="flame" size={size} color={flameColor(streak)} />
    </Animated.View>
  );
}

/** Home header chip: flame, streak days, today's face. */
export function StreakChip({ onPress }: { onPress: () => void }) {
  const { streak, today } = useActivity();
  const { config } = useConfig();
  const face = todayFace(streak, actionsOf(today), config.dailyGoal);
  const color = flameColor(streak);
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [styles.chip, { borderColor: color, opacity: pressed ? 0.7 : 1 }]}
    >
      <Flame streak={streak} size={20} />
      <Text style={[styles.chipNum, { color }]}>{streak}</Text>
      <Text style={styles.chipFace}>{face.emoji}</Text>
    </Pressable>
  );
}

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Month heatmap: color = how much got done, face = mood, ring = today. */
export function StreakCalendar({ onPick }: { onPick: (key: string) => void }) {
  const { days } = useActivity();
  const { config } = useConfig();
  const [offset, setOffset] = useState(0);
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7; // Monday first
  const cells = [...Array.from({ length: lead }, () => null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  const todayK = dayKey(now);
  const monthDays = Array.from({ length: daysIn }, (_, i) => days[dayKey(new Date(first.getFullYear(), first.getMonth(), i + 1))]);
  const metCount = monthDays.filter((d) => d && actionsOf(d) >= config.dailyGoal).length;

  return (
    <View style={styles.card}>
      <View style={styles.calHead}>
        <Pressable onPress={() => { tap(); setOffset(offset - 1); }} hitSlop={10} style={styles.calNav}>
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={styles.calTitle}>
            {MONTHS.at(first.getMonth())} {first.getFullYear()}
          </Text>
          <Text style={styles.calSub}>{metCount} goal days</Text>
        </View>
        <Pressable
          onPress={() => { tap(); setOffset(Math.min(0, offset + 1)); }}
          hitSlop={10}
          style={[styles.calNav, offset >= 0 && { opacity: 0.3 }]}
          disabled={offset >= 0}
        >
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.weekRow}>
        {WEEK.map((w, i) => (
          <Text key={i} style={styles.weekDay}>{w}</Text>
        ))}
      </View>
      <View style={styles.grid}>
        {cells.map((d, i) => {
          if (d === null) return <View key={`b${i}`} style={styles.cell} />;
          const k = dayKey(new Date(first.getFullYear(), first.getMonth(), d));
          const day = days[k];
          const mood = moodFor(day, config.dailyGoal);
          const future = k > todayK;
          return (
            <Animated.View key={k} entering={ZoomIn.delay(i * 12).springify()} style={styles.cell}>
              <Pressable
                disabled={future}
                onPress={() => { tap(); onPick(k); }}
                style={[
                  styles.dayBox,
                  { backgroundColor: future ? 'transparent' : mood.color },
                  k === todayK && styles.today,
                ]}
              >
                <Text style={[styles.dayNum, mood.grade >= 2 && { color: '#07070D' }, future && { color: colors.border }]}>{d}</Text>
                {!future && mood.grade > 0 && <Text style={styles.dayEmoji}>{mood.emoji}</Text>}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      <View style={styles.legend}>
        <Text style={styles.legendText}>Less</Text>
        {GRADES.map((g) => (
          <View key={g.label} style={[styles.legendBox, { backgroundColor: g.color }]} />
        ))}
        <Text style={styles.legendText}>More</Text>
      </View>
    </View>
  );
}

/** Bottom sheet with one day's numbers. */
export function DaySheet({ dayK, onClose }: { dayK: string | null; onClose: () => void }) {
  const { days } = useActivity();
  const { config } = useConfig();
  const d: Day = (dayK && days[dayK]) || { wiped: 0, kept: 0, deleted: 0, freed: 0 };
  const mood = moodFor(d, config.dailyGoal);
  const date = dayK ? new Date(`${dayK}T12:00:00`) : new Date();
  const label = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const { wide } = useLayout();
  const stats = [
    { icon: 'close-circle' as const, color: colors.del, n: String(d.wiped), label: 'Wiped' },
    { icon: 'heart' as const, color: colors.keep, n: String(d.kept), label: 'Kept' },
    { icon: 'flame' as const, color: colors.del2, n: String(d.deleted), label: 'Deleted' },
    { icon: 'cloud-done' as const, color: colors.keep2, n: formatBytes(d.freed), label: 'Freed' },
  ];
  return (
    <Modal visible={!!dayK} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <Pressable style={styles.scrim} onPress={onClose} />
      <View style={[styles.sheetWrap, wide && dialogWrap]} pointerEvents="box-none">
        <View style={[styles.sheet, wide && dialogBox]}>
          {!wide && <View style={styles.grabber} />}
          <View style={styles.sheetHead}>
            <View style={[styles.moodBubble, { backgroundColor: mood.color }]}>
              <Text style={{ fontSize: 30 }}>{mood.emoji}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Text style={[styles.sheetMood, { color: mood.grade >= 2 ? mood.color : colors.muted }]}>
                {mood.label} · {actionsOf(d)} of {config.dailyGoal} swipes
              </Text>
            </View>
          </View>
          <View style={styles.statGrid}>
            {stats.map((s, i) => (
              <Animated.View key={s.label} entering={FadeIn.delay(80 * i)} style={styles.statBox}>
                <Ionicons name={s.icon} size={22} color={s.color} />
                <Text style={styles.statNum}>{s.n}</Text>
                <Text style={styles.statLabel}>{s.label}</Text>
              </Animated.View>
            ))}
          </View>
          <GradientButton label="Close" colorsList={['#7B61FF', '#C84BFF']} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/** Animated ladder of ranks: climbed rungs glow, the current rung pulses. */
export function LevelLadder() {
  const { totalXp } = useActivity();
  const lvl = levelFor(totalXp);
  const fill = useSharedValue(0);
  const pulse = useSharedValue(1);
  useEffect(() => {
    fill.value = withDelay(200, withTiming(lvl.progress, { duration: 900, easing: Easing.out(Easing.cubic) }));
    pulse.value = withRepeat(withSequence(withTiming(1.08, { duration: 700 }), withTiming(1, { duration: 700 })), -1);
  }, [lvl.progress, fill, pulse]);
  const barStyle = useAnimatedStyle(() => ({ width: `${fill.value * 100}%` }));
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const rungs = useMemo(() => LEVELS.map((l, i) => ({ ...l, i })).reverse(), []);

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Your level</Text>
      <View style={styles.lvlHead}>
        <Animated.View style={[styles.lvlBadge, pulseStyle]}>
          <Text style={{ fontSize: 34 }}>{lvl.cur.emoji}</Text>
        </Animated.View>
        <View style={{ flex: 1 }}>
          <Text style={styles.lvlName}>
            Level {lvl.index + 1} · {lvl.cur.name}
          </Text>
          <Text style={styles.lvlXp}>
            {totalXp.toLocaleString()} XP{lvl.next ? ` · ${(lvl.next.xp - totalXp).toLocaleString()} to ${lvl.next.name}` : ' · max level'}
          </Text>
          <View style={styles.bar}>
            <Animated.View style={[styles.barFill, barStyle]}>
              <LinearGradient colors={['#FF8A3D', '#FF2E9A', '#C84BFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
          </View>
        </View>
      </View>
      <View style={styles.ladder}>
        <View style={styles.rail} />
        <View style={[styles.rail, { right: 18, left: undefined }]} />
        {rungs.map((r) => {
          const done = r.i < lvl.index;
          const here = r.i === lvl.index;
          return (
            <Animated.View key={r.name} entering={FadeIn.delay((LEVELS.length - r.i) * 50)} style={styles.rungRow}>
              <View style={[styles.rung, done && styles.rungDone, here && styles.rungHere]}>
                <Text style={[styles.rungEmoji, !done && !here && { opacity: 0.35 }]}>{r.emoji}</Text>
                <Text style={[styles.rungName, (done || here) && { color: colors.text }]}>{r.name}</Text>
                <Text style={styles.rungXp}>{r.xp.toLocaleString()} XP</Text>
                {done && <Ionicons name="checkmark-circle" size={16} color={colors.keep} />}
                {here && <Text style={styles.youTag}>YOU</Text>}
              </View>
            </Animated.View>
          );
        })}
      </View>
      <Text style={styles.xpNote}>XP: wipe 2 · keep 1 · delete 3 · each MB freed 1</Text>
    </View>
  );
}

/** Full-screen moments: daily goal met, or a new level. */
export function CelebrationHost() {
  const { celebration, dismiss, streak } = useActivity();
  const { config } = useConfig();
  const scale = useSharedValue(0.4);
  const rise = useSharedValue(40);
  useEffect(() => {
    if (!celebration) return;
    scale.value = 0.4;
    rise.value = 40;
    scale.value = withSpring(1, { damping: 8, stiffness: 120 });
    rise.value = withSpring(0, { damping: 12 });
  }, [celebration, scale, rise]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }, { translateY: rise.value }] }));
  if (!celebration) return null;

  const lvl = celebration.kind === 'level' ? LEVELS.at(celebration.index) : null;
  const color = celebration.kind === 'streak' ? flameColor(streak) : colors.gold;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.celebrate}>
        {config.confetti && <Celebration bytes={0} count={0} onDone={dismiss} piecesOnly />}
        <Animated.View style={[styles.celebrateCard, pop, { borderColor: color }]}>
          {celebration.kind === 'streak' ? (
            <>
              <Flame streak={celebration.days} size={96} />
              <Text style={[styles.celebrateBig, { color }]}>{celebration.days}</Text>
              <Text style={styles.celebrateTitle}>day streak!</Text>
              <Text style={styles.celebrateSub}>
                Goal done for today. {flameTitle(celebration.days)} level flame. Come back tomorrow to keep it burning.
              </Text>
            </>
          ) : (
            <>
              <Text style={{ fontSize: 80 }}>{lvl?.emoji}</Text>
              <Text style={styles.levelUp}>LEVEL UP</Text>
              <Text style={styles.celebrateTitle}>
                Level {celebration.index + 1}: {lvl?.name}
              </Text>
              <Text style={styles.celebrateSub}>You keep getting more organized. Your phone thanks you.</Text>
            </>
          )}
          <GradientButton label="Keep going" icon="flash" colorsList={['#FF8A3D', '#FF2E9A']} onPress={dismiss} style={{ alignSelf: 'stretch', marginTop: 20 }} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
  },
  chipNum: { fontSize: 16, fontWeight: '900' },
  chipFace: { fontSize: 16 },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 16, borderWidth: 1, borderColor: colors.border },
  cardTitle: { color: colors.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginBottom: 12, textTransform: 'uppercase' },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  calNav: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  calTitle: { color: colors.text, fontSize: 17, fontWeight: '900' },
  calSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  weekRow: { flexDirection: 'row' },
  weekDay: { width: `${100 / 7}%`, textAlign: 'center', color: colors.muted, fontSize: 11, fontWeight: '800', marginBottom: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  dayBox: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 2, borderColor: '#fff' },
  dayNum: { color: colors.text, fontSize: 12, fontWeight: '800' },
  dayEmoji: { fontSize: 11, marginTop: -1 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 10 },
  legendBox: { width: 14, height: 14, borderRadius: 4 },
  legendText: { color: colors.muted, fontSize: 10, marginHorizontal: 2 },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.bg2,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 36,
    borderWidth: 1,
    borderColor: colors.border,
  },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, alignSelf: 'center', marginBottom: 16 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  moodBubble: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { color: colors.text, fontSize: 19, fontWeight: '900' },
  sheetMood: { fontSize: 13, fontWeight: '700', marginTop: 4 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  statBox: {
    width: '47%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statNum: { color: colors.text, fontSize: 24, fontWeight: '900' },
  statLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  lvlHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  lvlBadge: {
    width: 70,
    height: 70,
    borderRadius: 22,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.gold,
  },
  lvlName: { color: colors.text, fontSize: 17, fontWeight: '900' },
  lvlXp: { color: colors.muted, fontSize: 12, marginTop: 3 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.surface2, marginTop: 10, overflow: 'hidden' },
  barFill: { height: 10, borderRadius: 5, overflow: 'hidden' },
  ladder: { marginTop: 18, paddingVertical: 4 },
  rail: { position: 'absolute', left: 18, top: 0, bottom: 0, width: 4, borderRadius: 2, backgroundColor: colors.surface2 },
  rungRow: { paddingVertical: 4 },
  rung: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rungDone: { borderColor: 'rgba(0,245,160,0.4)' },
  rungHere: { borderColor: colors.gold, borderWidth: 2, backgroundColor: 'rgba(255,209,102,0.08)' },
  rungEmoji: { fontSize: 20 },
  rungName: { flex: 1, color: colors.muted, fontWeight: '800', fontSize: 14 },
  rungXp: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  youTag: { color: '#07070D', backgroundColor: colors.gold, fontSize: 10, fontWeight: '900', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  xpNote: { color: colors.muted, fontSize: 11, marginTop: 10, textAlign: 'center' },
  celebrate: { flex: 1, backgroundColor: 'rgba(7,7,13,0.9)', alignItems: 'center', justifyContent: 'center' },
  celebrateCard: {
    width: '84%',
    maxWidth: 440,
    alignItems: 'center',
    padding: 28,
    borderRadius: 32,
    backgroundColor: colors.surface,
    borderWidth: 2,
  },
  celebrateBig: { fontSize: 72, fontWeight: '900', marginTop: -6 },
  celebrateTitle: { color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center' },
  celebrateSub: { color: colors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  levelUp: { color: colors.gold, fontSize: 14, fontWeight: '900', letterSpacing: 4, marginTop: 8 },
});
