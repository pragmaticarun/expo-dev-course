---
title: Data, state & offline-first storage
part: Part 2 · Building the app
duration: 75 min
summary: Fetch and cache server data with TanStack Query, store structured data locally with SQLite, keep secrets in the keychain, and design for flaky networks.
objectives: Configure environment variables safely | Fetch, cache and mutate server data with TanStack Query | Persist structured data with expo-sqlite and migrations | Choose the right storage for each kind of data
---

## Three kinds of state

Before picking libraries, sort your state into buckets. Most "state management" pain comes from forcing all three into one tool.

| Kind | Examples | Tool |
| --- | --- | --- |
| **UI state** | Is the sheet open? Current text in an input | `useState`, `useReducer`, maybe Zustand for cross-screen UI state |
| **Server state** | The user's profile, a list from your API | **TanStack Query** (cache, refetch, retry, dedupe) |
| **Persistent local data** | Notes created offline, drafts, settings, tokens | **SQLite**, key-value store, **SecureStore** |

URL state (route params) is a fourth bucket you already met in module 03 — use it for anything that should survive a deep link.

## Environment variables

Create `.env` files at the project root. Variables prefixed with `EXPO_PUBLIC_` are **inlined into your JavaScript bundle** at build time:

```sh .env
EXPO_PUBLIC_API_URL=https://api.fieldnotes.dev
```

```ts src/lib/config.ts
export const API_URL = process.env.EXPO_PUBLIC_API_URL!;
```

Two rules:

1. Access them as `process.env.EXPO_PUBLIC_X` literally — no destructuring, no dynamic keys — because Metro replaces the exact expression.
2. **Anything in the bundle is public.** Someone can unzip your app and read it. Never put API secrets, database credentials or private keys in `EXPO_PUBLIC_` variables. Secrets belong on your server (or an API route — module 13).

Expo CLI loads `.env`, `.env.local`, and environment-specific files like `.env.development` / `.env.production`. For cloud builds and updates, you'll store variables in Expo's environment-variable service per environment (`development`, `preview`, `production`) and select one with `--environment` (modules 11–12).

:::sdk NODE_ENV in SDK 58
Expo CLI now sets `NODE_ENV` itself based on the command (`development` for `expo start`, `production` for exports and builds). So `NODE_ENV=test npx expo start` still loads `.env.development`. Don't rely on overriding `NODE_ENV` to pick env files.
:::

## Fetching data

`fetch` works as you'd expect. Since SDK 56, Expo replaces the global `fetch` with **`expo/fetch`**, a WinterCG-compliant implementation that supports streaming response bodies (handy for LLM-style token streams) and behaves consistently across platforms.

```ts src/lib/api.ts
import { API_URL } from './config';

export type RemoteNote = { id: string; title: string; body: string; updatedAt: string };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  listNotes: () => request<RemoteNote[]>('/notes'),
  createNote: (n: Pick<RemoteNote, 'title' | 'body'>) =>
    request<RemoteNote>('/notes', { method: 'POST', body: JSON.stringify(n) }),
};
```

:::warn Android and plain HTTP
Android blocks cleartext `http://` traffic in release builds. Use HTTPS everywhere. In development, `localhost` on a device is *the phone*, not your laptop: use your machine's LAN IP, or `10.0.2.2` from the Android emulator.
:::

## Server state with TanStack Query

Don't hand-roll `useEffect` + `useState` loading logic. TanStack Query gives you caching, deduplication, background refetch, retries and optimistic updates.

```sh
npx expo install @tanstack/react-query expo-network
```

Mobile apps need two small adapters: refetch when the app **returns to the foreground**, and pause/resume when **connectivity** changes.

```tsx src/lib/query.tsx
import { AppState, Platform } from 'react-native';
import * as Network from 'expo-network';
import { focusManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PropsWithChildren, useEffect } from 'react';

onlineManager.setEventListener((setOnline) => {
  const sub = Network.addNetworkStateListener((s) => setOnline(!!s.isConnected));
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 2 } },
});

export function QueryProvider({ children }: PropsWithChildren) {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (status) => {
      if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
    });
    return () => sub.remove();
  }, []);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}
```

Wrap the root layout's `Stack` with `<QueryProvider>`, then:

```tsx
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useRemoteNotes() {
  return useQuery({ queryKey: ['notes'], queryFn: api.listNotes });
}

export function useCreateNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createNote,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notes'] }),
  });
}
```

Pair `useQuery`'s `refetch` and `isRefetching` with `FlatList`'s `onRefresh` / `refreshing` props and you get pull-to-refresh in two lines.

## Local data with SQLite

For anything structured that must work offline — like notes — use **`expo-sqlite`**. It's a real SQLite database on the device, fast enough for tens of thousands of rows.

```sh
npx expo install expo-sqlite
```

Provide one database to the whole app and run **migrations** on startup using SQLite's `user_version` pragma:

```tsx src/lib/db.ts
import type { SQLiteDatabase } from 'expo-sqlite';

const LATEST = 2;

export async function migrate(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;
  if (version >= LATEST) return;

  if (version === 0) {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE notes (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL,
        synced INTEGER NOT NULL DEFAULT 0
      );
    `);
    version = 1;
  }
  if (version === 1) {
    await db.execAsync(`ALTER TABLE notes ADD COLUMN photo_uri TEXT;
                        ALTER TABLE notes ADD COLUMN lat REAL;
                        ALTER TABLE notes ADD COLUMN lng REAL;`);
    version = 2;
  }
  await db.execAsync(`PRAGMA user_version = ${version}`);
}
```

```tsx src/app/_layout.tsx (excerpt)
import { SQLiteProvider } from 'expo-sqlite';
import { migrate } from '@/lib/db';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName="field-notes.db" onInit={migrate}>
      <QueryProvider>
        <Stack />
      </QueryProvider>
    </SQLiteProvider>
  );
}
```

Then query from any component with `useSQLiteContext()`. Always use **parameter binding** (`?`), never string interpolation, for values:

```ts src/lib/notes.ts
import { useSQLiteContext } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';

