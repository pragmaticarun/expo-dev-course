---
title: Writing native code with the Expo Modules API
part: Part 3 · Going native
duration: 75 min
summary: When the SDK and npm don't have what you need, write it yourself — a Swift + Kotlin module with functions, events and a typed JS API, plus SDK 56+'s inline modules.
objectives: Decide when custom native code is worth it | Scaffold a local Expo module and implement it in Swift and Kotlin | Send native events to JavaScript and consume them with hooks | Know where inline modules, native views and App Intents fit
---

## Do you actually need native code?

Check in this order before writing Swift or Kotlin:

1. **The Expo SDK** — ~100 modules, maintained per SDK.
2. **[reactnative.directory](https://reactnative.directory)** — filter by "Expo Go", "New Architecture" and recent maintenance.
3. **A web/JS solution** — many "native" needs (parsing, crypto, formatting) are fine in JS.
4. **Expo UI** — for native *UI* controls, SwiftUI and Compose are already bridged (module 06).

Write a module when you need a platform API nobody wraps well, a vendor's native SDK, or performance-critical code. The good news: with the **Expo Modules API** it's a small, pleasant amount of code, and it works with the New Architecture automatically.

## Anatomy of an Expo module

```sh
npx create-expo-module@latest --local
# name: power-mode
```

`--local` creates the module inside your app under `modules/`, autolinked like any package — no publishing needed:

```text
modules/power-mode/
├── expo-module.config.json   ← which native classes to register per platform
├── index.ts                  ← your typed JS API
├── src/PowerModeModule.ts
├── ios/PowerModeModule.swift
└── android/src/main/java/expo/modules/powermode/PowerModeModule.kt
```

Our goal for Field Notes: detect **Low Power Mode / Battery Saver** so the app can pause background sync. (`expo-battery` already exposes the iOS value — we're writing it ourselves to learn the API, and adding Android's power-save mode plus a change event.)

## The Swift side

A module is a class with a declarative `definition()` — a small DSL:

```swift modules/power-mode/ios/PowerModeModule.swift
import ExpoModulesCore

public class PowerModeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PowerMode")

    Events("onChange")

    Function("isLowPowerMode") {
      ProcessInfo.processInfo.isLowPowerModeEnabled
    }

    OnStartObserving {
      NotificationCenter.default.addObserver(
        self,
        selector: #selector(self.powerStateChanged),
        name: .NSProcessInfoPowerStateDidChange,
        object: nil
      )
    }

    OnStopObserving {
      NotificationCenter.default.removeObserver(self, name: .NSProcessInfoPowerStateDidChange, object: nil)
    }
  }

  @objc
  private func powerStateChanged() {
    sendEvent("onChange", ["lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled])
  }
}
```

## The Kotlin side

Same shape, same names — that's the point of the API:

```kotlin modules/power-mode/android/src/main/java/expo/modules/powermode/PowerModeModule.kt
package expo.modules.powermode

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PowerModeModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext)
  private val powerManager: PowerManager
    get() = context.getSystemService(Context.POWER_SERVICE) as PowerManager
  private var receiver: BroadcastReceiver? = null

  override fun definition() = ModuleDefinition {
    Name("PowerMode")

    Events("onChange")

    Function("isLowPowerMode") {
      powerManager.isPowerSaveMode
    }

    OnStartObserving {
      receiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, intent: Intent?) {
          sendEvent("onChange", mapOf("lowPower" to powerManager.isPowerSaveMode))
        }
      }
      context.registerReceiver(receiver, IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED))
    }

    OnStopObserving {
      receiver?.let { context.unregisterReceiver(it) }
      receiver = null
    }
  }
}
```

```json modules/power-mode/expo-module.config.json
{
  "platforms": ["apple", "android"],
  "apple": { "modules": ["PowerModeModule"] },
  "android": { "modules": ["expo.modules.powermode.PowerModeModule"] }
}
```

## The DSL cheat sheet

| Definition | What it does |
| --- | --- |
| `Name("X")` | The name JS uses in `requireNativeModule('X')` |
| `Constant("k") { … }` | A value read once (version strings, capabilities) |
| `Function("f") { args in … }` | Synchronous call — runs on the JS thread, keep it fast |
| `AsyncFunction("f") { args in … }` | Returns a Promise; use for I/O or anything slow. Throwing rejects the promise |
| `Events("a", "b")` + `sendEvent` | Push data from native to JS listeners |
| `OnStartObserving` / `OnStopObserving` | Subscribe to OS notifications only while JS is listening |
| `OnCreate` / `OnDestroy` | Module lifecycle |
| `View(MyView.self) { Prop("x") { … } }` | A native UI component with props and events |
| `Class("X") { … }` | Expose a native class with methods (shared objects) |

Arguments and return values are converted automatically: numbers, strings, booleans, arrays, dictionaries/maps, and **Records** — typed structs you define natively that map to JS objects. Swift `Data`/Kotlin `ByteArray` map to typed arrays.

## The JavaScript API

Expose a typed, idiomatic API — this is what the rest of your app imports:

```ts modules/power-mode/index.ts
import { NativeModule, requireNativeModule, useEvent } from 'expo';
import { useState } from 'react';

type PowerModeEvents = { onChange: (event: { lowPower: boolean }) => void };

declare class PowerModeNativeModule extends NativeModule<PowerModeEvents> {
  isLowPowerMode(): boolean;
}

const PowerMode = requireNativeModule<PowerModeNativeModule>('PowerMode');

export function isLowPowerMode() {
  return PowerMode.isLowPowerMode();
}

/** Re-renders when the user toggles Low Power Mode / Battery Saver. */
export function useLowPowerMode() {
  const [initial] = useState(() => PowerMode.isLowPowerMode());
  const event = useEvent(PowerMode, 'onChange');
  return event?.lowPower ?? initial;
}
```

Add a path alias so app code can import it cleanly — in `tsconfig.json` under `compilerOptions.paths`, add `"@modules/*": ["./modules/*"]` next to the existing `"@/*"` entry (Expo's Metro config reads these aliases):

```tsx src/components/sync-status.tsx
import { Text } from 'react-native';
import { useLowPowerMode } from '@modules/power-mode';

export function SyncStatus() {
  const lowPower = useLowPowerMode();
  return <Text>{lowPower ? 'Sync paused to save battery' : 'Sync on'}</Text>;
}
```

Rebuild the development build (`npx expo run:ios` / `run:android`) — this is native code, so Metro alone won't pick it up. After that, edits to the Swift/Kotlin files need a rebuild; edits to `index.ts` hot-reload.

:::tip Iterate on native code in the IDE
Open `ios/` with `xed ios` and `android/` in Android Studio after prebuild. Your module's sources appear in the project (as a Pod / Gradle module), so you get autocomplete, breakpoints and the native debugger. Edits there change the files in `modules/` directly — they're not lost on prebuild.
:::

## Native views

Modules can also render UI. A `View` definition maps a native view class to a React component with props and events — perfect for wrapping a vendor's map, chart or video SDK. On the JS side you use `requireNativeView('PowerMode')` (or the view's name) and render it like any component, with `style`, props and event callbacks.

With Expo UI's SwiftUI integration, iOS views can also be written in **SwiftUI** and composed inside `Host` alongside the built-in Expo UI components.

## Inline modules (experimental)

SDK 56 introduced **inline modules**: drop `.swift` and `.kt` files *next to your app code* and Expo discovers and autolinks them — no `modules/` package, no `expo-module.config.json`.

```json app.json (excerpt)
{ "expo": { "experiments": { "inlineModules": { "watchedDirectories": ["src/native"] } } } }
```

```swift src/native/ClipboardStats.swift
internal import ExpoModulesCore

class ClipboardStats: Module {
  public func definition() -> ModuleDefinition {
    Function("hasStrings") { UIPasteboard.general.hasStrings }
  }
}
```

```ts
import { requireNativeModule } from 'expo';
const ClipboardStats = requireNativeModule('ClipboardStats');
```

The class name becomes the module name. Run `npx expo prebuild` after enabling the setting, then build. Inline modules are great for small, app-specific glue; they're **experimental**, so expect API changes, and use a local module when you need a reusable package or a clean boundary. SDK 56 also added `expo-type-information`, which generates TypeScript interfaces from Swift module definitions so you don't hand-write `declare class` types.

## Exposing your app to the OS: App Intents

SDK 58 adds `expo-app-intents` (alpha) for exposing actions and content to **Siri, Shortcuts, Spotlight and Apple Intelligence** — for example, "Create a note in Field Notes". You declare intents in Swift inline modules in an `app-intents` directory (set up with `npx expo-app-intents init`), and they can run your JavaScript without opening the app. Similar OS-integration work — home-screen widgets, Live Activities, share extensions — typically combines native targets with config plugins; look at Expo's widgets support and community packages before building from scratch.

:::pro Testing and publishing modules
A module is just a package. Add unit tests on each side (XCTest, JUnit) for non-trivial native logic, mock the JS API in Jest (`jest.mock('@modules/power-mode')`), and when it's stable across apps, move it to its own repo and publish it with `create-expo-module` (without `--local`), which scaffolds an example app and CI-friendly structure.
:::

:::exercise Build the power-mode module
1. Scaffold `modules/power-mode` with `create-expo-module --local` and replace the generated code with the Swift, Kotlin and TypeScript above.
2. Rebuild your development build and show `useLowPowerMode()` on the Settings screen.
3. Toggle Low Power Mode (iOS Settings → Battery; Android quick settings → Battery Saver) and watch the UI update without restarting.
4. Add an `AsyncFunction("thermalState")` on iOS using `ProcessInfo.processInfo.thermalState` (return a string), with a sensible Android fallback.
5. Stretch: enable inline modules and move a tiny helper into a `.swift` file next to your screens.
:::

```quiz
? Which DSL definition should wrap a slow disk or network operation?
- `Function`
+ `AsyncFunction`
- `Constant`
- `OnCreate`
= `AsyncFunction` returns a promise and doesn't block JS. `Function` is synchronous.

? Why register for OS notifications in `OnStartObserving` instead of `OnCreate`?
+ So the module only listens while at least one JS listener is subscribed, saving resources
- Because `OnCreate` doesn't exist
- Events can't be sent from `OnCreate`
- It is required for the New Architecture
= Start/stop observing hooks tie native subscriptions to whether JS is actually listening.

? You edited your module's Swift file. How do you see the change?
- Save; Fast Refresh applies it
- Run `npx expo start --clear`
+ Rebuild the app (for example `npx expo run:ios`)
- Publish an over-the-air update
= Native code is compiled into the binary; only JS hot-reloads.

? What makes inline modules different from local modules?
- They are written in JavaScript
+ Swift/Kotlin files live alongside app code and are discovered automatically without a separate module package or config file
- They run in Expo Go
- They can only render views
= Inline modules (experimental, SDK 56+) remove the package scaffolding for small app-specific native code.
```
