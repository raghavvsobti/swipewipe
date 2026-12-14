import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from '../haptics';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { GestureDetector, ScrollView, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Item } from '../media';
import { colors, formatDuration } from '../theme';
import { useLayout } from '../layout';
import { FileThumb } from './FileView';
import { AppThumb } from './AppView';
import { AudioThumb } from './AudioView';
import { VideoThumb } from './VideoThumb';

type Props = {
  items: Item[];
  selected: Set<string>;
  onSelect: (next: Set<string>) => void;
  onOpen: (index: number) => void;
  trashIds?: Set<string>;
  inAlbum?: (id: string) => boolean;
  bottomPad?: number;
  header?: React.ReactElement;
  /** Called near the bottom, to load more. */
  onEndReached?: () => void;
};

const COLS_KEY = 'swipewipe:gridcols';
const MIN_COLS = 1;
const MAX_COLS = 6;
const MAX_COLS_WIDE = 12;
const GAP = 4;
let savedCols = 3;
let savedColsWide = 0;

/** Height over width, so every tile keeps its own shape and nothing is cropped. */
function ratio(item: Item): number {
  if (item.isApp || item.isAudio) return 1.15;
  if (item.isFile) return 1.3;
  if (item.width > 0 && item.height > 0) return Math.min(3, Math.max(0.3, item.height / item.width));
  return 1;
}

/**
 * Gallery-style masonry grid. Each tile keeps its photo's orientation.
 * Pinch in or out to change the number of columns. Long-press to select.
 * Only tiles near the screen are drawn, so big albums stay smooth.
 */
