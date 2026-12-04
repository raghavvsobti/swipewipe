import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Item } from '../media';

/** Blurred fill behind a full, uncropped photo or video. */
export function Backdrop({ item }: { item: Item }) {
  return (
    <>
      <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} recyclingKey={`bg-${item.id}`} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(7,7,13,0.45)' }]} />
    </>
  );
}

export function FullPhoto({ item }: { item: Item }) {
  return (
    <Image
      source={{ uri: item.uri }}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      transition={150}
      recyclingKey={item.id}
    />
  );
}

/**
 * One long-lived player per screen. Switching cards swaps the source
 * instead of creating and releasing a player each time, which is what
 * crashed when several videos came in a row.
 */
export function useSharedVideo(item: Item | null | undefined, muted: boolean, active: boolean): VideoPlayer {
  const player = useVideoPlayer(null, (p) => {
    p.loop = true;
    p.muted = muted;
  });
  const uri = item?.isVideo ? item.uri : null;
  useEffect(() => {
    let cancelled = false;
    try {
      if (!uri || !active) {
        player.pause();
        return;
      }
      player.muted = muted;
      player
        .replaceAsync({ uri })
        .then(() => {
          if (!cancelled) player.play();
        })
        .catch(() => {});
    } catch {
      // player released during unmount
    }
    return () => {
      cancelled = true;
    };
  }, [uri, active, muted, player]);
  return player;
}

/** Muted looping video for the top card, drawn over its own thumbnail. */
export function CardVideo({ item, player }: { item: Item; player: VideoPlayer }) {
  return (
    <>
      <FullPhoto item={item} />
      <VideoView
        key={item.id}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        surfaceType="textureView"
      />
      <View style={styles.soundHint} pointerEvents="none">
        <Ionicons name="volume-mute" size={14} color="#fff" />
        <Text style={styles.soundText}>Tap to play with sound</Text>
      </View>
    </>
  );
}

/** Full-screen video with sound and native controls. */
export function ViewerVideo({ item, player }: { item: Item; player: VideoPlayer }) {
  return (
    <>
      <FullPhoto item={item} />
      <VideoView
        key={item.id}
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls
        surfaceType="textureView"
      />
    </>
  );
}

const styles = StyleSheet.create({
  soundHint: {
    position: 'absolute',
    bottom: 112,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  soundText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
