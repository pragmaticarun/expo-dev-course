---
title: Device APIs — camera, location, files & notifications
part: Part 2 · Building the app
duration: 80 min
summary: Use the phone's hardware and OS services through the Expo SDK, handle permissions the way users and app reviewers expect, and send local and push notifications.
objectives: Request permissions at the right moment with clear explanations | Capture and store photos with the image picker, camera and file system | Read the user's location | Schedule local notifications and receive push notifications
---

## The Expo SDK in one paragraph

The Expo SDK is a set of ~100 native modules with consistent, promise-based TypeScript APIs, versioned together and tested against each SDK release. Most ship with a **config plugin** that writes the right native settings (Info.plist keys, Android manifest permissions) for you. You install them with `npx expo install` and import them like any package. Many work in Expo Go; a few (push on Android, some background modes) need a development build.

## Permissions done properly

Mobile OSes guard sensitive capabilities behind runtime permissions. Users can deny, grant once, grant approximate location, or limit photo access. Your job:

1. **Ask in context.** Request camera access when the user taps "Take photo", not on first launch.
2. **Explain why.** iOS shows your *usage description* string in the system prompt. App Review rejects vague ones like "This app needs the camera".
3. **Handle "no" gracefully.** Offer an alternative or a path to Settings (`Linking.openSettings()`).
4. **Re-check every time.** Users can revoke permissions in Settings while your app is backgrounded.

Usage descriptions are set through each module's config plugin in `app.json`:

```json app.json (excerpt)
{
  "expo": {
    "plugins": [
      "expo-router",
      ["expo-image-picker", {
        "photosPermission": "Field Notes attaches photos you choose to your notes.",
        "cameraPermission": "Field Notes uses the camera so you can photograph what you're writing about."
      }],
      ["expo-location", {
        "locationWhenInUsePermission": "Field Notes tags each note with where you wrote it."
      }]
    ]
  }
}
```

Plugin options change native files, so they take effect in your next **build** (development build or production), not on reload. In Expo Go, the generic Expo Go strings are shown.

Most modules expose a permissions hook:

```tsx
import { useCameraPermissions } from 'expo-image-picker';

const [status, requestPermission] = useCameraPermissions();
// status?.granted, status?.canAskAgain
```

## Photos: picker, camera and the file system

For "pick or take a photo", **`expo-image-picker`** is the quickest path — it uses the system photo picker (no photo-library permission needed on modern iOS/Android for picking) and the system camera UI.

```sh
npx expo install expo-image-picker expo-file-system
```

```ts src/lib/photos.ts
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';

const photosDir = new Directory(Paths.document, 'photos');

/** Copies a temporary picker/camera file into permanent app storage. */
async function persist(tempUri: string, noteId: string) {
  if (!photosDir.exists) photosDir.create();
  const dest = new File(photosDir, `${noteId}.jpg`);
  if (dest.exists) dest.delete();
  await new File(tempUri).copy(dest);
  return dest.uri;
}

export async function pickPhoto(noteId: string) {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.8,
  });
  if (result.canceled) return null;
  return persist(result.assets[0].uri, noteId);
}

export async function takePhoto(noteId: string) {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
  if (result.canceled) return null;
  return persist(result.assets[0].uri, noteId);
}
```

Why copy? Picker and camera results live in a **cache directory** the OS can wipe. Anything you want to keep goes into `Paths.document`. Store the resulting URI (or better, just the file name) in SQLite.

:::warn Store relative paths
On iOS, the absolute path of your app's container can change between app updates and restores. Store `photos/<id>.jpg` in the database and rebuild the full path with `new File(Paths.document, relativePath)` when you read it.
:::

### The file-system API

`expo-file-system`'s object-oriented API (the default since SDK 54) models files and directories as classes:

```ts
import { File, Directory, Paths } from 'expo-file-system';

const f = new File(Paths.cache, 'export.json');
await f.write(JSON.stringify(notes));      // async in SDK 58 — use writeSync() for sync
const text = await f.text();
const info = { exists: f.exists, size: f.size };

const downloaded = await File.downloadFileAsync('https://example.com/a.pdf', new Directory(Paths.cache));
```

:::sdk File-system changes in recent SDKs
SDK 56 made `copy()` and `move()` async (use `copySync()` / `moveSync()` for the old behaviour) and added download progress, `AbortSignal` support and upload APIs. SDK 58 makes `File.write()` async (use `writeSync()`), and deprecates `File.md5` in favour of `File.digest()`.
:::

### A full camera UI

When you need a custom camera screen — scanning barcodes, an in-app viewfinder, overlays — use **`expo-camera`**'s `CameraView`:

```tsx
import { CameraView, useCameraPermissions } from 'expo-camera';

const [permission, requestPermission] = useCameraPermissions();
if (!permission?.granted) return <Button title="Allow camera" onPress={requestPermission} />;

<CameraView
  style={{ flex: 1 }}
  facing="back"
  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
  onBarcodeScanned={({ data }) => router.push(data)}
/>
```

## Location

```sh
npx expo install expo-location
```

