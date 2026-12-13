import { IS_DESKTOP } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { VideoPlayer } from 'expo-video';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import SwipeWipeMedia from '../../modules/swipewipe-media';
import type { Item } from '../media';
import { colors, formatBytes, formatDate, formatDuration } from '../theme';

const cache = new Map<string, string | null>();

export function useAudioArt(item: Item, size: number) {
  const key = `${item.id}@${size}`;
  const [uri, setUri] = useState<string | null | undefined>(cache.get(key));
  useEffect(() => {
    if (cache.has(key) || !SwipeWipeMedia) {
      setUri(cache.get(key));
      return;
    }
    let alive = true;
    SwipeWipeMedia.audioArt(item.id, size)
      .then((u) => {
        cache.set(key, u);
        if (alive) setUri(u);
      })
      .catch(() => cache.set(key, null));
    return () => {
      alive = false;
    };
  }, [key, item.id, size]);
  return uri;
}

const isVoice = (item: Item) => /voice|record|ptt|\.opus$|\.amr$/i.test(`${item.uri} ${item.filename}`);

/** Album art, or a gradient tile with a note or mic when there is none. */
export function AudioArt({ item, size, radius = 24 }: { item: Item; size: number; radius?: number }) {
  const uri = useAudioArt(item, size > 200 ? 512 : 256);
  const voice = isVoice(item);
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius }} contentFit="cover" />;
  return (
    <LinearGradient
      colors={voice ? ['#00D9F5', '#7B61FF'] : ['#FF8A3D', '#C84BFF']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: radius, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={voice ? 'mic' : 'musical-notes'} size={size * 0.42} color="rgba(255,255,255,0.92)" />
    </LinearGradient>
  );
}

/** Decorative waveform; bar heights come from the id so each track looks its own. */
function Wave({ item, progress = 0, color }: { item: Item; progress?: number; color: string }) {
  const bars = useMemo(() => {
    let h = 0;
    for (const ch of item.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return Array.from({ length: 40 }, (_, i) => {
      h = (h * 1103515245 + 12345) >>> 0;
      return 0.25 + ((h >>> 8) % 1000) / 1333 + Math.sin(i / 3) * 0.1;
    });
  }, [item.id]);
  return (
    <View style={styles.wave}>
      {bars.map((b, i) => (
        <View
          key={i}
          style={[styles.waveBar, { height: `${Math.min(100, b * 100)}%`, backgroundColor: i / bars.length <= progress ? color : 'rgba(255,255,255,0.18)' }]}
        />
      ))}
    </View>
  );
}

const subtitle = (item: Item) => [item.artist, item.album].filter(Boolean).join(' · ') || (isVoice(item) ? 'Voice note' : 'Audio');

/** Swipe card face for audio. */
export function AudioCardFace({ item }: { item: Item }) {
  return (
    <LinearGradient colors={['#1C1030', '#0E0E18']} style={[StyleSheet.absoluteFill, styles.face]}>
      <AudioArt item={item} size={200} />
      <Text style={styles.title} numberOfLines={2}>{item.filename}</Text>
      <Text style={styles.sub} numberOfLines={1}>{subtitle(item)}</Text>
      <Wave item={item} color={colors.accent2} />
      <View style={styles.pills}>
        <Text style={styles.pill}>⏱ {formatDuration(item.duration)}</Text>
        <Text style={styles.pill}>{formatBytes(item.size)}</Text>
        <Text style={styles.pill}>{formatDate(item.creationTime)}</Text>
      </View>
      <Text style={styles.hint}>{IS_DESKTOP ? 'Click' : 'Tap'} to listen</Text>
    </LinearGradient>
  );
}

/** Grid tile for audio. */
export function AudioThumb({ item }: { item: Item }) {
  return (
    <View style={[StyleSheet.absoluteFill, styles.thumb]}>
      <AudioArt item={item} size={56} radius={14} />
      <Text style={styles.thumbName} numberOfLines={2}>{item.filename}</Text>
      <Text style={styles.thumbMeta}>{formatDuration(item.duration)}</Text>
    </View>
  );
}

/** Full player page: art, waveform progress, play and pause. */
export function AudioViewer({
  item,
  width,
  height,
  player,
  active,
  paused,
  onToggle,
}: {
  item: Item;
  width: number;
  height: number;
  player: VideoPlayer;
  active: boolean;
  paused: boolean;
  onToggle: () => void;
}) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!active) {
      setT(0);
      return;
    }
    const id = setInterval(() => {
      try {
        setT(player.currentTime || 0);
      } catch {}
    }, 500);
    return () => clearInterval(id);
  }, [active, player]);
  const dur = item.duration || 1;
  return (
    <LinearGradient colors={['#1C1030', '#07070D']} style={[styles.viewer, { width, height }]}>
      <AudioArt item={item} size={Math.min(260, width - 80)} radius={32} />
      <Text style={[styles.title, { fontSize: 22 }]} numberOfLines={2}>{item.filename}</Text>
      <Text style={styles.sub}>{subtitle(item)}</Text>
      <Wave item={item} progress={active ? t / dur : 0} color={colors.keep} />
      <View style={styles.timeRow}>
        <Text style={styles.time}>{formatDuration(active ? t : 0)}</Text>
        <Text style={styles.time}>{formatDuration(item.duration)}</Text>
      </View>
      <Pressable onPress={onToggle} style={styles.play}>
        <Ionicons name={active && !paused ? 'pause' : 'play'} size={36} color="#07070D" style={!(active && !paused) ? { marginLeft: 4 } : undefined} />
      </Pressable>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  face: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 22, gap: 10 },
  title: { color: colors.text, fontSize: 20, fontWeight: '900', textAlign: 'center', marginTop: 10 },
  sub: { color: colors.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 56, alignSelf: 'stretch', marginTop: 8 },
  waveBar: { flex: 1, borderRadius: 2 },
  pills: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  pill: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  hint: { color: colors.muted, fontSize: 12, marginTop: 4 },
  thumb: { alignItems: 'center', justifyContent: 'center', padding: 6, gap: 4, backgroundColor: colors.surface },
  thumbName: { color: colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  thumbMeta: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  viewer: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 8 },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' },
  time: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  play: {
    marginTop: 16,
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: colors.keep,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
