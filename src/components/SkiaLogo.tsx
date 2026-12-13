import { SANS } from '../platform';
import { Canvas, LinearGradient, matchFont, Text as SkText } from '@shopify/react-native-skia';
import React, { useEffect, useMemo } from 'react';
import { Easing, useDerivedValue, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors } from '../theme';

const SIZE = 30;

/** The wordmark, drawn with Skia: a band of light sweeps across "Wipe" every few seconds. */
export function SkiaLogo() {
  const font = useMemo(() => matchFont({ fontFamily: SANS, fontSize: SIZE, fontWeight: '900' }), []);
  const w1 = useMemo(() => font.measureText('Swipe').width, [font]);
  const w2 = useMemo(() => font.measureText('Wipe').width, [font]);
  const sweep = useSharedValue(0);

  useEffect(() => {
    sweep.value = withRepeat(
      withSequence(withTiming(0, { duration: 0 }), withDelay(2600, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }))),
      -1,
    );
  }, [sweep]);

  const start = useDerivedValue(() => ({ x: w1 + (sweep.value * 2 - 1) * w2, y: 0 }));
  const end = useDerivedValue(() => ({ x: w1 + (sweep.value * 2 - 0.3) * w2, y: SIZE }));

  return (
    <Canvas style={{ width: Math.ceil(w1 + w2) + 8, height: SIZE + 10 }}>
      <SkText x={0} y={SIZE} text="Swipe" font={font} color={colors.text} />
      <SkText x={w1 + 1} y={SIZE} text="Wipe" font={font}>
        <LinearGradient start={start} end={end} colors={[colors.del, '#FFE3E9', colors.del]} />
      </SkText>
    </Canvas>
  );
}
