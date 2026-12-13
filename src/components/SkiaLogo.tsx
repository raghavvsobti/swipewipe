import { Canvas, LinearGradient, Text as SkText, useFont } from '@shopify/react-native-skia';
import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { Easing, useDerivedValue, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { colors } from '../theme';

const SIZE = 30;
// One bundled face, so the wordmark is identical on Android, iPhone, Mac and Windows.
const FACE = require('@expo-google-fonts/roboto/900Black/Roboto_900Black.ttf');

/** The wordmark, drawn with Skia: a band of light sweeps across "Wipe" every few seconds. */
export function SkiaLogo() {
  const font = useFont(FACE, SIZE);
  const sweep = useSharedValue(0);

  useEffect(() => {
    sweep.value = withRepeat(
      withSequence(withTiming(0, { duration: 0 }), withDelay(2600, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }))),
      -1,
    );
  }, [sweep]);

  const w1 = font ? font.measureText('Swipe').width : 0;
  const w2 = font ? font.measureText('Wipe').width : 0;
  const start = useDerivedValue(() => ({ x: w1 + (sweep.value * 2 - 1) * w2, y: 0 }));
  const end = useDerivedValue(() => ({ x: w1 + (sweep.value * 2 - 0.3) * w2, y: SIZE }));

  // While the font loads, the same words in plain text keep the header from jumping.
  if (!font) {
    return (
      <Text style={{ color: colors.text, fontSize: SIZE, fontWeight: '900', letterSpacing: -1, height: SIZE + 10 }}>
        Swipe<Text style={{ color: colors.del }}>Wipe</Text>
      </Text>
    );
  }
  return (
    <Canvas style={{ width: Math.ceil(w1 + w2) + 8, height: SIZE + 10 }}>
      <SkText x={0} y={SIZE} text="Swipe" font={font} color={colors.text} />
      <SkText x={w1 + 1} y={SIZE} text="Wipe" font={font}>
        <LinearGradient start={start} end={end} colors={[colors.del, '#FFE3E9', colors.del]} />
      </SkText>
    </Canvas>
  );
}
