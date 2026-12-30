# Liam Vu's portfolio

[![CI](https://github.com/VuMadeIt/urbanplanningportfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/VuMadeIt/urbanplanningportfolio/actions/workflows/ci.yml)

A portfolio you ride. My brother Liam makes videos about urban planning in Toronto, so his site is a TTC line: board at the platform and travel from station to station.

**[Ride it at liamvu.vercel.app](https://liamvu.vercel.app)**

![A subway platform tiled in pale glass with the name Liam Vu on the wall](docs/platform.jpg)

## The problem

Liam's work is spread over Instagram, YouTube, case studies and paintings. A page of links wouldn't say what he cares about. A transit line does, and it gives each kind of work its own stop.

## Features

- **Every trip is different.** Subway, streetcar or bike, chosen by where you're going.
- **WebGL tile walls**, coloured after real 1954 and 1963 TTC stations.
- **Live numbers.** A GitHub Action refreshes follower, like and view counts.
- **Works without it all.** There are CSS tiles without WebGL, all stations stack without JavaScript, and reduced motion is respected.

## Built with

Plain JavaScript, Vite, GSAP, Lenis and WebGL

## Run it

```bash
npm install
npm run dev              # http://localhost:5173, add ?nointro to skip the intro
npm run build:offline    # production build without refreshing the counts
```

`src/data.js` holds the stations and reels. `AGENTS.md` has the full map of the code.

## License

The code is [MIT](LICENSE). Liam's art, photos and videos are his. Other media is credited in `public/media/credits.json`.
