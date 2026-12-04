---
title: UI polish — theming, fonts, icons, animation & Expo UI
part: Part 2 · Building the app
duration: 70 min
summary: Make the app feel native and alive — dark mode, design tokens, custom fonts, icons, Reanimated animations, and real SwiftUI / Jetpack Compose components via Expo UI.
objectives: Implement light/dark theming with design tokens | Load custom fonts and icons the efficient way | Animate with Reanimated on the UI thread and respect reduced motion | Decide when to reach for Expo UI's native components
---

## Design tokens and dark mode

Set `"userInterfaceStyle": "automatic"` in app config (the default template does), then read the scheme with `useColorScheme()`. Centralise colours as **tokens** rather than sprinkling hex codes:

```ts src/constants/theme.ts
export const palette = {
  light: { bg: '#F6F3EE', card: '#FFFFFF', text: '#17161A', muted: '#6B6772', accent: '#FF5A1F', border: '#E1DBD1' },
  dark:  { bg: '#0E0F13', card: '#171920', text: '#ECEBE8', muted: '#A09CA8', accent: '#FF7A45', border: '#2A2C35' },
} as const;

export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const radius = { sm: 8, md: 14, lg: 22 } as const;
export type Theme = (typeof palette)['light'];
```

```ts src/hooks/use-theme.ts
import { useColorScheme } from 'react-native';
import { palette } from '@/constants/theme';

export function useTheme() {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
```

Native navigators should match. Expo Router's `ThemeProvider` takes a navigation theme (the default template wires `DarkTheme` / `DefaultTheme` for you) — set its colours from your tokens so headers and tab bars agree with your screens.

:::tip Use platform colours when you can
iOS has semantic system colours (`PlatformColor('systemBackground')`, `'label'`, `'secondaryLabel'`) and Android has Material dynamic colours. They adapt automatically to dark mode, increased contrast and (on Android) the user's wallpaper. For a native-feeling app, mix platform colours for surfaces and text with *your* accent colour for brand.
:::

## Custom fonts

The most efficient way is to **embed fonts at build time** with the `expo-font` config plugin — no loading state, no flash of system font:

```json app.json (excerpt)
["expo-font", {
  "fonts": [
    "./assets/fonts/BricolageGrotesque-Bold.ttf",
    "./assets/fonts/IBMPlexSans-Regular.ttf",
    "./assets/fonts/IBMPlexSans-SemiBold.ttf"
  ]
}]
```

Then use the font's PostScript name in styles: `fontFamily: 'IBMPlexSans-Regular'`. In Expo Go (which can't embed your fonts), or for fonts loaded on demand, use the runtime hook and keep the splash screen visible until they load:

```tsx
import { useFonts } from 'expo-font';
const [loaded] = useFonts({ 'IBMPlexSans-Regular': require('@/assets/fonts/IBMPlexSans-Regular.ttf') });
```

The `@expo-google-fonts/*` packages bundle every Google Font as importable assets.

## Icons

- **SF Symbols on iOS**: `expo-symbols` renders Apple's 6,000+ symbols natively, with weights, multicolour rendering and animations (`<SymbolView name="square.and.pencil" />`).
- **Material Symbols on Android**: used by native tabs' `md` prop and Expo UI's `Icon`.
- **Cross-platform icon fonts**: the `@react-native-vector-icons/*` scoped packages (Ionicons, Material Design Icons, Lucide-style sets and more).

:::sdk @expo/vector-icons is being replaced
Since SDK 56, `@expo/vector-icons` is deprecated in favour of the scoped `@react-native-vector-icons/*` packages, and the `expo` package no longer depends on it. Migrate with `npx @react-native-vector-icons/codemod`.
:::

## Animation with Reanimated

Animating via React state re-renders on the JS thread — fine for a fade, janky for anything driven by a gesture or scroll. **Reanimated** runs animation logic on the UI thread. It's preinstalled in the default template and Babel is configured by `babel-preset-expo`.

### Layout animations: the 80% case

Mount/unmount and reorder animations with one prop each:

```tsx
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

<Animated.View
  entering={FadeInDown.springify().damping(18)}
  exiting={FadeOut.duration(150)}
  layout={LinearTransition}>
  <NoteCard {...note} />
</Animated.View>
```

Use `Animated.FlatList` with `itemLayoutAnimation={LinearTransition}` to animate items sliding into place when one is deleted.

### Shared values: interactive animation

```tsx src/components/save-button.tsx
import { Pressable, Text } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withSequence, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function SaveButton({ onPress }: { onPress: () => void }) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <AnimatedPressable
      onPressIn={() => { scale.value = withSpring(0.94); }}
      onPressOut={() => { scale.value = withSpring(1); }}
      onPress={() => {
        scale.value = withSequence(withTiming(1.06, { duration: 90 }), withSpring(1));
        onPress();
      }}
      style={[{ backgroundColor: '#FF5A1F', padding: 14, borderRadius: 14, alignItems: 'center' }, style]}>
      <Text style={{ color: '#fff', fontWeight: '600' }}>Save note</Text>
    </AnimatedPressable>
  );
}
```

`useSharedValue` holds a value readable on both threads; `useAnimatedStyle` is a **worklet** that re-runs on the UI thread whenever the values it reads change; `withSpring`/`withTiming` drive values over time. No React re-render happens during the animation.

### CSS-style animations (Reanimated 4)

Reanimated 4 also supports declarative CSS **transitions** and **keyframe animations** on `Animated` components — often the simplest option for state-driven effects:

