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
- Live: https://liamvu.vercel.app (Vercel project `lucasmadeits-projects/urbanplanningportfolio`, linked in `.vercel/`)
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
- `src/intro.js`: the opening. You stand on the platform, choose sound or no sound, one train runs through, and the name is on the
  wall behind it. No doors here: doors and the door chime belong to rides, so nothing plays twice. Always has a Skip
- `src/ride.js`: every trip between stations is by subway (doors, tunnel, doors)
- `src/subway.js`: the only door between the page and the 3D. `giveUp()` closes it for good and the page uses still pictures
  (no WebGL 2, software rendering, failed download, lost graphics card). Any new 3D feature needs its flat twin
- Loading order (keep it): `src/world/pictures.js` starts the station's pictures with the page; the station opens as soon as it alone is
  ready; the train, car and tunnel are built behind it (`build()` / `world.whole` in `src/world/index.js`). Await `world.whole` before
  showing any of them. Still parts of the station that share a surface are merged by `weld()`, so moving parts must be in its keep list
- `vercel.json`: how long browsers keep files. A changed picture in `world/`, `media/` or `audio/` can take a day to reach a returning
  visitor, so give it a new name if it matters
- `src/world/`: one three.js scene in metres, one canvas that moves between opening, ride and headers. `index.js` camera and
  timelines, `station.js` platform and posters, `train.js` the train and its ad cards, `post.js`, `textures.js`
- `src/parts.js`: reels, player, experience and conference lines. `src/content.js`: embeds, YouTube, credits. `src/audio.js`: sound
- `src/data.js`: reels and the station list (one accent colour each). Optional `FEED_URL` (Behold.so JSON) updates the reels

## Generated pictures (dev server must run on :5173)
- `node scripts/stills.mjs wide` and `tall` (optionally `contact,art`): `public/world/stills/`, the flat twin of the 3D.
  Rerun after any change to the station or posters
- `node scripts/ad-cards/render.mjs`: `public/world/cards.webp`, the ads above the windows. Slots are 3.2:1. Only use pictures
  that are naturally long; never stretch
- In the car (`src/world/train.js`): four ad cards to every door, and the grab poles stand in the gaps between them. Keep it that
  way, or poles cut through the ads. Seats, rails and glass must stay clear of the wall panel (1.36 m from the middle)
- Touch screens: the station stops drawing nine seconds after the last touch (`calm` in `src/world/index.js`)
- No people in the 3D world: they were tried and removed on request

## Design rules
- One system for every station (`src/styles/tokens.css`): Jost only, light headlines, warm paper page and bar, black ink, TTC yellow
  for "you are here" and Hire Liam. The station's own colour is only on its 3D wall
- The station picture has its own frame (`.hero-view`); the text sits under it (`.hero-foot`), never over it. `landWorld()` in
  `src/subway.js` draws the full-screen picture up into that frame after the opening and each ride
- Home starts with experience, as a plain list: a recruiter should get it in a minute
- Plain white tile and simple type; no shine, no per-station styles, no eyebrows, no monospace, no shadows at rest
- Tab icon: a 1 that is also an L, on the Line 1 circle. Change `favicon.svg`, `favicon.ico` and `apple-touch-icon.png` in `public/`
  together, and raise `?v=` in both pages
- Station names are each station's `h1`; section titles are `h2`
- `node .devin/skills/taste-skill/scripts/lint.mjs index.html src`: focus rings, inset button outlines, list rules and the test
  panel are known, accepted hits
- Headless Chromium gets the flat site. To see the 3D: `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`
  and strip `failIfMajorPerformanceCaveat` in an init script

## Live counts
- `scripts/collect-stats.mjs` reads public pages: Instagram (followers, likes on each reel), TikTok (likes), YouTube (views, or
  the Data API with `YOUTUBE_API_KEY`). LinkedIn and the 50,000+ Monumental views are set by hand in `MANUAL` there.
  A failed source keeps its last good number.
- `api/stats.js` (Vercel function) runs it when someone visits, kept for ten minutes. This is what makes the numbers live
- `.github/workflows/stats.yml` saves `public/stats.json` as the backup. It asks for every 30 minutes; GitHub really runs it a few times a day
- `vite.config.js` writes the saved numbers into the page at build. `src/stats.js` then takes the newest answer; any element with
  `data-stat="path.in.json"` rolls to it
- Lead with likes and views, not follower counts: they are the stronger numbers

## Sound
- `python scripts/announcements.py`: the station announcements, in the TTC's wording ("The next station is, Art. Art station.")

## Facts on the page
All facts come from Liam's LinkedIn, Instagram, YouTube, CIP, TRCA and Monumental pages (October 2026).
Ask Liam before changing a job title or date. TRCA photos are TRCA's copyright: confirm permission before launch.
