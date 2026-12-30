import { Platform } from 'react-native';

/** Play releases omit modes which require restricted Android permissions. */
export const IS_PLAY = Platform.OS === 'android' && process.env.EXPO_PUBLIC_SWIPEWIPE_PLAY === '1';
export const PLAY_OFF = { filesMode: false, appsMode: false, phoneMode: false } as const;
export const IS_IOS = Platform.OS === 'ios';
/** The Mac and Windows app: the web build inside the desktop shell. */
export const IS_DESKTOP = Platform.OS === 'web';

/** Desktop has no installed-app list it may manage. Everything else works there. */
export const DESKTOP_OFF = { appsMode: false } as const;

/** File path to an address the app can load. Desktop files come through the app:// protocol. */
export function toUri(path: string): string {
  if (!IS_DESKTOP) return `file://${path}`;
  const p = path.replace(/\\/g, '/');
  return `app://local/@fs${p.startsWith('/') ? '' : '/'}${p.split('/').map(encodeURIComponent).join('/')}`;
}

/** The reverse of toUri, for any address an item may hold. */
export function fromUri(uri: string): string {
  if (uri.startsWith('app://local/@fs/')) {
    const p = decodeURIComponent(uri.slice('app://local/@fs'.length));
    return /^\/[A-Za-z]:\//.test(p) ? p.slice(1) : p;
  }
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

/**
 * iOS gives apps a sandbox and the Photos library. No file manager, no installed-app
 * list, no shared audio. Photos and phone health run there; the rest stays Android and desktop.
 */
export const IOS_OFF = { filesMode: false, audioMode: false, appsMode: false } as const;

/** Same look everywhere: iOS has no font called "monospace". */
export const MONO = IS_IOS ? 'Menlo' : Platform.OS === 'web' ? 'ui-monospace, Menlo, Consolas, monospace' : 'monospace';

/** Desktop: a file's full path with the home folder shown as ~. */
export function shortPath(p: string): string {
  const home = (globalThis as { swipewipe?: { home?: string } }).swipewipe?.home;
  return home && p.startsWith(home) ? `~${p.slice(home.length)}` : p;
}
