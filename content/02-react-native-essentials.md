---
title: React Native essentials for React developers
part: Part 1 · Foundations
duration: 60 min
summary: The core components, how styling and Flexbox differ from the web, lists that scale, images, safe areas and platform-specific code.
objectives: Map web elements to React Native primitives | Lay out screens with Flexbox and StyleSheet | Render long lists efficiently with FlatList | Handle safe areas, keyboards and platform differences
---

## There is no DOM

If you know React for the web, you already know 80% of React Native. Components, props, state, hooks, context, Suspense — identical. What changes is the **host components**: instead of `div`, `span` and `img`, you render a small set of primitives that map to native views.

| Web | React Native | Notes |
| --- | --- | --- |
| `<div>` | `<View>` | The universal container. Flexbox by default. |
| `<span>`, `<p>` | `<Text>` | **All text must be inside `<Text>`.** A bare string in a `View` is an error. |
| `<img>` | `<Image>` (or `expo-image`) | Needs explicit size for remote images. |
| `<button>`, `onClick` | `<Pressable onPress>` | Build your own button styles. |
| `<input>` | `<TextInput>` | `onChangeText` gives you the string directly. |
| scrolling `<div>` | `<ScrollView>` | Renders all children. For long lists use `FlatList`. |
| `<ul>` of 1,000 items | `<FlatList>` | Virtualized: only renders what's on screen. |

```tsx src/components/note-card.tsx
import { Pressable, StyleSheet, Text, View } from 'react-native';

type Props = { title: string; body: string; onPress?: () => void };

export function NoteCard({ title, body, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button">
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <Text style={styles.body} numberOfLines={2}>{body}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 14, backgroundColor: '#fff', gap: 4 },
  pressed: { opacity: 0.7 },
  title: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, color: '#555' },
});
```

Note `style` on `Pressable` can be a function of `{ pressed }` — that's how you do `:active` styles. There is no `:hover` on touch devices, and no CSS cascade: **styles don't inherit**, except text styles nested inside a parent `<Text>`.

## Styling and layout

Styles are JavaScript objects with camelCased CSS-like properties. Numbers are **density-independent pixels** (no `px` suffix). `StyleSheet.create` gives you type checking and a stable reference.

Layout is **Flexbox everywhere**, with a few defaults that differ from the web:

| Property | Web default | React Native default |
| --- | --- | --- |
| `flexDirection` | `row` | **`column`** |
| `alignContent` | `normal` | `flex-start` |
| `flexShrink` | `1` | `0` |
| `position` | `static` | `relative` |
| `box-sizing` | `content-box` | always border-box |

The workhorses you'll use constantly:

```tsx
const styles = StyleSheet.create({
  screen: { flex: 1 },                         // fill the parent
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spacer: { flex: 1 },                         // push siblings apart
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,.4)' },
});
```

`gap`, `rowGap` and `columnGap` work, so you rarely need margin hacks. Percentages work for width/height. There's no `grid` — compose rows and columns, or use `flexWrap: 'wrap'` with fixed widths.

:::tip Want Tailwind?
Many teams use **NativeWind** (Tailwind classes compiled to RN styles) or **Unistyles**. They're good choices, but learn `StyleSheet` first: every styling library compiles down to it, and you'll need to read it when debugging.
:::

## Text and fonts

`Text` is the only component that renders strings, and nested `Text` inherits styles from its parent `Text`:

```tsx
<Text style={{ fontSize: 16 }}>
  Saved to <Text style={{ fontWeight: '700' }}>Field Notes</Text> just now.
</Text>
```

Respect the user's accessibility font size — it's on by default. If a layout breaks at large sizes, fix the layout (wrap, allow multiple lines) rather than setting `allowFontScaling={false}`. Custom fonts are covered in module 06.

## Lists that scale

`ScrollView` renders every child immediately. That's fine for a settings screen, but a list of 2,000 notes will stutter and eat memory. `FlatList` virtualizes:

```tsx src/components/note-list.tsx
import { FlatList, Text, View } from 'react-native';
import { NoteCard } from './note-card';

export type Note = { id: string; title: string; body: string };

export function NoteList({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  return (
    <FlatList
      data={notes}
      keyExtractor={(n) => n.id}
      renderItem={({ item }) => (
        <NoteCard title={item.title} body={item.body} onPress={() => onOpen(item.id)} />
      )}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListEmptyComponent={<Text>No notes yet — tap + to add one.</Text>}
      contentInsetAdjustmentBehavior="automatic"
    />
  );
}
```

Rules for smooth lists:

1. Always give a stable `keyExtractor` (never the index).
2. Keep `renderItem` cheap; wrap row components in `React.memo` if their props are stable. (If you use the React Compiler, which Expo supports, much of this memoization is automatic.)
3. Don't nest a `FlatList` inside a `ScrollView` scrolling the same direction.
4. For very large or complex feeds, **FlashList** (`@shopify/flash-list`) recycles native cells and is a near drop-in replacement. Expo UI also offers native recycling lists (module 09).

