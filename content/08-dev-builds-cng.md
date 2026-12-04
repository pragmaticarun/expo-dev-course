---
title: Development builds, prebuild & config plugins
part: Part 3 · Going native
duration: 70 min
summary: Graduate from Expo Go to your own development build, understand exactly what prebuild generates, and customise native projects with config plugins instead of hand edits.
objectives: Create development builds locally and in the cloud | Explain what Continuous Native Generation does and why native folders aren't committed | Configure native settings with expo-build-properties | Write your own config plugin
---

## Why you outgrow Expo Go

By now Field Notes needs things Expo Go can't give it: your own permission strings, embedded fonts, Sign in with Apple, push on Android, and soon your own native code. The answer is a **development build** — your actual app binary, plus `expo-dev-client`, which adds a launcher screen, a better dev menu, and the ability to load any JS bundle (from Metro, or from an update — module 12).

```sh
npx expo install expo-dev-client
```

You rebuild the development build **only when native code changes** — adding a native library, changing a config plugin option, bumping the SDK. Everyday JS work still hot-reloads through Metro exactly like before.

## Building it: local or cloud

**Locally** (needs Xcode for iOS, Android Studio/SDK for Android):

```sh
npx expo run:ios                 # builds, installs and launches on the iOS Simulator
npx expo run:ios --device        # on a connected iPhone (needs signing)
npx expo run:android             # emulator or connected device
```

These commands run `prebuild` for you if `ios/` or `android/` don't exist yet, compile with the native toolchain, install the app and start Metro.

**In the cloud** with Expo Build (EAS Build) — no Xcode or Android Studio required, and it handles iOS signing for you:

```sh
npm install -g eas-cli
eas login
eas build:configure                                # creates eas.json
eas build --profile development --platform android
eas build --profile development --platform ios     # registered devices, or simulator builds
```

`eas build:configure` creates a `development` profile with `"developmentClient": true` and `"distribution": "internal"`. For the iOS Simulator, add a profile with `"ios": { "simulator": true }`. When the build finishes you get a QR code / link to install it; **Expo Orbit** (a menu-bar app) installs builds onto simulators and devices in one click. Module 11 covers `eas.json` in depth.

Then start Metro as usual — `npx expo start` detects `expo-dev-client` and serves your development build instead of Expo Go.

:::tip The day-to-day loop
Install the dev build once → `npx expo start` → edit JS all day. When you add a native dependency, `expo start` usually warns you that the JS references native code the binary doesn't contain; that's your cue to rebuild. Tools like `@expo/fingerprint` hash your native inputs so CI can tell when a rebuild is actually needed.
:::

## Continuous Native Generation (CNG)

`npx expo prebuild` generates the `ios/` and `android/` projects from:

1. The Expo **template** for your SDK version (a clean React Native app),
2. Your **app config** (`name`, `bundleIdentifier`, `icon`, `scheme`, `ios.infoPlist`, `android.permissions`…),
3. **Autolinking** of every installed package with native code,
4. Every **config plugin** listed in `plugins` (and those that packages apply automatically).

```sh
npx expo prebuild            # generate if missing / apply changes
npx expo prebuild --clean    # delete and regenerate from scratch
```

Because the native projects are a pure function of your config, the default `.gitignore` excludes `/ios` and `/android`. Benefits:

- **Upgrades are easy.** Bumping the SDK means regenerating from a new template, not merging Xcode project diffs by hand.
- **No drift.** Every machine and CI job produces the same native project.
- **Reviewable changes.** Native changes show up as small, readable diffs to `app.json` or a plugin file.

:::warn Hand edits get wiped
If you open `ios/` in Xcode and change a setting, the next `prebuild --clean` (and every cloud build, which runs prebuild) throws it away. Express every native change as app config or a config plugin. It's fine to *open* the generated projects to debug: `xed ios` or Android Studio on `android/`.
:::

