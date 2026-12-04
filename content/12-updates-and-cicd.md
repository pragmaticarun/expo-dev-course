---
title: Over-the-air updates & CI/CD
part: Part 4 · Shipping
duration: 75 min
summary: Ship JavaScript fixes in minutes with Expo Update, keep updates compatible with runtime versions and fingerprints, recover safely with rollbacks, and automate everything with Expo Workflows.
objectives: Explain what an OTA update can and cannot change | Configure runtime versions, channels and branches | Control when updates download and apply | Automate previews and production deploys with Expo Workflows
---

## What an update is

An Expo app has two layers: the **native binary** (compiled Swift/Kotlin/C++, from the store) and the **JavaScript bundle + assets** it runs. `expo-updates` lets the binary download a newer JS bundle and assets from a server and run them — an **over-the-air (OTA) update**.

| Can change with an update | Needs a new store build |
| --- | --- |
| JS/TS code, React components, styles | Adding or upgrading a native library |
| Images, fonts loaded at runtime, JSON | Config plugin options, permissions, entitlements |
| Business logic, copy, bug fixes | App icon, splash, app name, bundle ID |
| New screens built from existing native modules | SDK upgrades |

Store policies permit OTA updates of interpreted code as long as you don't change the app's primary purpose or bypass review for features that would need it. Use updates for fixes and iteration, not to ship a different app.

## Setup

```sh
npx expo install expo-updates
eas update:configure
```

