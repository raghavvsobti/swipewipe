import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Item } from '../media';

const MAX = 5;
const DOUBLE = 2.5;

type Props = {
  item: Item;
  width: number;
  height: number;
  active: boolean;
  onZoomChange: (zoomed: boolean) => void;
  onSingleTap: () => void;
};

/** Photo with pinch zoom, double-tap zoom and pan while zoomed. */
export function Zoomable({ item, width, height, active, onZoomChange, onSingleTap }: Props) {
  const scale = useSharedValue(1);
  const saved = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  const report = (z: boolean) => {
    setZoomed(z);
    onZoomChange(z);
  };

  // Reset zoom when the page scrolls away.
  useEffect(() => {
    if (!active) {
      scale.value = 1;
      saved.value = 1;
      tx.value = 0;
      ty.value = 0;
      sx.value = 0;
      sy.value = 0;
      setZoomed(false);
    }
  }, [active, scale, saved, tx, ty, sx, sy]);

  const pinch = usePinchGesture({
    onUpdate: (e) => {
      'worklet';
      scale.value = Math.min(MAX, Math.max(0.8, saved.value * e.scale));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.value < 1.05) {
        scale.value = withTiming(1);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        saved.value = 1;
        sx.value = 0;
        sy.value = 0;
        scheduleOnRN(report, false);
      } else {
        saved.value = scale.value;
        const mx = ((scale.value - 1) * width) / 2;
        const my = ((scale.value - 1) * height) / 2;
        tx.value = withTiming(Math.min(mx, Math.max(-mx, tx.value)));
        ty.value = withTiming(Math.min(my, Math.max(-my, ty.value)));
        sx.value = Math.min(mx, Math.max(-mx, tx.value));
        sy.value = Math.min(my, Math.max(-my, ty.value));
        scheduleOnRN(report, true);
      }
    },
  });

  const pan = usePanGesture({
    enabled: zoomed,
    onUpdate: (e) => {
      'worklet';
      const mx = ((scale.value - 1) * width) / 2;
      const my = ((scale.value - 1) * height) / 2;
      tx.value = Math.min(mx, Math.max(-mx, sx.value + e.translationX));
      ty.value = Math.min(my, Math.max(-my, sy.value + e.translationY));
    },
    onDeactivate: () => {
      'worklet';
      sx.value = tx.value;
      sy.value = ty.value;
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      if (scale.value > 1.05) {
        scale.value = withTiming(1);
        tx.value = withTiming(0);
        ty.value = withTiming(0);
        saved.value = 1;
        sx.value = 0;
        sy.value = 0;
        scheduleOnRN(report, false);
      } else {
        const mx = ((DOUBLE - 1) * width) / 2;
        const my = ((DOUBLE - 1) * height) / 2;
        const nx = Math.min(mx, Math.max(-mx, (width / 2 - e.x) * (DOUBLE - 1)));
        const ny = Math.min(my, Math.max(-my, (height / 2 - e.y) * (DOUBLE - 1)));
        scale.value = withTiming(DOUBLE);
        tx.value = withTiming(nx);
        ty.value = withTiming(ny);
        saved.value = DOUBLE;
        sx.value = nx;
        sy.value = ny;
        scheduleOnRN(report, true);
      }
    },
  });

  const singleTap = useTapGesture({
    onActivate: () => {
      'worklet';
      scheduleOnRN(onSingleTap);
    },
  });

  const taps = useExclusiveGestures(doubleTap, singleTap);
  const gesture = useSimultaneousGestures(pinch, pan, taps);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]}>
        <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="contain" recyclingKey={item.id} />
      </Animated.View>
    </GestureDetector>
  );
}
