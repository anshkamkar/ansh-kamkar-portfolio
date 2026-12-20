# Ansh Kamkar — Editorial Digital Portfolio

A single-page interactive portfolio: a giant editorial serif name (Bodoni Moda) on pure black, a small liquid lens that lives only on that name, a fanned deck of five physical glass project cards, and an editorial case-file view for each project. Built with plain HTML, CSS and JavaScript plus Three.js r170 through an import map.

Everything for the page lives in **`index.html`**. All project content lives in **`projects.js`**.

## Run locally

```sh
bun run dev        # or: npm run dev  /  node server.mjs
```

Open <http://localhost:3000>. No install or build step is required. `server.mjs` is a tiny static file server with no dependencies.

The browser needs internet access for:

- Three.js r170, loaded through the import map in `<head>` from jsDelivr.
- Bodoni Moda (roman + italic), Inter Tight (800/900), Cormorant Garamond (roman + italic) and IBM Plex Mono, loaded from Google Fonts.

The hero name is flat HTML typography, so it stays visible even if WebGL is unavailable. In that case the project index below the deck still opens the case files.

## Hero and liquid lens

- `ANSH KAMKAR` is flat, warm-white (`#f5f4f0`) Bodoni Moda on pure black, fitted to almost the full viewport width on one line on tablet and desktop. On screens under 760px it becomes two centred lines: ANSH above KAMKAR.
- Supporting copy is practical: role at top left, a short italic note at top right, a short italic line at bottom left and a scroll cue at bottom right.
- The liquid lens is the only optical effect on the hero name. It is a circular glass layer that follows a fine pointer while the pointer is over the name. Inside it, a magnified copy of the name is displaced by a static SVG turbulence filter (`#hero-liquid`), with a small inverted highlight and a soft specular sheen.
- The lens fades out when the pointer leaves the name. It is disabled on touch/coarse pointers, under 760px, and with `prefers-reduced-motion`. The original name never moves and stays readable to assistive technology.
- The hero has no 3D object, beam, spotlight, photograph or placeholder image.

## Project deck

The Selected Work section is the only place with the physical glass playing-card look. Five dark glass cards sit in a fan: one central card (project 03, focusknob.) with two cards to the left and two to the right. The deck is full-bleed and sized to fill most of the viewport.

Each card is a separate Three.js object with:

- an extruded rounded slab in smoky dark glass, with real thickness and bevelled edges;
- a thin polished chrome rim;
- a canvas face with a fine diamond crosshatch, a chrome-bordered diamond number plate, and flat project number, name and description;
- a thin spectral edge loop and inner keyline that travel orange → violet → blue → white → accent;
- a clear-glass sheen layer that catches studio strip lights.

Interaction:

- **Hover (desktop):** raycasting finds the card under the pointer. It lifts toward the viewer, scales up, tilts toward the cursor, brightens its rim and edges, and its lower panel changes to show the category, tagline and an open cue. Neighbouring cards move aside.
- **Click / tap:** the chosen card moves forward to the centre, turns front-facing and expands to fill the viewport. The case file then fades in. `[ CLOSE ]` or `Escape` reverses the motion and returns every card to its place. Cards cannot be activated during the transition.
- **Keyboard:** every card has a real button in the project index. Focus or hover a tab to lift its card; press Enter to open the case file. Focus returns to the trigger after closing.
- **Compact screens (under 900px):** the same fan is kept, but the cards overlap more and the outer two tuck past the screen edges. One card is about 62% of the screen width. Tap any card to open it.

The WebGL scene contains only the deck. It uses a white key light, a cool rim light and a low-intensity studio environment with softbox strips. There are no cursor lights, coloured spotlights, floating cards or other 3D objects in later sections. Rendering pauses while the case file or mobile menu is open, and when the tab is hidden.

## Edit project content

Open **`projects.js`**. The deck cards and every case file are generated from the same list, in `order`. Changing a name, description, screenshots, technologies or links does not require changing the deck code. Each entry supports:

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

Put real images in `assets/` (or `public/`); the build copies them into `dist/`. No screenshots, technologies, links, years or results have been invented — missing content is shown as a placeholder in the case file.

Other editable data in `index.html`: `SKILLS`, `INTERESTS`, `CONTACT_LINKS`, `SCENES` and `DEFAULT_PROCESS`.

## Art direction

- Background `#000000`, warm-white type (`#f5f4f0` / `#ffffff`), restrained neutral greys, and spectral colour only where it shows an interaction or a glass edge: orange `#ff7a2e`, violet `#8b6cff`, blue `#4f8cff`.
- Display face: Inter Tight 900 (800 for secondary names). Editorial face: Bodoni Moda for the hero name and lens; Cormorant Garamond 500 roman and italic for supporting phrases and long-form copy. Technical labels: IBM Plex Mono, used sparingly.
- Sections are editorial, not boxed: thin rules, generous spacing, asymmetric columns, no dashboard panels and no placeholder imagery.
- About is a two-column editorial composition: a sticky statement on the left; education, university, interests and areas of practice on the right. No portrait placeholder.
- Contact is a short closing section with the headline, one lead line and the real contact links.
- Decorative bracketed labels and technical annotations were removed. Bracketed text remains only where project data is still missing inside a case file.

## Accessibility and responsiveness

- Keyboard navigable header, menu, deck index, case file and footer. `Escape` closes the menu and the case file; focus returns to the trigger after closing.
- The case file uses a real `<dialog>` with a sticky close bar, a visible close button and `Escape` support.
- Mobile keeps the fanned deck in a touch-friendly form and adds a horizontally scrollable project index. Tablet and phone use lower-detail glass geometry.
- Mobile hides mouse-only decoration, reduces geometry segments, caps device pixel ratio at 1.5 (desktop at 2).
- `prefers-reduced-motion` removes reveals, autonomous floating, the liquid lens and smooth scrolling, and shortens the card transition.

## Build and publish

```sh
bun run build      # copies index.html and projects.js (+ optional assets/ or public/) into dist/
bun run preview    # serves dist/ on port 3000
```

There is no bundling. `deploy.json` and `worker/index.js` serve `dist/` through Freebuff Sites when published; any static host can serve `dist/` as-is.

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | The complete site: markup, CSS, interface logic, hero lens and the WebGL deck |
| `projects.js` | Editable project data for the deck cards and case files |
| `server.mjs` | Zero-dependency static dev/preview server |
| `scripts/build.mjs` | Copies the site and optional assets into `dist/` |
| `worker/index.js`, `deploy.json` | Freebuff Sites static asset worker |