You *can* commit native folders and maintain them manually (that's how existing React Native apps adopt Expo). It works — Expo Build, Update and the SDK all support it — but you give up the upgrade and consistency benefits. Prefer CNG for new apps.

## App config covers a lot

Before writing any plugin, check whether app config already exposes the setting:

```json app.json (excerpt)
{
  "expo": {
    "ios": {
      "bundleIdentifier": "dev.yourname.fieldnotes",
      "supportsTablet": true,
      "infoPlist": { "UIBackgroundModes": ["remote-notification"] },
      "config": { "usesNonExemptEncryption": false },
      "usesAppleSignIn": true
    },
    "android": {
      "package": "dev.yourname.fieldnotes",
      "adaptiveIcon": { "foregroundImage": "./assets/images/adaptive-icon.png", "backgroundColor": "#F6F3EE" },
      "permissions": ["android.permission.CAMERA"],
      "blockedPermissions": ["android.permission.RECORD_AUDIO"]
    }
  }
}
```

`ios.infoPlist` and `ios.entitlements` are escape hatches for arbitrary keys. `android.blockedPermissions` removes permissions that libraries add but you don't use — reviewers notice unexplained permissions.

## expo-build-properties

Build-system settings (deployment targets, Gradle/Kotlin options, static frameworks, R8) go through the `expo-build-properties` plugin:

```json app.json (excerpt)
["expo-build-properties", {
  "ios": { "useFrameworks": "static" },
  "android": { "enableMinifyInReleaseBuilds": true, "enableShrinkResourcesInReleaseBuilds": true }
}]
```

:::sdk R8 is on by default in SDK 58
New Android release builds enable R8 minification (`android.enableMinifyInReleaseBuilds=true` in `gradle.properties`). It shrinks your app noticeably. Libraries that rely on reflection may need ProGuard keep rules; to opt out, set `enableMinifyInReleaseBuilds: false` via `expo-build-properties`. iOS apps built with SDK 58 also adopt the UIKit **scene-based life cycle** required by the iOS 27 SDK — prebuild generates a `SceneDelegate` for you, but custom `AppDelegate` code may need migrating.
:::

## Writing a config plugin

A config plugin is a function `(config, props) => config` that registers **mods** — callbacks that edit a specific native file during prebuild. Expo provides typed helpers for the common files: `withInfoPlist`, `withEntitlementsPlist`, `withAndroidManifest`, `withStringsXml`, `withAppBuildGradle`, `withPodfile`, and more.

Let's write one for Field Notes that disables Android's auto-backup (so a restored phone doesn't resurrect a signed-in session) and adds a custom iOS Info.plist key:

```js plugins/with-field-notes-native.js
const { withAndroidManifest, withInfoPlist, AndroidConfig } = require('expo/config-plugins');

/** @type {import('expo/config-plugins').ConfigPlugin<{ allowBackup?: boolean; supportEmail: string }>} */
const withFieldNotesNative = (config, { allowBackup = false, supportEmail }) => {
  config = withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$['android:allowBackup'] = String(allowBackup);
    return cfg;
  });

  config = withInfoPlist(config, (cfg) => {
    cfg.modResults.FieldNotesSupportEmail = supportEmail;
    return cfg;
  });

  return config;
};

module.exports = withFieldNotesNative;
```

```json app.json (excerpt)
"plugins": [
  ["./plugins/with-field-notes-native", { "allowBackup": false, "supportEmail": "help@fieldnotes.dev" }]
]
```

Verify without building anything:

```sh
npx expo prebuild --clean --no-install
grep allowBackup android/app/src/main/AndroidManifest.xml
/usr/libexec/PlistBuddy -c "Print :FieldNotesSupportEmail" ios/FieldNotes/Info.plist   # macOS
```

Plugin rules of thumb:

- **Be idempotent.** Running prebuild twice must give the same result — check before you append.
- **Prefer typed mods** over `withDangerousMod` (raw file access). Use the dangerous variant only for files without a helper, like copying an asset into the native project.
- **Keep them small and named.** One plugin per concern; publish to npm if you reuse them across apps.
- Look at how existing Expo packages' `plugin/` directories are written — they're excellent references.

:::pro Native "code" via plugins vs modules
Config plugins change **configuration and project files**. When you need new native *behaviour* — calling an iOS API, rendering a native view — that's a native module (next module). Many real features use both: a module for the code, and a plugin that adds the entitlement, Info.plist keys or Gradle dependency it needs.
:::

:::exercise Ship your first development build
1. Install `expo-dev-client` and create a development build for at least one platform — locally with `npx expo run:*`, or in the cloud with `eas build --profile development`.
2. Confirm your permission strings, app name, icon and embedded fonts appear correctly (they didn't in Expo Go).
3. Run `npx expo prebuild --clean --no-install` and look through `ios/` and `android/`. Find where your `scheme`, permissions and fonts ended up. Then delete both folders again.
4. Write `with-field-notes-native.js`, add it to `plugins`, and verify its effect with prebuild.
5. Use `android.blockedPermissions` to remove any permission your app doesn't need (check the merged manifest after prebuild).
:::

```quiz
? When do you need to rebuild your development build?
- After every JavaScript change
+ When native code or native configuration changes, such as adding a native library or changing a config plugin option
- Once a day, to keep it fresh
- Only when upgrading Node.js
= JS changes are served by Metro. The binary only needs rebuilding when its native contents change.

? You changed a setting directly in Xcode in the generated `ios/` folder. What happens on the next cloud build?
- The change is uploaded with your project
+ Prebuild regenerates the native project and the hand edit is lost
- The build fails with a merge conflict
- Expo detects the change and converts it into a plugin
= With CNG, native projects are regenerated from config. Put changes in app config or a config plugin.

? What is a config plugin?
- A Babel plugin that rewrites imports
+ A function that modifies the app config and registers mods that edit native files during prebuild
- A native module written in Swift
- A Metro transformer
= Config plugins run at prebuild time to change native project files such as Info.plist and AndroidManifest.xml.

? Which tool should you reach for to change the Android minification setting?
- A `withDangerousMod` plugin that edits `build.gradle` by regex
+ The `expo-build-properties` plugin
- Editing `android/gradle.properties` and committing it
- An environment variable in `.env`
= `expo-build-properties` exposes build-system settings in a declarative, prebuild-safe way.
```
