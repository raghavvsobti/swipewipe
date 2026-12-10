import { Canvas, Group, Points } from '@shopify/react-native-skia';
import React, { useImperativeHandle, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Easing, useDerivedValue, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

export type SandHandle = { burst: () => void };

const GRAINS = 280;
const FIELDS = 5; // x, y, vx, vy, delay
const PULL = 1500; // px per second squared at 1 g

/**
 * A wiped card crumbles into sand. Grains blow left, then fall the way the phone tilts.
 * Drawn with Skia on the UI thread: one array of points per frame, no React renders.
 */
export function Sand({ ref, gx, gy }: { ref?: React.Ref<SandHandle>; gx: SharedValue<number>; gy: SharedValue<number> }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const seeds = useSharedValue<number[]>([]);
  const t = useSharedValue(0);

  useImperativeHandle(
    ref,
    () => ({
      burst() {
        if (!box.w) return;
        const s: number[] = [];
        for (let i = 0; i < GRAINS; i++) {
          s.push(
            Math.random() * box.w * 0.8,
            box.h * (0.06 + Math.random() * 0.82),
            -(60 + Math.random() * 380),
            -240 + Math.random() * 300,
            Math.random() * 0.22,
          );
        }
        seeds.value = s;
        t.value = 0;
        t.value = withTiming(1, { duration: 1300, easing: Easing.linear });
      },
    }),
    [box, seeds, t],
  );

  const pts = useDerivedValue(() => {
    const p = t.value;
    const s = seeds.value;
    const out: { x: number; y: number }[] = [];
    if (p <= 0 || p >= 1) return out;
    const ax = PULL * gx.value;
    const ay = PULL * gy.value;
    for (let i = 0; i < s.length; i += FIELDS) {
      const tt = Math.max(0, p * 1.3 - s[i + 4]);
      out.push({
        x: s[i] + s[i + 2] * tt * (1 - 0.3 * tt) + 0.5 * ax * tt * tt,
        y: s[i + 1] + s[i + 3] * tt + 0.5 * ay * tt * tt,
      });
    }
    return out;
  });

  const opacity = useDerivedValue(() => {
    const p = t.value;
    return p <= 0 || p >= 1 ? 0 : 1 - p * p;
  });

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {box.w > 0 && (
        <Canvas style={{ flex: 1 }}>
          <Group opacity={opacity}>
            <Points points={pts} mode="points" color="#F2D49B" style="stroke" strokeWidth={4} strokeCap="round" />
            <Group transform={[{ translateX: 5 }, { translateY: -6 }]}>
              <Points points={pts} mode="points" color="#FF6B88" style="stroke" strokeWidth={2.4} strokeCap="round" />
            </Group>
            <Group transform={[{ translateX: -4 }, { translateY: 7 }]}>
              <Points points={pts} mode="points" color="#FFF3D6" style="stroke" strokeWidth={1.6} strokeCap="round" />
            </Group>
          </Group>
        </Canvas>
      )}
    </View>
  );
}
