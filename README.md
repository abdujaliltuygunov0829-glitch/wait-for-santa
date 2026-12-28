# Wait for Santa

> **Protect the gifts. Guard the globe.**

A standalone, responsive 2.5D photorealistic first-person psychological horror browser game built with Vanilla JavaScript, HTML5 high-DPI Canvas, Web Audio API, and Vite.

Survive 90 seconds in the dark living room. Listen carefully to the creaks, watch the shadows, and keep the Chimney Thief away from the gifts and the hanging Snow Globe until midnight.

## Controls

- **Desktop (PC):**
  - Move mouse / drag to look across the full room (Pointer Lock with `Esc`-safe cursor-parallax & drag fallback)
  - **Left Click** — Fire snowball blaster
  - **R** — Manual pump-action reload (also reloads automatically when empty)
- **Mobile / Touch (Dual-Thumb Multi-Touch):**
  - **Bottom-left Virtual Joystick** — Smooth continuous pan/aim (simultaneous with shooting)
  - **Bottom-right `FIRE` button** — Instant zero-lag snowball shot
  - **Bottom-right `R` button** — Manual pump-action reload
  - *(Direct screen drag & quick tap are also supported)*

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

Static output is emitted to `dist/` with relative asset paths (`base: './'`), ready for GitHub Pages or Cloudflare Pages.
