---
title: Expo, the mental model & your first app
part: Part 1 · Foundations
duration: 50 min
summary: What Expo actually is, how the pieces fit together, and how to get a project running on your phone in minutes.
objectives: Explain the difference between React Native, the Expo framework and Expo's cloud services | Choose between Expo Go and a development build for a given task | Create, run and edit a new SDK 58 project | Navigate the default project layout and app config
---

## Why Expo exists

React Native lets you write a mobile UI in React and render it with **real native views** — a `<View>` becomes a `UIView` on iOS and an `android.view.View` on Android. That's the engine. On its own, though, it leaves you with a lot of plumbing: two native projects to maintain, dozens of native libraries to wire up, build signing, store submission, and an upgrade story that historically hurt.

Expo is the layer that takes that plumbing off your plate. The React Native team itself now recommends starting new apps with a framework, and Expo is the main one. Think of the relationship like this:

| Layer | Web analogy | What it gives you |
| --- | --- | --- |
| **React** | React | Components, hooks, state |
| **React Native** | `react-dom` | Renders React to native views, the JS engine (Hermes), the bridge-less "New Architecture" |
| **Expo framework** (open source) | Next.js | CLI, file-based routing (Expo Router), ~100 native modules (`expo-camera`, `expo-sqlite`…), config plugins, Continuous Native Generation |
| **Expo Services** (cloud, optional) | Vercel | Cloud builds, store submission, over-the-air updates, CI workflows, hosting, observability. Historically branded **EAS**; the CLI is still `eas` |

Everything in the framework is free and open source. The cloud services have a free tier and are entirely optional — you can build locally with Xcode/Android Studio and ship with any CI you like. This course uses them because they remove the most friction, and it shows the local alternative where it matters.

:::pro
The single most important idea in modern Expo is **Continuous Native Generation (CNG)**. Your `ios/` and `android/` folders are *build artifacts*, generated from your app config and installed packages by `npx expo prebuild`. You don't hand-edit them and you usually don't commit them. That's what makes SDK upgrades a `package.json` change instead of a week of diffing Xcode projects. Module 08 goes deep on this.
:::

## Expo Go vs development builds

There are two ways to run your JavaScript on a device during development:

**Expo Go** is a pre-built app from the App Store / Play Store that already contains the whole Expo SDK. You scan a QR code and your JS loads into it. Zero native tooling — perfect for learning and prototyping.

**A development build** is *your own app* with the `expo-dev-client` library added. It contains exactly the native code your project needs — including any third-party native library or your own Swift/Kotlin. You build it once (locally or in the cloud) and then iterate on JS just like Expo Go.

| | Expo Go | Development build |
| --- | --- | --- |
| Setup time | Seconds | One build (~5–15 min) |
| Custom native code / any npm native library | ✗ | ✓ |
| Your app icon, name, bundle ID, permissions text | ✗ | ✓ |
| Push notifications (Android), some Apple capabilities | Limited | ✓ |
| Matches production behaviour | Roughly | Closely |

The rule of thumb: **learn in Expo Go, build real products with a development build.** Every serious Expo app ends up on a development build, and that's what the later modules assume.

:::sdk Expo Go during SDK transitions
Expo Go in the stores supports exactly one SDK at a time, and after each SDK release there's a window where the store version lags. Right after SDK 58 shipped, `create-expo-app@latest` without a template still created a project for whichever SDK the store Expo Go supported. If you want SDK 58 explicitly, pass the template tag, and use a development build or `npx expo start` on a simulator (Expo CLI can install a matching Expo Go on Android devices and iOS simulators for you):

```sh
npx create-expo-app@latest field-notes --template default@sdk-58
```

