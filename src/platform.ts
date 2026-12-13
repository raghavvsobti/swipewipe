import { Platform } from 'react-native';

export const IS_IOS = Platform.OS === 'ios';

/**
 * iOS gives apps a sandbox and the Photos library, nothing else. No file manager,
 * no installed-app list, no junk folders, no shared audio. Photos mode is the whole app there.
 */
export const IOS_OFF = { filesMode: false, audioMode: false, appsMode: false, phoneMode: false, duplicates: false } as const;