export function PhotoGrid({ items, selected, onSelect, onOpen, trashIds, inAlbum, bottomPad = 24, header, onEndReached }: Props) {
  const { height: screenH } = useWindowDimensions();
  const { wide, content } = useLayout();
  // The grid measures itself: beside a sidebar it is narrower than the window.
  const [measured, setMeasured] = useState(0);
  const width = measured || content;
  const maxCols = wide ? MAX_COLS_WIDE : MAX_COLS;
  const key = wide ? `${COLS_KEY}:wide` : COLS_KEY;
  const [cols, setColsState] = useState(wide ? savedColsWide || Math.max(4, Math.min(8, Math.round(content / 190))) : savedCols);
  const [headerH, setHeaderH] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const lastY = useRef(0);
  const selecting = selected.size > 0;

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((v) => {
        const n = Number(v);
        if (n >= MIN_COLS && n <= maxCols) {
          if (wide) savedColsWide = n;
          else savedCols = n;
          setColsState(n);
        }
      })
      .catch(() => {});
  }, [key, maxCols, wide]);

  const setCols = (n: number) => {
    const c = Math.min(maxCols, Math.max(MIN_COLS, n));
    if (c === cols) return;
    Haptics.selectionAsync().catch(() => {});
    if (wide) savedColsWide = c;
    else savedCols = c;
    setColsState(c);
    AsyncStorage.setItem(key, String(c)).catch(() => {});
  };

  const PAD = wide ? 28 : 10;
  const colW = (width - PAD * 2 - GAP * (cols - 1)) / cols;
  const CONTROL_H = 40;

  const layout = useMemo(() => {
    const colH = Array.from({ length: cols }, () => 0);
    const pos = items.map((it) => {
      let c = 0;
      for (let i = 1; i < cols; i++) if ((colH.at(i) ?? 0) < (colH.at(c) ?? 0)) c = i;
      const h = colW * ratio(it);
      const p = { x: PAD + c * (colW + GAP), y: colH.at(c) ?? 0, w: colW, h };
      colH.splice(c, 1, p.y + h + GAP);
      return p;
    });
    return { pos, total: Math.max(0, ...colH) };
  }, [items, cols, colW, PAD]);

  const top = headerH + CONTROL_H;
  const from = scrollY - top - screenH;
  const to = scrollY - top + screenH * 2;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    const { contentSize, layoutMeasurement } = e.nativeEvent;
    if (onEndReached && y + layoutMeasurement.height > contentSize.height - screenH) onEndReached();
    if (Math.abs(y - lastY.current) > 120) {
      lastY.current = y;
      setScrollY(y);
    }
  };

  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onSelect(n);
  };

  // Pinch: spread fingers for bigger tiles (fewer columns), pinch for more.
  const scale = useSharedValue(1);
  const applyPinch = (s: number) => {
    if (s > 1.25) setCols(cols - (s > 2 ? 2 : 1));
    else if (s < 0.8) setCols(cols + (s < 0.5 ? 2 : 1));
  };
  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      scale.value = Math.min(1.6, Math.max(0.7, e.scale));
    },
    onDeactivate: () => {
      'worklet';
      const s = scale.value;
      scale.value = withTiming(1, { duration: 160 });
      scheduleOnRN(applyPinch, s);
    },
  });
  const pinchStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <GestureDetector gesture={pinch}>
      <Animated.View style={[{ flex: 1 }, pinchStyle]} onLayout={(e) => setMeasured(Math.round(e.nativeEvent.layout.width))}>
        <ScrollView simultaneousWith={pinch} onScroll={onScroll} scrollEventThrottle={64} contentContainerStyle={{ paddingBottom: bottomPad }}>
          <View onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)} style={{ paddingHorizontal: wide ? 28 : 16 }}>
            {header}
          </View>
          <View style={[styles.control, { height: CONTROL_H }, wide && { paddingHorizontal: 28 }]}>
            <Text style={styles.controlText}>{items.length} items{wide ? '' : ' · pinch to resize'}</Text>
            <View style={styles.stepper}>
              <Pressable onPress={() => setCols(cols + 1)} hitSlop={8} style={styles.stepBtn} disabled={cols >= maxCols}>
                <Ionicons name="remove" size={16} color={cols >= maxCols ? colors.border : colors.text} />
              </Pressable>
              <Ionicons name="grid-outline" size={14} color={colors.muted} />
              <Text style={styles.stepNum}>{cols}</Text>
              <Pressable onPress={() => setCols(cols - 1)} hitSlop={8} style={styles.stepBtn} disabled={cols <= MIN_COLS}>
                <Ionicons name="add" size={16} color={cols <= MIN_COLS ? colors.border : colors.text} />
              </Pressable>
            </View>
          </View>
          <View style={{ height: layout.total }}>
            {items.map((item, index) => {
              const p = layout.pos.at(index);
              if (!p || p.y + p.h < from || p.y > to) return null;
              const on = selected.has(item.id);
              const known = item.isFile || item.isApp || item.isAudio || (item.width > 0 && item.height > 0);
              const radius = cols >= 5 ? 6 : 12;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => (selecting ? toggle(item.id) : onOpen(index))}
                  onLongPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                    toggle(item.id);
                  }}
                  delayLongPress={300}
                  style={({ pressed }) => [
                    styles.cell,
                    { left: p.x, top: p.y, width: p.w, height: p.h, opacity: pressed ? 0.75 : 1, borderRadius: radius },
                  ]}
                >
                  {item.isAudio ? (
                    <AudioThumb item={item} />
                  ) : item.isApp ? (
                    <AppThumb item={item} />
                  ) : item.isFile ? (
                    <FileThumb item={item} />
                  ) : item.isVideo ? (
                    <VideoThumb item={item} size={cols <= 2 ? 512 : 320} />
                  ) : (
                    <Image
                      source={{ uri: item.uri }}
                      style={StyleSheet.absoluteFill}
                      contentFit={known ? 'cover' : 'contain'}
                      recyclingKey={item.id}
                      transition={120}
                    />
                  )}
                  {item.isVideo && (
                    <View style={styles.video}>
                      <Ionicons name="play" size={10} color="#fff" />
                      {cols <= 4 && <Text style={styles.videoText}>{formatDuration(item.duration)}</Text>}
                    </View>
                  )}
                  {trashIds?.has(item.id) && (
                    <View style={styles.trashed}>
                      <Ionicons name="trash" size={18} color="#fff" />
                      {cols <= 4 && <Text style={styles.trashedText}>In trash</Text>}
                    </View>
                  )}
                  {inAlbum?.(item.id) && (
                    <View style={styles.inAlbum}>
                      <Ionicons name="folder" size={11} color={colors.keep} />
                    </View>
                  )}
                  {selecting && (
                    <View style={[styles.selectRing, on && styles.selectOn, { borderRadius: radius }]}>
                      <View style={[styles.check, on && styles.checkOn]}>
                        {on && <Ionicons name="checkmark" size={14} color="#fff" />}
                      </View>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  control: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  controlText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
    height: 30,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepBtn: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  stepNum: { color: colors.text, fontWeight: '800', fontSize: 13, minWidth: 10, textAlign: 'center' },
  cell: { position: 'absolute', overflow: 'hidden', backgroundColor: colors.surface },
  video: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  videoText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  trashed: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(255,46,99,0.45)', alignItems: 'center', justifyContent: 'center', gap: 2,
  },
  trashedText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  inAlbum: {
    position: 'absolute', bottom: 6, left: 6, width: 20, height: 20, borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
  },
  selectRing: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  selectOn: { borderWidth: 3, borderColor: colors.accent, backgroundColor: 'rgba(123,97,255,0.25)' },
  check: {
    position: 'absolute', top: 6, left: 6, width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
