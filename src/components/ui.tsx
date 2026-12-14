import { IS_IOS } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from '../haptics';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { useLayout } from '../layout';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '../theme';

export const tap = () => Haptics.selectionAsync().catch(() => {});

export function GradientButton({
  label,
  onPress,
  colorsList,
  icon,
  style,
  disabled,
}: {
  label: string;
  onPress: () => void;
  colorsList: readonly [string, string, ...string[]];
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const { wide } = useLayout();
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [{ borderRadius: 20, transform: [{ scale: pressed ? 0.97 : 1 }], opacity: disabled ? 0.4 : 1 }, wide && styles.gbtnWide, style, wide && StyleSheet.flatten(style)?.alignSelf === 'stretch' && styles.gbtnMid]}
    >
      <LinearGradient colors={colorsList} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.gbtn}>
        {icon && <Ionicons name={icon} size={20} color="#fff" style={{ marginRight: 8 }} />}
        <Text style={styles.gbtnText}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function RoundButton({
  icon,
  onPress,
  size = 64,
  color,
  disabled,
  badge,
  badgeColor,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  size?: number;
  color: string;
  disabled?: boolean;
  badge?: number;
  badgeColor?: string;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: color,
          shadowColor: color,
          opacity: disabled ? 0.35 : 1,
          transform: [{ scale: pressed ? 0.9 : 1 }],
        },
      ]}
    >
      <Ionicons name={icon} size={size * 0.45} color={color} />
      {!!badge && (
        <View style={[styles.badge, badgeColor ? { backgroundColor: badgeColor } : null]}>
          <Text style={[styles.badgeText, badgeColor ? { color: '#07070D' } : null]}>{badge > 999 ? '999+' : badge}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
  onLongPress,
  icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      onPress={() => {
        tap();
        onPress();
      }}
      onLongPress={onLongPress}
      delayLongPress={350}
    >
      {active ? (
        <LinearGradient colors={['#7B61FF', '#C84BFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.chip}>
          {icon && <Ionicons name={icon} size={14} color="#fff" style={{ marginRight: 6 }} />}
          <Text style={[styles.chipText, { color: '#fff' }]}>{label}</Text>
        </LinearGradient>
      ) : (
        <View style={[styles.chip, styles.chipIdle]}>
          {icon && <Ionicons name={icon} size={14} color={colors.muted} style={{ marginRight: 6 }} />}
          <Text style={styles.chipText}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gbtn: {
    height: 56,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  // Large screens: a button is as wide as a button, not as wide as the window.
  gbtnWide: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  gbtnMid: { alignSelf: 'center' },
  gbtnText: { color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: 0.3 },
  round: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 2,
    elevation: 10,
    // iOS paints these props as a soft glow, Android paints elevation. These values make the two look alike.
    shadowOpacity: IS_IOS ? 0.35 : 0.6,
    shadowRadius: IS_IOS ? 10 : 16,
    shadowOffset: { width: 0, height: IS_IOS ? 4 : 0 },
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 5,
    backgroundColor: colors.del,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  chipIdle: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
});
