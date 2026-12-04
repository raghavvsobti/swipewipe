# SwipeWipe

Clean your phone gallery with Tinder-style swipes. Left to wipe, right to keep.

## Features

- Swipe cards with KEEP and WIPE stamps, haptics and a neon glow
- Trash bin: review everything before one batch delete
- Undo the last 50 swipes
- Filters: Recent, Oldest, Screenshots, Videos, By month
- Month list with progress bars
- Storage freed counter and a confetti finish
- No login. Nothing leaves your phone.

## Stack

Expo SDK 58, React Native 0.88, Reanimated 4, Gesture Handler 3, expo-media-library.

## Run locally

```bash
npm install
npx expo run:android
```

## APK

Every push to `main` runs `.github/workflows/android-apk.yml`. The APK lands in the run artifacts and on the `apk` branch as `SwipeWipe.apk`.
