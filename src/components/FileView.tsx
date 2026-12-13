import { IS_DESKTOP } from '../platform';
import { MONO } from '../platform';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import SwipeWipeMedia, { type OfficeText } from '../../modules/swipewipe-media';
import type { Item } from '../media';
import { pathOf } from '../source';
import { colors, formatBytes, formatDate } from '../theme';
import { Zoomable } from './Zoomable';

const KIND: Record<string, { color: string; icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  pdf: { color: '#FF4D6A', icon: 'document-text', label: 'PDF' },
  doc: { color: '#4F8CFF', icon: 'reader', label: 'Document' },
  sheet: { color: '#21C17A', icon: 'grid', label: 'Spreadsheet' },
  slide: { color: '#FF8A3D', icon: 'easel', label: 'Slides' },
  archive: { color: '#A06CFF', icon: 'archive', label: 'Archive' },
  apk: { color: '#3DDC84', icon: 'logo-android', label: 'App installer' },
  ebook: { color: '#E0B04F', icon: 'book', label: 'eBook' },
  other: { color: '#8C8CA8', icon: 'document', label: 'File' },
};

export const kindInfo = (item: Item) => KIND[item.kind ?? 'other'] ?? KIND.other;
const ext = (item: Item) => item.filename.split('.').pop()?.toUpperCase() ?? '';
const TEXT_EXT = ['TXT', 'MD', 'CSV', 'TSV', 'JSON', 'XML', 'HTML', 'HTM', 'LOG', 'RTF'];
const OFFICE_EXT = ['DOCX', 'XLSX', 'PPTX'];

