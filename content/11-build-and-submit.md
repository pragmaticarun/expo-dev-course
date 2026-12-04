---
title: Building, signing & submitting to the stores
part: Part 4 · Shipping
duration: 70 min
summary: Configure build profiles, manage versions and signing credentials, share test builds with your team, and get through App Store and Google Play review.
objectives: Write an eas.json with development, preview and production profiles | Manage app versions, environment variables and app variants | Distribute internal test builds | Submit to TestFlight / App Store and Google Play
---

## Build profiles

Expo's cloud build service (Expo Build, the `eas build` command) runs prebuild and the native toolchains on managed macOS/Linux machines. You describe *how* to build in `eas.json` with **profiles**:

```json eas.json
{
  "cli": { "appVersionSource": "remote" },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "environment": "development",
      "env": { "APP_VARIANT": "development" }
    },
    "development-simulator": {
      "extends": "development",
      "ios": { "simulator": true }
    },
    "preview": {
      "distribution": "internal",
      "channel": "preview",
      "environment": "preview",
      "env": { "APP_VARIANT": "preview" }
    },
    "production": {
      "autoIncrement": true,
      "channel": "production",
      "environment": "production"
    }
  },
  "submit": {
    "production": {}
  }
}
```

| Profile | Who uses it | Contains |
| --- | --- | --- |
| `development` | Developers | `expo-dev-client`, loads JS from Metro |
| `preview` | QA, designers, stakeholders | Release-mode build with embedded JS, installable without the stores |
| `production` | Store users | Store-signed release build |

`channel` connects a build to over-the-air updates (module 12). `environment` selects which **Expo environment variables** are available during the build.

```sh
eas build --profile preview --platform all
eas build --profile production --platform ios
```

:::tip Building locally
Prefer your own hardware or CI? `eas build --local` runs the same build steps on your machine, and plain `npx expo run:ios --configuration Release` / Gradle work too. You'll manage signing yourself in that case. Cloud builds are simply the lowest-friction path, especially for iOS from a non-Mac.
:::

## App variants: install dev, preview and prod side by side

Testers want the production app *and* the preview build on one phone. That requires different bundle identifiers. Use `app.config.ts` with the `APP_VARIANT` env var set in each profile:

```ts app.config.ts
import type { ConfigContext, ExpoConfig } from 'expo/config';

const variant = process.env.APP_VARIANT;
const suffix = variant === 'development' ? '.dev' : variant === 'preview' ? '.preview' : '';
const label = variant === 'development' ? ' (Dev)' : variant === 'preview' ? ' (Preview)' : '';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: `Field Notes${label}`,
  slug: 'field-notes',
  ios: { ...config.ios, bundleIdentifier: `dev.yourname.fieldnotes${suffix}` },
  android: { ...config.android, package: `dev.yourname.fieldnotes${suffix}` },
});
```

Give each variant a distinct icon too — it saves a lot of "which app am I testing?" confusion.

## Versions

There are two numbers per platform:

- **`version`** (e.g. `1.4.0`) — the user-facing marketing version. You bump it deliberately in app config.
- **Build number** — iOS `buildNumber` / Android `versionCode`. Must increase with every store upload.

With `"appVersionSource": "remote"` and `"autoIncrement": true`, Expo stores the build numbers server-side and increments them on each production build, so you never fight merge conflicts over them. `eas build:version:set` adjusts them if you need to.

## Environment variables and secrets

Variables used *during builds and updates* (API URLs per environment, a Sentry auth token for uploading source maps) live in Expo's environment-variable service, scoped to `development`, `preview` and `production`:

```sh
eas env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.fieldnotes.dev --visibility plaintext
eas env:create --environment production --name SENTRY_AUTH_TOKEN --value sntrys_xxx --visibility secret
eas env:pull --environment development     # writes a local .env file for development
```

The same rule from module 04 applies: `EXPO_PUBLIC_*` values end up in the app bundle. `secret` visibility only protects values used *by the build process* (tokens for uploading, private registries), not values your app reads at runtime.

## Signing credentials

- **iOS** needs an Apple Developer Program membership (paid), a distribution certificate and provisioning profiles. On your first `eas build` for iOS, the CLI can sign in to your Apple account and create and store all of these for you.
- **Android** needs an upload keystore. Expo generates one on the first build and stores it. **Back it up** (`eas credentials`) — although Play App Signing lets you reset an upload key, it's a hassle.

`eas credentials` lets you inspect, download, or bring your own credentials.

## Internal distribution: getting builds to testers

Profiles with `"distribution": "internal"` produce installable builds you share with a link:

