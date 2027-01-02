# KNOWSPHERE — Phase 2 Creative Visual Identity & 3D Experience Plan

## 1. Creative Direction

**Positioning:** An experimental creative technology studio uniting human knowledge, art, culture, and digital experiences.

**Aesthetic Pillars:**
- **Organic Digital World:** Soft biomorphic forms, topographic contours, orbital filaments, and calm tactile grain.
- **Experimental Editorial:** Asymmetrical 12-column spreads, expressive serif/display tension, hairline rules, archival index coordinates.
- **Creative Futurism:** Crisp cobalt ink, electric acid lime signals, vivid coral nodes — without generic AI purple-blue gradients or repetitive SaaS card grids.

**Explicit Avoidances:**
- Purple-blue / neon cyber gradients.
- Repetitive uniform rounded-card grids.
- Generic dashboard chrome or floating glassmorphic navbars.
- Fake interactive controls or placeholder backend integrations.

---

## 2. Color System & Contrast Matrix

### Core Immutable Palette

| Name | Hex | CSS Token | Primary Role | Verified Contrast Notes |
| --- | --- | --- | --- | --- |
| Deep Ink | `#17252A` | `--color-deep-ink` | Light-mode primary ink; Dark-mode canvas | `14.4:1` vs Warm White (AAA) |
| Warm White | `#F7F5EF` | `--color-warm-white` | Light-mode canvas; Dark-mode primary ink | `14.4:1` vs Deep Ink (AAA) |
| Cobalt Blue | `#3157D5` | `--color-cobalt` | Signature brand accent & fills | `5.6:1` vs Warm White (AA) |
| Vivid Coral | `#FF695C` | `--color-coral` | Warm editorial highlight & focal nodes | `5.6:1` vs Deep Ink (AA) |
| Acid Lime | `#D5EF65` | `--color-acid-lime` | Active signals, selection & dark focus ring | `12.3:1` vs Deep Ink (AAA) |
| Muted Lavender | `#A99BD8` | `--color-lavender` | Atmospheric secondary shapes & filaments | `6.3:1` vs Deep Ink (AA) |

### Accessibility Support Tokens (Small Text Only)
- `--color-cobalt-luminous: #6B8CFF` (`5.1:1` vs `#17252A`) — used for inline links on Dark mode surfaces.
- `--color-coral-ink: #C1372C` — deepened warm coral text variant for inline text on Light mode surfaces.
- Acid Lime (`#D5EF65`) is **never** placed as text on Warm White; it is always paired with Deep Ink (`#17252A`).

---

## 3. Typography System

| Role | Family | Fallback | Usage |
| --- | --- | --- | --- |
| Display | **Syne** (600–800) | `Space Grotesk`, `system-ui`, `sans-serif` | Masthead wordmark, hero headlines, section titles |
| Editorial Counterpoint | **Instrument Serif** (Italic) | `Georgia`, `Times New Roman`, `serif` | Single-word emphasis, poetic pull statements |
| Body & UI | **DM Sans** (400–600) | `system-ui`, `sans-serif` | Long-form reading, interface copy (58ch max measure) |
| Archival Metadata | **IBM Plex Mono** (400–500) | `ui-monospace`, `monospace` | Coordinates, tokens, edition markers, indices |

**Fluid Scale:** Defined via `clamp()` tokens in `src/styles/tokens.css` (`--text-display` down to `--text-mono`).

---

## 4. Dual-Theme Architecture (Light / Dark / Auto)

- **Storage key:** `knowsphere-theme-mode` in `localStorage` (`'light' | 'dark' | 'auto'`).
- **Default mode:** `auto` (mirrors `prefers-color-scheme`).
- **Zero-FOUC boot:** Inline script in `index.html` resolves preference before React mounts and sets `data-theme`, `data-theme-mode`, and `color-scheme` on `<html>`.
- **Runtime sync:** `src/context/ThemeContext.jsx` + `src/hooks/useTheme.js` manage state, persistence, and live OS `matchMedia` change listeners in `auto` mode.
- **UI control:** `src/components/ThemeSwitch.jsx` renders an accessible `role="radiogroup"` switch with live resolved theme readout.

---

## 5. Planned 3D Experience Blueprint (Phase 03 — Not Yet Installed)

> No 3D packages are installed in Phase 02. This specification defines the architecture for Phase 03.

### A. Hero Sculpture — "The Living Archive Core"
- **Form:** An organic, non-spherical manifold sculpted with layered simplex/fbm noise displacement — reminiscent of topographic paper strata merged with ceramic coral and neural folds.
- **Material Direction:**
  - Light mode: Matte Warm White / chalk-ceramic base (`roughness: 0.78`), subtle Cobalt Blue recessed crease tint, thin Deep Ink fresnel/contour lines, faint Acid Lime core glow.
  - Dark mode: Deep Ink obsidian-slate base with Warm White rim contours, luminous Cobalt subsurface reflection, and Coral/Lime orbital accents.
- **Lighting:** Soft 3-point studio lighting (warm key, cool cobalt fill, crisp rim) matched dynamically to `resolvedTheme`.

### B. Scroll-Linked Camera Choreography
1. **Act 01 (0%–25% scroll) — Hero Monument:** Wide asymmetric framing; sculpture rests in right-hand visual column beside the editorial headline.
2. **Act 02 (25%–55% scroll) — Close-Up Strata:** Smooth Catmull-Rom dolly inward with subtle vertical tilt; outer contour shells gently separate to reveal inner Acid Lime/Coral pathways.
3. **Act 03 (55%–85% scroll) — Orbital Network Expansion:** Camera pulls back and elevates to reveal knowledge nodes connected across concentric inclined orbital planes.
4. **Act 04 (85%–100% scroll) — Calm Grounding:** Camera eases into a quiet top-three-quarter angle aligned with the closing colophon.

### C. Interactive Knowledge Network
- **Structure:** Instanced icosahedral/organic nodes (60–140 nodes on desktop, 30–50 on mobile) grouped into 4 thematic clusters (Art, Culture, Science, Technology) colored by the 6-token palette.
- **Edges:** Single batched `LineSegments` geometry with subtle opacity modulation on focus/hover.
- **Interaction:** Raycast hover highlights connected neighborhood nodes and softly dims unrelated branches; click focuses a node and displays editorial metadata in a clean side rail (no cluttered popup cards).

### D. Subtle Mouse-Based Parallax
- Pointer position normalized to `[-1, 1]` drives a damped spring (`lerp` factor ~`0.05`) on camera offset (`±4°` yaw/pitch) and sculpture tilt.
- Disabled automatically on coarse/touch pointers and when `prefers-reduced-motion: reduce` is active.

### E. Performance & Mobile Responsiveness
- **Dependencies when entering Phase 03:** Evaluate lightweight `three` directly (or `@react-three/fiber` only if component ergonomics justify bundle weight).
- **Render budget:** Clamp `devicePixelRatio` to `Math.min(window.devicePixelRatio, 2)`.
- **Adaptive detail:** Lower mesh subdivision & node count below `768px` viewport width.
- **Visibility throttling:** Pause `requestAnimationFrame` when hero/canvas exits viewport (`IntersectionObserver`) or tab is hidden (`visibilitychange`).
- **Fallback:** Provide the lightweight inline SVG organic contour study (built in Phase 02) whenever WebGL is unavailable or fails context creation.