/** First page of a PDF as an image, cached on disk by the native side. */
function usePdfPage(item: Item, page: number, width: number, enabled = true) {
  const [res, setRes] = useState<{ uri: string; width: number; height: number; count: number } | null>(null);
  useEffect(() => {
    if (!enabled || item.kind !== 'pdf' || !SwipeWipeMedia) return;
    let alive = true;
    SwipeWipeMedia.pdfPage(pathOf(item), page, width)
      .then((r) => alive && setRes(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [item, page, width, enabled]);
  return res;
}

/** Big icon tile with the file type, used when no preview exists. */
export function FileIcon({ item, size = 64 }: { item: Item; size?: number }) {
  const k = kindInfo(item);
  return (
    <View style={[styles.iconTile, { width: size * 1.6, height: size * 1.6, borderColor: k.color }]}>
      <Ionicons name={k.icon} size={size} color={k.color} />
      <Text style={[styles.iconExt, { color: k.color, fontSize: Math.max(10, size / 5) }]}>{ext(item)}</Text>
    </View>
  );
}

/** Small square for grids. */
export function FileThumb({ item }: { item: Item }) {
  const pdf = usePdfPage(item, 0, 300);
  const k = kindInfo(item);
  return (
    <View style={[StyleSheet.absoluteFill, styles.thumb]}>
      {pdf ? (
        <Image source={{ uri: pdf.uri }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" />
      ) : (
        <Ionicons name={k.icon} size={34} color={k.color} />
      )}
      <View style={[styles.thumbExt, { backgroundColor: k.color }]}>
        <Text style={styles.thumbExtText}>{ext(item)}</Text>
      </View>
      <Text style={styles.thumbName} numberOfLines={2}>{item.filename}</Text>
    </View>
  );
}

/** A short text peek for the swipe card. */
function usePeek(item: Item) {
  const [peek, setPeek] = useState<string | null>(null);
  useEffect(() => {
    if (!SwipeWipeMedia) return;
    let alive = true;
    const e = ext(item);
    const path = pathOf(item);
    if (TEXT_EXT.includes(e)) {
      SwipeWipeMedia.readText(path, 4000).then((t) => alive && setPeek(t)).catch(() => {});
    } else if (OFFICE_EXT.includes(e)) {
      SwipeWipeMedia.officeText(path)
        .then((o) => {
          if (!alive) return;
          if (o.kind === 'docx') setPeek(o.paragraphs.filter(Boolean).slice(0, 30).join('\n'));
          else if (o.kind === 'pptx') setPeek(o.slides.slice(0, 3).map((s, i) => `Slide ${i + 1}\n${s.join('\n')}`).join('\n\n'));
          else if (o.kind === 'xlsx') setPeek(o.rows.slice(0, 20).map((r) => r.join('  |  ')).join('\n'));
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [item]);
  return peek;
}

/** What the swipe card shows for a document. */
export function FileCardFace({ item }: { item: Item }) {
  const pdf = usePdfPage(item, 0, 900);
  const peek = usePeek(item);
  const k = kindInfo(item);
  return (
    <View style={[StyleSheet.absoluteFill, styles.face]}>
      {pdf ? (
        <View style={styles.paperWrap}>
          <Image source={{ uri: pdf.uri }} style={styles.paper} contentFit="contain" />
        </View>
      ) : peek ? (
        <View style={styles.peekWrap}>
          <View style={styles.peekHead}>
            <Ionicons name={k.icon} size={18} color={k.color} />
            <Text style={[styles.peekKind, { color: k.color }]}>{k.label}</Text>
          </View>
          <Text style={styles.peek} numberOfLines={18}>{peek}</Text>
        </View>
      ) : (
        <View style={styles.iconWrap}>
          <FileIcon item={item} size={72} />
        </View>
      )}
      <View style={styles.faceName}>
        <Text style={styles.faceTitle} numberOfLines={2}>{item.filename}</Text>
        <Text style={styles.faceMeta}>
          {k.label}
          {pdf ? ` · ${pdf.count} ${pdf.count === 1 ? 'page' : 'pages'}` : ''}
        </Text>
      </View>
    </View>
  );
}

/** Full viewer page for a document. */
export function FileViewer({
  item,
  width,
  height,
  active,
  onZoomChange,
  onSingleTap,
  onOpenExternal,
}: {
  item: Item;
  width: number;
  height: number;
  active: boolean;
  onZoomChange: (z: boolean) => void;
  onSingleTap: () => void;
  onOpenExternal: () => void;
}) {
  const e = ext(item);
  if (item.kind === 'pdf' && IS_DESKTOP && active) {
    // Desktop: the built-in PDF reader, with its own zoom, search and pages.
    return React.createElement('iframe', { src: item.uri, title: item.filename, style: { width, height, border: 0, background: '#fff' } });
  }
  if (item.kind === 'pdf') {
    return <PdfPages item={item} width={width} height={height} active={active} onZoomChange={onZoomChange} onSingleTap={onSingleTap} />;
  }
  if (TEXT_EXT.includes(e) || OFFICE_EXT.includes(e)) return <TextDoc item={item} height={height} active={active} />;
  return (
    <View style={[styles.unknown, { width, height }]}>
      <FileIcon item={item} size={80} />
      <Text style={styles.unknownName}>{item.filename}</Text>
      <Text style={styles.unknownMeta}>
        {kindInfo(item).label} · {formatBytes(item.size)} · {formatDate(item.creationTime)}
      </Text>
      <Pressable onPress={onOpenExternal} style={styles.openBtn}>
        <Ionicons name="open-outline" size={18} color="#fff" />
        <Text style={styles.openText}>Open with another app</Text>
      </Pressable>
    </View>
  );
}

function PdfPages({
  item,
  width,
  height,
  active,
  onZoomChange,
  onSingleTap,
}: {
  item: Item;
  width: number;
  height: number;
  active: boolean;
  onZoomChange: (z: boolean) => void;
  onSingleTap: () => void;
}) {
  const first = usePdfPage(item, 0, 1080, active);
  const [zoomed, setZoomed] = useState(false);
  if (!active) {
    return (
      <View style={[styles.center, { width, height }]}>
        <FileIcon item={item} />
      </View>
    );
  }
  if (!first) {
    return (
      <View style={[styles.center, { width, height }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  const pages = Array.from({ length: Math.min(first.count, 300) }, (_, i) => i);
  const pageH = Math.round((width * first.height) / first.width);
  return (
    <FlatList
      style={{ width, height }}
      data={pages}
      keyExtractor={(i) => String(i)}
      scrollEnabled={!zoomed}
      contentContainerStyle={{ paddingTop: 90, paddingBottom: 140, gap: 8 }}
      initialNumToRender={2}
      windowSize={5}
      renderItem={({ item: i }) => (
        <PdfPage
          item={item}
          page={i}
          width={width}
          height={pageH}
          onZoomChange={(z) => {
            setZoomed(z);
            onZoomChange(z);
          }}
          onSingleTap={onSingleTap}
        />
      )}
    />
  );
}

function PdfPage({
  item,
  page,
  width,
  height,
  onZoomChange,
  onSingleTap,
}: {
  item: Item;
  page: number;
  width: number;
  height: number;
  onZoomChange: (z: boolean) => void;
  onSingleTap: () => void;
}) {
  const res = usePdfPage(item, page, 1080);
  if (!res) return <View style={{ width, height, backgroundColor: '#fff', opacity: 0.08 }} />;
  return (
    <View style={{ width, height, backgroundColor: '#fff' }}>
      <Zoomable
        item={{ ...item, id: `${item.id}#${page}`, uri: res.uri }}
        width={width}
        height={height}
        active
        onZoomChange={onZoomChange}
        onSingleTap={onSingleTap}
      />
    </View>
  );
}

function TextDoc({ item, height, active }: { item: Item; height: number; active: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const [office, setOffice] = useState<OfficeText | null>(null);
  useEffect(() => {
    if (!active || !SwipeWipeMedia) return;
    const e = ext(item);
    if (OFFICE_EXT.includes(e)) SwipeWipeMedia.officeText(pathOf(item)).then(setOffice).catch(() => setText(''));
    else SwipeWipeMedia.readText(pathOf(item), 400_000).then(setText).catch(() => setText(''));
  }, [item, active]);

  if (!active) return <View style={{ height }} />;
  if (text === null && office === null) {
    return (
      <View style={[styles.center, { height }]}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  return (
    <ScrollView style={{ height }} contentContainerStyle={styles.docPad}>
      {office?.kind === 'docx' &&
        office.paragraphs.map((p, i) => (
          <Text key={i} style={styles.docPara} selectable>
            {p || ' '}
          </Text>
        ))}
      {office?.kind === 'pptx' &&
        office.slides.map((s, i) => (
          <View key={i} style={styles.slide}>
            <Text style={styles.slideNo}>Slide {i + 1}</Text>
            {s.map((line, j) => (
              <Text key={j} style={j === 0 ? styles.slideTitle : styles.slideLine} selectable>
                {line}
              </Text>
            ))}
          </View>
        ))}
      {office?.kind === 'xlsx' && (
        <ScrollView horizontal>
          <View>
            {office.rows.map((r, i) => (
              <View key={i} style={[styles.xRow, i === 0 && styles.xHead]}>
                {r.map((c, j) => (
                  <Text key={j} style={[styles.xCell, i === 0 && { fontWeight: '800' }]} numberOfLines={2} selectable>
                    {c}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      )}
      {office?.kind === 'none' && <Text style={styles.docPara}>No readable text inside this file.</Text>}
      {text !== null && (
        <Text style={styles.mono} selectable>
          {text || 'This file looks empty.'}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  iconTile: {
    borderWidth: 2,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    gap: 4,
  },
  iconExt: { fontWeight: '900', letterSpacing: 1 },
  thumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface2 },
  thumbExt: { position: 'absolute', top: 6, left: 6, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  thumbExtText: { color: '#fff', fontSize: 9, fontWeight: '900' },
  thumbName: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 5,
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  face: { backgroundColor: colors.bg2 },
  paperWrap: { position: 'absolute', top: 70, left: 18, right: 18, bottom: 150, alignItems: 'center', justifyContent: 'center' },
  paper: { width: '100%', height: '100%' },
  peekWrap: {
    position: 'absolute',
    top: 70,
    left: 18,
    right: 18,
    bottom: 150,
    borderRadius: 16,
    padding: 16,
    backgroundColor: '#F6F6FB',
    overflow: 'hidden',
  },
  peekHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  peekKind: { fontWeight: '800', fontSize: 12 },
  peek: { color: '#1C1C28', fontSize: 13, lineHeight: 19 },
  iconWrap: { position: 'absolute', top: 70, left: 0, right: 0, bottom: 150, alignItems: 'center', justifyContent: 'center' },
  faceName: { position: 'absolute', left: 20, right: 20, bottom: 92 },
  faceTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  faceMeta: { color: colors.muted, fontSize: 12, marginTop: 4, fontWeight: '600' },
  center: { alignItems: 'center', justifyContent: 'center' },
  unknown: { alignItems: 'center', justifyContent: 'center', padding: 30, gap: 12 },
  unknownName: { color: '#fff', fontSize: 18, fontWeight: '800', textAlign: 'center' },
  unknownMeta: { color: 'rgba(255,255,255,0.7)', fontSize: 13 },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  openText: { color: '#fff', fontWeight: '800' },
  docPad: { paddingTop: 100, paddingBottom: 160, paddingHorizontal: 18, backgroundColor: '#F6F6FB', minHeight: '100%' },
  docPara: { color: '#1C1C28', fontSize: 15, lineHeight: 23, marginBottom: 10 },
  mono: { color: '#1C1C28', fontSize: 13, lineHeight: 19, fontFamily: MONO },
  slide: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#E2E2EE' },
  slideNo: { color: '#8C8CA8', fontSize: 11, fontWeight: '800', marginBottom: 6 },
  slideTitle: { color: '#1C1C28', fontSize: 17, fontWeight: '800', marginBottom: 6 },
  slideLine: { color: '#2E2E40', fontSize: 14, lineHeight: 20, marginBottom: 4 },
  xRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#E2E2EE' },
  xHead: { backgroundColor: '#E9E9F5' },
  xCell: { width: 120, paddingVertical: 8, paddingHorizontal: 8, color: '#1C1C28', fontSize: 12, borderRightWidth: 1, borderColor: '#E2E2EE' },
});
