import { requireOptionalNativeModule, type EventSubscription } from 'expo';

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

export type NativeFolder = { id: string; path: string; title: string; count: number };

export type OfficeText =
  | { kind: 'docx'; paragraphs: string[] }
  | { kind: 'pptx'; slides: string[][] }
  | { kind: 'xlsx'; rows: string[][] }
  | { kind: 'none' };

type SwipeWipeMediaModule = {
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
  thumb(id: string, path: string, isVideo: boolean, size: number): Promise<string | null>;
  rkRead(key: string): Promise<string | null>;
  mediaPaths(ids: string[]): Promise<Record<string, { path: string; size: number }>>;
  findByName(names: string[], sizes: number[]): Promise<({ id: string; path: string } | null)[]>;
  fileDates(): Promise<{ id: string; date: number }[]>;
  fileFolders(): Promise<NativeFolder[]>;
  moveFiles(paths: string[], folder: string): Promise<Record<string, string>>;
  renameFolder(path: string, newName: string): Promise<string>;
  deleteFiles(paths: string[]): Promise<number>;
  contentUriForPath(path: string): Promise<string | null>;
  pdfPage(path: string, page: number, width: number): Promise<{ uri: string; width: number; height: number; count: number }>;
  readText(path: string, maxBytes: number): Promise<string>;
  officeText(path: string): Promise<OfficeText>;
  findDuplicates(media: boolean): Promise<NativeFile[][]>;
  addListener(event: 'onScanProgress', cb: (e: { done: number; total: number }) => void): EventSubscription;
};

export default requireOptionalNativeModule<SwipeWipeMediaModule>('SwipeWipeMedia');
