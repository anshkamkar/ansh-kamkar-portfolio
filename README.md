# Ansh Kamkar — Editorial Portfolio

A single-page interactive portfolio for Ansh Kamkar, with a private content manager at `/admin`. The public site is plain HTML, CSS and JavaScript with no build step and no third-party JavaScript. The Cloudflare Worker in `worker/index.js` serves content from D1 and media from R2.

Everything for the public page lives in **`index.html`**. Bundled fallback project data lives in **`projects.js`**. Security notes, manual dashboard actions and the production checklist are in **[SECURITY.md](SECURITY.md)**.

## Run locally

```sh
npm run dev        # or: node server.mjs
```

Open <http://localhost:3000>. No install is required. `server.mjs` is a zero-dependency static server. It also applies the same security headers and CSP as the Worker, and maps `/admin` to `admin.html`, so you can test the pages locally. The local static server has no D1, R2 or API routes; the public page falls back to `projects.js` and the admin page shows its offline message.

The browser loads fonts from Google Fonts:

- Bodoni Moda (hero name and editorial accents)
- Instrument Serif italic (serif accent words and short statements)
- Inter Tight (primary sans-serif: navigation, paragraphs, project names, metadata, UI)

## Visual direction

- Deep black page with warm-white type, thin rules and no boxed dashboard cards. The hero is an ivory (`#f5f4f0`) panel with the giant `ANSH KAMKAR` name in Bodoni Moda.
- Typography is mostly sans-serif (Inter Tight). Instrument Serif italic and Bodoni Moda are used sparingly as accents in headlines, the About profile and selected project titles.
- Sections use responsive side padding and about 93% of the viewport width on desktop. Paragraphs keep a comfortable reading width.
- Spectral colour appears only in the selected project's icon and radial glow (orange `#ff7a2e`, violet `#8b6cff`, blue `#4f8cff`, warm accents). There are no blue/pink/purple page gradients and no monospace on the public site.

## Sections and interactions

### Hero

- `ANSH KAMKAR` is fitted to the viewport (one line on desktop/tablet, two centred lines under 760px). Role text sits top left, an italic note top right, the tagline bottom left and a scroll cue bottom right.
- On desktop with a fine pointer, a WebGL liquid blob follows the pointer over the name inside the hero only. It samples a raster copy of the hero typography and inverts the colours under the liquid.
- On scroll, a second WebGL layer paints an organic ink spill that flips the hero from ivory to black and switches the header to light text. Without WebGL, or on mobile/touch, a CSS dark fallback is used.
- The hero intro has no 3D object or placeholder image.

### Introduction — What drives me

- A short label, a large sans-serif statement with one serif italic line, a lead paragraph and an italic side note. It covers curiosity about technology, experimenting, building independently and turning ideas into working experiences.

### Selected Work — radial sunburst

- Projects are arranged as a radial typographic sunburst above a centred app icon. Project names are large sans-serif buttons; the active project name appears in the centre with its category, tagline and an icon or serif monogram.
- **Natural scroll:** the work track has a scroll runway. Scrolling rotates the sunburst continuously and sets the active project; there is no scroll snapping or scroll lock.
- **Hover/focus (desktop):** the hovered project name grows, bolds, lifts outward and brightens. There is no glow or coloured outline on the text.
- **Click/tap:** clicking the active project title or the centre icon opens its case file with a diagonal "zipper" transition. Clicking another project rotates it active and scrolls to it.
- **Keyboard:** every project is a real button. Inactive rays are removed from the tab order; the active ray and centre button open the case file. `Escape` closes it and focus returns to the trigger.
- With more projects, the ray size and spacing scale down and the scroll runway grows so every project remains reachable.

### About — Who am I?

- A large typographic composition of sans-serif and serif italic words, followed by an italic kicker, a personal profile paragraph and the single line "I learn best by building."
- The profile uses only confirmed facts: B.Tech AI & ML student at MIT ADT University, machine learning and software development, self-built iOS apps with SwiftUI/Xcode, UI/UX, creative technology, interactive experiences, 3D, Figma/Blender, C++/Java/Python.
- Interests and areas of practice are shown once, as flowing inline lists with typographic separators.

### Contact and footer

