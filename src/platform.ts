import { Platform } from 'react-native';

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
 * iOS gives apps a sandbox and the Photos library, nothing else. No file manager,
 * no installed-app list, no junk folders, no shared audio. Photos mode is the whole app there.
 */
export const IOS_OFF = { filesMode: false, audioMode: false, appsMode: false, phoneMode: false, duplicates: false } as const;

/** Same look everywhere: iOS has no font called "monospace". */
export const MONO = IS_IOS ? 'Menlo' : Platform.OS === 'web' ? 'ui-monospace, Menlo, Consolas, monospace' : 'monospace';
