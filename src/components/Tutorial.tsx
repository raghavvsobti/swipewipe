import { IS_PLAY } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeInRight,
  FadeOutLeft,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gradients } from '../theme';
import { Flame } from './Streak';
import { GradientButton, tap } from './ui';

type Demo = 'welcome' | 'left' | 'right' | 'up' | 'tap' | 'organize' | 'trash' | 'streak';

const STEPS: { demo: Demo; title: string; text: string }[] = [
  { demo: 'welcome', title: 'Welcome to SwipeWipe', text: IS_PLAY ? 'Clean your gallery one card at a time. This takes 30 seconds.' : 'Clean your gallery and files one card at a time. This takes 30 seconds.' },
  { demo: 'left', title: 'Swipe left to wipe', text: 'The card goes to the trash. Nothing gets deleted until you empty it.' },
  { demo: 'right', title: 'Swipe right to keep', text: 'Kept cards never show up again.' },
  { demo: 'up', title: 'Swipe up to favorite', text: 'Favorites live in your Library.' },
  { demo: 'tap', title: 'Tap to see it all', text: 'Open the full photo, zoom in, play videos, or flip with Prev and Next.' },
  { demo: 'organize', title: 'Organize in one tap', text: 'The folder button adds categories, moves to phone albums, shares or opens it.' },
  { demo: 'trash', title: 'Trash and undo', text: 'Changed your mind? Undo, or restore from the trash before you delete.' },
  { demo: 'streak', title: 'Build a streak', text: 'Hit your daily goal to grow your flame and climb the level ladder.' },
];

const loop = (seq: number) => withRepeat(seq, -1);

function DemoCard({ children, label }: { children?: React.ReactNode; label?: string }) {
  return (
    <LinearGradient colors={['#2B2B55', '#5A2A6E', '#8A2E55']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
      <Ionicons name="image" size={56} color="rgba(255,255,255,0.85)" />
      {!!label && <Text style={styles.cardLabel}>{label}</Text>}
      {children}
    </LinearGradient>
  );
}

function Finger({ style }: { style: object }) {
  return (
    <Animated.View style={[styles.finger, style]} pointerEvents="none">
      <Ionicons name="hand-left" size={44} color="#fff" />
    </Animated.View>
  );
}

function SwipeDemo({ dir }: { dir: 'left' | 'right' | 'up' }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = loop(
      withSequence(
        withDelay(300, withTiming(1, { duration: 750, easing: Easing.out(Easing.cubic) })),
        withDelay(400, withTiming(0, { duration: 0 })),
      ),
    );
  }, [p]);
  const card = useAnimatedStyle(() => {
    const x = dir === 'left' ? -170 : dir === 'right' ? 170 : 0;
    const y = dir === 'up' ? -200 : 0;
    return {
      opacity: interpolate(p.value, [0, 0.8, 1], [1, 1, 0]),
      transform: [
        { translateX: x * p.value },
        { translateY: y * p.value },
        { rotate: `${(dir === 'left' ? -18 : dir === 'right' ? 18 : 0) * p.value}deg` },
      ],
    };
  });
  const stamp = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 0.3], [0, 1], 'clamp') }));
  const finger = useAnimatedStyle(() => {
    const x = dir === 'left' ? -120 : dir === 'right' ? 120 : 0;
    const y = dir === 'up' ? -150 : 0;
    return { transform: [{ translateX: 20 + x * p.value }, { translateY: 60 + y * p.value }], opacity: interpolate(p.value, [0, 0.9, 1], [1, 1, 0]) };
  });
  const map = {
    left: { text: 'WIPE', color: colors.del },
    right: { text: 'KEEP', color: colors.keep },
    up: { text: '★ FAV', color: colors.gold },
  };
  const m = map[dir];
  return (
    <View style={styles.stage}>
      <View style={[styles.card, styles.ghost]} />
      <Animated.View style={card}>
        <DemoCard>
          <Animated.View style={[styles.stamp, { borderColor: m.color }, stamp]}>
            <Text style={[styles.stampText, { color: m.color }]}>{m.text}</Text>
          </Animated.View>
        </DemoCard>
      </Animated.View>
      <Finger style={finger} />
    </View>
  );
}

