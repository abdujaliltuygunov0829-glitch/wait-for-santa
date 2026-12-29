# Wait for Santa (`v2-3d`)

> **Protect the gifts. Guard the globe.**

A standalone, responsive real-time 3D psychological horror browser game built with Vanilla Three.js, `cannon-es` physics, Web Audio API, and Vite.

Hide prone inside your living-room pillow castle for 90 seconds with a scoped Snow-Sniper Blaster. Listen to the floorboards, watch the moonlight shadows, and fend off the Chimney Thief until midnight.

## Controls

- **Desktop (PC):**
  - Move mouse / drag to look across the living room (Pointer Lock with `Esc`-safe drag fallback)
  - **Left Click** — Fire physics snowball
  - **Right Click** (hold) or **Shift / Q** — Optical Sniper Scope (ADS zoom)
  - **R** — Manual pump/bolt reload (auto-reloads when empty)
- **Mobile / Touch (Multi-Touch):**
  - **Bottom-left Virtual Joystick** — Smooth continuous aim
  - **Bottom-right `FIRE`, `SCOPE`, and `R`** — Shoot, toggle optical zoom, and reload simultaneously

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

Static output is emitted to `dist/` with relative asset paths (`base: './'`).

## Credits

- **Bloody Axe 3D Model (`public/models/axe.glb`):** ["Bloody AXE"](https://sketchfab.com/3d-models/bloody-axe-e01f8fbf66614755bf93f41b34339c80) by [uday](https://sketchfab.com/udayjeet) on Sketchfab, licensed under [CC-BY-4.0](https://creativecommons.org/licenses/by/4.0/).
- **Character Rigging & Animations:** Auto-rigged and animated with [Adobe Mixamo](https://www.mixamo.com/).
