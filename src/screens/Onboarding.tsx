import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientButton } from '../components/ui';
import { colors, gradients } from '../theme';

type Props = { onGrant: () => void; denied: boolean; limited: boolean };

export function Onboarding({ onGrant, denied, limited }: Props) {
  const insets = useSafeAreaInsets();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
        withTiming(-1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );
  }, [t]);
  const swing = useAnimatedStyle(() => ({
    transform: [{ translateX: t.value * 40 }, { rotate: `${t.value * 10}deg` }],
  }));

  return (
    <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24, width: '100%', maxWidth: 560, alignSelf: 'center' }]}>
      <View style={styles.hero}>
        <View style={[styles.ghost, { transform: [{ rotate: '-8deg' }, { translateX: -30 }] }]} />
        <View style={[styles.ghost, { transform: [{ rotate: '8deg' }, { translateX: 30 }] }]} />
        <Animated.View style={[styles.heroCard, swing]}>
          <LinearGradient colors={gradients.brand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Ionicons name="images" size={64} color="rgba(255,255,255,0.95)" />
        </Animated.View>
      </View>

      <Text style={styles.logo}>
        Swipe<Text style={{ color: colors.del }}>Wipe</Text>
      </Text>
      <Text style={styles.tag}>Clean your gallery in minutes. One swipe at a time.</Text>

      <View style={styles.rows}>
        <Row icon="arrow-back" color={colors.del} text="Swipe left to wipe" />
        <Row icon="arrow-forward" color={colors.keep} text="Swipe right to keep" />
        <Row icon="shield-checkmark" color={colors.accent} text="Nothing leaves your phone. No login." />
      </View>

      <View style={{ flex: 1 }} />

      {limited && (
        <Text style={styles.warn}>You gave access to a few photos only. Allow all photos in Settings to clean everything.</Text>
      )}
      {denied ? (
        <>
          <Text style={styles.warn}>Photo access is off. Turn it on in Settings to start.</Text>
          <GradientButton label="Open Settings" icon="settings" colorsList={gradients.brand} onPress={() => Linking.openSettings()} />
        </>
      ) : (
        <GradientButton label="Let's go" icon="flash" colorsList={gradients.brand} onPress={onGrant} />
      )}
    </View>
  );
}

function Row({ icon, color, text }: { icon: keyof typeof Ionicons.glyphMap; color: string; text: string }) {
  return (
    <View style={styles.row}>
      <View style={[styles.rowIcon, { borderColor: color }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={styles.rowText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 24 },
  hero: { height: 260, alignItems: 'center', justifyContent: 'center' },
  ghost: {
    position: 'absolute',
    width: 150,
    height: 200,
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroCard: {
    width: 160,
    height: 214,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { color: colors.text, fontSize: 44, fontWeight: '900', letterSpacing: -1.5, textAlign: 'center', marginTop: 20 },
  tag: { color: colors.muted, fontSize: 16, textAlign: 'center', marginTop: 8, lineHeight: 23 },
  rows: { marginTop: 32, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  rowIcon: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  rowText: { color: colors.text, fontSize: 16, fontWeight: '600', flex: 1 },
  warn: { color: colors.gold, textAlign: 'center', marginBottom: 14, fontSize: 14, lineHeight: 20 },
});
