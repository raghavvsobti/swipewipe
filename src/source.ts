/**
 * One place that answers "where do items come from and how do we change them"
 * for both modes. Photos use the gallery (MediaStore media); files use the
 * native module over documents.
 */
import { findSimilar as iosSimilar } from './iosOps';
import type { Ionicons } from '@expo/vector-icons';
import * as IntentLauncher from 'expo-intent-launcher';
import { fromUri, IS_DESKTOP, IS_IOS, toUri } from './platform';
import SwipeWipeMedia, { type NativeApp, type NativeAudio, type NativeFile } from '../modules/swipewipe-media';
import {
  deleteItems as deletePhotos,
  getAlbumItems,
  loadPage as loadPhotoPage,
  mimeFor,
  ML,
  moveToAlbum as movePhotos,
  openInGallery,
  renameAlbum as renamePhotoAlbum,
  scanMonths as scanPhotoMonths,
  ungroupAlbum as ungroupPhotoAlbum,
  type Filter,
  type Item,
  type MonthStat,
  type Moved,
  type Page,
} from './media';
import type { Mode } from './mode';
import { monthKey } from './theme';

export type Album = { id: string; title: string; count: number };

const native = () => {
  if (!SwipeWipeMedia) throw new Error('This build lacks the file module');
  return SwipeWipeMedia;
};

export function fileToItem(f: NativeFile): Item {
  return {
    id: f.id,
    uri: toUri(f.path),
    isVideo: !!f.isVideo,
    width: 0,
    height: 0,
    creationTime: f.date,
    duration: 0,
    filename: f.name,
    size: f.size,
    isFile: true,
    kind: f.kind,
    mime: f.mime,
  };
}

/** Same shape for a duplicate found among photos (id is the gallery id). */
export function dupToItem(f: NativeFile, mode: Mode): Item {
  if (mode === 'files') return fileToItem(f);
  if (mode === 'audio') {
    return audioToItem({ id: f.id, path: f.path, name: f.name, title: f.name, artist: '', album: '', duration: 0, size: f.size, date: f.date, mime: f.mime });
  }
  return {
    id: f.id,
    uri: toUri(f.path),
    isVideo: !!f.isVideo,
    width: f.width ?? 0,
    height: f.height ?? 0,
    creationTime: f.date,
    duration: f.duration ?? 0,
    filename: f.name,
    size: f.size,
    mime: f.mime,
  };
}

export function audioToItem(a: NativeAudio): Item {
  return {
    id: a.id,
    uri: toUri(a.path),
    isVideo: false,
    width: 0,
    height: 0,
    creationTime: a.date,
    duration: a.duration,
    filename: a.title || a.name,
    size: a.size,
    isAudio: true,
    kind: 'audio',
    artist: a.artist,
    album: a.album,
    mime: a.mime,
  };
}

const STORAGE_ROOT = /^\/storage\/emulated\/\d+\//;
const relDir = (abs: string) => abs.replace(STORAGE_ROOT, '');

/** After a gallery move: fresh paths by id (ids do not change). */
async function refreshPaths(items: Item[]): Promise<Moved> {
  const found = await native().mediaPaths(items.map((i) => i.id));
  const out: Moved = {};
  for (const it of items) {
    const f = found[it.id];
    if (f) out[it.id] = { id: it.id, uri: toUri(f.path) };
  }
  return out;
}

export function appToItem(a: NativeApp): Item {
  return {
    id: a.id,
    uri: '',
    isVideo: false,
    width: 0,
    height: 0,
    creationTime: a.installed,
    duration: 0,
    filename: a.label,
    size: a.size,
    isApp: true,
    kind: 'app',
    version: a.version,
    updated: a.updated,
    lastUsed: a.lastUsed,
  };
}

// Installed apps change rarely: list once, refresh after uninstalls or every 2 minutes.
let appCache: { at: number; items: Item[] } | null = null;
export async function allApps(force = false): Promise<Item[]> {
  if (!force && appCache && Date.now() - appCache.at < 120_000) return appCache.items;
  const list = await native().listApps();
  appCache = { at: Date.now(), items: list.map(appToItem) };
  return appCache.items;
}

export const pathOf = (item: Item) => fromUri(item.uri);
export const folderOf = (item: Item) => pathOf(item).split('/').slice(-2, -1)[0] ?? '';

type FilterDef = { f: Filter; label: string; icon: keyof typeof Ionicons.glyphMap };

