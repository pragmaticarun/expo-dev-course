// Static site generator for the Expo Dev Course.
// Usage: node build.mjs   → writes the site to ./docs (served by GitHub Pages)
import fs from 'node:fs';
import path from 'node:path';
import { Marked } from 'marked';
import hljs from 'highlight.js';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const CONTENT = path.join(ROOT, 'content');
const SRC = path.join(ROOT, 'src');
const OUT = path.join(ROOT, 'docs');

const SITE = {
  title: 'Expo Dev Course',
  tagline: 'Build, ship and run production React Native apps with Expo',
  sdk: 'SDK 58',
  rn: 'React Native 0.88',
  updated: 'December 2026',
  repo: 'https://github.com/pragmaticarun/expo-dev-course',
};

// ---------- helpers ----------
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const slugify = (s) =>
  String(s)
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/`/g, '')
    .replace(/&[a-z]+;/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');

function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error('Missing frontmatter');
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  return { meta, body: m[2] };
}

const LANG_ALIAS = { tsx: 'typescript', ts: 'typescript', jsx: 'javascript', js: 'javascript', sh: 'bash', shell: 'bash', console: 'bash', yml: 'yaml', kt: 'kotlin', plist: 'xml' };

// ---------- quiz block ----------
let quizCounter = 0;
function renderQuiz(src) {
  const blocks = src.trim().split(/\n(?=\?\s)/);
  const qs = blocks.map((b) => {
    const lines = b.split('\n').map((l) => l.trimEnd()).filter(Boolean);
    const q = { text: '', options: [], explain: '' };
    for (const l of lines) {
      if (l.startsWith('? ')) q.text = l.slice(2);
      else if (l.startsWith('+ ')) q.options.push({ text: l.slice(2), correct: true });
      else if (l.startsWith('- ')) q.options.push({ text: l.slice(2), correct: false });
      else if (l.startsWith('= ')) q.explain += (q.explain ? ' ' : '') + l.slice(2);
    }
    return q;
  });
  const inline = (s) => marked.parseInline(s);
  const id = `quiz-${++quizCounter}`;
  return `<section class="quiz" id="${id}" aria-label="Knowledge check">
<div class="quiz-head"><span class="quiz-badge">Knowledge check</span><span class="quiz-score" aria-live="polite"></span></div>
${qs
  .map(
    (q, qi) => `<fieldset class="quiz-q" data-q="${qi}">
<legend><span class="qnum">${qi + 1}</span><span class="qtext">${inline(q.text)}</span></legend>
<div class="quiz-opts">${q.options
      .map(
        (o) =>
          `<button type="button" class="quiz-opt" data-correct="${o.correct ? '1' : '0'}">${inline(o.text)}</button>`
      )
      .join('')}</div>
<div class="quiz-explain" hidden>${inline(q.explain)}</div>
</fieldset>`
  )
  .join('\n')}
</section>`;
}

// ---------- callouts ----------
const CALLOUT_LABEL = { note: 'Note', tip: 'Tip', warn: 'Watch out', exercise: 'Exercise', sdk: 'SDK 58 change', pro: 'Senior insight' };
function preprocessCallouts(md) {
  return md.replace(/^:::(\w+)(?:[ \t]+(.*))?\n([\s\S]*?)\n:::[ \t]*$/gm, (_, kind, title, inner) => {
    const label = title || CALLOUT_LABEL[kind] || kind;
    return `<div class="callout callout-${kind}"><div class="callout-title">${esc(label)}</div>\n\n${inner}\n\n</div>\n`;
  });
}

// ---------- markdown ----------
let currentToc = [];
const marked = new Marked({
  gfm: true,
  renderer: {
    code({ text, lang }) {
      const raw = (lang || '').trim();
      const [language, ...rest] = raw.split(/\s+/);
      if (language === 'quiz') return renderQuiz(text);
      const file = rest.join(' ');
      const hlLang = LANG_ALIAS[language] || language;
      let html;
      try {
        html = hlLang && hljs.getLanguage(hlLang) ? hljs.highlight(text, { language: hlLang }).value : esc(text);
      } catch {
        html = esc(text);
      }
      const label = file || language || 'text';
      return `<figure class="code"><figcaption><span>${esc(label)}</span><button type="button" class="copy" aria-label="Copy code">Copy</button></figcaption><pre><code class="hljs language-${esc(hlLang || 'text')}">${html}</code></pre></figure>\n`;
    },
    heading({ tokens, depth }) {
      const text = this.parser.parseInline(tokens);
      const id = slugify(text);
      if (depth === 2) currentToc.push({ id, text: text.replace(/<[^>]+>/g, '') });
      return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true">#</a>${text}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const ext = /^https?:\/\//.test(href);
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`;
    },
  },
});