```tsx
<Animated.View
  style={{
    width: expanded ? 280 : 120,
    transitionProperty: 'width',
    transitionDuration: 250,
  }}
/>
```

Combine Reanimated with **`react-native-gesture-handler`** for drag, swipe and pinch gestures that track the finger on the UI thread (swipe-to-delete rows, draggable sheets), and with scroll handlers (`useAnimatedScrollHandler`) for collapsing headers.

:::warn Respect reduced motion
Some users get motion sickness from animation. Reanimated's layout animations respect the system's Reduce Motion setting by default; for custom animations, check `useReducedMotion()` and skip or shorten them.
:::

:::sdk Hermes V1 and worklets memory
SDK 56 made Hermes V1 the default engine and had a known memory regression with `react-native-worklets` / Reanimated; it was fixed in SDK 57. On SDK 58 you're unaffected, but if you maintain an SDK 56 app with heavy animation, upgrade.
:::

## Expo UI: real SwiftUI and Jetpack Compose

React Native's core components are *React-flavoured* native views. Sometimes you want the **exact** platform control — an iOS context menu, a native date picker, a SwiftUI `Form`, a Material 3 bottom sheet — with all its behaviour and accessibility. That's **Expo UI** (`@expo/ui`), stable since SDK 56 and included in the default template and Expo Go.

It has three layers:

| Import | What it is | Use when |
| --- | --- | --- |
| `@expo/ui` | **Universal** components (`Button`, `Switch`, `Picker`, `List`, `BottomSheet`, `TextInput`…) that delegate to SwiftUI on iOS, Compose on Android, and JS on web | You want native controls with one component tree |
| `@expo/ui/swift-ui` | Direct SwiftUI views and modifiers | iOS-specific UI (menus, forms, `NavigationStack`, Liquid Glass effects) |
| `@expo/ui/jetpack-compose` | Direct Compose components | Android-specific Material 3 UI |

All Expo UI content must live inside a `Host`, which bridges between React Native layout and the native UI toolkit:

```tsx src/app/(tabs)/settings.tsx
import { Host, Column, Row, Switch, Picker, Spacer, Text } from '@expo/ui';
import { useState } from 'react';

const SORTS = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Title', value: 'title' },
];

export default function Settings() {
  const [reminder, setReminder] = useState(true);
  const [sort, setSort] = useState('newest');

  return (
    <Host matchContents={{ vertical: true }} style={{ width: '100%' }}>
      <Column spacing={16} style={{ padding: 16 }}>
        <Switch label="Daily reminder at 6 pm" value={reminder} onValueChange={setReminder} />
        <Row alignment="center" spacing={12}>
          <Text>Sort notes by</Text>
          <Spacer flexible />
          <Picker selectedValue={sort} onValueChange={setSort}>
            {SORTS.map((s) => <Picker.Item key={s.value} label={s.label} value={s.value} />)}
          </Picker>
        </Row>
      </Column>
    </Host>
  );
}
```

:::warn Check the component props in the docs
Expo UI is evolving quickly — SDK 58 renamed several modifiers and added recycling lists and iOS navigation primitives. The snippet above matches the SDK 58 universal API; confirm props for your SDK on the [Expo UI reference](https://docs.expo.dev/versions/latest/sdk/ui/). Expo UI also ships **drop-in replacements** for popular community components (bottom sheet, slider, date-time picker…) under `@expo/ui/community`.
:::

When to use what: keep using React Native components for custom-branded UI and layouts you fully control; reach for Expo UI for **standard platform controls** where matching the OS exactly matters (settings screens, pickers, menus, sheets, forms).

:::exercise Polish pass
1. Introduce `theme.ts` tokens and `useTheme()`. Replace every hard-coded colour in your components. Verify dark mode by toggling the simulator's appearance (iOS: ⌘⇧A in Simulator; Android: quick settings).
2. Embed one display font and one text font with the `expo-font` plugin and rebuild.
3. Animate notes in and out of the list with layout animations; animate deletes with `LinearTransition`.
4. Build the `SaveButton` with a spring press effect and a success haptic.
5. Rebuild the Settings tab with Expo UI universal components (reminder switch, sort picker) and wire them to your kv-store values from module 04.
:::

```quiz
? Why does Reanimated feel smoother than animating with `useState` and `setInterval`?
- It uses CSS hardware acceleration in a web view
+ Animation logic runs on the UI thread, so it doesn't wait for JS or React re-renders
- It lowers the frame rate to save work
- It only works on iOS
= Worklets run on the UI thread; shared values update without re-rendering React components.

? What's the most efficient way to ship a custom font in a production build?
+ Embed it with the `expo-font` config plugin at build time
- Download it from Google Fonts on every launch
- Base64-encode it into a JS constant
- Load it with `useFonts` in every screen
= Embedding avoids a loading state and network dependency. `useFonts` is for Expo Go or on-demand fonts.

? What must wrap Expo UI components?
- A `SafeAreaView`
- A `ScrollView`
+ A `Host`
- A `ThemeProvider`
= `Host` bridges React Native layout and the SwiftUI / Compose view hierarchy.

? A user has Reduce Motion enabled. What should your custom bouncing animation do?
- Run anyway; it's part of the brand
+ Check `useReducedMotion()` and skip or simplify it
- Run twice as fast
- Show an alert asking them to disable Reduce Motion
= Respect accessibility settings; Reanimated exposes the system preference.
```
