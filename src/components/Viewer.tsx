import { pathOf } from '../source';
import { IS_DESKTOP, shortPath } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { shareItem, type Item } from '../media';
import { useMode } from '../mode';
import { openExternal } from '../source';
import { FileViewer } from './FileView';
import { AppViewer } from './AppView';
import { AudioViewer } from './AudioView';
import { colors, formatBytes, formatDate } from '../theme';
import { useSharedVideo, VideoLayer } from './Media';
import { VideoThumb } from './VideoThumb';
import { useConfig } from '../config';
import { Zoomable } from './Zoomable';

export type ViewerAction = {
  label: string | ((item: Item) => string);
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  onPress: (item: Item) => void;
};

type Props = {
  items: Item[];
  index: number | null;
  onClose: (lastIndex: number) => void;
  actions?: ViewerAction[];
  onUninstall?: (item: Item) => void;
};

/** Full-screen gallery viewer: swipe or tap arrows to move, pinch or double-tap to zoom. */
export function Viewer({ items, index, onClose, actions, onUninstall }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [cur, setCur] = useState(index ?? 0);
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const list = useRef<FlatList<Item>>(null);
  const visible = index !== null && items.length > 0;

  useEffect(() => {
    if (index !== null) {
      setCur(index);
      setChrome(true);
      setZoomed(false);
    }
  }, [index]);

  // Keep the cursor valid when an item leaves the list.
  useEffect(() => {
    if (visible && cur > items.length - 1) setCur(Math.max(0, items.length - 1));
  }, [items.length, cur, visible]);

  // Video only starts once a page has settled for a moment: fast flicking never loads big files.
  const [settled, setSettled] = useState(true);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const { config } = useConfig();
  useEffect(() => {
    setSettled(false);
    setPaused(!config.autoplayVideos);
    const t = setTimeout(() => setSettled(true), 350);
    return () => clearTimeout(t);
  }, [cur, config.autoplayVideos]);

  const go = (i: number) => {
    if (i < 0 || i >= items.length) return;
    setSettled(false);
    setCur(i);
    list.current?.scrollToIndex({ index: i, animated: true });
  };

  const item = items[cur];
  const close = () => onClose(cur);

  // Desktop: ← and → flip pages, Escape closes (the window handles Escape itself).
  const goRef = useRef(go);
  goRef.current = go;
  const curRef = useRef(cur);
  curRef.current = cur;
  useEffect(() => {
    if (!IS_DESKTOP || !visible) return;
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goRef.current(curRef.current - 1);
      else if (e.key === 'ArrowRight') goRef.current(curRef.current + 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [visible]);
  const playing = visible && settled && !!(item?.isVideo || item?.isAudio) && !paused;
  const player = useSharedVideo(visible ? item : null, muted, playing);
  const mode = useMode();

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={close} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      <GestureHandlerRootView style={styles.root}>
        {visible && (
          <FlatList
            ref={list}
            data={items}
            keyExtractor={(i) => i.id}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={Math.min(index ?? 0, items.length - 1)}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            extraData={cur}
            onScrollBeginDrag={() => setSettled(false)}
            onMomentumScrollEnd={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / width);
              if (i === cur) setSettled(true);
              else setCur(i);
            }}
            renderItem={({ item: it, index: i }) => (
              <View style={{ width, height }}>
                {it.isAudio ? (
                  <AudioViewer
                    item={it}
                    width={width}
                    height={height}
                    player={player}
                    active={i === cur && playing}
                    paused={paused}
                    onToggle={() => {
                      if (i !== cur) return;
                      setSettled(true);
                      setPaused((p) => !p);
                    }}
                  />
                ) : it.isApp ? (
                  <AppViewer item={it} width={width} height={height} onUninstall={onUninstall} />
                ) : it.isFile ? (
                  <FileViewer
                    item={it}
                    width={width}
                    height={height}
                    active={i === cur}
                    onZoomChange={setZoomed}
                    onSingleTap={() => setChrome((c) => !c)}
                    onOpenExternal={() => openExternal(mode, it).catch(() => {})}
                  />
                ) : it.isVideo ? (
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={() => {
                      if (i !== cur) return;
                      setPaused((p) => !p);
                      setChrome(true);
                    }}
                  >
                    <VideoThumb item={it} size={1080} contentFit="contain" />
                  </Pressable>
                ) : (
                  <Zoomable
                    item={it}
                    width={width}
                    height={height}
                    active={i === cur}
                    onZoomChange={setZoomed}
                    onSingleTap={() => setChrome((c) => !c)}
                  />
                )}
              </View>
            )}
          />
        )}

        {visible && <VideoLayer player={player} visible={playing && !!item?.isVideo} />}
        {visible && item?.isVideo && paused && (
          <View style={styles.playWrap} pointerEvents="box-none">
            <Pressable onPress={() => { setPaused(false); setSettled(true); }} style={styles.playBtn}>
              <Ionicons name="play" size={34} color="#fff" />
            </Pressable>
          </View>
        )}

        {visible && item && chrome && (
          <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
            <Pressable onPress={close} hitSlop={12} style={styles.icon}>
              <Ionicons name="close" size={24} color="#fff" />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.date}>{formatDate(item.creationTime)}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {cur + 1} of {items.length} · {formatBytes(item.size)}{item.width > 0 ? ` · ${item.width}×${item.height}` : ''}
              </Text>
              {IS_DESKTOP && (
                <Text style={styles.meta} numberOfLines={1} ellipsizeMode="head" selectable>
                  {shortPath(pathOf(item))}
                </Text>
              )}
            </View>
            {(item.isVideo || item.isAudio) && (
              <Pressable onPress={() => setMuted((m) => !m)} hitSlop={12} style={styles.icon}>
                <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color="#fff" />
              </Pressable>
            )}
            <Pressable onPress={() => openExternal(mode, item).catch(() => {})} hitSlop={12} style={styles.icon}>
              <Ionicons name="open-outline" size={22} color="#fff" />
            </Pressable>
            <Pressable onPress={() => shareItem(item).catch(() => {})} hitSlop={12} style={styles.icon}>
              <Ionicons name="share-social" size={22} color="#fff" />
            </Pressable>
          </View>
        )}

        {visible && item && chrome && (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]}>
            {items.length > 1 && (
              <View style={styles.navRow}>
                <Pressable onPress={() => go(cur - 1)} disabled={cur === 0} style={[styles.nav, cur === 0 && styles.off]}>
                  <Ionicons name="chevron-back" size={20} color="#fff" />
                  <Text style={styles.navText}>Prev</Text>
                </Pressable>
                <Text style={styles.count}>
                  {cur + 1} / {items.length}
                </Text>
                <Pressable
                  onPress={() => go(cur + 1)}
                  disabled={cur >= items.length - 1}
                  style={[styles.nav, cur >= items.length - 1 && styles.off]}
                >
                  <Text style={styles.navText}>Next</Text>
                  <Ionicons name="chevron-forward" size={20} color="#fff" />
                </Pressable>
              </View>
            )}
            {!!actions?.length && (
              <View style={styles.actionRow}>
                {actions.map((a, i) => (
                  <Pressable key={i} onPress={() => a.onPress(item)} style={[styles.action, { borderColor: a.color }]}>
                    <Ionicons name={a.icon} size={18} color={a.color} />
                    <Text style={styles.actionText}>{typeof a.label === 'function' ? a.label(item) : a.label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {!item.isVideo && <Text style={styles.hint}>{IS_DESKTOP ? 'Double-click to zoom · ← → flip · Esc closes' : 'Pinch or double-tap to zoom · tap to hide'}</Text>}
          </View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingBottom: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  playWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  playBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  date: { color: '#fff', fontSize: 16, fontWeight: '800' },
  meta: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 2 },
  bottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 12,
    paddingTop: 14,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 16 },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  off: { opacity: 0.3 },
  navText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  count: { color: '#fff', fontWeight: '800', fontSize: 14 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(21,21,34,0.92)',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, paddingHorizontal: 16 },
  actionText: { color: colors.text, fontWeight: '800', fontSize: 14 },
  hint: { color: 'rgba(255,255,255,0.55)', fontSize: 11 },
});
