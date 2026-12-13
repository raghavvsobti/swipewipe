import * as ML from 'expo-media-library/legacy';
import { Album as NAlbum, Asset as NAsset } from 'expo-media-library';
import { File } from 'expo-file-system';
import * as FSLegacy from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking } from 'react-native';
import { IS_DESKTOP, IS_IOS, fromUri } from './platform';
import SwipeWipeMedia from '../modules/swipewipe-media';
import { monthKey } from './theme';

export type Item = {
  id: string;
  uri: string;
  isVideo: boolean;
  width: number;
  height: number;
  creationTime: number;
  duration: number;
  filename: string;
  size: number;
  albumId?: string;
  /** Files mode: a document, its id is its path. */
  isFile?: boolean;
  kind?: string;
  mime?: string | null;
  /** Audio mode: music, voice notes, recordings. */
  isAudio?: boolean;
  artist?: string;
  album?: string;
  /** Apps mode: id is the package name. */
  isApp?: boolean;
  version?: string;
  updated?: number;
  lastUsed?: number;
};

export type Filter =
  | { kind: 'recent' }
  | { kind: 'oldest' }
  | { kind: 'screenshots' }
  | { kind: 'videos' }
  | { kind: 'largest' }
  | { kind: 'unused' }
  | { kind: 'audio'; type: 'music' | 'voice' | 'whatsapp' }
  | { kind: 'rethink'; cat?: string }
  | { kind: 'type'; type: string }
  | { kind: 'month'; key: string }
  /** This week of the year, in earlier years. */
  | { kind: 'onthisday' }
  /** Time machine: start at a moment in the past and walk back from there. */
  | { kind: 'jump'; ts: number };

export function fileSize(uri: string, width: number, height: number, isVideo: boolean): number {
  try {
    const f = new File(uri) as unknown as { size?: number | null };
    const s = f.size;
    if (typeof s === 'number' && s > 0) return s;
  } catch {
    // fall through to estimate
  }
  // Estimate when the file system blocks direct reads.
  return isVideo ? 15 * 1024 * 1024 : Math.round(width * height * 0.35) || 2 * 1024 * 1024;
}

export function toItem(a: ML.Asset): Item {
  const isVideo = a.mediaType === 'video';
  return {
    id: a.id,
    uri: a.uri,
    isVideo,
    width: a.width,
    height: a.height,
    creationTime: a.creationTime,
    duration: a.duration,
    filename: a.filename,
    size: 0,
    albumId: a.albumId,
  };
}

let screenshotAlbum: ML.Album | null | undefined;

async function getScreenshotAlbum(): Promise<ML.Album | null> {
  if (screenshotAlbum !== undefined) return screenshotAlbum;
  try {
    const albums = await ML.getAlbumsAsync();
    screenshotAlbum = albums.find((a) => /screenshot/i.test(a.title)) ?? null;
  } catch {
    screenshotAlbum = null;
  }
  return screenshotAlbum;
}

export type Page = { items: Item[]; cursor?: string; hasMore: boolean };

const BOTH = [ML.MediaType.photo, ML.MediaType.video];

/** A random moment between the oldest photo and now. */
export async function randomMoment(): Promise<number> {
  if (IS_DESKTOP && SwipeWipeMedia) {
    const dates = await SwipeWipeMedia.fileDates('media');
    const oldest = dates.reduce((m, d) => Math.min(m, d.date || m), Date.now() - 365 * 864e5);
    return Math.round(oldest + Math.random() * (Date.now() - oldest));
  }
  const r = await ML.getAssetsAsync({ first: 1, mediaType: BOTH, sortBy: [[ML.SortBy.creationTime, true]] });
  const oldest = r.assets.at(0)?.creationTime || Date.now() - 365 * 864e5;
  return Math.round(oldest + Math.random() * (Date.now() - oldest));
}