function TapDemo() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = loop(withSequence(withTiming(1, { duration: 300 }), withTiming(2, { duration: 700 }), withDelay(700, withTiming(0, { duration: 400 }))));
  }, [p]);
  const card = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(p.value, [0, 1, 2], [1, 0.96, 1.28]) }] }));
  const finger = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 1, 1.4], [1, 1, 0], 'clamp'),
    transform: [{ translateX: 10 }, { translateY: 30 }, { scale: interpolate(p.value, [0, 1], [1, 0.85], 'clamp') }],
  }));
  const zoom = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [1.2, 2], [0, 1], 'clamp') }));
  return (
    <View style={styles.stage}>
      <Animated.View style={card}>
        <DemoCard>
          <Animated.View style={[styles.zoomTag, zoom]}>
            <Ionicons name="expand" size={14} color="#fff" />
            <Text style={styles.zoomText}>Full view</Text>
          </Animated.View>
        </DemoCard>
      </Animated.View>
      <Finger style={finger} />
    </View>
  );
}

function OrganizeDemo() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = loop(withSequence(withTiming(1, { duration: 500 }), withTiming(2, { duration: 600 }), withDelay(1200, withTiming(0, { duration: 400 }))));
  }, [p]);
  const btn = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(p.value, [0, 0.5, 1], [1, 1.25, 1], 'clamp') }] }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(p.value, [1, 2], [200, 0], 'clamp') }] }));
  return (
    <View style={[styles.stage, { overflow: 'hidden' }]}>
      <DemoCard />
      <Animated.View style={[styles.folderBtn, btn]}>
        <Ionicons name="folder-open" size={24} color={colors.accent} />
      </Animated.View>
      <Animated.View style={[styles.miniSheet, sheet]}>
        {['Travel', 'Family', 'Work'].map((c, i) => (
          <View key={c} style={[styles.miniChip, i === 0 && { backgroundColor: colors.accent }]}>
            <Text style={styles.miniChipText}>{c}</Text>
          </View>
        ))}
        <View style={[styles.miniChip, { borderStyle: 'dashed', borderColor: colors.accent }]}>
          <Text style={[styles.miniChipText, { color: colors.accent }]}>📁 Album</Text>
        </View>
      </Animated.View>
    </View>
  );
}

function TrashDemo() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = loop(withSequence(withTiming(1, { duration: 700, easing: Easing.in(Easing.quad) }), withDelay(300, withTiming(2, { duration: 600 })), withDelay(500, withTiming(0, { duration: 0 }))));
  }, [p]);
  const card = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(p.value, [0, 1, 2], [0, 90, 0]) },
      { translateY: interpolate(p.value, [0, 1, 2], [0, 110, 0]) },
      { scale: interpolate(p.value, [0, 1, 2], [1, 0.15, 1]) },
    ],
    opacity: interpolate(p.value, [0, 0.9, 1, 1.1, 2], [1, 1, 0, 0.6, 1]),
  }));
  const undo = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [1, 1.3, 2], [0, 1, 0], 'clamp') }));
  return (
    <View style={styles.stage}>
      <Animated.View style={card}>
        <DemoCard />
      </Animated.View>
      <View style={styles.trashIcon}>
        <Ionicons name="trash" size={30} color={colors.del} />
      </View>
      <Animated.View style={[styles.undoIcon, undo]}>
        <Ionicons name="arrow-undo" size={26} color={colors.keep2} />
        <Text style={styles.undoText}>Undo</Text>
      </Animated.View>
    </View>
  );
}

function StreakDemo() {
  const [n, setN] = useState(1);
  useEffect(() => {
    const t = setInterval(() => setN((x) => (x >= 30 ? 1 : x < 7 ? x + 1 : x + 6)), 450);
    return () => clearInterval(t);
  }, []);
  return (
    <View style={styles.stage}>
      <Flame streak={n} size={120} />
      <Text style={styles.streakNum}>{n}</Text>
      <View style={styles.weekDots}>
        {Array.from({ length: 7 }).map((_, i) => (
          <View key={i} style={[styles.dot, i < Math.min(7, n) && { backgroundColor: '#FF8A3D' }]} />
        ))}
      </View>
    </View>
  );
}

