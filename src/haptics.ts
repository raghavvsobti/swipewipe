/** expo-haptics with an on/off switch from Settings. Same names, so call sites stay the same. */
import * as H from 'expo-haptics';

let enabled = true;
export const setHapticsEnabled = (on: boolean) => {
  enabled = on;
};

export const ImpactFeedbackStyle = H.ImpactFeedbackStyle;
export const NotificationFeedbackType = H.NotificationFeedbackType;

export const selectionAsync = () => (enabled ? H.selectionAsync() : Promise.resolve());
export const impactAsync = (style?: H.ImpactFeedbackStyle) => (enabled ? H.impactAsync(style) : Promise.resolve());
export const notificationAsync = (type?: H.NotificationFeedbackType) => (enabled ? H.notificationAsync(type) : Promise.resolve());