// ---------- load lessons ----------
const files = fs.readdirSync(CONTENT).filter((f) => f.endsWith('.md')).sort();
const lessons = files.map((f) => {
  const { meta, body } = parseFrontmatter(fs.readFileSync(path.join(CONTENT, f), 'utf8'));
  return { file: f, slug: f.replace(/^\d+-/, '').replace(/\.md$/, ''), num: parseInt(f, 10), meta, body };
});

const part = (l) => l.meta.part || '';

function sidebar(active) {
  let html = '';
  let lastPart = null;
  for (const l of lessons) {
    if (part(l) !== lastPart) {
      if (lastPart !== null) html += '</ol>';
      html += `<div class="nav-part">${esc(part(l))}</div><ol class="nav-list">`;
      lastPart = part(l);
    }
    html += `<li><a href="${l.slug}.html" data-lesson="${l.slug}"${l.slug === active ? ' aria-current="page"' : ''}><span class="nav-num">${String(l.num).padStart(2, '0')}</span><span class="nav-title">${esc(l.meta.title)}</span><span class="nav-check" aria-hidden="true"></span></a></li>`;
  }
  return html + '</ol>';
}

function layout({ title, description, body, active, isHome, base }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">${base ? `\n<base href="${base}">` : ''}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;1,400&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="assets/style.css">
<script>try{var t=localStorage.getItem('edc-theme');if(t)document.documentElement.dataset.theme=t;}catch(e){}</script>
</head>
<body class="${isHome ? 'home' : 'lesson'}">
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  <button class="menu-btn" type="button" aria-label="Open course menu" aria-expanded="false">☰</button>
  <a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true"></span>Expo Dev Course</a>
  <span class="pill">${SITE.sdk} · ${SITE.rn}</span>
  <div class="topbar-right">
    <span class="progress-text" aria-live="polite"></span>
    <button class="theme-btn" type="button" aria-label="Toggle dark mode"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg></button>
    <a class="gh" href="${SITE.repo}" target="_blank" rel="noopener">GitHub</a>
  </div>
</header>
<div class="shell">
<nav class="sidebar" aria-label="Course modules">
  <div class="progress-bar" aria-hidden="true"><span></span></div>
  ${sidebar(active)}
  <p class="sidebar-foot">Independent course. Not affiliated with Expo / 650 Industries.</p>
</nav>
<main id="main">
${body}
</main>
</div>
<script src="assets/app.js"></script>
</body>
</html>`;
}

// ---------- render ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
for (const f of fs.readdirSync(SRC)) fs.copyFileSync(path.join(SRC, f), path.join(OUT, 'assets', f));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');

const allSlugs = new Set(lessons.map((l) => l.slug));
const problems = [];

lessons.forEach((l, i) => {
  currentToc = [];
  const html = marked.parse(preprocessCallouts(l.body));
  // validate internal links
  for (const m of html.matchAll(/href="([a-z0-9-]+)\.html(#[^"]*)?"/g)) {
    if (m[1] !== 'index' && !allSlugs.has(m[1])) problems.push(`${l.file}: broken link → ${m[1]}.html`);
  }
  const prev = lessons[i - 1];
  const next = lessons[i + 1];
  const toc = currentToc.length
    ? `<aside class="toc"><div class="toc-title">In this lesson</div><ol>${currentToc
        .map((t) => `<li><a href="#${t.id}">${t.text}</a></li>`)
        .join('')}</ol></aside>`
    : '';
  const objectives = l.meta.objectives
    ? `<ul class="objectives">${l.meta.objectives
        .split('|')
        .map((o) => `<li>${marked.parseInline(o.trim())}</li>`)
        .join('')}</ul>`
    : '';
  const body = `
<article class="lesson-wrap" data-slug="${l.slug}">
  <div class="lesson-main">
    <div class="eyebrow">${esc(part(l))} · Module ${String(l.num).padStart(2, '0')} · ${esc(l.meta.duration || '')}</div>
    <h1>${esc(l.meta.title)}</h1>
    <p class="lede">${marked.parseInline(l.meta.summary || '')}</p>
    ${objectives ? `<div class="objectives-box"><div class="objectives-title">You'll be able to</div>${objectives}</div>` : ''}
    <div class="prose">${html}</div>
    <div class="complete-row">
      <button class="complete-btn" type="button" data-slug="${l.slug}">Mark module complete</button>
    </div>
    <nav class="pager" aria-label="Lesson navigation">
      ${prev ? `<a class="prev" href="${prev.slug}.html"><small>Previous</small>${esc(prev.meta.title)}</a>` : '<span></span>'}
      ${next ? `<a class="next" href="${next.slug}.html"><small>Next</small>${esc(next.meta.title)}</a>` : '<a class="next" href="index.html"><small>Done</small>Back to course home</a>'}
    </nav>
  </div>
  ${toc}
</article>`;
  fs.writeFileSync(
    path.join(OUT, `${l.slug}.html`),
    layout({ title: `${l.meta.title} · ${SITE.title}`, description: l.meta.summary || SITE.tagline, body, active: l.slug })
  );
});

// ---------- home ----------
const partsOrder = [...new Set(lessons.map(part))];
const toMin = (d = '') => (parseInt(d, 10) || 0) * (/hr/.test(d) ? 60 : 1);
const totalMinutes = lessons.reduce((s, l) => s + toMin(l.meta.duration), 0);
const home = `
<section class="hero">
  <div class="hero-text">
    <div class="eyebrow">Free, self-paced · ${lessons.length} modules · ~${Math.round(totalMinutes / 60)} hours</div>
    <h1>Ship real mobile apps with <span class="hl">Expo</span>.</h1>
    <p class="lede">A practical course for developers who already know JavaScript and React. Go from <code>create-expo-app</code> to a production app in the stores — with file-based routing, native APIs, your own native code, over-the-air updates and CI/CD. Written for <strong>${SITE.sdk}</strong> (${SITE.rn}), updated ${SITE.updated}.</p>
    <div class="cta-row">
      <a class="cta" href="${lessons[0].slug}.html">Start the course →</a>
      <a class="cta ghost resume" href="${lessons[0].slug}.html" hidden>Resume</a>
    </div>
  </div>
  <div class="hero-card" aria-hidden="true">
    <div class="phone">
      <div class="phone-notch"></div>
      <div class="phone-screen">
        <div class="ps-line w60"></div><div class="ps-line w90"></div><div class="ps-card"></div><div class="ps-card short"></div>
        <div class="ps-tabs"><span></span><span class="on"></span><span></span></div>
      </div>
    </div>
    <pre class="hero-term"><span class="p">$</span> npx create-expo-app@latest field-notes
<span class="p">$</span> npx expo start
<span class="dim">› Metro waiting on exp://192.168.1.4:8081</span>
<span class="p">$</span> eas workflow:run deploy-to-production.yml
<span class="ok">✔ Update published to production</span></pre>
  </div>
</section>
<section class="who">
  <div><h3>Who it's for</h3><p>Web and backend developers who know modern JavaScript/TypeScript and React components and hooks. No prior mobile experience needed.</p></div>
  <div><h3>How it works</h3><p>Each module mixes explanation, runnable code, an exercise and a short knowledge check. Your progress is saved in this browser.</p></div>
  <div><h3>What you build</h3><p><strong>Field Notes</strong> — an offline-first notes app with photos, location, auth, push notifications and OTA updates, built across the modules and finished in the capstone.</p></div>
</section>
${partsOrder
  .map(
    (p) => `<section class="part-block"><h2>${esc(p)}</h2><div class="module-grid">${lessons
      .filter((l) => part(l) === p)
      .map(
        (l) => `<a class="module-card" href="${l.slug}.html" data-lesson="${l.slug}"><div class="mc-top"><span class="mc-num">${String(l.num).padStart(2, '0')}</span><span class="mc-dur">${esc(l.meta.duration || '')}</span></div><h3>${esc(l.meta.title)}</h3><p>${marked.parseInline(l.meta.summary || '')}</p><span class="mc-done">✓ Completed</span></a>`
      )
      .join('')}</div></section>`
  )
  .join('')}
<section class="prereq">
  <h2>Before you start</h2>
  <ul>
    <li><strong>Node.js</strong> 22.13+ or 24.3+ (even-numbered LTS releases; SDK 58 doesn't support odd-numbered Node versions).</li>
    <li>A phone (iOS or Android) and/or a simulator: Xcode on macOS for iOS Simulator, Android Studio for an emulator.</li>
    <li>A free <a href="https://expo.dev/signup" target="_blank" rel="noopener">Expo account</a> for builds and updates (modules 09–10).</li>
    <li>An editor with TypeScript support. If you use an AI coding agent, module 01 shows how to wire in Expo's agent skills and MCP server.</li>
  </ul>
  <p class="fine">Expo moves fast. Version-specific notes are flagged with an <span class="tag-sdk">SDK 58</span> callout so you can spot what may change. The official docs at <a href="https://docs.expo.dev" target="_blank" rel="noopener">docs.expo.dev</a> are always the source of truth.</p>
</section>`;
fs.writeFileSync(path.join(OUT, 'index.html'), layout({ title: `${SITE.title} — ${SITE.tagline}`, description: SITE.tagline, body: home, active: null, isHome: true }));

// 404
fs.writeFileSync(
  path.join(OUT, '404.html'),
  layout({ base: '/expo-dev-course/', title: 'Not found', description: 'Page not found', body: '<div class="notfound"><h1>404</h1><p>That page isn\'t part of the course. <a href="index.html">Back to the course home</a>.</p></div>', active: null, isHome: true })
);

console.log(`Built ${lessons.length} lessons + home → docs/`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
