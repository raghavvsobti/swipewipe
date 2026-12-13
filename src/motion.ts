import { Platform } from 'react-native';
import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef } from 'react';
import { useSharedValue } from 'react-native-reanimated';

/**
 * One accelerometer subscription for two jobs:
 * - gx/gy: where "down" points on the screen, so sand falls toward the real floor.
 * - onShake: two hard jolts within a second.
 */
export function useMotion(enabled: boolean, onShake?: () => void) {
  const gx = useSharedValue(0);
  const gy = useSharedValue(1);
  const cb = useRef(onShake);
  cb.current = onShake;

  useEffect(() => {
    // Computers have no motion sensor.
    if (!enabled || Platform.OS === 'web') return;
    let first = 0;
    let hits = 0;
    let last = 0;
    let sx = 0;
    let sy = 1;
    try {
      Accelerometer.setUpdateInterval(66);
    } catch {
      // some phones lock the rate
    }
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      // Android: the axis that points up reads +1 g. Screen y grows downward, screen x to the right.
      sx += (-x - sx) * 0.25;
      sy += (y - sy) * 0.25;
      gx.value = sx;
      gy.value = sy;
      const mag = Math.sqrt(x * x + y * y + z * z);
      if (mag < 2.1) return;
      const now = Date.now();
      if (now - first > 900) {
        first = now;
        hits = 0;
      }
      hits++;
      if (hits >= 2 && now - last > 1500) {
        last = now;
        hits = 0;
        cb.current?.();
      }
    });
    return () => sub.remove();
  }, [enabled, gx, gy]);

  return { gx, gy };
}
