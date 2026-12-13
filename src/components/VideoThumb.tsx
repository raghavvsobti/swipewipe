import { Image, type ImageContentFit } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import SwipeWipeMedia from '../../modules/swipewipe-media';
import type { Item } from '../media';
import { IS_IOS } from '../platform';
import { pathOf } from '../source';

/**
 * Video stills come from Android's thumbnail cache through the native module,
 * never by decoding the full video file in the image loader. At most 3 are made
 * at once, and each one is remembered for the rest of the session.
 */
const cache = new Map<string, string | null>();
const waiting: (() => void)[] = [];
let running = 0;
const MAX = 3;

function schedule<T>(job: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = () => {
      running++;
      job()
        .then(resolve, reject)
        .finally(() => {
          running--;
          waiting.shift()?.();
        });
    };
    if (running < MAX) start();
    else waiting.push(start);
  });
}

export function useVideoThumb(item: Item | undefined, size: number): string | null | undefined {
  const key = item ? `${item.id}@${size}` : '';
  const [uri, setUri] = useState<string | null | undefined>(cache.get(key));
  useEffect(() => {
    if (!item || !item.isVideo || !SwipeWipeMedia) return;
    if (cache.has(key)) {
      setUri(cache.get(key));
      return;
    }
    let alive = true;
    schedule(() => SwipeWipeMedia!.thumb(item.id, pathOf(item), true, size))
      .then((u) => {
        cache.set(key, u);
        if (alive) setUri(u);
      })
      .catch(() => {
        cache.set(key, null);
        if (alive) setUri(null);
      });
    return () => {
      alive = false;
    };
  }, [item, key, size]);
  // iOS draws a still for a video straight from its Photos address.
  if (IS_IOS && item?.isVideo) return item.uri;
  return uri;
}

/** A video's still frame, sized for where it shows. Black while loading. */
export function VideoThumb({
  item,
  size = 512,
  contentFit = 'cover',
  style,
}: {
  item: Item;
  size?: number;
  contentFit?: ImageContentFit;
  style?: StyleProp<ViewStyle>;
}) {
  const uri = useVideoThumb(item, size);
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, style]}>
      {!!uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit={contentFit} transition={120} recyclingKey={uri} />}
    </View>
  );
}
