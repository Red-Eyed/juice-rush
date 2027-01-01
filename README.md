# Juice Rush

Juice Rush is an original 3D fruit-slicing arcade game for touchscreens and mouse. Survival gives you three lives, Arcade gives you 60 seconds, and Zen is free play. Each fruit is worth 10 points. Additional fruit cut in the same quick gesture earn progressively larger bonuses. Thorns cost a Survival life or 25 Arcade points. In Arcade and Survival, the Rind King interrupts the fruit waves and throws thorns. Swipe through its glowing core once per opening. A clear earns a score bonus, and the next encounter has shorter openings.

[Play Juice Rush](https://red-eyed.github.io/juice-rush/)

## Develop and verify

Requires Node.js 22.12 or newer.

```sh
npm ci
npm run dev
npm test
npm run build
npx playwright install webkit
npm run test:browser
npm run bench
```

The Playwright configuration uses installed Google Chrome and Playwright WebKit. It serves `dist/` at `/juice-rush/` with a plain static server. The browser tests exercise mouse and Chromium-emulated touch, both rendering paths, pause and resume, stored scores and preferences, and an offline reload into a fresh arena. Run `npm run test:browser -- --grep @perf` for the browser renderer comparison at a 390 × 844 viewport. The results include render-submit timings and screenshots.

## Architecture

- `game.ts` owns seeded fruit spawning, 120 Hz fixed-step trajectory updates, gameplay rules, and domain events. `rules.ts` centralizes tunable constants. A new mode can reuse the same input and renderer.
- `collision.ts` tests completed pointer segments against the fruit positions in the displayed frame. Segment entry times give fast swipes a stable hit order, including when several fruit overlap. A circular hit area keeps the check cheap and tolerant of rapid rotation. The visible swipe supplies the section plane, with near-edge contact limited to prevent paper-thin fragments.
- `slice.ts` clips both sides of each intersecting triangle and interpolates position, normal, and skin UVs. It orders the convex intersection ring to triangulate two oppositely wound caps. Each cap has its own flesh texture. The method assumes a closed, convex fruit hull. Concave fruit would require tracing separate intersection loops and triangulating them before adding that asset.
- `arena.ts` uses Three.js WebGPURenderer with its WebGL 2 fallback. Runtime fragments inherit linear velocity and angular rotation, separate along the cut normal, then fall and tumble. Fruit share geometry and material resources until a cut. Generated fragments are disposed once they leave the arena. Fixed-size instanced buffers handle juice and soft fruit shadows in shaders on both backends. Common materials are compiled before the first launch. The render resolution scales down after repeated slow frames and recovers gradually.
- `input.ts` uses pointer capture, browser-provided coalesced samples where available, and a Canvas 2D trail. `sound.ts` layers synthesized swishes, wet cuts and combo tones through Web Audio, with an independent music setting. The bundled soundtrack begins on Play and retains its position when paused. Haptics use the Vibration API where supported.
- `scripts/precache.mjs` writes the production service worker and build metadata. The worker caches the complete release, including the lazy renderer, fonts, icons and artwork. Updates activate after caching and validating the new release. Existing tabs can still load hashed assets from the previous two releases. The main menu shows the current version and offers a reload when a new build is ready. The online `update.html` page can recover an older installation from the same browser profile. Scores and settings stay local to each browser profile.

## Experiments and acceptance targets

The targets are 60 FPS on a representative mid-range phone and under 50 ms from input to visible feedback. The browser benchmark measures frame intervals and the time from a scoring pointer event to render submission. It excludes device input scan delay, presentation scheduling, and panel scanout. Verify end-to-end latency with high-speed capture on hardware and repeat a timed round on iOS Safari and Android Chrome with graphics settings at their defaults.

| Slicing experiment, Apple M5 Mac | Mean | p99 |
| --- | ---: | ---: |
| Clip the hull and seal both halves | 0.200 ms | 0.378 ms |
| Reorient two cached center-cut halves | 0.0018 ms | 0.0023 ms |

The CPU microbenchmark compares building and placing both runtime fragments with instantiating a prebuilt pair. It excludes GPU upload. Cached geometry has a lower CPU cost, while a rotated center cut changes the silhouette of a non-spherical fruit and cannot honor an off-center swipe. Runtime clipping preserves those cues with a sub-millisecond p99 in the local benchmark.

On the Apple M5 Mac, headless Chrome ran an 8.5-second Arcade sample at 390 × 844 for each backend before and after the 1.1 rendering changes. Each run recorded six scoring swipes.

| Renderer | v1.1 frame interval p99 | Frames over 25 ms, before → after | Swipe to render submission p95, before → after |
| --- | ---: | ---: | ---: |
| WebGPU | 16.8 ms | 1 → 0 | 29.5 → 17.4 ms |
| WebGL 2 fallback | 16.8 ms | 1 → 0 | 43.0 → 17.9 ms |

## Deployment and assets

GitHub Actions builds and publishes `dist/` to GitHub Pages. The same output is suitable for any HTTPS static host and uses relative paths for subdirectory deployment. The About dialog shows the package version, deployed revision, build time, and source link.

OpenAI ImageGen generated the menu key art and arena backdrop. The menu brief featured airborne blood orange, watermelon, lime and juice against a dark plum background with pink rim lighting. The arena brief called for a dark, textured arcade cabinet playfield with hot-pink and amber rails and an open center. The artwork lives at `src/hero.webp` and `src/arena.webp`.

OpenAI Sound generated the original instrumental loop, prompted for an eight-bar 120 BPM electro-funk arrangement with bass, drum machine, muted guitar, electric piano and hand percussion. The encoded track lives at `src/music.mp3`.

In-game mesh geometry, textures, sound effects and app icons are original procedural assets. DM Sans and Barlow Condensed are bundled locally under the SIL Open Font License. There are no account, ad or analytics services.