function WelcomeDemo() {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = loop(withSequence(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 1100 })));
  }, [p]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${-12 - 6 * p.value}deg` }, { translateX: -40 - 10 * p.value }] }));
  const b = useAnimatedStyle(() => ({ transform: [{ rotate: `${12 + 6 * p.value}deg` }, { translateX: 40 + 10 * p.value }] }));
  const c = useAnimatedStyle(() => ({ transform: [{ translateY: -8 * p.value }] }));
  return (
    <View style={styles.stage}>
      <Animated.View style={[styles.abs, a]}>
        <DemoCard />
      </Animated.View>
      <Animated.View style={[styles.abs, b]}>
        <DemoCard />
      </Animated.View>
      <Animated.View style={c}>
        <LinearGradient colors={gradients.brand} style={styles.card}>
          <Text style={styles.logoBig}>
            Swipe<Text style={{ color: '#07070D' }}>Wipe</Text>
          </Text>
        </LinearGradient>
      </Animated.View>
    </View>
  );
}

function DemoFor({ demo }: { demo: Demo }) {
  switch (demo) {
    case 'left':
    case 'right':
    case 'up':
      return <SwipeDemo dir={demo} />;
    case 'tap':
      return <TapDemo />;
    case 'organize':
      return <OrganizeDemo />;
    case 'trash':
      return <TrashDemo />;
    case 'streak':
      return <StreakDemo />;
    default:
      return <WelcomeDemo />;
  }
}

/** First-run walkthrough with animated demos. Skip any time. */
export function Tutorial({ visible, onDone }: { visible: boolean; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (visible) setStep(0);
  }, [visible]);
  const s = STEPS.at(step) ?? STEPS[0];
  const last = step === STEPS.length - 1;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onDone} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <LinearGradient colors={['#07070D', '#140C2A', '#07070D']} style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.column}>
        <View style={styles.top}>
          <Text style={styles.count}>
            {step + 1} / {STEPS.length}
          </Text>
          <Pressable onPress={() => { tap(); onDone(); }} hitSlop={12} style={styles.skip}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        </View>

        <Animated.View key={step} entering={FadeInRight.duration(350)} exiting={FadeOutLeft.duration(200)} style={{ flex: 1 }}>
          <View style={styles.demoArea}>
            <DemoFor demo={s.demo} />
          </View>
          <Text style={styles.title}>{s.title}</Text>
          <Text style={styles.text}>{s.text}</Text>
        </Animated.View>

        <View style={styles.dots}>
          {STEPS.map((_, i) => (
            <View key={i} style={[styles.pageDot, i === step && styles.pageDotOn]} />
          ))}
        </View>
        <View style={styles.btnRow}>
          {step > 0 && (
            <Pressable onPress={() => { tap(); setStep(step - 1); }} style={styles.backBtn}>
              <Ionicons name="chevron-back" size={20} color={colors.text} />
            </Pressable>
          )}
          <GradientButton
            label={last ? "Let's start" : 'Next'}
            icon={last ? 'flash' : 'arrow-forward'}
            colorsList={gradients.brand}
            onPress={() => (last ? onDone() : setStep(step + 1))}
            style={{ flex: 1 }}
          />
        </View>
      </View>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // Tablets and desktops: the walkthrough stays a phone-wide column in the middle.
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center' },
  root: { flex: 1, paddingHorizontal: 24 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { color: colors.muted, fontWeight: '800' },
  skip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.surface },
  skipText: { color: colors.text, fontWeight: '800' },
  demoArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stage: { width: 300, height: 340, alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  card: { width: 190, height: 250, borderRadius: 24, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  ghost: { position: 'absolute', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, transform: [{ scale: 0.94 }, { translateY: 12 }] },
  cardLabel: { color: '#fff', fontWeight: '800', marginTop: 8 },
  stamp: { position: 'absolute', top: 24, borderWidth: 4, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: 'rgba(7,7,13,0.4)' },
  stampText: { fontSize: 26, fontWeight: '900', letterSpacing: 2 },
  finger: { position: 'absolute' },
  zoomTag: {
    position: 'absolute',
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  zoomText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  folderBtn: {
    position: 'absolute',
    bottom: 40,
    right: 30,
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 14,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: colors.bg2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  miniChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  miniChipText: { color: colors.text, fontWeight: '800', fontSize: 12 },
  trashIcon: { position: 'absolute', bottom: 20, right: 40 },
  undoIcon: { position: 'absolute', bottom: 22, left: 40, flexDirection: 'row', alignItems: 'center', gap: 4 },
  undoText: { color: colors.keep2, fontWeight: '800' },
  streakNum: { color: '#FF8A3D', fontSize: 56, fontWeight: '900', marginTop: -10 },
  weekDots: { flexDirection: 'row', gap: 8, marginTop: 10 },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.surface2 },
  logoBig: { color: '#fff', fontSize: 30, fontWeight: '900', letterSpacing: -1 },
  title: { color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center' },
  text: { color: colors.muted, fontSize: 16, lineHeight: 24, textAlign: 'center', marginTop: 10, marginBottom: 10 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginVertical: 16 },
  pageDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surface2 },
  pageDotOn: { width: 24, backgroundColor: colors.accent },
  btnRow: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  backBtn: { width: 58, height: 58, borderRadius: 20, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
