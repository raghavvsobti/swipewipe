import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useActivity } from '../activity';
import { useConfig } from '../config';
import { RAIL_W, SIDE_W } from '../layout';
import { useMode, type Mode } from '../mode';
import { countAll } from '../source';
import { useStore } from '../store';
import { flameColor } from '../streakStyle';
import { colors, formatBytes } from '../theme';
import { MODES } from './ModeSwitch';
import { SkiaLogo } from './SkiaLogo';
import { tap } from './ui';

export type Place = 'home' | 'trash' | 'months' | 'library' | 'dupes' | 'progress' | 'settings';
type Icon = keyof typeof Ionicons.glyphMap;

type Props = {
  rail: boolean;
  screen: Place;
  go: (s: Place) => void;
  setMode: (m: Mode) => void;
};

/**
 * Large screens: everything the phone header and its pills hold, down the left edge.
 * Modes on top, tools under them, progress at the bottom.
 */
export function Sidebar({ rail, screen, go, setMode }: Props) {
  const mode = useMode();
  const { config } = useConfig();
  const store = useStore();
  const { streak } = useActivity();
  const insets = useSafeAreaInsets();

  const [total, setTotal] = useState(0);
  useEffect(() => {
    let live = true;
    if (mode === 'phone') {
      setTotal(0);
      return;
    }
    countAll(mode).then((n) => live && setTotal(n)).catch(() => {});
    return () => {
      live = false;
    };
  }, [mode, store.stats.deletedCount]);
  const reviewed = Math.min(total, store.kept.size + store.trash.length);
  const pct = total ? Math.floor((reviewed / total) * 100) : 0;
  const trashBytes = store.trash.reduce((a, t) => a + (t.size || 0), 0);

  const modes = MODES.filter((m) =>
    m.id === 'files' ? config.filesMode : m.id === 'audio' ? config.audioMode : m.id === 'apps' ? config.appsMode : m.id === 'phone' ? config.phoneMode : true,
  );
  const tools = mode !== 'phone';

  const item = (key: string, icon: Icon, label: string, on: boolean, onPress: () => void, extra?: { badge?: number; note?: string; tint?: string }) => (
    <Pressable
      key={key}
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        rail ? styles.railItem : styles.item,
        hovered && !on && styles.hover,
        on && styles.on,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Ionicons name={icon} size={rail ? 21 : 18} color={on ? colors.text : extra?.tint ?? colors.muted} />
      {!rail && (
        <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
          {label}
        </Text>
      )}
      {!rail && !!extra?.note && <Text style={styles.note}>{extra.note}</Text>}
      {!!extra?.badge && (
        <View style={[styles.badge, rail && styles.railBadge, extra.tint ? { backgroundColor: extra.tint } : null]}>
          <Text style={styles.badgeText}>{extra.badge > 999 ? '999+' : extra.badge}</Text>
        </View>
      )}
    </Pressable>
  );

  return (
    <View style={[styles.root, { width: rail ? RAIL_W : SIDE_W, paddingTop: insets.top + 18, paddingBottom: insets.bottom + 14, paddingLeft: insets.left }]}>
      <Pressable
        onPress={() => {
          tap();
          go('home');
        }}
        style={rail ? styles.railLogo : styles.logo}
        accessibilityLabel="SwipeWipe home"
      >
        {rail ? <Image source={require('../../assets/icon.png')} style={styles.mark} /> : <SkiaLogo />}
      </Pressable>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.list, rail && { alignItems: 'center' }]}>
        {!rail && <Text style={styles.group}>Clean</Text>}
        {modes.map((m) =>
          item(m.id, m.icon, m.label, screen === 'home' && mode === m.id, () => {
            if (mode !== m.id) setMode(m.id);
            go('home');
          }),
        )}

        {tools && <View style={styles.rule} />}
        {tools && !rail && <Text style={styles.group}>Sort out</Text>}
        {tools && config.duplicates && mode !== 'apps' && item('dupes', 'copy-outline', 'Duplicates', screen === 'dupes', () => go('dupes'))}
        {tools && item('library', 'albums-outline', 'Library', screen === 'library', () => go('library'), { badge: store.favorites.length, tint: colors.gold })}
        {tools && item('months', 'calendar-outline', 'By month', screen === 'months', () => go('months'))}
        {tools &&
          item('trash', 'trash-outline', 'Trash', screen === 'trash', () => go('trash'), {
            badge: store.trash.length,
            tint: store.trash.length ? colors.del : undefined,
            note: trashBytes > 0 ? formatBytes(trashBytes) : undefined,
          })}

        <View style={styles.rule} />
        {config.streaks &&
          item('progress', 'flame', 'Progress', screen === 'progress', () => go('progress'), {
            note: `${streak} day${streak === 1 ? '' : 's'}`,
            tint: flameColor(streak),
          })}
        {item('settings', 'settings-outline', 'Settings', screen === 'settings', () => go('settings'))}
      </ScrollView>

      {config.storageStats && tools && !rail && (
        <View style={styles.stats}>
          <View style={styles.statsTop}>
            <Text style={styles.pct}>{pct}%</Text>
            <Text style={styles.pctLabel}>reviewed</Text>
          </View>
          <View style={styles.meter}>
            <View style={[styles.meterFill, { width: `${Math.max(2, pct)}%` }]} />
          </View>
          <Text style={styles.statsLine} numberOfLines={1}>
            {total > 0 ? `${(total - reviewed).toLocaleString()} to go` : 'Nothing to review'}
          </Text>
          <Text style={styles.statsLine} numberOfLines={1}>
            {formatBytes(store.stats.freedBytes)} freed, {store.stats.deletedCount.toLocaleString()} wiped
          </Text>
        </View>
      )}
      {config.storageStats && tools && rail && (
        <View style={styles.railStats}>
          <Text style={styles.railPct}>{pct}%</Text>
          <View style={[styles.meter, { width: 40 }]}>
            <View style={[styles.meterFill, { width: `${Math.max(4, pct)}%` }]} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: 'rgba(14,14,24,0.92)', borderRightWidth: 1, borderRightColor: colors.border },
  logo: { paddingHorizontal: 20, paddingBottom: 14, alignSelf: 'flex-start' },
  railLogo: { alignSelf: 'center', paddingBottom: 14 },
  mark: { width: 40, height: 40, borderRadius: 11 },
  list: { paddingHorizontal: 12, gap: 2, paddingBottom: 12 },
  group: { color: colors.muted, fontSize: 12, fontWeight: '700', paddingHorizontal: 10, paddingTop: 6, paddingBottom: 6 },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: 10, marginHorizontal: 8, alignSelf: 'stretch' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 40, paddingHorizontal: 10, borderRadius: 11 },
  railItem: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  hover: { backgroundColor: 'rgba(255,255,255,0.05)' },
  on: { backgroundColor: 'rgba(123,97,255,0.26)' },
  label: { flex: 1, color: colors.muted, fontSize: 14, fontWeight: '700' },
  labelOn: { color: colors.text, fontWeight: '800' },
  note: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted },
  railBadge: { position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, paddingHorizontal: 4 },
  badgeText: { color: colors.bg, fontSize: 11, fontWeight: '900' },
  stats: { marginHorizontal: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  statsTop: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  pct: { color: colors.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.5 },
  pctLabel: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  meter: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden', marginTop: 8, marginBottom: 8 },
  meterFill: { height: 6, borderRadius: 3, backgroundColor: colors.keep },
  statsLine: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  railStats: { alignItems: 'center' },
  railPct: { color: colors.text, fontSize: 13, fontWeight: '900' },
});
