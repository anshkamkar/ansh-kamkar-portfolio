# Security notes — Ansh Kamkar portfolio

This page covers the security model for the public site and the private CMS at `/admin`. It is a practical baseline for a personal portfolio, not a guarantee. Re-run `node scripts/security-test.mjs` after backend changes.

## Architecture

- **Public site:** static files from `dist/` (plain HTML, CSS, JS, no bundler, no npm runtime dependencies). External requests are limited to Google Fonts.
- **Admin UI:** static `/admin` page (`admin.html`, `admin.js`, `admin.css`). All permission checks happen in the Worker API, never in the browser.
- **Backend:** one Cloudflare Worker (`worker/index.js`) with three bindings: `DB` (D1), `FILES` (R2) and `ASSETS` (static files). The only secret is `ADMIN_SETUP_KEY`.
- **Auth:** one administrator account (`admin_users.id = 1`, enforced by a table constraint). No API exists for creating more admins or changing roles. Optional TOTP two-factor authentication with hashed single-use recovery codes.
- **Sessions:** random 256-bit token in a `__Host-ak_admin` cookie (`HttpOnly; Secure; SameSite=Strict; Path=/`). Only the SHA-256 hash of the token is stored. Absolute lifetime: 12 hours.

## Controls now in place

- **Security headers on every Worker response:** HSTS (1 year, includeSubDomains), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (camera, microphone, geolocation, payment, USB and motion sensors disabled), `Cross-Origin-Opener-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`.
- **Content Security Policy:** the public page uses `script-src 'self'` plus SHA-256 hashes of its inline scripts (no `unsafe-inline`, no `unsafe-eval` in scripts). The admin page uses `script-src 'self'` only. Both use `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`, `object-src 'none'` and `upgrade-insecure-requests`. Inline styles remain allowed because the layout uses style attributes.
- **CSRF:** state-changing `/api/admin/*` requests must be same-origin, using `Sec-Fetch-Site` and/or a matching `Origin` header. JSON endpoints also require `Content-Type: application/json`, which HTML forms cannot send. Cookies are `SameSite=Strict`.
- **Rate limits (D1-backed, 15-minute window):** login 8 failures per IP and 60 globally; first-time setup 5 per IP and 30 globally; change-password 8 per IP. Responses use HTTP 429 with `Retry-After`.
- **Passwords:** PBKDF2-SHA256, 100,000 iterations (the Workers maximum), 16-byte random salt, constant-time comparison. New or changed passwords need 12–200 characters and at least three of lowercase, uppercase, numbers and symbols. Existing weaker passwords still log in, so change them.
- **Two-factor auth:** TOTP (SHA-1, 30 s, 6 digits) with ±1 step tolerance and replay protection. Enrolment must be confirmed with a valid code before it is enabled. Eight single-use recovery codes are shown once and stored only as hashes. Login and MFA failures count toward the same rate limit.
- **Uploads:** allowed types are JPG, PNG, WebP, GIF, AVIF (8 MB) and MP4, WebM (25 MB). The Worker checks magic bytes and requires the content to match the declared type. Stored MIME type and extension come from the detected format. SVG, HTML and other types are rejected. Files are stored under random names (`media/m-<16 hex>.<ext>`).
- **Media access:** `/media/<key>` only serves a file when it is attached to a published project. Draft and unused files return 404 to visitors and are served only to a signed-in admin (`private, no-store`). Media responses use `nosniff` and a sandboxed `Content-Security-Policy`.
- **Data handling:** all SQL uses bound parameters. Project IDs and media IDs are validated. Accent colours must be `#rrggbb`; URLs must be `http(s):` or `mailto:`. JSON request bodies are capped at 512 KB. Project writes overwrite the whole record, so there is no partial-update IDOR. Public content only returns published projects and never returns credentials or draft rows.
- **Output safety:** the public site and admin UI escape CMS text before inserting HTML. The public site also rejects non-`http(s):`/`mailto:` contact links in the browser.
- **Errors and logging:** API errors return short generic messages. Stack traces go only to Worker logs. Login failures, rate limits, setup, password changes, MFA changes, project/content edits, uploads, deletions and exports are written to the admin-only `security_log` table (kept 30 days) and shown under Overview → Security activity. Failures also log to Worker console/observability.
- **Admin page protections:** `/admin` is `no-store`, `noindex, nofollow`; `/robots.txt` disallows `/admin`; `admin.js`/`admin.css` are `no-store`; admin responses carry `X-Robots-Tag: noindex`.
- **Backups:** the existing `/api/admin/export` JSON backup (projects, site content, media metadata) is retained and now logged.