- Closing headline with a serif italic word, sans-serif lead and note, and the real contact links from the CMS. Footer with brand, copyright line and back-to-top link.

### Case file

- A `<dialog>` with a sticky close bar, title (Bodoni Moda), italic serif tagline, category/year metadata, hero image or placeholder, overview, motivation, optional problem/challenges/notes, features, technology chips, development process, extra sections, additional screens and links.
- Body text is sans-serif. Missing optional content shows a simple placeholder instead of invented data. Images use lazy loading; videos use `preload="metadata"`.

## Performance and accessibility

- Rendering is demand-driven. A single `requestAnimationFrame` loop runs only while the loader, a scroll-linked sunburst rotation, pointer tilt, the hero liquid or the case-file transition is active. At rest no frame is pending, and frames stop when the tab is hidden.
- The hero liquid freezes when the pointer rests. The ink spill redraws only when scroll position changes.
- WebGL is disabled on phones, touch/coarse pointers and with `prefers-reduced-motion`; those visitors get the static typographic hero and CSS dark fallback.
- Canvas pixel ratio is capped at 1.5. There are no backdrop blur filters on the public page, no infinite decorative animations and no blend-mode grain overlay.
- Other motion uses CSS transforms/opacity and `IntersectionObserver` reveals.
- `prefers-reduced-motion` removes reveals, transitions, smooth scrolling, the hero liquid and ink spill.
- Keyboard navigation covers the header, mobile menu, project rays, centre button, case file and footer. Skip link, focus styles and screen-reader text for the hero name are included.

## Admin CMS (`/admin`)

Open `https://<your-domain>/admin` to manage the site. It is private, separate from public navigation and not linked from the public site.

- **Storage:** D1 (`env.DB`) stores projects, project sections, project-media links, media assets, skills, education, experience, interests, settings, the admin user, sessions, login attempts, MFA state and the security audit log. Five original projects are seeded on first run. R2 (`env.FILES`) stores uploaded images and videos; the database stores keys and metadata only.
- **First-time setup:** set a long random `ADMIN_SETUP_KEY` in the production environment secrets. Open `/admin`, enter that key as the setup key, and create the administrator password (at least 12 characters using three character types). The setup closes permanently after the first administrator exists. Remove the setup key secret after setup.
- **Authentication:** PBKDF2-SHA256 (100,000 iterations, the Workers maximum, random salt), constant-time comparison, hashed random session tokens, and a `__Host-ak_admin` cookie (`HttpOnly; Secure; SameSite=Strict; Path=/`) with a 12-hour expiry. Every `/api/admin/*` route verifies the session on the server. Writes require a same-origin browser signal and JSON content type for JSON routes.
- **Rate limiting and MFA:** login, first-time setup and password change are rate limited per IP (and globally for login/setup). Optional TOTP two-factor authentication can be enabled in Website Settings; it includes eight single-use hashed recovery codes and replay protection.
- **Dashboard:** Overview (counts, recently edited content, security activity, backup export), Projects (create, edit, delete, draft/publish, preview draft, drag-and-drop order, thumbnails, hero image, gallery, process steps, extra sections, links), About Me, Skills & Technologies, Education & Experience, Media Library (upload, search, rename, copy URL, safe delete), Website Settings (site text, contact links, navigation, change password, two-factor authentication).
- **Media files:** JPG, PNG, WebP, GIF, AVIF up to 8 MB and MP4/WebM up to 25 MB. The Worker checks the file signature and requires the content to match its declared type. Files are served from `/media/<key>` only when used by a published project; draft or unused files are visible only to a signed-in admin. Range requests work for video. Deleting a file is refused while any project uses it.
- **Publishing:** saving a draft keeps it off the public site. Publishing writes to D1 and the public site shows it on the next content fetch, with no redeploy. Admin preview opens `/?preview=<project-id>` in a new tab; only a signed-in admin sees the draft.
- **Public content:** `GET /api/public/content` returns published projects (in saved order), published skills and interests, education, experience, contact links and site settings. `index.html` applies this to the DOM, sunburst and case files. Legacy seeded copy for the Intro and About sections is ignored until edited in the CMS. If the API is unavailable, bundled fallback data is used.

