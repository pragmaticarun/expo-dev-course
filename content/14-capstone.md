---
title: "Capstone: ship Field Notes"
part: Part 5 · Capstone
duration: 6–10 hrs
summary: Bring every module together into one production-quality app — spec, milestones, acceptance criteria and a review rubric — then put it in front of real users.
objectives: Plan a mobile app as a sequence of shippable milestones | Integrate routing, storage, native APIs, auth, native code and updates in one codebase | Ship to testers through a CI pipeline | Review your own work against a production rubric
---

## The brief

**Field Notes** is an offline-first notebook for people who work outdoors — birders, surveyors, gardeners, field researchers. Notes can carry a photo and a location, work with no signal, sync when connectivity returns, and remind you to write.

You've built most pieces across the course. The capstone is about **integrating them into something you'd be comfortable handing to strangers**: no dead ends, sensible empty and error states, good performance, and a release pipeline.

:::note Make it your own
If you'd rather build something else — a habit tracker, a recipe box, an inspection checklist for your job — go for it. Keep the same milestones and rubric: offline storage, at least two device APIs, auth, one custom native touch, OTA updates and CI.
:::

## Requirements

### Must have

- **Notes**: create, edit, delete; title + body; list sorted by your saved preference; detail screen.
- **Offline-first**: SQLite is the source of truth; app is fully usable in airplane mode.
- **Photo** per note (pick or capture), stored in the document directory with a relative path.
- **Location** tagging with a human-readable label; saving never blocks on location.
- **Map tab** showing notes with locations (`expo-maps` or `react-native-maps`).
- **Auth**: sign-in screen, protected routes, session in SecureStore, splash held during load.
- **Reminders**: optional daily local notification that opens the new-note screen.
- **Theming**: light/dark, design tokens, embedded fonts.
- **Deep links**: `fieldnotes://note/<id>` opens the note (with a back destination).
- **Settings**: built with Expo UI components.
- **Release**: preview builds for testers; OTA updates on a `preview` channel; a production profile ready to submit.

### Should have

- **Sync** to a backend (your own API route + database, or a BaaS) with last-write-wins and a visible sync status.
- **Native module**: the power-mode module pausing sync on low power, or another small native feature.
- **Biometric lock** option.
- **Search** across titles and bodies (SQLite `LIKE`, or FTS5 for extra credit).
- **Export** all notes as JSON or Markdown via the share sheet.

### Could have

- Push notifications when another device syncs changes.
- An App Intent ("New note in Field Notes") via `expo-app-intents`.
- Web version with an API route.
- Home-screen widget showing the latest note.

## Milestones

Work in vertical slices: each milestone ends with something you could demo on a real phone.

| # | Milestone | Modules | Demo |
| --- | --- | --- | --- |
| 1 | **Skeleton** — tabs, stacks, modal, deep links, theme | 01–03, 06 | Navigate everything with fake data, in light and dark mode |
| 2 | **Local data** — SQLite + migrations, CRUD, sort preference | 04 | Create notes, kill the app, they're still there |
| 3 | **Device features** — photos, location, map, reminders, haptics | 05 | Capture a photo note outdoors; see it on the map |
| 4 | **Accounts** — session, protected routes, splash, sign-out | 07 | Sign out → sign-in screen; deep link while signed out handled |
| 5 | **Native** — development build, config plugin, power-mode module | 08–09 | Toggle Battery Saver; sync status updates live |
| 6 | **Quality** — unit, router and Maestro tests; error boundaries | 10 | `npm test` green; Maestro flow passes on a preview build |
| 7 | **Release** — variants, preview builds, OTA, workflows | 11–12 | Merge to `main` → testers get an update without reinstalling |
| 8 | **Production** — Observe/Sentry, security & performance pass, store prep | 13 | Startup metrics visible; checklist complete |

Commit at the end of each milestone, and write a short "what I learned / what I'd change" note in your README.

## Suggested structure

```text field-notes/
src/
├── app/
│   ├── _layout.tsx                 providers, splash, protected Stack
│   ├── sign-in.tsx
│   └── (app)/
│       ├── _layout.tsx             Stack (anchor: (tabs))
│       ├── (tabs)/
│       │   ├── _layout.tsx         NativeTabs
│       │   ├── index.tsx           notes list
│       │   ├── map.tsx
│       │   └── settings.tsx        Expo UI
│       ├── note/[id].tsx
│       └── new-note.tsx            modal
├── components/                     note-card, note-list, save-button, update-banner…
├── lib/                            db.ts, notes.ts, photos.ts, location.ts, notifications.ts,
│                                   session.tsx, query.tsx, api.ts, sync.ts
├── constants/theme.ts
└── hooks/
modules/power-mode/                 local Expo module
plugins/with-field-notes-native.js  config plugin
.eas/workflows/                     preview + production workflows
.maestro/                           E2E flows
__tests__/                          Jest + router tests
```

