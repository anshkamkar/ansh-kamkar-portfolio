# Ansh Kamkar — Experimental Digital Portfolio

A single-page interactive portfolio: a giant editorial serif name (Bodoni Moda) as the whole opening composition, a cursor-driven light source, a deck of five real 3D glass project cards, and an editorial case-file view for each project. Built with plain HTML, CSS and JavaScript plus Three.js r170 through an import map.

Everything for the page lives in **`index.html`**. All project content lives in **`projects.js`**.

## Run locally

```sh
bun run dev        # or: npm run dev  /  node server.mjs
```

Open <http://localhost:3000>. No install or build step is required. `server.mjs` is a tiny static file server with no dependencies.

The browser needs internet access for:

- Three.js r170, loaded through the import map in `<head>` from jsDelivr.
- Bodoni Moda (roman + italic), Inter Tight (800/900), Cormorant Garamond (roman + italic) and IBM Plex Mono, loaded from Google Fonts.

The name in the hero is flat HTML typography, so it stays visible even if WebGL is unavailable. In that case the project index still opens the case files.

## Project deck

The Selected Work scene is one interactive deck of five clear glass cards in Three.js. Each card is a separate 3D object: an extruded rounded-rectangle slab with real thickness and bevels, a clear physical glass material, printed card faces, and a thin spectral edge line.

- **Desktop / tablet:** the cards form an overlapping fan. Raycasting finds the card under the pointer. That card lifts about 55px, scales to 1.06, tilts toward the cursor, brightens its edge and reflections, and its neighbours move apart.
- **Mobile:** the same five 3D cards form a stacked deck. The selected card comes forward. Tap a card to open it, or use the horizontal project index below the deck.
- **Click / tap:** the selected card moves forward to the centre, turns front-facing and expands to fill the viewport. The case file then fades in. Closing with `[ CLOSE ]` or `Escape` reverses the motion and returns every card to its place. Other cards cannot be activated during the transition.
- **Keyboard:** every card has a real button in the project index. Focus or hover a tab to lift its card; press Enter to open the case file. Focus returns to the trigger after closing.

## Edit project content

Open **`projects.js`**. The deck cards and every case file are generated from the same list, in `order`. Each entry supports:

| Field | Purpose |
| --- | --- |
| `id`, `order` | Unique id and display position (1 = first card). |
| `name`, `lower`, `tagline` | Card wordmark, keep-lowercase flag (for `focusknob.`), and the serif italic line. |
| `category`, `year` | Editorial metadata. `year: null` shows `[ ADD YEAR ]`. |
| `description` | One-line factual summary, also used as the lead when `overview` is missing. |
| `overview`, `motivation` | Long-form copy. `null` shows a designed placeholder. |
| `features` | Array of strings. Items like `[ ADD FEATURE ]` show as dashed placeholders. |
| `technologies` | Array of names. An empty array shows placeholder chips. |
| `process` | `[{ title, text }]`. An empty array shows the three placeholder steps. |
| `thumbnail` | Image path for the card face, or `null` for the typographic face. |
| `heroImage` | Image path for the large detail image, or `null` for the placeholder. |
| `screenshots` | `[{ src, alt }]` or plain paths. Empty shows two designed placeholders. |
| `github`, `liveDemo` | URLs, or `null` for `[ ADD GITHUB LINK ]` / `[ ADD LIVE DEMO LINK ]`. |
| `accent` | Small spectral accent used on that card's edge. |

Put real images in `assets/` (or `public/`); the build copies them into `dist/`. No screenshots, technologies, links, years or results have been invented — missing content is shown as a placeholder.

Other editable data in `index.html`: `SKILLS`, `INTERESTS`, `CONTACT_LINKS`, `SCENES`, `DEFAULT_PROCESS` and the portrait placeholder.

## Art direction

- Background `#000000`, white type, clear glass, restrained orange / violet / blue refraction only.
- Layout: content max-width 1100px, generous negative space, asymmetric editorial columns, thin separators, no boxed project grid or dashboard panels.
- Display face: Inter Tight 900 (800 for secondary names). Editorial face: Cormorant Garamond 500 roman and italic. Technical labels: IBM Plex Mono.
- Hero typography: "ANSH KAMKAR" is flat, 2D white HTML type in Bodoni Moda (weight 500) on pure black, fitted to almost the full viewport width on one line on tablet and desktop. On small screens it becomes two centred lines (ANSH above KAMKAR). Letters appear with a slow, soft fade-and-rise stagger. Nothing overlaps the name.
- The hero has no 3D object, no beam and no photo. The WebGL canvas starts empty in the opening scene. The glass playing-card object (clear glass slab with chrome rim and hairline frame) is still used in the Introduction, About portrait slot and Contact sections.
- The cursor drives a white point light plus faint warm and cool companion lights. The pointer tilts the glass deck and the glass object in the later scenes.
- Scene transitions blend through one fixed WebGL canvas. Rendering pauses while the case file or mobile menu is open, and when the tab is hidden.

## Accessibility and responsiveness

- Keyboard navigable header, menu, deck index, case file and footer. `Escape` closes the menu and the case file; focus returns to the trigger after closing.
- The case file uses a real `<dialog>` with a sticky close bar, a visible close button and `Escape` support.
- Mobile keeps the 3D deck as a stacked, tappable deck and adds a horizontally scrollable project index. Tablet uses the overlapping fan with lower-detail card geometry.
- Mobile hides mouse-only decoration, reduces geometry segments, caps device pixel ratio at 1.5 (desktop at 2).
- `prefers-reduced-motion` removes reveals, autonomous rotation, floating, the cursor aura and smooth scrolling, and shortens the card transition.

## Build and publish

```sh
bun run build      # copies index.html and projects.js (+ optional assets/ or public/) into dist/
bun run preview    # serves dist/ on port 3000
```

There is no bundling. `deploy.json` and `worker/index.js` serve `dist/` through Freebuff Sites when published; any static host can serve `dist/` as-is.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | The complete site: markup, CSS, interface logic and the WebGL scene |
| `projects.js` | Editable project data for the deck cards and case files |
| `server.mjs` | Zero-dependency static dev/preview server |
| `scripts/build.mjs` | Copies the site and optional assets into `dist/` |
| `worker/index.js`, `deploy.json` | Freebuff Sites static asset worker |