## Tests actually run

`node scripts/security-test.mjs` runs the real `worker/index.js` against a real in-memory SQLite database (`node:sqlite`), a mock R2 bucket and the built static files. Latest run: **130 passed, 0 failed**. It covers:

- headers, CSP hashes and absence of unsafe script sources on `/`, `/admin`, `/admin.js`, `/projects.js`, `/robots.txt`
- unauthenticated access to every admin API route (401) and non-GET public API (404)
- CSRF guards: missing origin headers, cross-origin, form content types, malformed JSON
- setup key brute-force lockout, weak password rejection, single-admin lock, duplicate-setup block
- cookie flags, hashed session storage, expired session deletion, logout invalidation, password-change session rotation
- login brute-force lockout, change-password lockout, old password rejection
- upload rejection of HTML-as-PNG, SVG, MIME mismatch, empty files; valid PNG success; path traversal 404
- media privacy: unused/draft media 404 publicly, admin-only access, public after publish, private again after project deletion, range requests
- `javascript:` URL stripping in projects and contact links, SQL injection attempts, unknown route handling
- MFA: enrolment, wrong code, required code on login, TOTP replay rejection, recovery code login and single use, disable flow
- audit log actions present and free of passwords/tokens; backup export structure

Browser check with the same CSP served through `server.mjs`: the public page loads fonts, inline scripts and the sunburst (5 project rays) with no CSP violations; `/admin` renders and loads its script with no CSP violations. One local 404 is expected because the static dev server has no API.

**Not verified here:** live Cloudflare D1/R2 behaviour, real password hashing timing on Cloudflare (only correctness in Node), Cloudflare dashboard alerts/WAF, full backup restore into production D1/R2, and any external penetration test. Do not treat this as a third-party security audit.

## Manual actions required in Freebuff / Cloudflare

1. In Freebuff → Settings → Project settings → Secrets, set `ADMIN_SETUP_KEY` for **Production only** with a long random value (32+ characters). Do not reuse it anywhere else. Do not use production secrets in Preview.
2. Deploy, open `https://<your-domain>/admin`, and create the administrator with a strong, unique password (password manager, 16+ characters).
3. In **Website Settings**, enable **Two-Factor Authentication**, save the recovery codes offline (password manager or printed), then sign out and test a login with the authenticator code.
4. After setup, **remove `ADMIN_SETUP_KEY` from production secrets** and redeploy. The setup endpoint is already locked after the first admin, and removing the key removes a bypass path if the database is ever emptied.
5. If `GITHUB_TOKEN` or any other credential was ever pasted into chat, a file, or a commit, rotate it at the provider. `.env.local` is gitignored; never commit `.env*` files.
6. Confirm the custom domain redirects HTTP to HTTPS and that Cloudflare SSL/TLS mode is Full (strict). HSTS is sent by the Worker; only submit the domain to the HSTS preload list after every subdomain supports HTTPS.
7. Turn on Cloudflare alerts/notifications for Worker errors and unusual traffic if your plan supports them. Worker logs contain `security-event` lines for failed auth. The in-app **Security activity** list shows the last events stored in D1.
8. Set up backups (below). Cloudflare D1 Time Travel covers point-in-time restore for the retention window of your plan. Keep periodic JSON exports and R2 copies.
9. If you enable Cloudflare Web Analytics on the domain, its injected script will be blocked by the current CSP. Add its script origin to `script-src` only if you really want it.
10. Optional but recommended: add a Cloudflare WAF rule / rate limit for `/api/` and `/admin` at the edge. The app has its own login limits, but edge rules reduce load and cover the public content endpoint.

