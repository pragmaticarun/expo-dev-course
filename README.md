# Expo Dev Course

A free, self-paced course for building, shipping and running production React Native apps with **Expo SDK 58** (React Native 0.88).

**Read it:** https://pragmaticarun.github.io/expo-dev-course/

## Modules

| # | Module |
| --- | --- |
| 01 | Expo, the mental model & your first app |
| 02 | React Native essentials for React developers |
| 03 | Navigation with Expo Router |
| 04 | Data, state & offline-first storage |
| 05 | Device APIs — camera, location, files & notifications |
| 06 | UI polish — theming, fonts, icons, animation & Expo UI |
| 07 | Authentication & protected routes |
| 08 | Development builds, prebuild & config plugins |
| 09 | Writing native code with the Expo Modules API |
| 10 | Testing & debugging |
| 11 | Building, signing & submitting to the stores |
| 12 | Over-the-air updates & CI/CD |
| 13 | Running in production — performance, observability, web & upgrades |
| 14 | Capstone: ship Field Notes |

Every module has runnable code, an exercise that builds up the **Field Notes** app, and a short interactive knowledge check. Progress is saved in your browser.

## Editing the course

Lessons are Markdown files in `content/`. The site is generated into `docs/`, and GitHub Pages serves the `gh-pages` branch, which holds a copy of `docs/`.

```sh
npm install
node build.mjs        # regenerates docs/
npx serve docs        # preview locally
npm run deploy        # rebuild and publish docs/ to the gh-pages branch
```

Markdown extensions:

- Callouts: `:::tip Optional title` … `:::` (kinds: `note`, `tip`, `warn`, `exercise`, `sdk`, `pro`)
- Quizzes: a fenced block with language `quiz` — `? question`, `+ correct option`, `- wrong option`, `= explanation`
- Code captions: ` ```tsx src/app/index.tsx ` shows the file name above the block

Front matter fields: `title`, `part`, `duration`, `summary`, `objectives` (pipe-separated).

---

Independent course; not affiliated with Expo / 650 Industries. Always check [docs.expo.dev](https://docs.expo.dev) for the latest details.