Check the [create-expo-app docs](https://docs.expo.dev/more/create-expo/) for the current default.
:::

## Set up your machine

You need:

- **Node.js 22.13+ or 24.3+.** SDK 58 doesn't support odd-numbered Node releases (23, 25). Use `fnm`, `nvm` or `volta` to switch versions.
- **A device or simulator.**
  - iOS Simulator: macOS + Xcode (from the Mac App Store). Open Xcode once to install components.
  - Android Emulator: Android Studio (any OS) → Device Manager → create a recent Pixel image.
  - Physical phone: install Expo Go from the store for now.
- **Git** and an editor. VS Code with the official **Expo Tools** extension gives you app.json autocomplete and debugging.

Windows and Linux work fine for Android and for everything that runs in the cloud. You only need a Mac to run the iOS Simulator or build iOS locally — cloud builds (module 11) remove even that.

## Create your first project

```sh
npx create-expo-app@latest field-notes
cd field-notes
npx expo start
```

`expo start` launches **Metro**, the JavaScript bundler, and prints a QR code. Then:

- Press `i` to open the iOS Simulator, `a` for the Android emulator, or `w` for a web browser.
- On a phone, scan the QR code (Camera app on iOS, Expo Go on Android). Phone and computer must be on the same network; if your network blocks it, use `npx expo start --tunnel`.

Now open `src/app/index.tsx`, change some text and save. The app updates in under a second without losing state — that's **Fast Refresh**.

:::tip Keyboard shortcuts in the Metro terminal
`r` reloads the app, `m` toggles the in-app dev menu, `j` opens React Native DevTools (Chrome-based debugger with console, sources, React components and profiler), `shift+m` shows more tools. Learn these now — you'll use them hundreds of times.
:::

## Tour of the default project

```text project layout
field-notes/
├── src/
│   ├── app/               ← routes: every file is a screen (Expo Router)
│   │   ├── _layout.tsx    ← root layout: wraps every screen (tabs here)
│   │   ├── index.tsx      ← "/"  — the Home tab
│   │   └── explore.tsx    ← "/explore"
│   ├── components/        ← reusable UI (themed-text, themed-view…)
│   ├── constants/         ← theme colors etc.
│   └── hooks/
├── assets/                ← images, fonts, app icon, splash
├── app.json               ← app config (name, icons, plugins, permissions)
├── package.json
├── tsconfig.json          ← includes the "@/…" → src/ path alias
└── AGENTS.md              ← context for AI coding agents
```

A few things to notice:

- **Routes live in `src/app`.** The file tree *is* your navigation. Anything outside `src/app` (components, hooks, lib code) is never a route.
- **`@/` imports.** `import { ThemedText } from '@/components/themed-text'` resolves to `src/components/…`. Use it to avoid `../../../` chains.
- **TypeScript by default.** Keep it. Native APIs have rich types and you'll lean on them.
- **There's no `ios/` or `android/` folder.** That's CNG: they're generated when you need them.

### The app config

`app.json` describes your app to the build system. A trimmed version:

```json app.json
{
  "expo": {
    "name": "Field Notes",
    "slug": "field-notes",
    "version": "1.0.0",
    "scheme": "fieldnotes",
    "orientation": "portrait",
    "icon": "./assets/images/icon.png",
    "userInterfaceStyle": "automatic",
    "ios": { "bundleIdentifier": "com.yourname.fieldnotes" },
    "android": { "package": "com.yourname.fieldnotes" },
    "plugins": ["expo-router"],
    "experiments": { "typedRoutes": true }
  }
}
```

- `name` is what users see under the icon; `slug` is the URL-safe project name in Expo's services.
- `scheme` enables deep links like `fieldnotes://note/42` (module 03).
- `ios.bundleIdentifier` / `android.package` are your app's permanent identity in the stores. Pick them carefully — you can't change them after publishing.
- `plugins` lists **config plugins** — small functions that modify the generated native projects (module 08).

When you need logic (environment-specific values, reading env vars), rename it to `app.config.ts` and export a function:

```ts app.config.ts
import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config, // values from app.json, if you keep both
  name: process.env.APP_VARIANT === 'preview' ? 'Field Notes (Preview)' : 'Field Notes',
  slug: 'field-notes',
});
```

Run `npx expo config` at any time to print the fully resolved config.

## Installing packages: always `npx expo install`

```sh
npx expo install expo-image expo-haptics
```

`expo install` is a wrapper around your package manager that picks **the version compatible with your SDK**. Native libraries are tightly coupled to the React Native version; `npm install some-lib@latest` is the #1 cause of mysterious native crashes. After upgrades, `npx expo install --fix` realigns everything and `npx expo-doctor` checks your project for known problems.

## Working with AI coding agents

New projects include an `AGENTS.md` (and, if Claude Code is installed, a `.claude/settings.json`) with Expo-specific context. Expo also publishes official **agent skills** and an **MCP server** that let an agent read current docs, run builds, inspect crashes and drive simulators:

```sh
# Claude Code: installs Expo skills and registers the Expo MCP server
claude plugin install expo@claude-plugins-official
```

Agents are most useful in Expo for chores with precise, documented steps: SDK upgrades, writing EAS workflow YAML, config plugins, and debugging build logs. Keep reading the code they write — this course teaches you what "right" looks like.

:::exercise Make it yours
1. Create the `field-notes` project and run it on at least one simulator **and** your phone.
2. In `app.json`, set `name` to "Field Notes", set a `scheme`, and set iOS/Android identifiers using a reverse-domain you own (e.g. `dev.yourname.fieldnotes`).
3. Change the home screen title, and confirm Fast Refresh keeps state when you edit (add a `useState` counter, tap it a few times, then edit the text).
4. Open React Native DevTools with `j`, find your component in the Components panel, and add a `console.log` that shows up in the console.
:::

```quiz
? You need to use a third-party library that ships its own Swift and Kotlin code. What do you need?
- Nothing special — Expo Go includes every library on npm
+ A development build that includes the library's native code
- To eject the project to bare React Native
- To use the web version of the library
= Expo Go only contains the native code that ships with the Expo SDK. A development build is your own app binary, so it can include any native library. "Ejecting" is an obsolete concept — with CNG you never leave Expo.

? Why should you install native packages with `npx expo install` instead of `npm install pkg@latest`?
- It installs packages faster
+ It picks the version known to be compatible with your project's Expo SDK and React Native version
- `npm` cannot install native packages
- It automatically commits the change
= Native libraries are coupled to specific React Native versions. `expo install` resolves the compatible version range for your SDK.

? In the default project, which file defines the route `/explore`?
- `app.json`
- `src/screens/Explore.tsx`
+ `src/app/explore.tsx`
- `src/components/explore.tsx`
= Expo Router maps files in `src/app` to URLs. Only files inside `src/app` become routes.

? With Continuous Native Generation, how should you treat the `ios/` and `android/` directories?
+ As generated output of `npx expo prebuild`, usually not committed or edited by hand
- As the source of truth that you edit after every SDK upgrade
- As folders that must never exist on disk
- As web build output
= CNG regenerates native projects from app config + packages. Customisations go into config plugins, not hand edits.
```
