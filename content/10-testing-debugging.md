---
title: Testing & debugging
part: Part 4 · Shipping
duration: 65 min
summary: A practical testing pyramid for Expo apps — Jest and Testing Library for logic and components, Expo Router integration tests, Maestro for end-to-end flows — plus the debugging tools you'll reach for daily.
objectives: Set up jest-expo and React Native Testing Library for SDK 58 | Test components, hooks and navigation flows | Write Maestro end-to-end flows | Debug JS, network, performance and native crashes
---

## What to test, and with what

| Layer | Tool | Good for | Speed |
| --- | --- | --- | --- |
| Pure logic | **Jest** | Sync logic, reducers, formatting, migrations | ms |
| Components & hooks | **Jest + React Native Testing Library** | "When I tap Save with an empty title, I see an error" | ms–s |
| Navigation | **`expo-router/testing-library`** | Redirects, protected routes, deep links | s |
| Whole app on a device | **Maestro** | Critical journeys: sign in, create note, attach photo | tens of s |

Most bugs in mobile apps are in **state transitions and edge cases** (offline, permission denied, empty data), so put most of your effort into component tests that exercise those, plus a handful of E2E flows for the journeys that make you money.

## Jest with jest-expo

```sh
npx expo install jest-expo jest @types/jest @testing-library/react-native --dev
```

```json package.json (excerpt)
{
  "scripts": { "test": "jest --watchAll" },
  "jest": { "preset": "jest-expo" }
}
```

Add `"jest"` to `compilerOptions.types` in `tsconfig.json`. The `jest-expo` preset mocks the native side of Expo SDK modules, configures transforms for React Native packages, and recognises `*-test.tsx` files as tests. Keep tests **outside `src/app`** — every file there is treated as a route.