`SectionList` handles grouped data with headers (e.g. notes grouped by day).

## Images

Use **`expo-image`** rather than the core `Image`: it caches to disk, supports modern formats (WebP, AVIF, animated), placeholders and smooth transitions.

```tsx
import { Image } from 'expo-image';

<Image
  source={{ uri: note.photoUri }}
  style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 12 }}
  contentFit="cover"
  transition={200}
  placeholder={{ blurhash: 'L6PZfSi_.AyE_3t7t7R**0o#DgR4' }}
/>
```

Remote images need a size (width + height, or width + `aspectRatio`) because the layout happens before the image downloads. Local images use `require('@/assets/images/empty.png')` and Metro bundles them, picking `@2x`/`@3x` variants automatically.

## Safe areas, notches and the keyboard

Phones have notches, dynamic islands, rounded corners, home indicators and camera cut-outs. **Safe area insets** tell you how much space to avoid.

- Screens inside an Expo Router `Stack` or tabs mostly get this handled for you by the native header and tab bar.
- For scrollable content under a transparent header, use `contentInsetAdjustmentBehavior="automatic"` on `ScrollView`/`FlatList` (iOS adjusts insets natively).
- For custom full-screen layouts, read the insets directly:

```tsx
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const insets = useSafeAreaInsets();
<View style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }} />
```

The on-screen keyboard is the other classic problem: it covers your input. Wrap forms in `KeyboardAvoidingView` (with `behavior={Platform.OS === 'ios' ? 'padding' : 'height'}`), or use `react-native-keyboard-controller` for finer control. Always test forms on a small phone with the keyboard open.

## Platform-specific code

Most code is shared, but sometimes iOS and Android need different behaviour:

```tsx
import { Platform } from 'react-native';

const shadow = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  android: { elevation: 3 },
  default: { boxShadow: '0 4px 8px rgba(0,0,0,.1)' },
});
```

(Modern React Native also supports the `boxShadow` and `filter` style props on all platforms with the New Architecture — try `boxShadow` first.)

For bigger differences, use **platform file extensions**: `date-picker.ios.tsx`, `date-picker.android.tsx` and `date-picker.tsx` (fallback/web). Import `./date-picker` and Metro picks the right one at bundle time — the other platform's code isn't even shipped.

## Thinking natively

A few habits that separate good mobile apps from web pages in a wrapper:

- **Touch targets** at least 44×44 pt. Use `hitSlop` on small icons.
- **Feedback on every tap**: a pressed state, haptics for meaningful actions (module 05).
- **Offline is normal**, not an error state (module 04).
- **Accessibility props**: `accessibilityLabel`, `accessibilityRole`, `accessibilityHint`. Turn on VoiceOver/TalkBack and try your app once a week.
- **Respect system settings**: dark mode, font size, reduced motion.

:::exercise Build the notes list UI
In your `field-notes` app:

1. Create `src/components/note-card.tsx` and `note-list.tsx` from this module.
2. Replace the home screen content with a `NoteList` fed by a hard-coded array of 50 fake notes (generate them with `Array.from`).
3. Add an empty state, and a floating "+" `Pressable` positioned absolutely in the bottom-right corner, respecting the bottom safe-area inset.
4. Make the card show a pressed state and a 2-line preview of the body.
5. Bonus: show a thumbnail with `expo-image` for notes that have a `photoUri`.
:::

```quiz
? Which of these will throw an error in React Native?
- `<Text>Hello <Text>world</Text></Text>`
+ `<View>Hello world</View>`
- `<View><Text>Hello world</Text></View>`
- `<Pressable><Text>Tap</Text></Pressable>`
= Raw strings must be rendered inside a `<Text>` component. Nested `Text` is allowed and inherits styles.

? What is the default `flexDirection` in React Native?
+ `column`
- `row`
- `row-reverse`
- It has no default; you must always set it
= React Native defaults to `column`, which suits vertically-stacked mobile screens.

? You need to render a feed of 5,000 notes. What's the right starting point?
- `ScrollView` with `.map()`
+ `FlatList` (or FlashList) with a stable `keyExtractor`
- A `View` with `overflow: 'scroll'`
- Render the first 50 and add a "Load more" button that appends to a `ScrollView`
= Virtualized lists only mount rows near the viewport. `ScrollView` mounts everything.

? You have `picker.ios.tsx`, `picker.android.tsx` and `picker.tsx`. What happens when you `import { Picker } from './picker'` and bundle for Android?
- Metro bundles all three and picks one at runtime
+ Metro resolves `picker.android.tsx` and the iOS file isn't included in the Android bundle
- It's an error: ambiguous import
- `picker.tsx` always wins
= Platform extensions are resolved at bundle time; the generic file is the fallback (e.g. for web).
```
