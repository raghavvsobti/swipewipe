import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useImperativeHandle, useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { fileSize, type Item } from '../media';
import { colors, formatBytes, formatDate, formatDuration } from '../theme';

export type CardHandle = { swipe: (dir: 'left' | 'right') => void };

type Props = {
  item: Item;
  depth: number;
  enterFrom?: 'left' | 'right' | null;
  onSwiped: (item: Item, dir: 'left' | 'right') => void;
  onDrag?: (progress: number) => void;
  ref?: React.Ref<CardHandle>;
};

export function SwipeCard({ item, depth, enterFrom, onSwiped, ref }: Props) {
  const { width } = useWindowDimensions();
  const threshold = width * 0.28;
  const tx = useSharedValue(enterFrom ? (enterFrom === 'left' ? -width * 1.4 : width * 1.4) : 0);
  const ty = useSharedValue(0);
  const d = useSharedValue(depth);
  const isTop = depth === 0;

  const size = useMemo(() => {
    if (!item.size) item.size = fileSize(item.uri, item.width, item.height, item.isVideo);
    return item.size;
  }, [item]);

  useEffect(() => {
    d.value = withSpring(depth, { damping: 18, stiffness: 180 });
  }, [depth, d]);

  useEffect(() => {
    if (enterFrom) tx.value = withSpring(0, { damping: 16, stiffness: 140 });
  }, [enterFrom, tx]);

  const done = (dir: 'left' | 'right') => onSwiped(item, dir);

  const fly = (dir: 'left' | 'right') => {
    const target = (dir === 'left' ? -1 : 1) * width * 1.5;
    tx.value = withTiming(target, { duration: 260 }, (finished) => {
      'worklet';
      if (finished) scheduleOnRN(done, dir);
    });
  };

  useImperativeHandle(ref, () => ({ swipe: fly }));

  const pan = usePanGesture({
    enabled: isTop,
    onUpdate: (e) => {
      'worklet';
      tx.value = e.translationX;
      ty.value = e.translationY;
    },
    onDeactivate: (e) => {
      'worklet';
      const goRight = e.translationX > threshold || e.velocityX > 900;
      const goLeft = e.translationX < -threshold || e.velocityX < -900;
      if (goRight || goLeft) {
        const dir = goRight ? 'right' : 'left';
        const target = (goRight ? 1 : -1) * width * 1.5;
        tx.value = withTiming(target, { duration: 220 }, (finished) => {
          'worklet';
          if (finished) scheduleOnRN(done, dir);
        });
        ty.value = withTiming(ty.value + e.velocityY * 0.1, { duration: 220 });
      } else {
        tx.value = withSpring(0, { damping: 15, stiffness: 160 });
        ty.value = withSpring(0, { damping: 15, stiffness: 160 });
      }
    },
  });

  const cardStyle = useAnimatedStyle(() => {
    const rot = interpolate(tx.value, [-width, 0, width], [-14, 0, 14], Extrapolation.CLAMP);
    return {
      transform: [
        { translateX: tx.value },
        { translateY: ty.value + d.value * 14 },
        { rotate: `${rot}deg` },
        { scale: 1 - d.value * 0.05 },
      ],
      opacity: interpolate(d.value, [0, 2, 3], [1, 0.85, 0]),
    };
  });

  const keepStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [20, threshold], [0, 1], Extrapolation.CLAMP),
    transform: [{ rotate: '-14deg' }, { scale: interpolate(tx.value, [0, threshold], [0.7, 1], Extrapolation.CLAMP) }],
  }));
  const delStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [-threshold, -20], [1, 0], Extrapolation.CLAMP),
    transform: [{ rotate: '14deg' }, { scale: interpolate(tx.value, [-threshold, 0], [1, 0.7], Extrapolation.CLAMP) }],
  }));
  const glowKeep = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [0, threshold], [0, 0.55], Extrapolation.CLAMP),
  }));
  const glowDel = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [-threshold, 0], [0.55, 0], Extrapolation.CLAMP),
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.card, { zIndex: 10 - depth }, cardStyle]}>
        <Image
          source={{ uri: item.uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          recyclingKey={item.id}
        />
        <Animated.View style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.keep }, glowKeep]} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.del }, glowDel]} />

        <LinearGradient colors={['rgba(0,0,0,0.55)', 'transparent']} style={styles.topShade} />
        <LinearGradient colors={['transparent', 'rgba(7,7,13,0.95)']} style={styles.bottomShade} />

        <Animated.View style={[styles.stamp, styles.stampKeep, keepStyle]}>
          <Text style={[styles.stampText, { color: colors.keep }]}>KEEP</Text>
        </Animated.View>
        <Animated.View style={[styles.stamp, styles.stampDel, delStyle]}>
          <Text style={[styles.stampText, { color: colors.del }]}>WIPE</Text>
        </Animated.View>

        {item.isVideo && (
          <View style={styles.videoBadge}>
            <Text style={styles.videoText}>▶ {formatDuration(item.duration)}</Text>
          </View>
        )}

        <View style={styles.meta}>
          <Text style={styles.date}>{formatDate(item.creationTime)}</Text>
          <View style={styles.row}>
            <View style={styles.pill}>
              <Text style={styles.pillText}>{formatBytes(size)}</Text>
            </View>
            <View style={styles.pill}>
              <Text style={styles.pillText}>
                {item.width}×{item.height}
              </Text>
            </View>
          </View>
          <Text style={styles.file} numberOfLines={1}>
            {item.filename}
          </Text>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  glow: { borderWidth: 4, borderRadius: 28 },
  topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 110 },
  bottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 180 },
  stamp: {
    position: 'absolute',
    top: 42,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 4,
    borderRadius: 14,
    backgroundColor: 'rgba(7,7,13,0.35)',
  },
  stampKeep: { left: 24, borderColor: colors.keep },
  stampDel: { right: 24, borderColor: colors.del },
  stampText: { fontSize: 36, fontWeight: '900', letterSpacing: 3 },
  videoBadge: {
    position: 'absolute',
    top: 18,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  videoText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  meta: { position: 'absolute', left: 20, right: 20, bottom: 20 },
  date: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  row: { flexDirection: 'row', gap: 8, marginTop: 8 },
  pill: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  file: { color: colors.muted, fontSize: 12, marginTop: 8 },
});
