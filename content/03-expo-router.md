---
title: Navigation with Expo Router
part: Part 1 · Foundations
duration: 75 min
summary: File-based routing for native and web — stacks, native tabs, dynamic routes, modals, deep links and the navigation changes in SDK 58.
objectives: Build nested navigation from files and layouts | Pass and read route params with full type safety | Present modals and native tabs | Make every screen deep-linkable
---

## The big idea: every screen has a URL

Expo Router brings the Next.js / Remix model to native apps: **files in `src/app` are routes, and `_layout.tsx` files decide how their children are presented** (stack, tabs, drawer…). Because every screen has a URL, you get deep links, universal links, web support and shareable state for free.

```text src/app (Field Notes)
src/app/
├── _layout.tsx            → root Stack
├── (tabs)/                → a group: organises files, NOT part of the URL
│   ├── _layout.tsx        → NativeTabs
│   ├── index.tsx          → /
│   ├── map.tsx            → /map
│   └── settings.tsx       → /settings
├── note/
│   └── [id].tsx           → /note/42   (dynamic segment)
├── new-note.tsx           → /new-note  (presented as a modal)
└── +not-found.tsx         → any unmatched URL
```

| File pattern | Meaning |
| --- | --- |
| `index.tsx` | The default route for a directory (`/` or `/settings/`) |
| `[id].tsx` | Dynamic segment, read with `useLocalSearchParams()` |
| `[...rest].tsx` | Catch-all: matches `/a/b/c` |
| `(group)/` | Groups routes for shared layouts without changing the URL |
| `_layout.tsx` | Wraps sibling and child routes in a navigator or UI shell |
| `+not-found.tsx` | Rendered for unmatched routes |
| `+api.ts` | Server endpoint (API route), covered in module 13 |

## Layouts and the Stack

The root layout usually renders a `Stack`. Every route file in the directory becomes a screen in it automatically; you only declare `Stack.Screen` when you want to configure options.

```tsx src/app/_layout.tsx
import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="note/[id]" options={{ title: 'Note' }} />
      <Stack.Screen name="new-note" options={{ presentation: 'modal', title: 'New note' }} />
    </Stack>
  );
}
```

`Stack` is a **native** stack: real `UINavigationController` / Android fragments, with native gestures (swipe back), large titles and platform header styling. `presentation: 'modal'` gives you a native sheet; `'formSheet'` with `sheetAllowedDetents` gives you a resizable bottom sheet on iOS.

A screen can also configure itself — handy when the title depends on loaded data:

```tsx src/app/note/[id].tsx
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { useNote } from '@/lib/notes';

export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const note = useNote(id);

  return (
    <>
      <Stack.Screen options={{ title: note?.title ?? 'Note' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: 16 }}>
        <Text>{note?.body}</Text>
      </ScrollView>
    </>
  );
}
```

:::sdk Liquid Glass headers on iOS
On iOS 26+, SDK 58 makes `Stack` headers **transparent by default** (Liquid Glass), so content can slide underneath. For scrollable screens, `contentInsetAdjustmentBehavior="automatic"` (as above) is the fix. For non-scrolling screens, set `headerTransparent: false` in the screen's options. Don't use `SafeAreaView` to push content below a header. Headers also now use system fonts; set `fontFamily` in `headerTitleStyle` if you want a custom one.
:::

## Native tabs

Tabs are a layout too. SDK 58 promotes **native tabs** to stable — the system tab bar, including Liquid Glass on iOS and Material 3 on Android:

```tsx src/app/(tabs)/_layout.tsx
import { NativeTabs } from 'expo-router/native-tabs';

export default function TabsLayout() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Notes</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'note.text', selected: 'note.text' }} md="description" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="map">
        <NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="map" md="map" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gear" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
```

`sf` takes an Apple SF Symbol name, `md` a Material Symbol name. Unlike `Stack`, tabs must be listed explicitly with `NativeTabs.Trigger`.

:::note Three flavours of tabs
**Native tabs** (`expo-router/native-tabs`) — the platform's own tab bar; best default. **JavaScript tabs** (`Tabs` from `expo-router`) — React Navigation's JS tab bar; more styling freedom. **Custom tabs** (`expo-router/ui`) — headless primitives for completely bespoke designs. In SDK 55–57 native tabs lived at `expo-router/unstable-native-tabs`.
:::

If a tab needs its own stack (e.g. Notes list → Note detail while keeping the tab bar visible), make the tab a directory with its own `_layout.tsx` that renders a `Stack`.

## Navigating

Declaratively with `Link`, imperatively with `useRouter`:

```tsx
import { Link, useRouter } from 'expo-router';

// Declarative — renders a pressable Text by default
<Link href="/settings">Settings</Link>

// Wrap your own component
<Link href={{ pathname: '/note/[id]', params: { id: note.id } }} asChild>
  <Pressable><NoteCard {...note} /></Pressable>
</Link>

// Imperative
const router = useRouter();
router.push('/new-note');          // push onto the stack
router.replace('/');               // replace current screen (no back)
router.back();                     // go back
router.dismiss();                  // close a modal
router.setParams({ filter: 'today' }); // update current route's params
```

`Link` with `asChild` passes its press handler to your child component — use it for cards and buttons so you keep correct accessibility semantics and link previews.

With `experiments.typedRoutes` enabled, `href` values are **type-checked**: `router.push('/nots/1')` is a compile error. Expo generates the route types while `expo start` runs.

