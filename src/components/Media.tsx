import * as ML from 'expo-media-library/legacy';
import { IS_IOS } from '../platform';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Item } from '../media';
import { VideoThumb } from './VideoThumb';

/** Blurred fill behind a full, uncropped photo. Videos get plain black. */
export function Backdrop({ item }: { item: Item }) {
  if (item.isVideo) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />;
  return (
    <>
      <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="cover" blurRadius={40} recyclingKey={`bg-${item.id}`} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(7,7,13,0.45)' }]} />
    </>
  );
}

/** The whole picture, uncropped. A video shows its still frame from Android's thumbnail cache. */
export function FullPhoto({ item }: { item: Item }) {
  if (item.isVideo) return <VideoThumb item={item} size={1080} contentFit="contain" />;
  return <Image source={{ uri: item.uri }} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} recyclingKey={item.id} />;
}

/**
 * One player for the whole viewer.
 * - The source changes only when the item changes; pausing and resuming never reloads it.
 * - Nothing loads until `active` is true (the page has settled), so fast swiping never queues big files.
 */
export function useSharedVideo(item: Item | null | undefined, muted: boolean, active: boolean): VideoPlayer {
  const player = useVideoPlayer(null, (p) => {
    p.loop = true;
    p.muted = muted;
  });
  const loaded = useRef<string | null>(null);
  const uri = item?.isVideo || item?.isAudio ? item.uri : null;
  const id = item?.id;

  useEffect(() => {
    let cancelled = false;
    try {
      player.muted = muted;
      if (!uri || !active) {
        player.pause();
        return;
      }
      if (loaded.current === uri) {
        player.play();
        return;
      }
      loaded.current = uri;
      // iOS lists Photos items as ph:// addresses. The player needs a file path.
      const source =
        IS_IOS && uri.startsWith('ph://') && id
          ? ML.getAssetInfoAsync(id).then((info) => ({ uri: info.localUri ?? info.uri }))
          : Promise.resolve({ uri });
      source
        .then((src) => player.replaceAsync(src))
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
  }, [uri, id, active, muted, player]);

  // Unload when nothing is a video, so the decoder lets go of big files.
  useEffect(() => {
    if (uri) return;
    const t = setTimeout(() => {
      try {
        if (loaded.current) {
          loaded.current = null;
          player.replaceAsync(null).catch(() => {});
        }
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [uri, player]);

  return player;
}

/**
 * The single video surface. It stays mounted for the viewer's whole life,
 * so Android never has to hand the decoder's surface back and forth.
 */
export function VideoLayer({ player, visible }: { player: VideoPlayer; visible: boolean }) {
  return (
    <View style={[StyleSheet.absoluteFill, { opacity: visible ? 1 : 0 }]} pointerEvents="none">
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} surfaceType="textureView" />
    </View>
  );
}