```ts src/lib/location.ts
import * as Location from 'expo-location';

export async function currentPlace() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;

  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const [place] = await Location.reverseGeocodeAsync(pos.coords);
  return {
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    label: [place?.name, place?.city].filter(Boolean).join(', '),
  };
}
```

Match accuracy to the job: `Balanced` (~100 m) is fast and battery-friendly; `High` uses GPS and can take seconds outdoors and much longer indoors. `getLastKnownPositionAsync()` returns instantly if a recent fix exists — show that first, then refine.

**Background location** (tracking while the app isn't open) needs `requestBackgroundPermissionsAsync`, `expo-task-manager`, extra config-plugin options, a development build, and a very good justification for App Review. Avoid it unless it's core to your app.

To display locations, `expo-maps` renders Apple Maps on iOS and Google Maps on Android; `react-native-maps` is the long-standing community alternative.

## Notifications

`expo-notifications` covers both **local** notifications (scheduled by the app itself) and **push** notifications (sent from a server).

```sh
npx expo install expo-notifications expo-device
```

### Foreground behaviour and Android channels

```ts src/lib/notifications.ts
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const { granted } = await Notifications.requestPermissionsAsync();
  return granted;
}
```

:::sdk Foreground notifications in SDK 58
Notifications received while the app is open now **show by default** unless your handler says otherwise. If you relied on the old "silent in foreground" behaviour, return `shouldShowBanner: false` from `handleNotification`.
:::

### Local: a daily reminder

```ts
await Notifications.scheduleNotificationAsync({
  content: { title: 'Field Notes', body: 'Anything worth writing down today?', data: { url: '/new-note' } },
  trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 18, minute: 0 },
});
```

### Push: tokens and the Expo push service

Push needs a **physical device**, a **development build** (Expo Go on Android doesn't support remote push), an Expo project ID, and — for iOS — a paid Apple Developer account. Cloud builds configure the APNs and FCM credentials for you.

```ts
import Constants from 'expo-constants';
import * as Device from 'expo-device';

export async function registerForPush() {
  if (!Device.isDevice) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  return token; // "ExponentPushToken[xxxxxxxx]" — send it to your server
}
```

Your server then sends messages through Expo's push API, which forwards to APNs/FCM:

```sh
curl -X POST https://exp.host/--/api/v2/push/send \
  -H "Content-Type: application/json" \
  -d '{ "to": "ExponentPushToken[xxxxxxxx]", "title": "Synced", "body": "3 notes uploaded", "data": { "url": "/note/42" } }'
```

Use the official `expo-server-sdk` (Node) for batching, receipts and error handling in production. You can also use FCM/APNs tokens directly via `getDevicePushTokenAsync()` if you already run your own push stack.

### Deep linking from a notification tap

Put a route in `data.url` and navigate when the user taps:

```tsx src/app/_layout.tsx (excerpt)
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

function useNotificationRouting() {
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string') router.push(url);
  }, [response]);
}
```

## Small APIs with a big UX payoff

```ts
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';

Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);         // on save
Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
await Sharing.shareAsync(file.uri);                              // system share sheet
await Clipboard.setStringAsync(note.body);
```

Others worth knowing: `expo-local-authentication` (Face ID / fingerprint), `expo-audio` and `expo-video`, `expo-contacts`, `expo-calendar`, `expo-sensors`, `expo-battery`, `expo-background-task`, `expo-speech`. Browse the full list in the [SDK reference](https://docs.expo.dev/versions/latest/).

:::exercise Photos, places and reminders
1. Add "Photo" and "Camera" buttons to the new-note modal using `pickPhoto` / `takePhoto`. Save the relative path in a `photo_uri` column and render it with `expo-image` on the card and detail screen.
2. When saving a note, capture `currentPlace()` and store `lat`, `lng` and the label. If permission is denied, save without location — don't block.
3. Add a Settings toggle "Daily reminder at 6 pm" that schedules or cancels (`cancelAllScheduledNotificationsAsync`) a local notification. Tapping it opens `/new-note`.
4. Add a light haptic when a note is saved.
5. Write meaningful permission strings in `app.json`. Read them aloud: would *you* tap "Allow"?
:::

```quiz
? When is the best moment to request camera permission?
- On first app launch, so it's out of the way
+ When the user taps an action that needs the camera, with context on screen
- During onboarding, together with every other permission
- Never — use the photo picker instead in all cases
= Contextual requests get far higher acceptance and match platform guidelines.

? Your `app.json` permission text changed, but the iOS prompt still shows the old text. Why?
- iOS caches prompts forever
+ Config-plugin options modify native files, so you need a new build
- You must restart Metro with `--clear`
- Permission strings can only be set in Xcode
= Usage descriptions live in Info.plist, which is generated at build time.

? Why copy an image-picker result into `Paths.document`?
+ Picker results are written to a cache location the OS may delete
- The picker returns base64, which must be converted
- `expo-image` can only display files from the document directory
- To reduce the file size
= Cache directories are purgeable. Persist files you need into the document directory.

? Which setup can receive remote push notifications on Android?
- Expo Go on an Android emulator
- Expo Go on a physical Android phone
+ A development or production build on a physical device
- Any web browser running your Expo web build
= Remote push requires your own build (with FCM credentials) on a real device.
```
