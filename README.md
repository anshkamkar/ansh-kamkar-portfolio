# Ansh Kamkar — Editorial Digital Portfolio

A single-page interactive portfolio with a private content manager at `/admin`: a giant editorial serif name (Bodoni Moda) on pure black, an organic liquid blob that lives only on that name, a data-driven fan of physical glass project cards, and an editorial case-file view for each project. Built with plain HTML, CSS and JavaScript plus Three.js r170 through an import map. The Cloudflare Worker in `worker/index.js` serves content from D1 and files from R2.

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

## Hero and liquid blob

- `ANSH KAMKAR` is flat, warm-white (`#f5f4f0`) Bodoni Moda on pure black, fitted to almost the full viewport width on one line on tablet and desktop. On screens under 760px it becomes two centred lines: ANSH above KAMKAR.
- Supporting copy is practical: role at top left, a short italic note at top right, a short italic line at bottom left and a scroll cue at bottom right.
- The liquid blob is the only optical effect on the hero name. A short chain of spring-driven metaballs forms one viscous, asymmetric shape under the pointer. The trailing nodes lag behind the head, so fast movement stretches and bends the body, and it contracts again when the pointer stops or turns.
- A small WebGL canvas over the name draws the blob from a metaball field with soft warp ripples. Inside the blob it bends a raster copy of the name, adds thin chromatic edges, silver and violet rim light, and flips letters to black on a bright crest. Outside the blob the canvas is transparent. The blob fades and shrinks when the pointer leaves the name.
- It is disabled on touch/coarse pointers, under 760px, and with `prefers-reduced-motion`. Without WebGL the static name stays in place. The original name never moves and stays readable to assistive technology.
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

## Admin CMS (`/admin`)

Open `https://akamkar.freebuff.site/admin` to manage the site. The admin is private, separate from the public navigation, and is not linked from the public site.

- **Storage:** D1 database (`env.DB`) holds projects, project sections, project-media links, media assets, skills, education, experience, interests, settings, the admin user, sessions and login attempts. The five original projects are seeded on first run. R2 (`env.FILES`) holds uploaded images and videos; the database stores only keys and URLs.
- **First-time setup:** save a long random value as the secret `ADMIN_SETUP_KEY` in the Sites panel (production environment). Open `/admin`, enter the same value as the setup key, and choose an administrator password of at least 10 characters. The setup form closes permanently after the first administrator exists. No default password exists.
- **Authentication:** the Worker hashes passwords with PBKDF2-SHA256 (210,000 iterations, random salt). Login sessions use a random token stored hashed in D1, an HTTP-only `SameSite=Strict` cookie with `Secure`, and a 12-hour expiry. Invalid logins are rate limited (8 attempts per 15 minutes per IP). Every `/api/admin/*` route checks the session and same-origin writes. Changing the password signs out other sessions.
- **Dashboard:** Overview (published, draft, total and media counts, recently edited content, backup export), Projects (create, read, update, delete, draft/publish, preview draft, drag-and-drop order, thumbnails, hero image, gallery uploads and ordering, process steps, extra content sections, links), About Me and interests, Skills & Technologies, Education & Experience, Media Library (upload, search, rename, copy URL, safe delete, reuse), Website Settings (title, hero name and supporting text, intro, contact links, footer, navigation visibility) and change password.
- **Media files:** JPG, PNG, WebP, GIF, AVIF up to 8 MB and MP4/WebM up to 25 MB. Files are served from `/media/<file>` with long-lived cache headers and range support for video. Deleting a file is refused while any project uses it; deleting a project never deletes files shared with other projects.
- **Publishing:** saving a draft keeps it off the public site. Publishing writes it to D1 and the public site shows it on the next content fetch, with no redeploy. Admin preview opens `/?preview=<project-id>` in a new tab; only a signed-in admin sees the draft there.
- **Public content:** `GET /api/public/content` returns published projects (in saved order), published skills and interests, education and experience, contact links and site settings. `index.html` applies this to the DOM, the Three.js deck and the case files. If the API is unavailable, the bundled fallback data is used.
- **Deck size:** the Three.js deck builds a card for every published project. With more than five projects the fan compresses its spacing and recedes further so every card stays on screen.

### Fallback content and legacy fields

`projects.js` remains the bundled fallback and seed reference for the five original projects. After the first run, the database is the source of truth for public content. `DEFAULT_PROCESS` and the case-file placeholders stay in `index.html` for missing optional fields.

## Project field reference

Each project record in the CMS supports:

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

In the CMS, uploads go to R2 through the Media Library. No screenshots, technologies, links, years or results have been invented — missing content is shown as a placeholder in the case file.

## Art direction

- Background `#000000`, warm-white type (`#f5f4f0` / `#ffffff`), restrained neutral greys, and spectral colour only where it shows an interaction or a glass edge: orange `#ff7a2e`, violet `#8b6cff`, blue `#4f8cff`.
- Display face: Inter Tight 900 (800 for secondary names). Editorial face: Bodoni Moda for the hero name and blob; Cormorant Garamond 500 roman and italic for supporting phrases and long-form copy. Technical labels: IBM Plex Mono, used sparingly.
- Sections are editorial, not boxed: thin rules, generous spacing, asymmetric columns, no dashboard panels and no placeholder imagery.
- About is a two-column editorial composition: a sticky statement on the left; education, university, interests and areas of practice on the right. No portrait placeholder.
- Contact is a short closing section with the headline, one lead line and the real contact links.
- Decorative bracketed labels and technical annotations were removed. Bracketed text remains only where project data is still missing inside a case file.

## Accessibility and responsiveness

- Keyboard navigable header, menu, deck index, case file and footer. `Escape` closes the menu and the case file; focus returns to the trigger after closing.
- The case file uses a real `<dialog>` with a sticky close bar, a visible close button and `Escape` support.
- Mobile keeps the fanned deck in a touch-friendly form and adds a horizontally scrollable project index. Tablet and phone use lower-detail glass geometry.
- Mobile hides mouse-only decoration, reduces geometry segments, caps device pixel ratio at 1.5 (desktop at 2).
- `prefers-reduced-motion` removes reveals, autonomous floating, the liquid blob and smooth scrolling, and shortens the card transition.

## Build and publish

```sh
npm run build      # copies index.html, projects.js, admin.html, admin.css, admin.js (+ optional assets/ or public/) into dist/
npm run preview    # serves dist/ on port 3000 (static only, no API locally)
```

There is no bundling. `deploy.json` and `worker/index.js` serve `dist/` through Freebuff Sites when published. The Worker handles `/admin`, `/api/*` and `/media/*`; all other paths are served from `dist/`.

Local full-stack test: add a temporary Wrangler config with `main: worker/index.js`, `assets.directory: ./dist`, `assets.binding: ASSETS`, a local D1 binding `DB`, a local R2 binding `FILES`, and a local `vars.ADMIN_SETUP_KEY`; then run `npx wrangler dev --local` and use the local URL. Do not commit local test keys or Wrangler state (`.wrangler/` is ignored).

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | The complete public site: markup, CSS, CMS content loader, hero blob shader and the WebGL deck |
| `admin.html`, `admin.css`, `admin.js` | Private admin CMS interface served at `/admin` |
| `projects.js` | Bundled fallback and seed reference for the original five projects |
| `server.mjs` | Zero-dependency static dev/preview server |
| `scripts/build.mjs` | Copies the site and admin files (+ optional assets/) into `dist/` |
| `worker/index.js`, `deploy.json` | Cloudflare Worker: D1/R2 CMS API, admin auth, media serving, static assets |