## Backups and restore

- **Automatic:** D1 Time Travel lets you restore to a timestamp (Cloudflare dashboard → D1 → Time Travel, or `wrangler d1 time-travel restore`). Check the retained window for your plan and test a restore into a scratch database first.
- **Content export:** Admin → Overview → **Export content backup**. It downloads projects, sections, settings/about, skills, interests, education, experience and media metadata as JSON. Treat it as sensitive (it contains unpublished drafts).
- **R2 media:** periodically copy the bucket to a backup location, for example `npx wrangler r2 object get` per key from the export, or `rclone sync` / a Cloudflare R2 backup tool. The JSON export does not contain the image/video bytes.
- **D1 export:** `npx wrangler d1 export <database-name> --remote --output backup.sql` for a full SQL dump including password hashes, sessions and the audit log. Store it encrypted/private.
- **Restore drill:** create a scratch D1 database, import the SQL dump (`npx wrangler d1 execute <scratch-db> --file backup.sql --remote`), confirm project and settings row counts, then restore the R2 objects and point a staging Worker at the scratch database. Only repeat against production after the drill succeeds. The JSON export structure was validated by the test suite, but a production D1/R2 restore has **not** been performed here.

## Incident response (suspected compromise)

1. **Cut off access:** change the admin password (this revokes every session and starts a new one) or, if locked out, delete all rows from `sessions` in D1 and remove `admin_mfa` so you can re-enrol after recovery. Remove or rotate `ADMIN_SETUP_KEY`.
2. **Protect the account:** rotate the admin password and, if MFA may be compromised, disable and re-enrol TOTP; regenerate recovery codes. Check the authenticator device.
3. **Rotate other credentials:** GitHub token, Cloudflare API tokens, email account password, any third-party keys. Check linked accounts for unexpected sessions.
4. **Review activity:** read Overview → Security activity and `SELECT at, ip, action, detail, ok FROM security_log ORDER BY at DESC`. Check D1 for projects/media changes and unpublished drafts.
5. **Restore if needed:** use D1 Time Travel or the SQL dump, restore R2 media, and republish. Verify the public site content.
6. **Post-incident:** remove unknown admins (there should only be id `1`), check `admin_users`, `sessions`, `login_attempts`, and re-run the test suite after any code change.

## Production deployment checklist

- [ ] `npm run build` passes; `node --check worker/index.js` and `node --check admin.js` pass.
- [ ] `node scripts/security-test.mjs` passes (130 checks at time of writing).
- [ ] `ADMIN_SETUP_KEY` exists only in production secrets, is long/random, and is removed after admin creation.
- [ ] Production and Preview secrets are separate; no production credentials in Preview.
- [ ] Admin account created with a strong unique password; 2FA enabled; recovery codes stored offline.
- [ ] `/admin` requires login; every `/api/admin/*` request without a session returns 401.
- [ ] Public site works over HTTPS; security headers present (`strict-transport-security`, `content-security-policy`, `x-content-type-options`, `x-frame-options`, `referrer-policy`).
- [ ] Google Fonts and the sunburst/hero interactions still work under CSP.
- [ ] A test upload with a wrong file type is rejected; a valid image uploads and is private until its project is published.
- [ ] Backup export works; D1 Time Travel / R2 backup method chosen and tested in a scratch environment.
- [ ] Admin URL is not linked from the public site and is blocked in `robots.txt`; admin responses carry `noindex`.