### Fallback content and legacy fields

`projects.js` is the bundled fallback and seed reference for the five original projects. After the first run, the database is the source of truth. `DEFAULT_PROCESS` and the case-file placeholders in `index.html` cover missing optional fields.

## Project field reference

| Field | Purpose |
| --- | --- |
| `id`, `order` | Unique id and display position. |
| `name`, `lower`, `tagline` | Project name, keep-lowercase flag (for `focusknob.`), and italic serif line. |
| `category`, `year` | Metadata. Missing year shows "Not set" in the case file. |
| `description` | One-line factual summary; used as overview when `overview` is empty. |
| `overview`, `motivation` | Long-form copy; empty fields show a placeholder sentence. |
| `problem`, `challenges`, `notes` | Optional case-file sections. |
| `features` | Array of strings. Empty shows placeholder text. |
| `technologies` | Array of names. Empty shows placeholder text. |
| `process` | `[{ title, text }]`. Empty shows the three default steps. |
| `thumbnail` | Media key for the sunburst icon and case icon, or empty for a serif monogram. |
| `heroImage` | Media key for the case hero image, or empty for a placeholder. |
| `screenshots` / gallery | Project gallery of images/videos (`{ src, alt }` or paths). |
| `sections` | Extra `{ title, body }` case-file sections. |
| `github`, `liveDemo` | `http(s):` URLs; other schemes are stripped on save. |
| `extraLinks` | Extra `{ label, url }` links. |
| `accent` | `#rrggbb` accent for the icon/glow. |
| `status`, `featured`, `sortOrder` | Draft/published state, featured flag, order. |

In the CMS, uploads go to R2 through the Media Library. No screenshots, technologies, links, years or results have been invented; missing content is shown as a placeholder in the case file.

## Security

See [SECURITY.md](SECURITY.md) for the security model, backup/restore steps, incident response, manual dashboard actions and the production checklist. In short:

- Strict CSP with hashed inline scripts and self-only scripts, HSTS, `nosniff`, frame protection, referrer and permissions policies.
- Same-origin CSRF checks, JSON content-type checks, rate limits, audit logging, stronger passwords, optional TOTP MFA and session rotation.
- Upload content validation by file signature, published-only media access, parameterized SQL and output escaping.
- `node scripts/security-test.mjs` runs the Worker against an in-memory SQLite database and mock storage. Current result: 130 passed, 0 failed. It tests headers, auth, CSRF, rate limits, uploads, media privacy, MFA, audit log and backup export.

## Build and publish

```sh
npm run build      # copies index.html, projects.js, admin.html, admin.css, admin.js (+ optional assets/ or public/) into dist/
npm run preview    # serves dist/ on port 3000 (static only, no API locally)
```

There is no bundling. `deploy.json` and `worker/index.js` serve `dist/` through Freebuff Sites when published. The Worker handles `/admin`, `/api/*` and `/media/*`; other paths are served from `dist/`.

Local full-stack test: add a temporary Wrangler config with `main: worker/index.js`, `assets.directory: ./dist`, `assets.binding: ASSETS`, a local D1 binding `DB`, a local R2 binding `FILES`, and a local `vars.ADMIN_SETUP_KEY`; then run `npx wrangler dev --local`. Do not commit test keys or Wrangler state (`.wrangler/` is ignored).

## Files

| Path | Purpose |
| --- | --- |
| `index.html` | Complete public site: markup, CSS, CMS content loader, hero WebGL effects, sunburst, case-file renderer and demand-driven animation loop |
| `admin.html`, `admin.css`, `admin.js` | Private admin CMS interface served at `/admin` |
| `projects.js` | Bundled fallback and seed reference for the original five projects |
| `worker/index.js`, `deploy.json` | Cloudflare Worker: D1/R2 CMS API, admin auth, MFA, media serving, security headers, static assets |
| `server.mjs` | Zero-dependency static dev/preview server with security headers |
| `scripts/build.mjs` | Copies the site and admin files (+ optional assets/) into `dist/` |
| `scripts/security-test.mjs` | Local Worker security test harness using `node:sqlite` and mock R2/assets |
| `SECURITY.md` | Security model, manual actions, backups/restore, incident response and deployment checklist |
