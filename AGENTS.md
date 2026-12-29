# Liam Vu portfolio: agent notes

A TTC-themed portfolio for Liam Vu (@liamvutoronto), "The Urban Planning Influencer".
Plain HTML/CSS/JS with Vite, GSAP 3.15 (ScrollTrigger), Lenis and three.js (the 3D stations). No framework.

## Commands
- `npm install`
- `npm run dev`: dev server on http://localhost:5173
- `npm run build` then `npm run preview`: production build in `dist/` (refreshes live counts first, never fails on them)
- `npm run stats`: refresh `public/stats.json` (live follower/like/view counts) by hand; `npm run build:offline` skips it
- `?nointro` skips the opening; `?flat` forces the site without 3D; `?lab` (or `/lab.html`) opens the test site; `#/social`, `#/case-studies`, `#/projects`, `#/art`, `#/about`, `#/contact` open a station directly

## Deploy
- Live: https://urbanplanningportfolio.vercel.app (Vercel project `lucasmadeits-projects/urbanplanningportfolio`, linked in `.vercel/`)
- GitHub: https://github.com/VuMadeIt/urbanplanningportfolio (public). Vercel is NOT git-connected (the Vercel account has no
  access to the VuMadeIt GitHub account), so deploy by hand: `npx --yes vercel@65.0.0 deploy --prod --yes`
- Live counts still update without a redeploy: `src/stats.js` reads `public/stats.json` from raw.githubusercontent.com and the
  deployed copy, and keeps the newer one. Pull before pushing: the stats bot commits to `main` every 30 minutes
- Pushing needs the `gh` token's `workflow` scope (`.github/workflows/stats.yml`)

## Structure
- `index.html`: all page content (every station is a `<section class="station">`, only `.is-current` shows when JS runs; without JS they show stacked)
- `resume.html`: one-page printable résumé. Its facts repeat `index.html`: change both together
- `/lab.html` is the test site. It is generated from `index.html` by `vite.config.js`, so it never drifts. `src/lab.js` holds the
  options and looks, `src/styles/lab.css` what each does (`data-lab-*` on `<html>`). To make an option live, move its CSS into the real stylesheets
- `src/main.js`: boot, hash router, Lenis, hero entrances
- `src/intro.js`: the opening. You sit in the subway car, choose sound or no sound, the train stops, you stand up and walk out to
  the name on the wall. Always has a Skip
- `src/ride.js`: every trip between stations is by subway (doors, tunnel, doors)
- `src/subway.js`: the only door between the page and the 3D. `giveUp()` closes it for good and the page uses still pictures
  (no WebGL 2, software rendering, failed download, lost graphics card). Any new 3D feature needs its flat twin
- `src/world/`: one three.js scene in metres, one canvas that moves between opening, ride and headers. `index.js` camera and
  timelines, `station.js` platform and posters, `train.js` the car and its ad cards, `people.js` passengers, `post.js`, `textures.js`
- `src/parts.js`: reels, player, experience and conference lines. `src/content.js`: embeds, YouTube, credits. `src/audio.js`: sound
- `src/data.js`: reels and the station list (one accent colour each). Optional `FEED_URL` (Behold.so JSON) updates the reels

## Generated pictures (dev server must run on :5173)
- `node scripts/stills.mjs wide` and `tall` (optionally `contact,art`): `public/world/stills/`, the flat twin of the 3D.
  Rerun after any change to the station, car, posters or people
- `node scripts/ad-cards/render.mjs`: `public/world/cards.webp`, the ads above the windows. Slots are 3.2:1. Only use pictures
  that are naturally long; never stretch
- People are Microsoft Rocketbox avatars (MIT), reduced and compressed, in `public/world/people/`

## Design rules
- One system for every station (`src/styles/tokens.css`): Jost only, white page, black bar, TTC yellow, one accent per station (`--tint`)
- Plain white tile and simple type; no shine, no per-station styles, no eyebrows, no monospace, no shadows at rest
- Station names are each station's `h1`; section titles are `h2`
- `node .devin/skills/taste-skill/scripts/lint.mjs index.html src`: focus rings, inset button outlines, list rules and the test
  panel are known, accepted hits
- Headless Chromium gets the flat site. To see the 3D: `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`
  and strip `failIfMajorPerformanceCaveat` in an init script

## Live counts
- `scripts/fetch-stats.mjs` reads public pages: Instagram followers (both accounts) and reel likes from share tags,
  YouTube subscribers and video views (RSS + channel page, or the Data API with `YOUTUBE_API_KEY`). LinkedIn and TikTok
  block automated reads, so LinkedIn (and the 50,000+ Monumental views) are set by hand in `MANUAL` in that script.
  A failed source keeps its last good number.
- `.github/workflows/stats.yml` runs it every 30 minutes and commits `public/stats.json` when numbers change.
- `src/stats.js` loads `/stats.json` on page load and every 5 minutes; any element with `data-stat="path.in.json"` rolls to the new value.

## Facts on the page
All facts come from Liam's LinkedIn, Instagram, YouTube, CIP, TRCA and Monumental pages (October 2026).
Ask Liam before changing a job title or date. TRCA photos are TRCA's copyright: confirm permission before launch.
