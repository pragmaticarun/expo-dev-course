---
title: Running in production — performance, observability, web & upgrades
part: Part 4 · Shipping
duration: 70 min
summary: Keep a live app fast and healthy — startup and runtime performance, monitoring with Expo Observe and Sentry, security hygiene, the same codebase on the web with API routes, and a calm SDK upgrade routine.
objectives: Measure and improve startup time and runtime smoothness | Instrument production with performance metrics and error reporting | Apply a mobile security checklist | Ship the web version and server code with Expo Router | Upgrade SDKs safely
---

## Performance: what users feel

Users judge an app on three things: **how fast it opens**, **whether scrolling and animations stay smooth**, and **how quickly taps respond**. Measure each in release builds on a mid-range Android phone — that's where problems show first.

### Startup

- **Do less before the first screen.** Defer non-critical work (analytics init, prefetching) until after the first render — in an effect, with `requestIdleCallback`, or behind lazy imports.
- **Keep the splash screen honest**: hide it as soon as the first meaningful screen can render, not after all data loads. Show cached SQLite data immediately, then refresh.
- **Hermes** (the default JS engine) precompiles your JS to bytecode at build time, so startup doesn't parse JS. SDK 56 made **Hermes V1** the default and enabled bytecode diffing for smaller updates.
- **Bundle size** matters for startup and update downloads. Inspect it with `npx expo export --dump-sourcemap` + a source-map explorer, or Expo Atlas (`EXPO_ATLAS=true npx expo start`, then open Atlas from the dev tools menu). Watch for accidentally imported giant libraries (date libraries with all locales, full icon sets, lodash).

:::sdk Removed in React Native 0.87/0.88
SDK 58 (React Native 0.88) removed `InteractionManager`, the `Touchable` root export and several `StatusBar` props, and makes the strict TypeScript API the default. If you're upgrading older code, replace `InteractionManager.runAfterInteractions` with `requestIdleCallback`/`setTimeout`-based deferral or move work behind the first render.
:::

### Runtime

- Profile with the React Profiler and the Performance Monitor (module 10). The usual culprits: list rows re-rendering, heavy work in render, giant context values causing app-wide re-renders, and JS-driven animations.
- The **React Compiler** (controlled by `experiments.reactCompiler` in app config — check whether your template already turns it on) auto-memoizes components and removes most manual `useMemo`/`useCallback` work.
- Move expensive animation to Reanimated (module 06) and long lists to FlatList/FlashList or Expo UI's recycling lists.
- Images: right-size them on the server; `expo-image` caches, but decoding a 4000px photo into a 100px thumbnail still costs memory.

### Android release size

SDK 58 enables **R8** minification for Android release builds by default (module 08), typically shrinking the app considerably. Publish as an Android App Bundle (the default for production builds) so Google Play delivers per-device APKs.

## Observability

You can't fix what you can't see. Before launch, add **performance metrics** and **error reporting**.

### Expo Observe

**Expo Observe** (`expo-observe`) records startup performance (time to first render, time to interactive), per-route navigation timings, and — from SDK 57 — unhandled JS errors, viewable in the Expo dashboard and via `eas observe:*` CLI commands. It needs a development or production build.

```tsx src/app/_layout.tsx (excerpt)
import { Observe, ObserveRoot, useObserve } from 'expo-observe';
import { SplashScreen, Stack } from 'expo-router';
import { useEffect } from 'react';

Observe.configure({ integrations: { 'expo-router': true } }); // per-route metrics; call once, at module scope

function RootLayout() {
  const { markInteractive } = useObserve();
  const ready = useAppReady(); // your session/db/fonts readiness

  useEffect(() => {
    if (ready) {
      SplashScreen.hide();
      markInteractive();
    }
  }, [ready, markInteractive]);

  if (!ready) return null;
  return <Stack />;
}

export default ObserveRoot.wrap(RootLayout);
```

Report handled errors you recover from (a failed sync) with `Observe.reportError(error)`, and enable source-map upload in the production build profile so stack traces point at your TypeScript. SDK 58 adds an `errorHandlingEnabled` option if you prefer another tool for errors, and `Observe.clientId` to correlate data with other systems. (`AppMetrics`, the SDK 55 name, is deprecated.)

### Sentry (or similar)

Many teams also use **Sentry** (`@sentry/react-native`, with an Expo config plugin) for crash reporting with native crash symbolication, breadcrumbs and release health. Whatever you choose:

- Upload **source maps** for every build *and every OTA update*, or stack traces are useless.
- Tag events with the **update ID / runtime version** so you can tell whether a crash came from a specific OTA update — and roll it back (module 12).
- Scrub personal data before it leaves the device.

## Security checklist