The key design rule: **screens are thin**. They compose components and call hooks from `lib/`. All SQL lives in `lib/notes.ts`, all native-API calls in small wrappers — which is exactly what makes them easy to test and mock.

## Sync design (if you build it)

```text
Device (SQLite)                         Server
┌───────────────────────┐   push       ┌──────────────────────┐
│ notes                 │ ───────────▶ │ POST /api/notes/sync │
│  synced = 0 rows      │              │  upsert by id if     │
│                       │ ◀─────────── │  updated_at is newer │
│ meta.last_pulled_at   │   pull since │  return changes      │
└───────────────────────┘              └──────────────────────┘
Triggers: app foreground · reconnect (onlineManager) · after local write (debounced)
Skip when: low power mode · offline
```

Use soft deletes (`deleted_at`) so deletions sync too. Photos upload separately (the file system's upload API) and the server stores a URL.

## Review rubric

Score yourself (or swap with a peer) from 0–2 on each line. **20+ out of 28 is production-ready for a beta.**

| Area | 0 | 1 | 2 |
| --- | --- | --- | --- |
| Navigation | Dead ends, broken back | Works, some rough edges | Deep links, anchors, modals all behave natively |
| Offline | Breaks without network | Reads offline | Fully usable offline; clear sync state |
| Data integrity | Data loss possible | Migrations exist | Migrations tested; relative file paths; no orphans |
| Permissions | Requested on launch / vague text | Contextual | Contextual, clear text, graceful denial paths |
| Empty & error states | Blank screens | Some handled | Every list/screen has empty, loading and error UI |
| Accessibility | Unlabelled controls | Labels on most | Labels, roles, large text and VoiceOver/TalkBack checked |
| Theming & polish | Hard-coded colours | Dark mode works | Tokens, fonts, animations respecting reduced motion |
| Auth & security | Tokens in plain storage | SecureStore | SecureStore, server-side auth, no secrets in bundle |
| Performance | Janky lists, slow start | Acceptable | Measured in release build; virtualized lists; fast startup |
| Native | Expo Go only | Dev build + plugin | Dev build, plugin and custom module, all via CNG |
| Testing | None | Some unit tests | Unit + router + at least one Maestro flow in CI |
| Release pipeline | Manual builds | Preview builds | Workflows: previews per branch + fingerprint-based prod deploy |
| Updates | Not configured | Updates work | Fingerprint runtime, in-app update prompt, rollback plan |
| Observability | None | Crash reporting | Startup metrics + errors with source maps, tagged by update |

## Launch checklist

- [ ] App icon (light/dark/tinted), splash, store screenshots
- [ ] Permission strings reviewed; unused permissions blocked
- [ ] Privacy labels / Data safety form; privacy policy URL
- [ ] Account deletion in-app (if accounts exist)
- [ ] Demo account for reviewers
- [ ] Production env vars set with `eas env`
- [ ] Production channel protected
- [ ] Observe / Sentry receiving events from a production-profile build
- [ ] Tested on a small phone, a large phone, a tablet (if supported), slow network and airplane mode
- [ ] TestFlight / Play closed testing with at least a few real users

## Where to go next

- **Expo docs** — [docs.expo.dev](https://docs.expo.dev) and the [changelog](https://expo.dev/changelog) for each new SDK.
- **Expo Router deep dives** — server rendering, data loaders and middleware for universal apps.
- **Native development** — Expo Modules API reference, Expo UI's SwiftUI and Compose layers, App Intents and widgets.
- **Community** — the Expo Discord, React Native Directory, and reading the source of Expo's own packages, which are some of the best-written React Native code available.

Congratulations — you now know how to take an idea from `create-expo-app` to a maintained app in people's pockets. Ship it. 🚀

:::exercise Final deliverable
Publish your capstone repository with:

1. A README with screenshots/GIFs, the architecture tree, and how to run it.
2. A `preview` build link or TestFlight/Play testing invite.
3. Your filled-in rubric with one paragraph on what you'd do next.
:::
