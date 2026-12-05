import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import SwipeWipeMedia from '../../modules/swipewipe-media';
import type { Item } from '../media';
import { appDetails, openExternal } from '../source';
import { colors, formatBytes, formatDate } from '../theme';

const cache = new Map<string, string | null>();

export function useAppIcon(pkg: string, size: number) {
  const key = `${pkg}@${size}`;
  const [uri, setUri] = useState<string | null | undefined>(cache.get(key));
  useEffect(() => {
    if (cache.has(key) || !SwipeWipeMedia) {
      setUri(cache.get(key));
      return;
    }
    let alive = true;
    SwipeWipeMedia.appIcon(pkg, size)
      .then((u) => {
        cache.set(key, u);
        if (alive) setUri(u);
      })
      .catch(() => cache.set(key, null));
    return () => {
      alive = false;
    };
  }, [key, pkg, size]);
  return uri;
}

export function AppIcon({ item, size }: { item: Item; size: number }) {
  const uri = useAppIcon(item.id, size >= 120 ? 256 : 128);
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size }} contentFit="contain" />
  ) : (
    <View style={[styles.fallback, { width: size, height: size, borderRadius: size * 0.22 }]}>
      <Ionicons name="apps" size={size * 0.5} color={colors.muted} />
    </View>
  );
}

const ago = (ms?: number) => {
  if (!ms) return 'Never or unknown';
  const d = Math.floor((Date.now() - ms) / 86_400_000);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 30) return `${d} days ago`;
  if (d < 365) return `${Math.floor(d / 30)} months ago`;
  return `${Math.floor(d / 365)} years ago`;
};

function Facts({ item, light }: { item: Item; light?: boolean }) {
  const rows = [
    { icon: 'download-outline' as const, label: 'Installed', value: formatDate(item.creationTime) },
    { icon: 'refresh-outline' as const, label: 'Updated', value: formatDate(item.updated ?? item.creationTime) },
    { icon: 'time-outline' as const, label: 'Last used', value: ago(item.lastUsed) },
    { icon: 'cube-outline' as const, label: 'App size', value: formatBytes(item.size) },
  ];
  return (
    <View style={styles.facts}>
      {rows.map((r) => (
        <View key={r.label} style={styles.fact}>
          <Ionicons name={r.icon} size={16} color={light ? '#fff' : colors.accent} />
          <Text style={styles.factLabel}>{r.label}</Text>
          <Text style={styles.factValue}>{r.value}</Text>
        </View>
      ))}
    </View>
  );
}

/** Swipe card face for an app. */
export function AppCardFace({ item }: { item: Item }) {
  return (
    <LinearGradient colors={['#1A1530', '#0E0E18']} style={[StyleSheet.absoluteFill, styles.face]}>
      <View style={styles.iconRing}>
        <AppIcon item={item} size={120} />
      </View>
      <Text style={styles.name} numberOfLines={2}>{item.filename}</Text>
      <Text style={styles.pkg} numberOfLines={1}>
        {item.id}
        {item.version ? ` · v${item.version}` : ''}
      </Text>
      <Facts item={item} />
    </LinearGradient>
  );
}

/** Grid tile for an app. */
export function AppThumb({ item }: { item: Item }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.thumb]}>
      <AppIcon item={item} size={52} />
      <Text style={styles.thumbName} numberOfLines={2}>{item.filename}</Text>
    </View>
  );
}

/** Full viewer page for an app with open, info and uninstall. */
export function AppViewer({ item, width, height, onUninstall }: { item: Item; width: number; height: number; onUninstall?: (it: Item) => void }) {
  return (
    <View style={[styles.viewer, { width, height }]}>
      <AppIcon item={item} size={140} />
      <Text style={[styles.name, { marginTop: 16 }]}>{item.filename}</Text>
      <Text style={styles.pkg}>
        {item.id}
        {item.version ? ` · v${item.version}` : ''}
      </Text>
      <Facts item={item} />
      <View style={styles.btnRow}>
        <Pressable onPress={() => openExternal('apps', item).catch(() => {})} style={[styles.btn, { backgroundColor: colors.accent }]}>
          <Ionicons name="open-outline" size={18} color="#fff" />
          <Text style={styles.btnText}>Open</Text>
        </Pressable>
        <Pressable onPress={() => appDetails(item.id).catch(() => {})} style={[styles.btn, { backgroundColor: colors.surface2 }]}>
          <Ionicons name="information-circle-outline" size={18} color="#fff" />
          <Text style={styles.btnText}>App info</Text>
        </Pressable>
        {onUninstall && (
          <Pressable onPress={() => onUninstall(item)} style={[styles.btn, { backgroundColor: colors.del }]}>
            <Ionicons name="trash-outline" size={18} color="#fff" />
            <Text style={styles.btnText}>Uninstall</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  face: { alignItems: 'center', paddingTop: 70, paddingHorizontal: 20 },
  iconRing: {
    padding: 18,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  name: { color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 14, textAlign: 'center' },
  pkg: { color: colors.muted, fontSize: 12, marginTop: 4, textAlign: 'center' },
  facts: {
    alignSelf: 'stretch',
    marginTop: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.05)',
    padding: 12,
    gap: 10,
  },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  factLabel: { color: colors.muted, fontSize: 13, fontWeight: '700', flex: 1 },
  factValue: { color: colors.text, fontSize: 13, fontWeight: '800' },
  thumb: { alignItems: 'center', justifyContent: 'center', padding: 6, gap: 6, backgroundColor: colors.surface },
  thumbName: { color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  viewer: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 20 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  btnText: { color: '#fff', fontWeight: '800' },
});