- **Android**: an APK anyone with the link can install.
- **iOS**: an ad hoc build that installs only on **registered devices**. Register testers' devices with `eas device:create` (it generates a link/QR code they open on their iPhone), then build. Simulator builds need no registration.

For larger iOS audiences, use **TestFlight** instead (below) — no device registration and up to 10,000 external testers.

## App icon and splash screen

```json app.json (excerpt)
{
  "expo": {
    "icon": "./assets/images/icon.png",
    "plugins": [
      ["expo-splash-screen", {
        "image": "./assets/images/splash-icon.png",
        "imageWidth": 180,
        "backgroundColor": "#F6F3EE",
        "dark": { "image": "./assets/images/splash-icon-dark.png", "backgroundColor": "#0E0F13" }
      }]
    ]
  }
}
```

Provide a 1024×1024 icon without transparency for iOS, and an adaptive icon foreground for Android. iOS 18+ also supports dark and tinted icon variants. Splash screens are a logo on a solid colour — keep them simple, and hide them as soon as your first screen is ready (module 07).

## Submitting

```sh
eas submit --platform ios --latest        # upload the latest iOS build to App Store Connect
eas submit --platform android --latest    # upload to Google Play
eas build --profile production --platform all --auto-submit   # build + submit in one go
```

**iOS:** set up an **App Store Connect API key** once (`eas credentials`) so submissions don't need your Apple password. Submitted builds appear in **TestFlight** after processing; promote one to App Store review from App Store Connect.

**Android:** create the app in the Play Console and complete its setup questionnaires. Google requires the **very first** upload to be done manually in the Play Console; after that, give Expo a Google service account key and `eas submit` uploads to the track you configure (internal → closed → production). New personal developer accounts must run a closed test with a minimum number of testers for a period before getting production access — plan for it.

## Passing review

Most rejections are avoidable:

- **Permission strings** that explain the user benefit (module 05). Request only what you use; remove stray permissions with `android.blockedPermissions`.
- **Privacy disclosures.** Fill in App Store privacy "nutrition labels" and Google Play's Data safety form accurately. iOS also requires **privacy manifests** declaring "required reason" API usage; Expo packages ship theirs, and you add your own via `ios.privacyManifests` in app config.
- **Account deletion.** If users can create an account, they must be able to delete it from within the app.
- **Sign in with Apple** if you offer other social logins on iOS (module 07).
- **Demo credentials** for reviewers if the app requires login.
- **No placeholder content**, broken links or "beta" labels. The app must be complete and useful.
- **Export compliance**: set `ios.config.usesNonExemptEncryption: false` if you only use standard HTTPS, so you skip the encryption question on every build.

`eas metadata` can store your App Store listing (descriptions, keywords, screenshots config) as a JSON file in your repo and push it with the CLI.

:::exercise Ship a preview and a production build
1. Run `eas init` (links the project) and `eas build:configure`, then shape `eas.json` like the one above.
2. Convert to `app.config.ts` with app variants. Build a `preview` for Android (and iOS if you have a developer account), install it next to your dev build, and confirm both icons/names differ.
3. Add `EXPO_PUBLIC_API_URL` for each environment with `eas env:create`.
4. Configure the splash screen with light and dark variants.
5. If you have store accounts: build `production`, submit to TestFlight / Play internal testing with `eas submit`, and install via TestFlight / Play.
6. Write a pre-submission checklist for your app based on the "Passing review" list.
:::

```quiz
? What does `"distribution": "internal"` produce for iOS?
- A build anyone can install from a link
+ An ad hoc build installable on devices registered to your account (or a simulator build)
- A TestFlight build
- An App Store release
= Ad hoc iOS builds only install on registered devices. Use TestFlight for broad testing.

? Why use different bundle identifiers for preview and production variants?
+ So both apps can be installed on the same device at once
- App Store Connect requires it
- Updates won't work otherwise
- It makes the build faster
= The OS identifies apps by bundle ID / package name; identical IDs overwrite each other.

? A value is stored with `secret` visibility and also named `EXPO_PUBLIC_STRIPE_KEY`. Is it secret in the shipped app?
- Yes, secret visibility encrypts it in the bundle
+ No — `EXPO_PUBLIC_` values are inlined into the JavaScript bundle regardless of visibility
- Only on iOS
- Only if the app uses Hermes
= Visibility protects values used by the build process. Anything inlined into the app is extractable.

? With `appVersionSource: "remote"` and `autoIncrement: true`, what happens to build numbers?
- You must bump them manually in app.json
+ Expo stores and increments them server-side on each production build
- They're derived from the git commit count
- They aren't needed for store uploads
= Remote versioning avoids conflicts and forgotten bumps.
```