export async function loadPage(filter: Filter, cursor?: string): Promise<Page> {
  if (filter.kind === 'onthisday') {
    // One call per year back: the 7 days around today's date in that year.
    const back = cursor ? Number(cursor) : 1;
    const now = new Date();
    const y = now.getFullYear() - back;
    const res = await ML.getAssetsAsync({
      first: 200,
      mediaType: BOTH,
      sortBy: [[ML.SortBy.creationTime, false]],
      createdAfter: new Date(y, now.getMonth(), now.getDate() - 3).getTime() - 1,
      createdBefore: new Date(y, now.getMonth(), now.getDate() + 4).getTime(),
    });
    return { items: res.assets.map(toItem), cursor: String(back + 1), hasMore: back < 20 };
  }
  const opts: ML.AssetsOptions = {
    first: 60,
    after: cursor,
    mediaType: [ML.MediaType.photo, ML.MediaType.video],
    sortBy: [[ML.SortBy.creationTime, false]],
  };
  switch (filter.kind) {
    case 'oldest':
      opts.sortBy = [[ML.SortBy.creationTime, true]];
      break;
    case 'videos':
      opts.mediaType = ML.MediaType.video;
      break;
    case 'screenshots': {
      const album = await getScreenshotAlbum();
      if (!album) return { items: [], hasMore: false };
      opts.album = album;
      opts.mediaType = ML.MediaType.photo;
      break;
    }
    case 'jump':
      opts.createdBefore = filter.ts;
      break;
    case 'month': {
      const [y, m] = filter.key.split('-').map(Number);
      opts.createdAfter = new Date(y, m - 1, 1).getTime() - 1;
      opts.createdBefore = new Date(y, m, 1).getTime();
      opts.sortBy = [[ML.SortBy.creationTime, true]];
      break;
    }
  }
  const res = await ML.getAssetsAsync(opts);
  return { items: res.assets.map(toItem), cursor: res.endCursor, hasMore: res.hasNextPage };
}

export type MonthStat = { key: string; total: number; ids: string[] };

export async function scanMonths(onProgress?: (n: number) => void): Promise<MonthStat[]> {
  const map = new Map<string, MonthStat>();
  let after: string | undefined;
  let seen = 0;
  for (;;) {
    const res = await ML.getAssetsAsync({
      first: 1000,
      after,
      mediaType: [ML.MediaType.photo, ML.MediaType.video],
      sortBy: [[ML.SortBy.creationTime, false]],
    });
    for (const a of res.assets) {
      const k = monthKey(a.creationTime || a.modificationTime || 0);
      let s = map.get(k);
      if (!s) {
        s = { key: k, total: 0, ids: [] };
        map.set(k, s);
      }
      s.total++;
      s.ids.push(a.id);
    }
    seen += res.assets.length;
    onProgress?.(seen);
    if (!res.hasNextPage || !res.endCursor) break;
    after = res.endCursor;
  }
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : -1));
}

export async function deleteItems(ids: string[]): Promise<boolean> {
  try {
    return await ML.deleteAssetsAsync(ids);
  } catch {
    return false;
  }
}

let albumTitles: Record<string, string> | null = null;

/** Map of gallery album id to its name, cached until the next move. */
export async function getAlbumTitles(force = false): Promise<Record<string, string>> {
  if (albumTitles && !force) return albumTitles;
  try {
    const list = await ML.getAlbumsAsync();
    albumTitles = Object.fromEntries(list.map((a) => [a.id, a.title]));
  } catch {
    albumTitles = albumTitles ?? {};
  }
  return albumTitles;
}

export type Moved = Record<string, { id: string; uri: string; albumId?: string }>;

function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m || 'Unknown error';
}

export function isUserCancel(e: unknown): boolean {
  return /did not grant|denied|cancel/i.test(errText(e));
}

async function refresh(items: Item[]): Promise<Moved> {
  const out: Moved = {};
  await Promise.all(
    items.map(async (i) => {
      try {
        const info = await ML.getAssetInfoAsync(i.id);
        if (info?.uri) out[i.id] = { id: i.id, uri: info.uri, albumId: info.albumId };
      } catch {
        // asset gone or unreadable
      }
    }),
  );
  return out;
}

/** Modern path: MediaStore relative-path update. Keeps ids, one Android confirm. */
async function moveModern(items: Item[], albumName: string, albumId?: string): Promise<Moved> {
  const uris = await Promise.all(items.map((i) => ML.getAssetContentUriAsync(i.id)));
  const assets = uris.map((u) => new NAsset(u));
  const album = albumId ? new NAlbum(albumId) : await NAlbum.get(albumName);
  if (album) await album.add(assets);
  else await NAlbum.create(albumName, assets, true);
  return refresh(items);
}

/** Fallback path: older API. Files get new ids, so match them back by file name. */
async function moveLegacy(items: Item[], albumName: string): Promise<Moved> {
  let album = await ML.getAlbumAsync(albumName);
  let rest = items;
  if (!album) {
    album = await ML.createAlbumAsync(albumName, items[0].id, false);
    rest = items.slice(1);
  }
  if (rest.length) {
    const ok = await ML.addAssetsToAlbumAsync(rest.map((i) => i.id), album, false);
    if (!ok) throw new Error('Move cancelled');
  }
  const res = await ML.getAssetsAsync({
    album,
    first: 5000,
    mediaType: [ML.MediaType.photo, ML.MediaType.video],
  });
  const byName = new Map(res.assets.map((a) => [a.filename, a]));
  const out: Moved = {};
  for (const i of items) {
    const a = byName.get(i.filename);
    if (a) out[i.id] = { id: a.id, uri: a.uri, albumId: a.albumId };
  }
  return out;
}

