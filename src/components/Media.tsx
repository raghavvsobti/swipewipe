import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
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

/** Autoplaying, muted, looping video for the top card. */
export function CardVideo({ item }: { item: Item }) {
  const player = useVideoPlayer({ uri: item.uri }, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  useEffect(() => () => {
    try {
      player.pause();
    } catch {}
  }, [player]);
  return (
    <>
      <VideoView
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
export function ViewerVideo({ item }: { item: Item }) {
  const player = useVideoPlayer({ uri: item.uri }, (p) => {
    p.loop = true;
    p.muted = false;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="contain"
      nativeControls
      surfaceType="textureView"
    />
  );
}

const styles = StyleSheet.create({
  soundHint: {
    position: 'absolute',
    top: 60,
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
