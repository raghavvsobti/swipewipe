import { IS_DESKTOP, shortPath } from '../platform';
import { pathOf } from '../source';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useImperativeHandle, useMemo } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, useCompetingGestures, useLongPressGesture, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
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
import type { VideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { Backdrop, FullPhoto } from './Media';
import { FileCardFace } from './FileView';
import { AppCardFace } from './AppView';
import { AudioCardFace } from './AudioView';

export type Dir = 'left' | 'right' | 'up' | 'down';
export type CardHandle = { swipe: (dir: Dir) => void };

type Props = {
  item: Item;
  depth: number;
  enterFrom?: Dir | null;
  onSwiped: (item: Item, dir: Dir) => void;
  onOpen: (item: Item) => void;
  onLongPress?: (item: Item) => void;
  ref?: React.Ref<CardHandle>;
  player?: VideoPlayer;
  albumName?: string;
  cats?: string[];
  fav?: boolean;
  allowUp?: boolean;
  /** Where a swipe down saves the card. Without it, a swipe down springs back. */
  downLabel?: string;
};

export function SwipeCard({ item, depth, enterFrom, onSwiped, onOpen, onLongPress, ref, player, albumName, cats, fav, allowUp = true, downLabel }: Props) {
  const { width, height } = useWindowDimensions();
  // Big screens: a card should not need a drag across half a monitor.
  const threshold = Math.min(width * 0.28, 170);
  const upThreshold = Math.min(height * 0.16, 150);
  const tx = useSharedValue(enterFrom === 'left' ? -width * 1.4 : enterFrom === 'right' ? width * 1.4 : 0);
  const ty = useSharedValue(enterFrom === 'up' ? -height : enterFrom === 'down' ? height : 0);
  const allowDown = !!downLabel;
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
    if (!enterFrom) return;
    tx.value = withSpring(0, { damping: 16, stiffness: 140 });
    ty.value = withSpring(0, { damping: 16, stiffness: 140 });
  }, [enterFrom, tx, ty]);

  const done = (dir: Dir) => onSwiped(item, dir);
  const open = () => onOpen(item);

  const fly = (dir: Dir) => {
    const cfg = { duration: 260 };
    if (dir === 'up' || dir === 'down') {
      ty.value = withTiming((dir === 'up' ? -1 : 1) * height * 1.2, cfg, (f) => {
        'worklet';
        if (f) scheduleOnRN(done, dir);
      });
    } else {
      tx.value = withTiming((dir === 'left' ? -1 : 1) * width * 1.5, cfg, (f) => {
        'worklet';
        if (f) scheduleOnRN(done, dir);
      });
    }
  };

  useImperativeHandle(ref, () => ({ swipe: fly }));

  const pan = usePanGesture({
    enabled: isTop,
    minDistance: 8,
    onUpdate: (e) => {
      'worklet';
      tx.value = e.translationX;
      ty.value = e.translationY;
    },
    onDeactivate: (e) => {
      'worklet';
      const absX = Math.abs(e.translationX);
      const goUp = allowUp && (e.translationY < -upThreshold || e.velocityY < -1100) && absX < threshold;
      const goDown = !goUp && allowDown && (e.translationY > upThreshold || e.velocityY > 1100) && absX < threshold;
      const goRight = !goUp && !goDown && (e.translationX > threshold || e.velocityX > 900);
      const goLeft = !goUp && !goDown && (e.translationX < -threshold || e.velocityX < -900);
      if (goUp || goDown) {
        const dir = goUp ? 'up' : 'down';
        ty.value = withTiming((goUp ? -1 : 1) * height * 1.2, { duration: 220 }, (f) => {
          'worklet';
          if (f) scheduleOnRN(done, dir);
        });
      } else if (goRight || goLeft) {
        const dir = goRight ? 'right' : 'left';
        tx.value = withTiming((goRight ? 1 : -1) * width * 1.5, { duration: 220 }, (f) => {
          'worklet';
          if (f) scheduleOnRN(done, dir);
        });
        ty.value = withTiming(ty.value + e.velocityY * 0.1, { duration: 220 });
      } else {
        tx.value = withSpring(0, { damping: 15, stiffness: 160 });
        ty.value = withSpring(0, { damping: 15, stiffness: 160 });
      }
    },
  });

  const tap = useTapGesture({
    enabled: isTop,
    onActivate: () => {
      'worklet';
      scheduleOnRN(open);
    },
  });

  const hold = () => onLongPress?.(item);
  const longPress = useLongPressGesture({
    enabled: isTop && !!onLongPress,
    minDuration: 450,
    onActivate: () => {
      'worklet';
      scheduleOnRN(hold);
    },
  });

  const gesture = useCompetingGestures(pan, longPress, tap);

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
    transform: [{ rotate: '-14deg' }],
  }));
  const delStyle = useAnimatedStyle(() => ({
    opacity: interpolate(tx.value, [-threshold, -20], [1, 0], Extrapolation.CLAMP),
    transform: [{ rotate: '14deg' }],
  }));
  const favStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(ty.value, [-upThreshold, -20], [1, 0], Extrapolation.CLAMP) *
      interpolate(Math.abs(tx.value), [0, threshold], [1, 0], Extrapolation.CLAMP),
  }));
  const saveStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(ty.value, [20, upThreshold], [0, 1], Extrapolation.CLAMP) *
      interpolate(Math.abs(tx.value), [0, threshold], [1, 0], Extrapolation.CLAMP),
  }));
  const glowSave = useAnimatedStyle(() => ({ opacity: interpolate(ty.value, [0, upThreshold], [0, 0.6], Extrapolation.CLAMP) }));
  const glowKeep = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [0, threshold], [0, 0.6], Extrapolation.CLAMP) }));
  const glowDel = useAnimatedStyle(() => ({ opacity: interpolate(tx.value, [-threshold, 0], [0.6, 0], Extrapolation.CLAMP) }));
  const glowFav = useAnimatedStyle(() => ({ opacity: interpolate(ty.value, [-upThreshold, 0], [0.6, 0], Extrapolation.CLAMP) }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[styles.card, { zIndex: 10 - depth }, cardStyle]}>
        {item.isAudio ? (
          <AudioCardFace item={item} />
        ) : item.isApp ? (
          <AppCardFace item={item} />
        ) : item.isFile ? (
          <FileCardFace item={item} />
        ) : (
          <>
            <Backdrop item={item} />
            <FullPhoto item={item} />
          </>
        )}

        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.keep }, glowKeep]} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.del }, glowDel]} />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.gold }, glowFav]} />
        {allowDown && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glow, { borderColor: colors.accent2 }, glowSave]} />}

        <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(7,7,13,0.95)']} style={styles.bottomShade} />

        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampKeep, keepStyle]}>
          <Text style={[styles.stampText, { color: colors.keep }]}>KEEP</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampDel, delStyle]}>
          <Text style={[styles.stampText, { color: colors.del }]}>WIPE</Text>
        </Animated.View>
        <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampFav, favStyle]}>
          <Text style={[styles.stampText, { color: colors.gold }]}>★ FAV</Text>
        </Animated.View>
        {allowDown && (
          <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampSave, saveStyle]}>
            <Ionicons name="arrow-down" size={26} color={colors.accent2} />
            <Text style={[styles.stampText, styles.stampSaveText]} numberOfLines={1}>
              {downLabel}
            </Text>
          </Animated.View>
        )}

        {item.isVideo && (
          <View style={styles.videoBadge} pointerEvents="none">
            <Text style={styles.videoText}>▶ {formatDuration(item.duration)}</Text>
          </View>
        )}

        {(albumName || fav || !!cats?.length || IS_DESKTOP) && (
          <View style={styles.tags} pointerEvents="none">
            {IS_DESKTOP ? (
              <View style={[styles.tag, { maxWidth: '100%' }]}>
                <Ionicons name="folder" size={12} color={colors.keep} />
                <Text style={styles.tagText} numberOfLines={1} ellipsizeMode="head">{shortPath(pathOf(item))}</Text>
              </View>
            ) : albumName && (
              <View style={styles.tag}>
                <Ionicons name="folder" size={12} color={colors.keep} />
                <Text style={styles.tagText} numberOfLines={1}>{albumName}</Text>
              </View>
            )}
            {fav && (
              <View style={styles.tag}>
                <Ionicons name="star" size={12} color={colors.gold} />
              </View>
            )}
            {cats?.map((c) => (
              <View key={c} style={[styles.tag, { borderColor: colors.accent }]}>
                <Text style={styles.tagText} numberOfLines={1}>{c}</Text>
              </View>
            ))}
          </View>
        )}

        {!item.isApp && !item.isAudio && (
        <View style={styles.meta} pointerEvents="none">
          <Text style={styles.date}>{formatDate(item.creationTime)}</Text>
          <View style={styles.row}>
            <View style={styles.pill}>
              <Text style={styles.pillText}>{formatBytes(size)}</Text>
            </View>
            {!item.isFile && !item.isApp && (
              <View style={styles.pill}>
                <Text style={styles.pillText}>
                  {item.width}×{item.height}
                </Text>
              </View>
            )}
            <View style={styles.pill}>
              <Text style={styles.pillText}>{item.isApp ? (IS_DESKTOP ? 'Click' : 'Tap') + ' for details' : item.isFile ? (IS_DESKTOP ? 'Click' : 'Tap') + ' to read' : item.isVideo ? (IS_DESKTOP ? 'Click' : 'Tap') + ' to play' : (IS_DESKTOP ? 'Click' : 'Tap') + ' to expand'}</Text>
            </View>
          </View>
        </View>
        )}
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
  bottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 150 },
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
  stampFav: { alignSelf: 'center', top: undefined, bottom: 130, borderColor: colors.gold },
  // Swipe down: the name of the album or list, top center, where the card is heading away from.
  stampSave: { alignSelf: 'center', top: 140, maxWidth: '84%', flexDirection: 'row', alignItems: 'center', gap: 8, borderColor: colors.accent2, backgroundColor: 'rgba(7,7,13,0.62)' },
  stampSaveText: { color: colors.accent2, fontSize: 24, letterSpacing: 0.5, flexShrink: 1 },
  stampText: { fontSize: 34, fontWeight: '900', letterSpacing: 3 },
  videoBadge: {
    position: 'absolute',
    top: 92,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  videoText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  meta: { position: 'absolute', left: 20, right: 20, bottom: 18 },
  tags: { position: 'absolute', top: 14, left: 14, right: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 180,
    backgroundColor: 'rgba(7,7,13,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  date: { color: colors.text, fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
  row: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  pill: { backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { color: colors.text, fontSize: 12, fontWeight: '700' },
});
