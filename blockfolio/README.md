# Blockfolio

A small personal portfolio built as a floating block-world island. Visitors control a free camera only (orbit, pan, zoom, smooth flights between sections). There is no player and no walking.

Each side of the island is one section:

| Side | Section | What it is |
|---|---|---|
| South | About | An oak sign with your name and 2–4 sentences |
| East | Links | Item frames for GitHub and Instagram that open your profiles |
| North | Presence | Live Discord status and the Spotify track you're playing (via Lanyard) |
| West | Guestbook | A board that updates live, plus a "Book and Quill" sign to leave a note (Supabase) |

## Quick start

```bash
npm install
cp .env.example .env    # fill in the values below
npm run dev
```

Edit **`src/config.ts`** to change your name and the about text (the current text is sample copy).

### Environment

| Variable | Where to get it |
|---|---|
| `VITE_DISCORD_ID` | Discord → Settings → Advanced → Developer Mode, then right-click yourself → Copy User ID. **Join the [Lanyard Discord server](https://discord.gg/lanyard) once** so Lanyard can see your presence. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Supabase project → Settings → API |
| `VITE_GITHUB_USER`, `VITE_INSTAGRAM_USER` | Your handles, without `@` |

If a value is missing, that part falls back gracefully. Presence shows a panel marked "demo", and the guestbook keeps notes in the visitor's own browser and labels itself "local demo".

### Supabase

1. Create a project.
2. Open **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql). It creates the `guestbook` table, Row Level Security (public read and insert only, length checks, no update or delete), a global flood guard, and adds the table to Realtime.
3. Put the URL and anon key in `.env`.

Moderate notes in the Supabase dashboard. The public API can't edit or delete them.

## Deploy (Vercel)

1. Push to GitHub, then import the repo in Vercel. The framework preset is **Vite**, the build command is `npm run build`, and the output directory is `dist`.
2. Add the same `VITE_*` environment variables in Project → Settings → Environment Variables.
3. Deploy. Netlify and Cloudflare Pages work the same way.

`npm run build:single` produces a single self-contained `dist-single/index.html`. That's how the hosted preview was made.

## Controls

| Input | Action |
|---|---|
| Left-drag / one finger | Orbit |
| Right-drag / two fingers | Pan |
| Scroll / pinch | Zoom (toward the cursor) |
| Click a sign | Fly to it; click again to use it |
| `1`–`5`, hotbar, `←` `→` | Travel between sections |
| `G` / `M` / `Esc` | Guestbook / mute / back to the overview |

**Day and night** follow the real time in Slovakia: night from 20:00 to 07:00, with a 30-minute dusk and dawn. Add `?time=night`, `?time=day` or `?time=dusk` to the address to preview a mode, for example `http://localhost:5173/?time=night`.

The list button (top right) opens an accessible 2D view of all the content. It's also used automatically when WebGL isn't available.

## How it's built

- **React 18 + TypeScript + Vite.** The 3D scene is lazy-loaded as its own chunk.
- **React Three Fiber + drei.** `CameraControls` (camera-controls) gives damped orbit, truck and dolly, boundaries, and eased `setLookAt` flights between sections. An idle drift slowly circles the island.
- **Voxel island** (`src/world/voxels.ts`). A seeded generator builds the island, then a face-culling mesher adds per-vertex **ambient occlusion** with quad-diagonal flipping (the classic "smooth lighting" look). The island renders as one merged geometry per texture, about 15 draw calls.
- **Textures** (`src/lib/textures.ts`). Every 16×16 block texture is painted procedurally at runtime from a fixed seed, with nearest-neighbour filtering. Nothing is downloaded and no third-party art ships with the site.
  - *Using a texture pack:* copy the PNGs from the pack's `assets/minecraft/textures/block/` folder into `public/textures/` (see the note file there). They're detected automatically, greyscale grass/leaves/water are tinted, and missing files fall back to the built-in art. Only use a pack whose license allows publishing it on a website.
- **Lighting.** Hemisphere and warm directional sun with soft PCF shadows. The shadow map is **frozen after the first frames** because the island is static. Glowstone is emissive and a point light sits under the pavilion. There's also fog, a gradient sky, a square sun, and drifting block clouds.
- **Signs and boards.** These are `CanvasTexture`s painted with `Pixelify Sans`. Glyphs are rendered at the font's native pixel grid, alpha-thresholded to hard 1-bit edges, then upscaled, so sign text looks like in-game text. Album art and avatars are pixelated into "map" squares.
- **Lanyard.** It connects over WebSocket (`op 2` subscribe, `op 3` heartbeats) with exponential-backoff reconnects, and falls back to REST polling.
- **Guestbook.** It uses Supabase insert and select plus a Realtime `postgres_changes` subscription. Input is sanitised client-side and enforced again by SQL checks. There's a per-browser cooldown and a honeypot field.
- **Audio.** Web Audio synthesis only: filtered wind with slow gusts, occasional bird chirps, wood "place" thunks, UI clicks. It's mutable, and the choice is remembered.
- **Polish.** Framer Motion handles GUI transitions and the sliding hotbar selector. Cube particles burst on clicks and when a note is pinned, and leaves fall from the trees. drei `PerformanceMonitor` adapts DPR to hold frame rate, and phones get a lower-power profile.

```
src/
  config.ts            ← your details
  lib/                 textures, pixel text, icons, audio, store, lanyard, guestbook
  world/               voxels (generation + AO mesher), Scene, Island, Environment,
                       Panels (in-world UI), panelArt (2D painters), CameraRig, Particles, layout
  ui/                  LoadingScreen, Hud (hotbar, tooltip, toasts, help), GuestbookGui, SimpleView
supabase/schema.sql
```

Not affiliated with Mojang or Microsoft. The art is original and in a block-game style.