This writes `updates.url` (your project's update endpoint) and a `runtimeVersion` to app config, and sets `channel` on your `preview` and `production` profiles in `eas.json`. Then rebuild — the binary must contain `expo-updates` and know its channel.

## Runtime versions: the compatibility contract

An update must only run on binaries with **compatible native code**; otherwise JS might call a native module that doesn't exist and crash. The `runtimeVersion` is that contract: an update is only delivered to builds with the *same* runtime version.

```json app.json (excerpt)
{ "expo": { "runtimeVersion": { "policy": "fingerprint" } } }
```

| Policy | Runtime version is… | Trade-off |
| --- | --- | --- |
| `"appVersion"` | your `version` (e.g. `1.4.0`) | Simple; **you** must bump `version` whenever native code changes |
| `"fingerprint"` | a hash of all native inputs (packages with native code, config plugins, app config native fields) | Automatic and safe; changes whenever anything native changes |
| a literal string | whatever you set | Full manual control |

`fingerprint` is the safest default: you can't accidentally ship JS that needs native code an old binary lacks. Check what changed with `npx @expo/fingerprint`.

## Channels and branches

- A **channel** is baked into each build at build time (`"channel": "production"` in the profile).
- A **branch** is an ordered list of updates, like a git branch.
- Each channel **points to** a branch. By default, channel `production` → branch `production`.

```sh
eas update --channel preview --message "Fix photo rotation" --environment preview
eas update --channel production --message "Fix photo rotation" --environment production
```

`--environment` selects which Expo environment variables are inlined (required in SDK 55+). Because channels point at branches, you can do things like test an update on `preview`, then repoint or republish it to production, or point a channel at a different branch entirely.

## Controlling when updates apply

By default, a release build **checks for an update on launch**, downloads it in the background, and runs it on the **next** cold start. That's safe and invisible, but a fix can take two launches to reach a user.

For faster adoption, use the `useUpdates` hook to offer a reload when an update has downloaded:

```tsx src/components/update-banner.tsx
import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { Pressable, Text } from 'react-native';

export function UpdateBanner() {
  const { isUpdateAvailable, isUpdatePending } = Updates.useUpdates();

  useEffect(() => {
    if (isUpdateAvailable) Updates.fetchUpdateAsync();
  }, [isUpdateAvailable]);

  if (!isUpdatePending) return null;
  return (
    <Pressable onPress={() => Updates.reloadAsync()} accessibilityRole="button">
      <Text>A new version of Field Notes is ready — tap to restart.</Text>
    </Pressable>
  );
}
```

Call `Updates.checkForUpdateAsync()` when the app returns to the foreground to catch updates for long-running sessions. `updates.checkAutomatically` and `fallbackToCacheTimeout` in app config tune launch behaviour.

:::warn Test updates in release builds
Development builds load JS from Metro, so they don't exercise the update path. Test with a **preview** build: publish to `preview`, force-quit and relaunch (twice with default settings). Development builds can also *load* published updates from their Extensions tab — handy for reviewing someone's PR.
:::

## Safe releases: rollouts, rollbacks and pausing

Treat production updates like deployments:

- **Rollouts.** Publish to a percentage of users first, watch errors, then increase. See [Expo's rollout docs](https://docs.expo.dev/eas-update/rollouts/) for the commands.
- **Rollback.** `eas update:rollback` republishes a previous update (or tells clients to fall back to the update embedded in the binary). `eas update:republish --group <id>` re-publishes a specific known-good update.
- **Pause.** `eas channel:pause production` stops serving new updates without changing what users already have; `eas channel:resume` resumes.
- **Protect.** `eas channel:protect production` restricts who can publish to it.

`expo-updates` also has built-in **emergency launch** protection: if a new update crashes on launch, the app falls back to the previous working bundle.

## CI/CD with Expo Workflows

**Expo Workflows** is Expo's CI/CD service. Workflows are YAML files in `.eas/workflows/`, triggered by GitHub events (once you link the repo in the Expo dashboard), schedules, or `eas workflow:run`. Jobs run on Expo's macOS and Linux machines and include pre-packaged types: `build`, `submit`, `update`, `fingerprint`, `get-build`, `maestro`, `slack`, plus custom steps.

### Preview update on every push

```yaml .eas/workflows/publish-preview-update.yml
name: Publish preview update

on:
  push:
    branches: ['*']

jobs:
  publish_preview_update:
    name: Publish preview update
    type: update
    params:
      branch: ${{ github.ref_name || 'test' }}
```

Every branch gets its own update branch. Reviewers open it from the Expo dashboard (QR code) or from a development build — no local checkout needed.

### The "golden" production workflow

On every push to `main`: compute the native fingerprint; if a store build with that fingerprint already exists, ship an **OTA update**; if not, **build and submit** a new binary. Here it is for Android (iOS is the same jobs with `platform: ios`):

```yaml .eas/workflows/deploy-to-production.yml
name: Deploy to production

on:
  push:
    branches: ['main']

jobs:
  fingerprint:
    name: Fingerprint
    type: fingerprint
    environment: production

  get_android_build:
    name: Check for existing Android build
    needs: [fingerprint]
    type: get-build
    params:
      fingerprint_hash: ${{ needs.fingerprint.outputs.android_fingerprint_hash }}
      profile: production

  build_android:
    name: Build Android
    needs: [get_android_build]
    if: ${{ !needs.get_android_build.outputs.build_id }}
    type: build
    params:
      platform: android
      profile: production

  submit_android_build:
    name: Submit Android build
    needs: [build_android]
    type: submit
    params:
      build_id: ${{ needs.build_android.outputs.build_id }}

  publish_android_update:
    name: Publish Android update
    needs: [get_android_build]
    if: ${{ needs.get_android_build.outputs.build_id }}
    type: update
    params:
      branch: production
      platform: android
```

Combined with `runtimeVersion: { policy: "fingerprint" }`, this gives you a pipeline where **a merged PR always reaches users by the fastest safe route** — minutes for JS-only changes, a store build when native code changed.

```sh
eas workflow:validate .eas/workflows/deploy-to-production.yml
eas workflow:run .eas/workflows/deploy-to-production.yml
```

:::tip Add tests to the pipeline
Run Jest in a custom job with `steps` (`eas/checkout`, `eas/install_node_modules`, then `npm test`), and add a `maestro` job that runs your E2E flows against a fresh build before submitting. Use `needs:` to make deploy jobs depend on them. If you already use GitHub Actions, the same `eas` commands work there with an `EXPO_TOKEN` secret.
:::

:::exercise Ship a fix over the air
1. Run `eas update:configure`, set `runtimeVersion` to the `fingerprint` policy, and rebuild your `preview` build.
2. Change some visible copy, run `eas update --channel preview --message "copy tweak" --environment preview`, and watch it arrive on the preview build after relaunching.
3. Add `UpdateBanner` so updates apply with one tap.
4. Add a native package (e.g. `expo-haptics` if you haven't), and run `npx @expo/fingerprint` before and after to see the runtime version change. Explain why an update published now wouldn't reach the old build.
5. Link your GitHub repo in the Expo dashboard and add the preview-update workflow. Push a branch and open its update from the dashboard.
6. Stretch: add the golden production workflow for one platform, with a Jest job it depends on.
:::

```quiz
? Which change can be shipped as an OTA update?
+ Fixing a bug in a React component's logic
- Adding `expo-camera` to the project
- Changing the iOS camera permission string
- Upgrading from SDK 57 to SDK 58
= Updates replace JS and assets. Anything that changes the native binary needs a new build.

? With the `fingerprint` runtime version policy, what happens when you add a native library?
- Nothing until you bump `version`
+ The runtime version changes, so new updates won't be delivered to older binaries that lack the library
- Old binaries download the library automatically
- The update fails to publish
= The fingerprint hashes native inputs, keeping updates compatible with the binaries that receive them.

? By default, when does a downloaded update start running?
- Immediately, mid-session
+ On the next cold start of the app
- After the user reinstalls
- Only after approving in the App Store
= Default behaviour downloads in the background and applies on next launch; `useUpdates` + `reloadAsync` can apply sooner.

? In the golden workflow, why is there a `get-build` job after `fingerprint`?
- To download the source code
+ To check whether a store build matching the current native fingerprint already exists, deciding between an OTA update and a new build
- To submit to the stores
- To run tests
= If a compatible binary exists, an update is enough; otherwise the workflow builds and submits.
```