- **No secrets in the bundle** — no API keys with write access, no service credentials. Proxy privileged calls through your server or API routes.
- **Tokens in SecureStore**, never in AsyncStorage/kv-store or logs.
- **HTTPS only**; consider certificate pinning for high-risk apps (finance, health) via a dedicated library.
- **Validate deep-link input.** A link like `fieldnotes://note/../../settings?debug=1` is attacker-controlled input. Never perform destructive actions directly from a link without confirmation.
- **Least privilege permissions**; block unused ones on Android.
- **Disable backups of sensitive data** (Android `allowBackup` — module 08's plugin), and clear sensitive state on sign-out.
- **Dependency hygiene**: `npm audit`, lockfiles committed, review new native dependencies like you'd review server code.
- **Protect your production update channel** (`eas channel:protect`) and require reviews for workflow changes — an OTA update is a code deploy to every user.

## The same codebase on the web

Expo Router apps run on the web with `react-native-web`. Press `w` in Metro to try it. Most of Field Notes works unchanged; native-only modules need fallbacks (`Platform.OS === 'web'` checks or `.web.tsx` files — e.g. SecureStore → `localStorage`, as in module 07).

Expo Router can also run **server code**:

```ts src/app/api/summarize+api.ts
export async function POST(request: Request) {
  const { text } = await request.json();
  // Secrets are safe here: this runs on the server, never in the app bundle.
  const res = await fetch('https://api.example-llm.com/v1/summarize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.LLM_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  return Response.json(await res.json());
}
```

The native app calls it like any API. Recent SDKs extend this with **server-side rendering, data loaders and middleware** (stable in SDK 58), and server output is the default web output when `web.output` isn't set.

```sh
npx expo export --platform web   # build the web app (and server bundle)
eas deploy                       # deploy to Expo Hosting
```

:::sdk Static-export metadata in SDK 58
With `web.output: "static"`, `<Head>` from `expo-router/head` no longer reaches the exported HTML. Export a `generateMetadata()` function from each route instead (type `Metadata` from `expo-router/server`), and put shared tags in `src/app/+html.tsx`.
:::

## Upgrading SDKs without fear

Expo releases about three SDKs a year, each tracking a React Native version. Staying within one or two SDKs of current keeps upgrades small and keeps you on supported store toolchains (Apple and Google raise minimum SDK requirements yearly).

A calm routine:

1. **Read the changelog and the upgrade guide** for the target SDK (and for any SDKs you skip). Note breaking changes for packages you use.
2. **Upgrade on a branch**, one SDK at a time:

   ```sh
   npx expo install expo@^58.0.0 --fix
   npx expo-doctor@latest
   ```

3. **Run codemods** mentioned in the release notes (e.g. Expo Router import changes, vector-icons migration).
4. **Regenerate native projects** (`npx expo prebuild --clean`) and rebuild development builds. CNG is what makes this step trivial.
5. **Run tests + E2E flows**, then click through every screen on both platforms, including dark mode and large text.
6. Ship a new **store build** — SDK upgrades change the runtime version, so they can't go out as OTA updates.

Coding agents are genuinely good at this: Expo publishes an **`expo-upgrade` skill** for Claude Code, Codex and others that walks through the steps, applies codemods and reads the right migration guides.

:::note EAS → Expo naming
Expo renamed its cloud services in 2026: EAS Build → **Expo Build**, EAS Update → **Expo Update**, EAS Submit → **Expo Submit**, EAS Workflows → **Expo Workflows**, EAS Hosting → **Expo Hosting**, and so on. The services didn't change, and the `eas` CLI, `eas.json` and `EAS_*` variables keep their names. Older tutorials use the old names.
:::

:::exercise Production-readiness pass
1. Add `expo-observe` with `ObserveRoot`, `markInteractive()` after your readiness check, and the Expo Router integration. Make a production-profile build and find your startup metrics in the dashboard.
2. Measure bundle size and remove one unnecessary heavy dependency.
3. Audit Field Notes against the security checklist and fix at least two issues.
4. Run the app on the web. Add web fallbacks for SecureStore and the camera, and create an API route for any call that needs a secret.
5. Write an `UPGRADING.md` for your team with the routine above and your app-specific checks.
:::

```quiz
? Where should a third-party API key with billing access live?
- In an `EXPO_PUBLIC_` variable
- In SecureStore, set on first launch
+ On a server — e.g. in an Expo Router API route's environment
- Obfuscated inside the JS bundle
= Anything shipped to devices can be extracted. Privileged keys belong server-side.

? Why tag error reports with the OTA update ID?
+ To tell whether a crash was introduced by a specific update, so you can roll it back
- Because Apple requires it
- To reduce bundle size
- It's needed for source maps to upload
= Updates change code without changing the store version; the update ID identifies which code was running.

? Can an SDK upgrade be shipped as an over-the-air update?
- Yes, always
+ No — it changes native code and the runtime version, so it needs a new store build
- Only on Android
- Only with the `appVersion` policy
= SDK upgrades change the native binary.

? What does `ObserveRoot.wrap(RootLayout)` measure on its own?
- Every network request
+ Time to first render
- Memory leaks
- Crash-free sessions
= The wrapper measures time to first render; `markInteractive()` adds time to interactive.
```