export type Note = { id: string; title: string; body: string; updated_at: number; photo_uri: string | null };

export function useNotesRepo() {
  const db = useSQLiteContext();
  return {
    all: () => db.getAllAsync<Note>('SELECT * FROM notes ORDER BY updated_at DESC'),
    get: (id: string) => db.getFirstAsync<Note>('SELECT * FROM notes WHERE id = ?', id),
    create: async (title: string, body: string) => {
      const id = randomUUID();
      await db.runAsync(
        'INSERT INTO notes (id, title, body, updated_at) VALUES (?, ?, ?, ?)',
        id, title, body, Date.now()
      );
      return id;
    },
    remove: (id: string) => db.runAsync('DELETE FROM notes WHERE id = ?', id),
  };
}
```

A neat trick: TanStack Query works for **local** async data too. Wrap `repo.all()` in `useQuery({ queryKey: ['local-notes'], queryFn })` and invalidate after writes — you get the same loading/caching ergonomics everywhere.

:::tip Prefer an ORM?
**Drizzle ORM** has first-class `expo-sqlite` support, generates typed queries and migration files from a TypeScript schema, and offers a `useLiveQuery` hook that re-renders when tables change. Great once your schema grows past a handful of tables.
:::

## Small values: key-value storage

For settings and feature flags, a full table is overkill. `expo-sqlite` ships a drop-in `AsyncStorage`-compatible store backed by SQLite, with sync variants:

```ts
import Storage from 'expo-sqlite/kv-store';

await Storage.setItem('sortOrder', 'newest');
const order = Storage.getItemSync('sortOrder'); // sync read on startup is fine for tiny values
```

(`@react-native-async-storage/async-storage` and `react-native-mmkv` are popular alternatives.)

## Secrets: SecureStore

Auth tokens and anything sensitive go in **`expo-secure-store`**, which uses the iOS Keychain and Android Keystore-backed encrypted storage:

```ts
import * as SecureStore from 'expo-secure-store';

await SecureStore.setItemAsync('session', token);
const token = await SecureStore.getItemAsync('session');
await SecureStore.deleteItemAsync('session');
```

Values are small (keep them under ~2 KB). SecureStore isn't available on web — guard with `Platform.OS` (module 07 shows the pattern).

| Data | Store |
| --- | --- |
| Notes, records, anything queryable | `expo-sqlite` |
| Settings, flags, small JSON | `expo-sqlite/kv-store` |
| Tokens, credentials | `expo-secure-store` |
| Photos, audio, large blobs | the file system (module 05), with the path in SQLite |
| Server data | TanStack Query cache (optionally persisted) |

## Designing offline-first

Field Notes is **local-first**: the SQLite database is the source of truth for the UI, and sync to a server happens in the background.

1. **Write locally first.** Creating a note inserts into SQLite with `synced = 0` and the UI updates instantly.
2. **Sync opportunistically.** When online (and on app foreground), push unsynced rows, then pull remote changes since the last sync timestamp.
3. **Resolve conflicts deliberately.** "Last write wins by `updated_at`" is fine for personal notes; collaborative data needs more (CRDTs, server-side merge).
4. **Make sync state visible** — a subtle "Saved on this device" vs "Synced" indicator builds trust.

If you'd rather not build sync yourself, libraries and services like PowerSync, ElectricSQL, Turso, Supabase and Convex offer offline-capable sync for React Native.

:::exercise Persist Field Notes
1. Add `expo-sqlite` with the migration function above, and wrap your root layout in `SQLiteProvider`.
2. Build `useNotesRepo()` and replace the hard-coded notes with `useQuery({ queryKey: ['local-notes'], queryFn: repo.all })`.
3. Make the `new-note` modal save a title and body, invalidate the query, and dismiss.
4. Add swipe-free delete: a long-press on a card shows an `Alert.alert` confirmation and deletes.
5. Store the user's preferred sort order in `expo-sqlite/kv-store` and apply it in the SQL query (careful: whitelist the `ORDER BY` value rather than interpolating user input).
6. Kill and relaunch the app — your notes should still be there.
:::

```quiz
? Which value is safe to put in `EXPO_PUBLIC_API_URL`?
+ The public base URL of your API
- Your Stripe secret key, if the repo is private
- A database password, as long as you use HTTPS
- Any value, because the bundle is encrypted
= `EXPO_PUBLIC_` variables are inlined into the JS bundle, which anyone can extract from the app binary.

? Where should a user's refresh token be stored?
- `expo-sqlite/kv-store`
- A module-level JavaScript variable
+ `expo-secure-store`
- An `EXPO_PUBLIC_` environment variable
= SecureStore uses the Keychain / Keystore, which is designed for credentials.

? Why does the migration code read `PRAGMA user_version`?
- To check which SQLite library version is installed
+ To know which schema migrations have already run on this device
- To decide between WAL and journal mode
- It's required before every query
= `user_version` is a free integer stored in the database file; using it as a schema version lets migrations run exactly once per device.

? Why configure TanStack Query's `focusManager` with `AppState` on native?
- Native apps don't support `useQuery` without it
+ So queries can refetch when the app returns to the foreground, mirroring window focus on the web
- To stop queries from running in the background forever
- It enables offline mode
= Browsers fire focus events; mobile apps have AppState changes instead.
```
