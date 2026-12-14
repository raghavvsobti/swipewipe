import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useConfig } from '../config';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { colors, formatBytes, gradients } from '../theme';
import { GradientButton } from './ui';

const PALETTE = [colors.keep, colors.del, colors.accent, colors.gold, colors.keep2, colors.accent2];

function Piece({ i, w, h }: { i: number; w: number; h: number }) {
  const cfg = useMemo(
    () => ({
      x: Math.random() * w,
      drift: (Math.random() - 0.5) * 160,
      delay: Math.random() * 500,
      dur: 1800 + Math.random() * 1400,
      spin: (Math.random() - 0.5) * 900,
      size: 6 + Math.random() * 8,
      color: PALETTE[i % PALETTE.length],
    }),
    [i, w],
  );
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(cfg.delay, withTiming(1, { duration: cfg.dur, easing: Easing.out(Easing.quad) }));
  }, [cfg, p]);
  const st = useAnimatedStyle(() => ({
    transform: [
      { translateX: cfg.x + cfg.drift * p.value },
      { translateY: -40 + (h + 80) * p.value },
      { rotate: `${cfg.spin * p.value}deg` },
    ],
    opacity: 1 - p.value * 0.4,
  }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', top: 0, left: 0, width: cfg.size, height: cfg.size * 1.6, borderRadius: 2, backgroundColor: cfg.color },
        st,
      ]}
    />
  );
}

export function Celebration({
  bytes,
  count,
  onDone,
  piecesOnly,
}: {
  bytes: number;
  count: number;
  onDone: () => void;
  piecesOnly?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const { config } = useConfig();
  const s = useSharedValue(0.6);
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withTiming(1, { duration: 200 });
    s.value = withSpring(1, { damping: 10, stiffness: 140 });
  }, [o, s]);
  const box = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));

  return (
    <View style={[StyleSheet.absoluteFill, piecesOnly ? null : styles.overlay]} pointerEvents={piecesOnly ? 'none' : 'auto'}>
      {(piecesOnly || config.confetti) &&
        Array.from({ length: 60 }).map((_, i) => <Piece key={i} i={i} w={width} h={height} />)}
      {!piecesOnly && (
      <Animated.View style={[styles.box, box]}>
        <Text style={styles.emoji}>🎉</Text>
        <Text style={styles.big}>{formatBytes(bytes)}</Text>
        <Text style={styles.label}>freed up</Text>
        <Text style={styles.sub}>{count} items wiped for good</Text>
        <GradientButton label="Keep swiping" icon="flash" colorsList={gradients.brand} onPress={onDone} style={{ marginTop: 24, alignSelf: 'stretch' }} />
      </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(7,7,13,0.88)', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  box: {
    width: '84%',
    maxWidth: 440,
    backgroundColor: colors.surface,
    borderRadius: 28,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emoji: { fontSize: 56 },
  big: { color: colors.keep, fontSize: 48, fontWeight: '900', marginTop: 8, letterSpacing: -1 },
  label: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sub: { color: colors.muted, fontSize: 14, marginTop: 6 },
});
