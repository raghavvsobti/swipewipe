import { requireOptionalNativeModule, type EventSubscription } from 'expo';
import { desktopModule } from './desktop';

export type NativeFile = {
  id: string;
  path: string;
  name: string;
  size: number;
  date: number;
  mime: string | null;
  kind: string;
  isVideo?: boolean;
  width?: number;
  height?: number;
  duration?: number;
};

export type NativeApp = {
  id: string;
  label: string;
  version: string;
  installed: number;
  updated: number;
  size: number;
  lastUsed: number;
};

export type NativeAudio = {
  id: string;
  path: string;
  name: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  size: number;
  date: number;
  mime: string | null;
};

export type NativeFolder = { id: string; path: string; title: string; count: number };

export type OfficeText =
  | { kind: 'docx'; paragraphs: string[] }
  | { kind: 'pptx'; slides: string[][] }
  | { kind: 'xlsx'; rows: string[][] }
  | { kind: 'none' };

export type JunkGroup = {
  id: string;
  title: string;
  note: string;
  count: number;
  bytes: number;
  paths: string[];
  dirs: string[];
  defaultOn: boolean;
};

export type AppUsage = { id: string; label: string; ms: number; lastUsed: number };
export type AppCache = { id: string; label: string; cache: number; data: number; app: number };

type SwipeWipeMediaModule = {
  phoneStorage(): Promise<{ total: number; free: number; images: number; videos: number; audio: number; docs: number; apps: number; other: number }>;
  phoneMemory(): Promise<{ total: number; available: number; threshold: number; low: boolean; own: number }>;
  phoneBattery(): Promise<{ percent: number; temperature: number; voltage: number; health: string; charging: boolean; currentMa: number }>;
  screenTime(hours: number): Promise<AppUsage[]>;
  appCaches(): Promise<AppCache[]>;
  junkScan(): Promise<JunkGroup[]>;
  junkClean(paths: string[], dirs: string[]): Promise<{ freed: number; removed: number }>;
  openSetting(which: 'battery' | 'storage' | 'settings'): Promise<void>;
  /** Moves gallery items (MediaStore ids) into DCIM/<folder>/. Returns how many moved. */
  moveToFolder(ids: string[], folder: string): Promise<number>;
  hasAllFilesAccess(): Promise<boolean>;
  requestAllFilesAccess(): Promise<boolean>;
  queryFiles(
    kinds: string[],
    sort: string,
    offset: number,
    limit: number,
    from: number | null,
    to: number | null,
    folder: string | null,
  ): Promise<{ items: NativeFile[]; hasMore: boolean; total: number }>;
  mediaBySize(onlyVideo: boolean, offset: number, limit: number): Promise<{ items: NativeFile[]; hasMore: boolean; total: number }>;
  listApps(): Promise<NativeApp[]>;
  appIcon(pkg: string, size: number): Promise<string | null>;
  launchApp(pkg: string): Promise<boolean>;
  appDetails(pkg: string): Promise<void>;
  hasUsageAccess(): Promise<boolean>;
  openUsageAccess(): Promise<void>;
  isInstalled(pkg: string): Promise<boolean>;
  uninstallApp(pkg: string): Promise<boolean>;
  moveGroups(ids: string[], folders: string[]): Promise<number>;
  queryAudio(
    filter: string,
    sort: string,
    offset: number,
    limit: number,
    from: number | null,
    to: number | null,
  ): Promise<{ items: NativeAudio[]; hasMore: boolean; total: number }>;
  audioDates(): Promise<{ id: string; date: number }[]>;
  audioFolders(): Promise<NativeFolder[]>;
  audioArt(id: string, size: number): Promise<string | null>;
  deleteMedia(ids: string[]): Promise<number>;
  thumb(id: string, path: string, isVideo: boolean, size: number): Promise<string | null>;
  rkRead(key: string): Promise<string | null>;
  mediaPaths(ids: string[]): Promise<Record<string, { path: string; size: number }>>;
  findByName(names: string[], sizes: number[]): Promise<({ id: string; path: string } | null)[]>;
  /** cat is desktop only: 'media' for photos and videos, otherwise documents. */
  fileDates(cat?: 'media' | 'docs'): Promise<{ id: string; date: number }[]>;
  fileFolders(cat?: 'media' | 'docs'): Promise<NativeFolder[]>;
  moveFiles(paths: string[], folder: string): Promise<Record<string, string>>;
  renameFolder(path: string, newName: string): Promise<string>;
  deleteFiles(paths: string[]): Promise<number>;
  contentUriForPath(path: string): Promise<string | null>;
  pdfPage(path: string, page: number, width: number): Promise<{ uri: string; width: number; height: number; count: number }>;
  readText(path: string, maxBytes: number): Promise<string>;
  officeText(path: string): Promise<OfficeText>;
  findDuplicates(kind: 'media' | 'files' | 'audio'): Promise<NativeFile[][]>;
  /** Look-alike photos (bursts, retakes). max > 0 scans only the newest photos. */
  findSimilar(max: number): Promise<NativeFile[][]>;
  /** Desktop only. */
  openPath?(path: string): Promise<void>;
  getIgnore?(): Promise<string[]>;
  setIgnore?(list: string[]): Promise<string[]>;
  pickFolder?(): Promise<string | null>;
  showInFolder?(path: string): Promise<void>;
  storeRead?(key: string): Promise<string | null>;
  storeWrite?(key: string, text: string): Promise<void>;
  planReminders?(list: { at: number; title: string; body: string }[]): Promise<void>;
  addListener(event: 'onScanProgress', cb: (e: { done: number; total: number }) => void): EventSubscription;
};

// Android: the Kotlin module. Desktop app: the same calls over IPC. iOS and plain web: null.
export default (requireOptionalNativeModule<SwipeWipeMediaModule>('SwipeWipeMedia') ?? desktopModule()) as SwipeWipeMediaModule | null;