export function filtersFor(mode: Mode): FilterDef[] {
  if (mode === 'audio') {
    return [
      { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
      { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
      { f: { kind: 'audio', type: 'voice' }, label: 'Voice notes', icon: 'mic-outline' },
      { f: { kind: 'audio', type: 'music' }, label: 'Music', icon: 'musical-notes-outline' },
      { f: { kind: 'audio', type: 'whatsapp' }, label: 'WhatsApp', icon: 'logo-whatsapp' },
      { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    ];
  }
  if (mode === 'apps') {
    return [
      { f: { kind: 'recent' }, label: 'Newest', icon: 'time-outline' },
      { f: { kind: 'unused' }, label: 'Least used', icon: 'moon-outline' },
      { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
      { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    ];
  }
  if (mode === 'files') {
    return [
      { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
      { f: { kind: 'largest' }, label: 'Largest', icon: 'resize-outline' },
      { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
      { f: { kind: 'type', type: 'pdf' }, label: 'PDFs', icon: 'document-text-outline' },
      { f: { kind: 'type', type: 'doc' }, label: 'Docs', icon: 'reader-outline' },
      { f: { kind: 'type', type: 'sheet' }, label: 'Sheets', icon: 'grid-outline' },
      { f: { kind: 'type', type: 'slide' }, label: 'Slides', icon: 'easel-outline' },
      { f: { kind: 'type', type: 'archive' }, label: 'Archives', icon: 'archive-outline' },
      { f: { kind: 'type', type: 'apk' }, label: 'APKs', icon: 'logo-android' },
    ];
  }
  return [
    { f: { kind: 'recent' }, label: 'Recent', icon: 'time-outline' },
    // Size needs file access that iOS keeps from apps.
    ...(IS_IOS ? [] : [{ f: { kind: 'largest' } as Filter, label: 'Largest', icon: 'resize-outline' as const }]),
    { f: { kind: 'oldest' }, label: 'Oldest', icon: 'hourglass-outline' },
    { f: { kind: 'screenshots' }, label: 'Screenshots', icon: 'phone-portrait-outline' },
    { f: { kind: 'videos' }, label: 'Videos', icon: 'videocam-outline' },
  ];
}

export async function loadPage(mode: Mode, filter: Filter, cursor?: string): Promise<Page> {
  if (mode === 'audio') {
    const offset = cursor ? Number(cursor) : 0;
    let type = 'all';
    let sort = 'date_desc';
    let from: number | null = null;
    let to: number | null = null;
    if (filter.kind === 'audio') type = filter.type;
    if (filter.kind === 'oldest') sort = 'date_asc';
    if (filter.kind === 'largest') sort = 'size_desc';
    if (filter.kind === 'month') {
      const [y, m] = filter.key.split('-').map(Number);
      from = new Date(y, m - 1, 1).getTime();
      to = new Date(y, m, 1).getTime();
      sort = 'date_asc';
    }
    const res = await native().queryAudio(type, sort, offset, 40, from, to);
    return { items: res.items.map(audioToItem), cursor: String(offset + 40), hasMore: res.hasMore };
  }
  if (mode === 'apps') {
    const offset = cursor ? Number(cursor) : 0;
    let list = [...(await allApps(offset === 0))];
    if (filter.kind === 'month') {
      const [y, m] = filter.key.split('-').map(Number);
      const from = new Date(y, m - 1, 1).getTime();
      const to = new Date(y, m, 1).getTime();
      list = list.filter((a) => a.creationTime >= from && a.creationTime < to);
    }
    const by = {
      recent: (a: Item, b: Item) => b.creationTime - a.creationTime,
      oldest: (a: Item, b: Item) => a.creationTime - b.creationTime,
      largest: (a: Item, b: Item) => b.size - a.size,
      // Never-used apps first, then the ones used longest ago.
      unused: (a: Item, b: Item) => (a.lastUsed ?? 0) - (b.lastUsed ?? 0),
    };
    const sorter = filter.kind === 'oldest' || filter.kind === 'largest' || filter.kind === 'unused' ? by[filter.kind] : by.recent;
    list.sort(sorter);
    return { items: list.slice(offset, offset + 40), cursor: String(offset + 40), hasMore: offset + 40 < list.length };
  }
  if (mode === 'photos' && IS_DESKTOP) return desktopPhotoPage(filter, cursor);
  if (mode === 'photos' && filter.kind === 'largest') {
    const offset = cursor ? Number(cursor) : 0;
    const res = await native().mediaBySize(false, offset, 40);
    return { items: res.items.map((f) => dupToItem(f, 'photos')), cursor: String(offset + 40), hasMore: res.hasMore };
  }
  if (mode === 'photos') return loadPhotoPage(filter, cursor);
  const offset = cursor ? Number(cursor) : 0;
  const limit = 40;
  let kinds: string[] = [];
  let sort = 'date_desc';
  let from: number | null = null;
  let to: number | null = null;
  if (filter.kind === 'oldest') sort = 'date_asc';
  if (filter.kind === 'largest') sort = 'size_desc';
  if (filter.kind === 'type') kinds = [filter.type];
  if (filter.kind === 'month') {
    const [y, m] = filter.key.split('-').map(Number);
    from = new Date(y, m - 1, 1).getTime();
    to = new Date(y, m, 1).getTime();
    sort = 'date_asc';
  }
  const res = await native().queryFiles(kinds, sort, offset, limit, from, to, null);
  return { items: res.items.map(fileToItem), cursor: String(offset + limit), hasMore: res.hasMore };
}

/** Desktop: photos and videos from Pictures, Videos, Desktop and Downloads, same filters as the phone. */
async function desktopPhotoPage(filter: Filter, cursor?: string): Promise<Page> {
  const offset = cursor ? Number(cursor) : 0;
  const limit = 40;
  const map = (r: { items: NativeFile[]; hasMore: boolean }, next: string) => ({ items: r.items.map((f) => dupToItem(f, 'photos')), cursor: next, hasMore: r.hasMore });
  if (filter.kind === 'onthisday') {
    // One year back per page: the 7 days around today's date in that year.
    const back = cursor ? Number(cursor) : 1;
    const now = new Date();
    const y = now.getFullYear() - back;
    const from = new Date(y, now.getMonth(), now.getDate() - 3).getTime();
    const to = new Date(y, now.getMonth(), now.getDate() + 4).getTime();
    const r = await native().queryFiles(['media'], 'date_desc', 0, 200, from, to, null);
    return { items: r.items.map((f) => dupToItem(f, 'photos')), cursor: String(back + 1), hasMore: back < 20 };
  }
  let kinds = ['media'];
  let sort = 'date_desc';
  let from: number | null = null;
  let to: number | null = null;
  if (filter.kind === 'videos') kinds = ['video'];
  if (filter.kind === 'screenshots') kinds = ['image', 'screenshot'];
  if (filter.kind === 'oldest') sort = 'date_asc';
  if (filter.kind === 'largest') sort = 'size_desc';
  if (filter.kind === 'jump') to = filter.ts;
  if (filter.kind === 'month') {
    const [y, m] = filter.key.split('-').map(Number);
    from = new Date(y, m - 1, 1).getTime();
    to = new Date(y, m, 1).getTime();
    sort = 'date_asc';
  }
  return map(await native().queryFiles(kinds, sort, offset, limit, from, to, null), String(offset + limit));
}

export async function scanMonths(mode: Mode, onProgress?: (n: number) => void): Promise<MonthStat[]> {
  if (mode === 'photos' && !IS_DESKTOP) return scanPhotoMonths(onProgress);
  if (mode === 'audio') {
    const rows = await native().audioDates();
    const m = new Map<string, MonthStat>();
    for (const r of rows) {
      const k = monthKey(r.date);
      const st = m.get(k) ?? { key: k, total: 0, ids: [] };
      st.total++;
      st.ids.push(r.id);
      m.set(k, st);
    }
    onProgress?.(rows.length);
    return [...m.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
  }
  if (mode === 'apps') {
    const apps = await allApps();
    const m = new Map<string, MonthStat>();
    for (const a of apps) {
      const k = monthKey(a.creationTime);
      const st = m.get(k) ?? { key: k, total: 0, ids: [] };
      st.total++;
      st.ids.push(a.id);
      m.set(k, st);
    }
    onProgress?.(apps.length);
    return [...m.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
  }
  const rows = await native().fileDates(mode === 'photos' ? 'media' : 'docs');
  const map = new Map<string, MonthStat>();
  for (const r of rows) {
    const k = monthKey(r.date);
    const s = map.get(k) ?? { key: k, total: 0, ids: [] };
    s.total++;
    s.ids.push(r.id);
    map.set(k, s);
  }
  onProgress?.(rows.length);
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

export async function listAlbums(mode: Mode): Promise<Album[]> {
  if (mode === 'apps') return [];
  if (mode === 'audio') {
    const f = await native().audioFolders();
    return f.map((x) => ({ id: x.path, title: x.title, count: x.count }));
  }
  if (mode === 'files' || IS_DESKTOP) {
    const f = await native().fileFolders(mode === 'photos' ? 'media' : 'docs');
    return f.map((x) => ({ id: x.path, title: x.title, count: x.count }));
  }
  const a = await ML.getAlbumsAsync();
  return a.filter((x) => x.assetCount > 0).map((x) => ({ id: x.id, title: x.title, count: x.assetCount }));
}

export async function albumItems(mode: Mode, album: Album): Promise<Item[]> {
  if (mode === 'audio') {
    const res = await native().queryAudio('all', 'date_desc', 0, 5000, null, null);
    return res.items.filter((a) => a.path.startsWith(`${album.id}/`) && !a.path.slice(album.id.length + 1).includes('/')).map(audioToItem);
  }
  if (mode === 'photos' && !IS_DESKTOP) return getAlbumItems(album.id);
  const out: Item[] = [];
  let offset = 0;
  for (let i = 0; i < 20; i++) {
    const res = await native().queryFiles(mode === 'photos' ? ['media'] : [], 'date_desc', offset, 500, null, null, album.id);
    out.push(...res.items.map((f) => (mode === 'photos' ? dupToItem(f, 'photos') : fileToItem(f))));
    if (!res.hasMore) break;
    offset += 500;
  }
  return out;
}

/**
 * Labels as folders: many items into their label folders with one Android confirmation.
 * Photos go to DCIM/<label>, audio to Music/<label>, files to Documents/<label>.
 */
export async function moveToLabelFolders(mode: Mode, jobs: { item: Item; label: string }[]): Promise<Moved> {
  if (!jobs.length || mode === 'apps' || mode === 'phone') return {};
  if (mode === 'files') {
    const out: Moved = {};
    const byLabel = new Map<string, Item[]>();
    for (const j of jobs) byLabel.set(j.label, [...(byLabel.get(j.label) ?? []), j.item]);
    for (const [label, items] of byLabel) Object.assign(out, await moveTo('files', items, label));
    return out;
  }
  const clean = (l: string) => l.replace(/[\\/:*?"<>|]/g, ' ').trim();
  if (IS_IOS || IS_DESKTOP) {
    // iPhone: a label becomes a Photos album. Desktop: a folder in Pictures.
    const byLabel = new Map<string, Item[]>();
    for (const j of jobs) byLabel.set(clean(j.label), [...(byLabel.get(clean(j.label)) ?? []), j.item]);
    const out: Moved = {};
    for (const [label, items] of byLabel) Object.assign(out, await moveTo(mode, items, label));
    return out;
  }
  const folders = jobs.map((j) => (mode === 'audio' ? `Music/${clean(j.label)}` : `DCIM/${clean(j.label)}`));
  await native().moveGroups(jobs.map((j) => j.item.id), folders);
  return refreshPaths(jobs.map((j) => j.item));
}

/** Files: Documents/<name>. Photos: DCIM/<name>. A move, never a copy. */
export async function moveTo(mode: Mode, items: Item[], name: string, albumId?: string): Promise<Moved> {
  if (mode === 'audio') {
    await native().moveToFolder(items.map((i) => i.id), albumId ? relDir(albumId) : `Music/${name}`);
    return refreshPaths(items);
  }
  if (mode === 'photos' && !IS_DESKTOP) return movePhotos(items, name, albumId);
  const target = albumId ?? `${mode === 'photos' ? 'Pictures' : 'Documents'}/${name.replace(/[\\/:*?"<>|]/g, ' ').trim()}`;
  const map = await native().moveFiles(items.map(pathOf), target);
  const out: Moved = {};
  for (const it of items) {
    const np = map[pathOf(it)];
    if (np) out[it.id] = { id: np, uri: toUri(np) };
  }
  return out;
}

export async function renameAlbum(mode: Mode, album: Album, name: string): Promise<Moved> {
  if (mode === 'audio') {
    const items = await albumItems(mode, album);
    const parent = relDir(album.id).split('/').slice(0, -1).join('/');
    await native().moveToFolder(items.map((i) => i.id), parent ? `${parent}/${name}` : `Music/${name}`);
    return refreshPaths(items);
  }
  if (mode === 'photos' && !IS_DESKTOP) return renamePhotoAlbum(album.id, name);
  const items = await albumItems(mode, album);
  const newDir = await native().renameFolder(album.id, name);
  const out: Moved = {};
  for (const it of items) {
    const np = `${newDir}/${it.filename}`;
    out[it.id] = { id: np, uri: toUri(np) };
  }
  return out;
}

export async function ungroupAlbum(mode: Mode, album: Album): Promise<Moved> {
  if (mode === 'audio') {
    const items = await albumItems(mode, album);
    await native().moveToFolder(items.map((i) => i.id), 'Music');
    return refreshPaths(items);
  }
  if (mode === 'photos' && !IS_DESKTOP) return ungroupPhotoAlbum(album.id);
  const items = await albumItems(mode, album);
  const home = mode === 'photos' ? 'Pictures' : 'Documents';
  return moveTo(mode, items, home, home);
}

/** Apps: one Android uninstall dialog after another. Returns the ones actually removed. */
export async function uninstallApps(items: Item[]): Promise<Item[]> {
  const gone: Item[] = [];
  for (const it of items) {
    try {
      if (await native().uninstallApp(it.id)) gone.push(it);
    } catch {
      // skipped or cancelled: keep going with the rest
    }
  }
  appCache = null;
  return gone;
}

/** Deletes (or uninstalls) and returns what is really gone. */
export async function removeItems(mode: Mode, items: Item[]): Promise<Item[]> {
  if (mode === 'apps') return uninstallApps(items);
  return (await deleteMany(mode, items)) ? items : [];
}

export async function deleteMany(mode: Mode, items: Item[]): Promise<boolean> {
  if (mode === 'audio') {
    try {
      return (await native().deleteMedia(items.map((i) => i.id))) > 0;
    } catch {
      return false;
    }
  }
  if (mode === 'apps') return (await uninstallApps(items)).length > 0;
  if (mode === 'photos' && !IS_DESKTOP) return deletePhotos(items.map((i) => i.id));
  const n = await native().deleteFiles(items.map(pathOf));
  return n > 0;
}

export async function openExternal(mode: Mode, item: Item): Promise<void> {
  if (item.isApp) {
    if (!(await native().launchApp(item.id))) throw new Error('App cannot open');
    return;
  }
  if (IS_DESKTOP) return native().openPath!(pathOf(item));
  if (mode === 'photos' && !item.isFile) return openInGallery(item);
  const uri = await native().contentUriForPath(pathOf(item));
  if (!uri) throw new Error('No app found');
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: uri,
    type: mimeFor(item),
    flags: 1,
  });
}

export async function findDuplicates(mode: Mode, onProgress: (done: number, total: number) => void): Promise<Item[][]> {
  const sub = native().addListener('onScanProgress', (e) => onProgress(e.done, e.total));
  try {
    const groups = await native().findDuplicates(mode === 'photos' ? 'media' : mode === 'audio' ? 'audio' : 'files');
    return groups.map((g) => g.map((f) => dupToItem(f, mode)));
  } finally {
    sub.remove();
  }
}

/** Look-alike photos: each group leads with the largest file, the likely best shot. */
export async function findSimilar(max: number, onProgress: (done: number, total: number) => void): Promise<Item[][]> {
  if (IS_IOS) return iosSimilar(max, onProgress);
  const sub = native().addListener('onScanProgress', (e) => onProgress(e.done, e.total));
  try {
    const groups = await native().findSimilar(max);
    return groups.map((g) => g.map((f) => dupToItem(f, 'photos')));
  } finally {
    sub.remove();
  }
}

/** How many items this mode holds in total, for the "reviewed" meter. */
export async function countAll(mode: Mode): Promise<number> {
  if (mode === 'photos' && IS_DESKTOP) return (await native().fileDates('media')).length;
  if (mode === 'photos') {
    const r = await ML.getAssetsAsync({ first: 1, mediaType: [ML.MediaType.photo, ML.MediaType.video] });
    return r.totalCount;
  }
  if (mode === 'audio') return (await native().audioDates()).length;
  if (mode === 'apps') return (await allApps()).length;
  if (mode === 'files') return (await native().fileDates('docs')).length;
  return 0;
}

export async function hasFileAccess(): Promise<boolean> {
  try {
    return !!SwipeWipeMedia && (await SwipeWipeMedia.hasAllFilesAccess());
  } catch {
    return false;
  }
}

export async function requestFileAccess(): Promise<void> {
  await native().requestAllFilesAccess();
}

export const appDetails = (pkg: string) => native().appDetails(pkg);
export const hasUsageAccess = async () => {
  try {
    return !!SwipeWipeMedia && (await SwipeWipeMedia.hasUsageAccess());
  } catch {
    return false;
  }
};
export const openUsageAccess = () => native().openUsageAccess();

export const albumWord = (mode: Mode) => (mode === 'files' ? 'folder' : 'album');