:::sdk SDK 58 navigation changes
Expo Router no longer depends on React Navigation as a public API (since SDK 56), and SDK 58 finishes the cleanup:

- **Prefer `useRouter()`** over `useNavigation().navigate()` for moving between screens. Keep `useNavigation` for navigator-specific things like events and options.
- **Navigate with complete hrefs.** The old `navigate('(tabs)', { screen: 'feed', params })` nesting trick is gone: `screen`, `params` and `initial` are now ordinary params. Push `{ pathname: '/(tabs)/feed/[id]', params: { id } }` instead.
- **`initialRouteName` is removed.** To guarantee a "back" destination when someone deep links into a nested screen, export `unstable_settings = { anchor: 'index' }` from that stack's layout.
- Imports from `@react-navigation/*` in app code should become `expo-router` imports. Upgrading from older SDKs? Run `npx expo-codemod sdk-56-expo-router-react-navigation-replace src`.
:::

## Reading params

```tsx
import { useLocalSearchParams, useGlobalSearchParams } from 'expo-router';

// /note/42?highlight=true
const { id, highlight } = useLocalSearchParams<{ id: string; highlight?: string }>();
```

- **`useLocalSearchParams`** — params for *this* screen. Use it almost always; it doesn't re-render when other screens' params change.
- **`useGlobalSearchParams`** — params of the currently focused URL, wherever you are. Use sparingly (e.g. analytics).

Params are always **strings** (or string arrays for catch-alls). Parse numbers and booleans yourself, and never put large objects in params — pass an ID and load the data.

## Redirects and protected routes

Render `<Redirect href="/sign-in" />` to redirect from a component. For auth, Expo Router has **protected routes**: screens inside a `Stack.Protected` with a falsy `guard` simply don't exist, and navigating to them falls back to the anchor screen.

```tsx
<Stack>
  <Stack.Protected guard={isSignedIn}>
    <Stack.Screen name="(tabs)" />
  </Stack.Protected>
  <Stack.Protected guard={!isSignedIn}>
    <Stack.Screen name="sign-in" />
  </Stack.Protected>
</Stack>
```

Module 07 builds the full auth flow around this.

## Deep links

Because you set `"scheme": "fieldnotes"` in app config, these all work with no extra code:

```sh
# iOS Simulator
xcrun simctl openurl booted "fieldnotes://note/42"
# Android emulator
adb shell am start -W -a android.intent.action.VIEW -d "fieldnotes://note/42"
# Or, with the dev server running, from Expo CLI:
npx uri-scheme open "fieldnotes://note/42" --ios
```

For **universal links / App Links** (`https://fieldnotes.app/note/42` opening your app), you add `ios.associatedDomains` and `android.intentFilters` to app config and host verification files on your domain. The routes don't change — the URL path maps to the same files.

## Layout patterns you'll reuse

- **Shared providers**: put context providers (theme, query client, auth) in the root `_layout.tsx` around the `Stack`.
- **Per-section headers**: a `(settings)/_layout.tsx` with its own `Stack` and `screenOptions`.
- **Modal flows**: a directory like `new-note/` with its own `Stack`, presented as `presentation: 'modal'` from the root — multi-step forms inside one sheet.
- **`+html.tsx`**: customise the root HTML document for web.

:::exercise Wire up Field Notes' navigation
1. Restructure your app to match the tree at the top of this module: `(tabs)` with Notes / Map / Settings, `note/[id]`, and a `new-note` modal.
2. Make the Notes tab a stack (`(tabs)/index` → `note/[id]`) and confirm swipe-back works on iOS.
3. Use `Link asChild` around each `NoteCard`. The detail screen sets its title from the note.
4. The "+" button pushes `/new-note`; the modal has a "Cancel" button calling `router.dismiss()`.
5. Open `fieldnotes://note/3` from the terminal while the app is closed. Then add `unstable_settings = { anchor: 'index' }` where needed so pressing back returns to the list.
6. Turn on typed routes and break an `href` on purpose to see the TypeScript error.
:::

```quiz
? You create `src/app/(auth)/sign-in.tsx`. What URL does it have?
+ `/sign-in`
- `/(auth)/sign-in`
- `/auth/sign-in`
- It isn't a route until you register it in a layout
= Parenthesised directories are groups. They organise files and layouts but are not part of the URL.

? In SDK 58, how should you navigate to `feed/42` inside the `(tabs)` group from a component?
- `navigation.navigate('(tabs)', { screen: 'feed', params: { id: '42' } })`
+ `router.push({ pathname: '/(tabs)/feed/[id]', params: { id: '42' } })` using `useRouter()`
- `Linking.openURL('feed/42')`
- `router.push('feed', 42)`
= Nested-state navigation params were removed. Navigate with complete hrefs via `useRouter()`.

? What type is `id` from `useLocalSearchParams()` on `/note/42`?
- `number`
+ `string`
- `unknown` — it must be parsed from the URL manually
- `{ value: 42 }`
= Route params are strings (or string arrays). Convert them yourself.

? A user deep links straight to `/note/42`. Pressing back exits the app instead of showing the list. What fixes it in SDK 58?
- Set `initialRouteName="index"` on the Stack
+ Export `unstable_settings = { anchor: 'index' }` from that stack's layout
- Call `router.push('/')` in a `useEffect`
- Nothing; it's expected behaviour
= `initialRouteName` was removed in SDK 58. The anchor setting inserts a back destination when deep linking.
```