:::sdk Testing changes in SDK 58
`jest-expo` now requires **Jest 30**, and `expo-router/testing-library` requires **React Native Testing Library 14+**, where `render` (and `renderRouter`) are **async** — always `await` them. `react-test-renderer` is deprecated (it doesn't support React 19); remove it.
:::

## Testing components

Query like a user: by text, role and label — not by implementation details.

```tsx __tests__/new-note-form-test.tsx
import { render, screen, userEvent } from '@testing-library/react-native';
import { NewNoteForm } from '@/components/new-note-form';

test('requires a title before saving', async () => {
  const onSave = jest.fn();
  const user = userEvent.setup();
  await render(<NewNoteForm onSave={onSave} />);

  await user.press(screen.getByRole('button', { name: 'Save note' }));

  expect(screen.getByText('Give your note a title')).toBeOnTheScreen();
  expect(onSave).not.toHaveBeenCalled();
});

test('saves trimmed values', async () => {
  const onSave = jest.fn();
  const user = userEvent.setup();
  await render(<NewNoteForm onSave={onSave} />);

  await user.type(screen.getByLabelText('Title'), '  Heron at the lake  ');
  await user.press(screen.getByRole('button', { name: 'Save note' }));

  expect(onSave).toHaveBeenCalledWith({ title: 'Heron at the lake', body: '' });
});
```

`getByLabelText` and `getByRole` only work if your components set `accessibilityLabel` / `accessibilityRole` — testing this way *forces* good accessibility.

### Mocking native and data dependencies

Wrap native modules and storage behind your own small modules (like `photos.ts`, `location.ts`, `useNotesRepo`) and mock **those** in tests. Your tests then describe behaviour, not SDK internals:

```ts
jest.mock('@/lib/location', () => ({ currentPlace: jest.fn().mockResolvedValue(null) })); // permission denied path
jest.mock('@modules/power-mode', () => ({ useLowPowerMode: () => true }));
```

For components using TanStack Query, render them inside a fresh `QueryClientProvider` per test with `retry: false`.

## Testing navigation

`expo-router/testing-library` builds an in-memory router from a mock file tree:

```tsx __tests__/routing-test.tsx
import { renderRouter, screen, testRouter } from 'expo-router/testing-library';
import { Text } from 'react-native';

it('deep links to a note', async () => {
  await renderRouter(
    {
      index: () => <Text>Notes</Text>,
      'note/[id]': () => <Text>Note detail</Text>,
    },
    { initialUrl: '/note/42' }
  );

  expect(screen).toHavePathname('/note/42');
  expect(screen.getByText('Note detail')).toBeOnTheScreen();
});

it('pushes the new-note modal', async () => {
  await renderRouter(['index', 'new-note']);
  await testRouter.push('/new-note');
  expect(screen).toHavePathname('/new-note');
});
```

You can also point `renderRouter` at a fixture directory, with overrides — useful for testing your real `_layout.tsx` auth guards with a mocked session.

## End-to-end with Maestro

**Maestro** drives a real app on a simulator/emulator from simple YAML flows. It's resilient to timing (it waits for elements automatically) and needs no changes to your app beyond good labels and `testID`s.

```sh
curl -fsSL "https://get.maestro.mobile.dev" | bash
```

```yaml .maestro/create-note.yaml
appId: dev.yourname.fieldnotes
---
- launchApp:
    clearState: true
- tapOn: "Continue"            # dev sign-in
- tapOn:
    id: "new-note-button"      # testID on the + button
- tapOn: "Title"
- inputText: "Heron at the lake"
- tapOn: "Save note"
- assertVisible: "Heron at the lake"
- tapOn: "Heron at the lake"
- assertVisible: "Note"
```

```sh
maestro test .maestro/create-note.yaml
maestro studio     # interactive inspector to find selectors
```

Run Maestro against a **release-like build** (a preview build, not a dev build talking to Metro) for realistic results. Expo Workflows has a pre-packaged Maestro job that builds and runs flows on cloud simulators (module 12).

## Debugging toolkit

### React Native DevTools

Press `j` in the Metro terminal. You get a Chrome DevTools-based debugger connected to Hermes: console, **breakpoints** in your TypeScript source, React Components inspector and the **React Profiler**. Add `debugger;` statements to break in code paths.

### Network

The DevTools **Network** panel shows `fetch` requests (including `expo/fetch`). For deeper inspection — SSL, headers, replaying — use a proxy like Proxyman or Charles with the simulator.

### Performance

- Turn on the **Performance Monitor** from the dev menu to see JS and UI frame rates.
- Profile renders with the React Profiler; look for list rows re-rendering unnecessarily.
- **Always judge performance in a release build** (`npx expo run:ios --configuration Release`, `npx expo run:android --variant release`, or a preview build). Dev mode is much slower by design.

### Native logs and crashes

If the app closes instantly or shows a red native error, the cause is usually in native logs, not the JS console:

```sh
npx expo run:ios          # streams native logs in the terminal
# or open Console.app (macOS) and filter by your app's process
adb logcat '*:E'          # Android errors
npx expo-doctor           # catches mismatched versions, duplicate native modules, config issues
```

The classic causes, in order: a native library at the wrong version (run `npx expo install --fix`), a missing rebuild after adding native code, a config plugin misconfiguration, or a missing permission string (iOS crashes immediately when you access a protected API without one).

### Errors in production

Add crash and error reporting before launch — module 13 covers `expo-observe` and Sentry. Route-level **error boundaries** (export `ErrorBoundary` from a route file in Expo Router) let one broken screen fail gracefully instead of the whole app.

:::exercise Put Field Notes under test
1. Install `jest-expo` + RNTL and write tests for your new-note form: empty title error, trimming, and the save callback.
2. Extract the SQL migration into a function and test it against a mocked database object — assert that a version-0 DB runs both migrations and ends at `user_version = 2`.
3. Write two `renderRouter` tests: a deep link to `/note/42`, and a test that a signed-out session can't reach `(app)` routes (override the root layout's session).
4. Add `testID`s and write the Maestro flow above. Run it against a preview or release build.
5. Deliberately break something native (remove a permission string, rebuild, use the camera) and find the cause using native logs.
:::

```quiz
? In SDK 58 with React Native Testing Library 14, what's wrong with `const { getByText } = render(<Screen />)`?
- Nothing
+ `render` is async; it should be awaited
- `getByText` was removed
- Components must be wrapped in `NavigationContainer`
= RNTL 14 makes `render` async, and SDK 58's router testing utilities require it.

? Why should test files live outside `src/app`?
- Jest can't read that directory
+ Every file in `src/app` is treated as a route or layout by Expo Router
- They'd be shipped to users
- It's only a style preference
= Expo Router builds routes from the app directory; test files there would become routes.

? Your app is janky in development. What should you do before optimising?
- Disable Hermes
+ Measure in a release or preview build, since development mode is much slower
- Add `React.memo` to every component
- Switch to class components
= Dev builds include extra checks and unminified code; profile release builds.

? The app crashes instantly on launch after you added a library. Where do you look first?
- The JS console in DevTools
+ Native logs (Xcode/Console.app or `adb logcat`) and `npx expo-doctor`
- The Metro bundler output only
- The App Store review notes
= Instant crashes usually happen before JS runs; the cause shows up in native logs.
```