/** Relative folder of an existing album, read from one of its files. */
async function albumFolder(albumId: string): Promise<string | null> {
  try {
    const res = await ML.getAssetsAsync({ album: albumId, first: 1, mediaType: [ML.MediaType.photo, ML.MediaType.video] });
    const uri = res.assets[0]?.uri;
    if (!uri) return null;
    const path = decodeURIComponent(uri.replace(/^file:\/\//, ''));
    const m = path.match(/^\/storage\/emulated\/\d+\/(.+)\/[^/]+$/);
    return m ? `${m[1]}/` : null;
  } catch {
    return null;
  }
}

const norm = (t: string) => t.normalize('NFC').trim().toLowerCase();
const folderName = (t: string) => t.replace(/[\\/:*?"<>|]/g, ' ').trim().replace(/\.+$/, '');

/** Items in albums named like `name` that do not sit in DCIM/<name> yet. */
async function sameNameStragglers(name: string): Promise<Item[]> {
  if (IS_IOS) return [];
  let albums: ML.Album[] = [];
  try {
    albums = await ML.getAlbumsAsync();
  } catch {
    return [];
  }
  const want = `/DCIM/${folderName(name)}/`;
  const out: Item[] = [];
  for (const a of albums.filter((x) => norm(x.title) === norm(name))) {
    const items = await getAlbumItems(a.id);
    out.push(...items.filter((i) => !decodeURIComponent(i.uri).includes(want)));
  }
  return out;
}

/** Merges every set of same-name albums into one DCIM/<name> album. Returns groups merged. */
export async function mergeDuplicateAlbums(onGroup?: (name: string) => void): Promise<{ groups: number; moved: Moved }> {
  if (IS_IOS || IS_DESKTOP) return { groups: 0, moved: {} };
  if (!SwipeWipeMedia) throw new Error('Needs Android 11 or newer');
  const albums = await ML.getAlbumsAsync();
  const byName = new Map<string, ML.Album[]>();
  for (const a of albums) byName.set(norm(a.title), [...(byName.get(norm(a.title)) ?? []), a]);
  let groups = 0;
  let moved: Moved = {};
  for (const list of byName.values()) {
    if (list.length < 2) continue;
    const name = list.at(0)?.title ?? '';
    onGroup?.(name);
    const stragglers = await sameNameStragglers(name);
    if (!stragglers.length) continue;
    await SwipeWipeMedia.moveToFolder(stragglers.map((i) => i.id), name);
    moved = { ...moved, ...(await refresh(stragglers)) };
    groups++;
  }
  albumTitles = null;
  return { groups, moved };
}

/**
 * Moves items into a real gallery album. The file moves, so no duplicate is made.
 * Returns the new id, uri and album for each old id.
 */
export async function moveToAlbum(items: Item[], albumName: string, albumId?: string): Promise<Moved> {
  if (!items.length) return {};
  let out: Moved;
  if (SwipeWipeMedia) {
    // One album per name, always at DCIM/<name>: photos and videos together, ids stay the same.
    // Any other album with the same name gets merged in during the same move (one confirm).
    const titles = await getAlbumTitles();
    const name = (albumId && titles[albumId]) || albumName;
    const others = await sameNameStragglers(name);
    const ids = new Set(items.map((i) => i.id));
    const all = [...items, ...others.filter((o) => !ids.has(o.id))];
    await SwipeWipeMedia.moveToFolder(all.map((i) => i.id), name);
    albumTitles = null;
    return refresh(all);
  }
  try {
    // iOS albums hold references to the same photo, so no move and no duplicate. Its API is the legacy one.
    out = IS_IOS ? await moveLegacy(items, albumName) : await moveModern(items, albumName, albumId);
  } catch (e) {
    if (isUserCancel(e)) throw e;
    try {
      out = await moveLegacy(items, albumName);
    } catch (e2) {
      if (isUserCancel(e2)) throw e2;
      throw new Error(`${errText(e)} | fallback: ${errText(e2)}`);
    }
  }
  albumTitles = null;
  return out;
}

/** All photos and videos inside a phone album. */
export async function getAlbumItems(albumId: string): Promise<Item[]> {
  const out: Item[] = [];
  let after: string | undefined;
  for (let i = 0; i < 40; i++) {
    const res = await ML.getAssetsAsync({
      album: albumId,
      first: 500,
      after,
      mediaType: [ML.MediaType.photo, ML.MediaType.video],
      sortBy: [[ML.SortBy.creationTime, false]],
    });
    out.push(...res.assets.map(toItem));
    if (!res.hasNextPage || !res.endCursor) break;
    after = res.endCursor;
  }
  return out;
}

/** Renames a phone album by moving its files into a folder with the new name. */
export async function renameAlbum(albumId: string, newName: string): Promise<Moved> {
  const items = await getAlbumItems(albumId);
  if (!items.length) return {};
  if (IS_IOS) {
    // No rename in the Photos API: make the new album, then drop the old one. Photos stay in the library.
    const [first, ...rest] = items;
    const made = await ML.createAlbumAsync(newName, first.id, false);
    if (rest.length) await ML.addAssetsToAlbumAsync(rest.map((i) => i.id), made, false);
    const old = await ML.getAlbumAsync((await getAlbumTitles(true))[albumId] ?? '');
    if (old && old.id === albumId) await ML.deleteAlbumsAsync([old], false);
    albumTitles = null;
    return refresh(items);
  }
  if (!SwipeWipeMedia) throw new Error('Renaming needs Android 11 or newer');
  const folder = await albumFolder(albumId);
  const target = folder ? folder.replace(/[^/]+\/$/, `${newName}/`) : newName;
  await SwipeWipeMedia.moveToFolder(items.map((i) => i.id), target);
  albumTitles = null;
  return refresh(items);
}

/** Removes an album without deleting photos: files go back to the camera folder. */
export async function ungroupAlbum(albumId: string): Promise<Moved> {
  const items = await getAlbumItems(albumId);
  if (!items.length) return {};
  if (IS_IOS) {
    // Deleting an album on iOS leaves its photos in the library.
    const old = (await ML.getAlbumsAsync()).find((a) => a.id === albumId);
    if (old) await ML.deleteAlbumsAsync([old], false);
    albumTitles = null;
    return refresh(items);
  }
  if (!SwipeWipeMedia) throw new Error('Needs Android 11 or newer');
  await SwipeWipeMedia.moveToFolder(items.map((i) => i.id), 'DCIM/Camera/');
  albumTitles = null;
  return refresh(items);
}

export function describeError(e: unknown): string {
  return isUserCancel(e) ? 'You tapped Deny, so nothing moved.' : `Move failed: ${errText(e)}`;
}

export function mimeFor(item: Item): string {
  if (item.mime) return item.mime;
  const ext = item.filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', gif: 'image/gif',
    pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json', md: 'text/markdown',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip', apk: 'application/vnd.android.package-archive', epub: 'application/epub+zip',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg', ogg: 'audio/ogg', wav: 'audio/wav', amr: 'audio/amr',
    mp4: 'video/mp4', mov: 'video/quicktime', '3gp': 'video/3gpp', mkv: 'video/x-matroska', webm: 'video/webm',
  };
  return map[ext] ?? (item.isFile ? '*/*' : item.isVideo ? 'video/*' : 'image/*');
}

export async function shareItem(item: Item): Promise<void> {
  if (item.isApp) {
    await Share.share({ message: `${item.filename}: https://play.google.com/store/apps/details?id=${item.id}` });
    return;
  }
  if (IS_DESKTOP && SwipeWipeMedia?.showInFolder) {
    // Computers share from the folder: Finder and Explorer have the share menu.
    await SwipeWipeMedia.showInFolder(fromUri(item.uri));
    return;
  }
  let src = item.uri;
  if (IS_IOS && src.startsWith('ph://')) {
    // Photos library items have no file path until iOS hands one over.
    const info = await ML.getAssetInfoAsync(item.id);
    src = info.localUri ?? info.uri;
  }
  const uri = src.startsWith('file://') ? src : `file://${src}`;
  const opts = { mimeType: mimeFor(item), dialogTitle: 'Share with' };
  try {
    await Sharing.shareAsync(uri, opts);
  } catch {
    // Fall back to a cache copy when the original path is not shareable.
    const dest = `${FSLegacy.cacheDirectory}share-${Date.now()}-${item.filename}`;
    await FSLegacy.copyAsync({ from: uri, to: dest });
    await Sharing.shareAsync(dest, opts);
  }
}

/** Opens the item in the phone's gallery or video player. */
export async function openInGallery(item: Item): Promise<void> {
  if (IS_DESKTOP && SwipeWipeMedia?.openPath) return SwipeWipeMedia.openPath(fromUri(item.uri));
  if (IS_IOS) {
    await Linking.openURL('photos-redirect://');
    return;
  }
  const contentUri = await ML.getAssetContentUriAsync(item.id);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: mimeFor(item),
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
  });
}

export { ML };
