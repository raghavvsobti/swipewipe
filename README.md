# SwipeWipe

Clean your phone gallery with Tinder-style swipes. Left to wipe, right to keep.

## Features

- Swipe cards with KEEP, WIPE and FAV stamps, haptics and a neon glow
- Full uncropped photos with a blurred backdrop, tap to open full screen
- Videos autoplay on the card, tap to watch with sound
- Swipe up to favorite
- Organize sheet: in-app categories or move to a real phone album
- Library screen for favorites and categories
- Sync a category or Favorites to a real gallery album with one confirm
- Share any photo or video to any app
- Long-press to select many: organize, favorite, wipe, delete now, remove
- Rename or delete categories; rename, remove or delete phone albums
- Open any photo or video in your phone's gallery app
- Full-screen viewer with swipe, Prev and Next, pinch and double-tap zoom
- Auto-add a category or Favorites to a gallery album as you tag
- Trash bin: review everything before one batch delete
- Undo the last 50 swipes
- Grid view of the deck: long-press to select many, then Keep, Wipe, Favorite, Organize or Delete now; long-press a card to jump in with it selected
- Rethink: swipe through everything you kept (or one category / Favorites) again; Start fresh in Settings shows all kept items in the deck again
- Largest-first sort for photos and files
- Gallery grids keep each photo's shape (masonry), pinch or +/- for 1 to 6 columns
- Prev and Next buttons to flip through similar shots before you decide
- Filters: Recent, Oldest, Screenshots, Videos, By month
- Month list with progress bars
- Storage freed counter and a confetti finish
- No login. Nothing leaves your phone.

## Streaks, levels and reminders

A daily goal (default 10 swipes) builds a Duolingo-style streak. The flame changes color as it grows (orange, red, purple, blue). Progress shows a month calendar shaded by activity with a mood face per day; tap a day for wiped, kept, deleted and freed. XP (wipe 2, keep 1, delete 3, 1 per MB freed) climbs an 11-rung ladder with level-up animations. Optional local daily reminder at a chosen time, skipped on days the goal is met.

## Tutorial and settings

An animated walkthrough runs on first launch (Skip any time, replay in Settings). Settings has a switch for every feature, the daily goal, the reminder time and a Merge duplicate albums tool.

## Files mode

A Photos / Files switch on the home screen. Files mode swipes through PDFs, Word, Excel, PowerPoint, text, ZIPs, APKs and eBooks. It needs Android's "All files access". PDFs render page by page with zoom; Office files show their text, slides and first sheet; text files show in full. Files keep their own favorites, categories, trash and folders (Documents/<name>).

## Audio mode

Swipe music, voice notes and recordings (MediaStore audio). Filters: Recent, Largest, Voice notes, Music, WhatsApp, Oldest. Cards show album art or a generated tile, waveform, duration and size; the viewer plays audio with a waveform progress bar. Folders live in Music/<name>. Deletes go through Android's delete confirmation.

## Categories as folders

With "Categories are folders" on (default), tagging queues the item for its label's folder: DCIM/<label> for photos and videos, Music/<label> for audio, Documents/<label> for files. A "Save N into folders" button moves the whole queue with one Android confirmation (native moveGroups). A file sits in one folder, so with two labels the first one wins. Apps stay in-app.

## Apps mode

Swipe installed apps (user apps with a launcher icon). Filters: Newest, Least used (needs Usage access), Largest, Oldest. Cards show icon, version, install and update dates, last use and size. Left sends to trash; emptying it opens Android's uninstall dialog for each app in turn. Apps keep their own favorites and categories (Social, Games, Work, Finance, Shopping, Travel, Tools, Entertainment). Uses QUERY_ALL_PACKAGES and REQUEST_DELETE_PACKAGES, fine for sideloading; the Play Store limits both.

## Phone health

A 4th tab with a 0 to 100 health score and fixes. Storage split into photos, videos, files, audio, apps and other. Junk cleaner groups (leftover install files, thumbnail caches, empty folders, old downloads, WhatsApp statuses, sent photos and videos, old voice notes), each ticked separately; WhatsApp and downloads start unticked. RAM in use with recently active apps (Android hides per-app RAM). Battery level, temperature, health, current, and today's screen time per app as the best hint of drain. App caches ranked by size, cleared from each app's page (Android blocks clearing other apps' caches directly).

## Duplicates

Finds exact copies (same size, then same bytes: full MD5 up to 20 MB, head + tail + size above that), marks every copy but the oldest, lets you change the marks, then asks for a review before sending them to the trash. One copy per group always stays.

## Video handling

One video surface exists at a time: a single player and a single VideoView per viewer, mounted for the viewer's whole life, with the source swapped only after a page settles for 350 ms. Cards and grids show stills from Android's thumbnail cache (native `thumb`, max 3 at once, cached), never decoded from the full video file. This keeps the main thread free of surface handovers that froze the app (ANR) on big videos.

## Where data lives

All lists (kept, trash, favorites, categories) sit in JSON files in the app's private folder, written atomically with 3 daily backups. A load failure never triggers a save. Old AsyncStorage data migrates on first launch, read in chunks when the row is too big. On launch, stale photo paths are repaired by id, then by file name and size. No photo gets copied. A phone album move changes the file's folder in place (DCIM/<album>), through the local native module in `modules/swipewipe-media`.

## Stack

Expo SDK 58, React Native 0.88, Reanimated 4, Gesture Handler 3, expo-media-library.

## Run locally

```bash
npm install
npx expo run:android
```

## APK

Every push to `main` runs `.github/workflows/android-apk.yml`. The APK lands in the run artifacts and on the `apk` branch as `SwipeWipe.apk`.
