// Local security test harness for worker/index.js.
// Runs the real Worker against a real in-memory SQLite database (node:sqlite)
// and mock R2 / static asset bindings. Not part of the public build.
import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';
import worker from '../worker/index.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const BASE = 'https://portfolio.test';
const SETUP_KEY = 'test-setup-key-4f8a1c93b7d2';
const STRONG = 'StrongPass!2345';
const STRONG2 = 'NewerStrong#6789';

const db = new DatabaseSync(':memory:');
const binds = (args) => args.map((v) => {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || typeof v === 'number' || typeof v === 'string' || v instanceof Uint8Array) return v;
  return String(v);
});
class Stmt {
  constructor(sql, args = []) { this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.sql, args); }
  first() { return db.prepare(this.sql).get(...binds(this.args)) ?? null; }
  all() { return { results: db.prepare(this.sql).all(...binds(this.args)) }; }
  run() {
    const r = db.prepare(this.sql).run(...binds(this.args));
    return { success: true, meta: { changes: Number(r.changes || 0), last_row_id: Number(r.lastInsertRowid || 0) } };
  }
}
const DB = {
  prepare(sql) { return new Stmt(sql); },
  async batch(stmts) { return stmts.map((s) => s.run()); },
};

const objects = new Map();
const FILES = {
  async put(key, buf, opts = {}) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    objects.set(key, { bytes, httpMetadata: opts.httpMetadata || {}, httpEtag: '"etag-' + createHash('sha256').update(bytes).digest('hex').slice(0, 12) + '"' });
    return { key };
  },
  async head(key) { const o = objects.get(key); return o ? { size: o.bytes.length, httpMetadata: o.httpMetadata } : null; },
  async get(key, opts = {}) {
    const o = objects.get(key);
    if (!o) return null;
    if (opts.range) {
      const { offset, length } = opts.range;
      return { body: o.bytes.slice(offset, offset + length), httpMetadata: o.httpMetadata, httpEtag: o.httpEtag };
    }
    return { body: o.bytes, httpMetadata: o.httpMetadata, httpEtag: o.httpEtag };
  },
  async delete(key) { objects.delete(key); },
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const ASSETS = {
  async fetch(request) {
    const p = new URL(request.url).pathname;
    const file = p === '/' ? 'index.html' : p === '/admin' || p === '/admin/' ? 'admin.html' : p.replace(/^\//, '');
    try {
      const data = await readFile(join(dist, file));
      return new Response(data, { status: 200, headers: { 'content-type': MIME[extname(file)] || 'application/octet-stream' } });
    } catch (_) {
      return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    }
  },
};

const env = { DB, FILES, ASSETS, ADMIN_SETUP_KEY: SETUP_KEY };

const results = [];
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) results.push({ name, ok: true });
  else { failed++; results.push({ name, ok: false, detail }); console.log('FAIL:', name, detail); }
}

function cookieFrom(res) {
  const raw = res.headers.get('set-cookie') || '';
  const m = raw.match(/__Host-ak_admin=([^;]*)/);
  return m ? { raw, token: m[1], header: `__Host-ak_admin=${m[1]}` } : { raw, token: '', header: '' };
}
function req(method, path, { body, cookie, ip = '10.0.0.5', headers = {}, origin = BASE, rawBody, contentType } = {}) {
  const h = new Headers(headers);
  if (ip) h.set('CF-Connecting-IP', ip);
  if (cookie) h.set('Cookie', cookie);
  if (method !== 'GET' && method !== 'HEAD') {
    if (origin !== null) {
      h.set('Origin', origin);
      h.set('Sec-Fetch-Site', origin === BASE ? 'same-origin' : 'cross-site');
    }
    if (rawBody !== undefined) {
      h.set('Content-Type', contentType || 'application/json');
    } else if (body !== undefined && !(body instanceof FormData)) {
      h.set('Content-Type', contentType || 'application/json');
      rawBody = JSON.stringify(body);
    }
  }
  return worker.fetch(new Request(BASE + path, { method, headers: h, body: rawBody !== undefined ? rawBody : body }), env);
}
const j = async (p) => { const r = await p; return { res: r, data: await r.json().catch(() => null) }; };
const nowSec = () => Math.floor(Date.now() / 1000);

// TOTP used by the test client (RFC 6238, SHA-1, 30 s, 6 digits)
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(text) {
  let bits = 0, value = 0; const out = [];
  for (const c of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = ((value << 5) | B32.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
function totp(secret, stepOffset = 0) {
  const step = Math.floor(Date.now() / 30000) + stepOffset;
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', b32decode(secret)).update(msg).digest();
  const off = mac[mac.length - 1] & 15;
  const code = (((mac[off] & 127) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3]) % 1000000;
  return String(code).padStart(6, '0');
}

/* ---------- 1. Public static headers and CSP ---------- */
{
  const res = await req('GET', '/', { ip: null });
  const csp = res.headers.get('content-security-policy') || '';
  const scriptSrc = (csp.match(/script-src([^;]*)/) || [])[1] || '';
  check('homepage 200', res.status === 200, 'status ' + res.status);
  check('homepage HSTS', /max-age=31536000/.test(res.headers.get('strict-transport-security') || ''));
  check('homepage XCTO nosniff', res.headers.get('x-content-type-options') === 'nosniff');
  check('homepage XFO DENY', res.headers.get('x-frame-options') === 'DENY');
  check('homepage frame-ancestors none', /frame-ancestors 'none'/.test(csp));
  check('homepage referrer policy', res.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
  check('homepage permissions policy', /camera=\(\)/.test(res.headers.get('permissions-policy') || ''));
  check('homepage CSP no unsafe script', !/unsafe-inline|unsafe-eval/.test(scriptSrc), scriptSrc);
  check('homepage no CORS wildcard', !res.headers.get('access-control-allow-origin'));
  const html = await res.text();
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m, inline = 0, matched = 0;
  while ((m = re.exec(html))) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    inline++;
    const hash = "'sha256-" + createHash('sha256').update(m[2], 'utf8').digest('base64') + "'";
    if (scriptSrc.includes(hash)) matched++;
  }
  check('every inline script hash present in CSP', inline > 0 && matched === inline, `${matched}/${inline}`);
  check('no importmap/jsdelivr left', !/cdn\.jsdelivr\.net|importmap/.test(html));

  const admin = await req('GET', '/admin', { ip: null });
  const acsp = admin.headers.get('content-security-policy') || '';
  check('admin 200 no-store', admin.status === 200 && admin.headers.get('cache-control') === 'no-store');
  check('admin CSP script-src self only', /script-src 'self'(;|$)/.test(acsp) && !/unsafe-inline/.test((acsp.match(/script-src([^;]*)/) || [])[1] || ''), acsp);
  check('admin CSP frame-ancestors none', /frame-ancestors 'none'/.test(acsp));
  check('admin noindex header', /noindex/.test(admin.headers.get('x-robots-tag') || ''));
  const adminJs = await req('GET', '/admin.js', { ip: null });
  check('admin.js no-store', adminJs.status === 200 && adminJs.headers.get('cache-control') === 'no-store' && adminJs.headers.get('x-content-type-options') === 'nosniff');
  const robots = await req('GET', '/robots.txt', { ip: null });
  check('robots disallows admin', /Disallow: \/admin/.test(await robots.text()));
  const proj = await req('GET', '/projects.js', { ip: null });
  check('static js has security headers', proj.status === 200 && proj.headers.get('x-content-type-options') === 'nosniff' && proj.headers.get('strict-transport-security'));
  const head = await req('HEAD', '/', { ip: null });
  check('HEAD / works with headers', head.status === 200 && head.headers.get('content-security-policy'));
}

/* ---------- 2. Unauthenticated access ---------- */
{
  const pub = await j(req('GET', '/api/public/content', { ip: null }));
  check('public content 200', pub.res.status === 200 && Array.isArray(pub.data.projects) && pub.data.projects.length === 5);
  check('public content no-store + nosniff', pub.res.headers.get('cache-control') === 'no-store' && pub.res.headers.get('x-content-type-options') === 'nosniff');
  check('public content has no credentials', !JSON.stringify(pub.data).match(/password_hash|token_hash|ADMIN_SETUP_KEY/i));
  const postPublic = await req('POST', '/api/public/content', { body: {}, ip: null });
  check('public API rejects non-GET', postPublic.status === 404);
  const paths = [
    ['GET', '/api/admin/site'], ['GET', '/api/admin/projects'], ['GET', '/api/admin/media'], ['GET', '/api/admin/overview'],
    ['GET', '/api/admin/mfa'], ['POST', '/api/admin/mfa/begin'], ['POST', '/api/admin/change-password'],
    ['POST', '/api/admin/projects'], ['PUT', '/api/admin/projects/ta-ding'], ['DELETE', '/api/admin/projects/ta-ding'],
    ['PUT', '/api/admin/site/settings'], ['POST', '/api/admin/media'], ['GET', '/api/admin/export'],
  ];
  for (const [method, path] of paths) {
    const r = await req(method, path, { body: method === 'GET' ? undefined : {}, ip: null });
    check(`unauth ${method} ${path} -> 401`, r.status === 401, 'status ' + r.status);
  }
  const status = await j(req('GET', '/api/admin/status', { ip: null }));
  check('status shows unconfigured and not authenticated', status.data.configured === false && status.data.authenticated === false && status.data.setupAvailable === true);
}

/* ---------- 3. Self-XSS/CSRF guards on login/setup + setup rate limit ---------- */
{
  const noOrigin = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: STRONG }, origin: null, ip: '10.0.0.11' }));
  check('setup without Origin/Sec-Fetch-Site -> 403', noOrigin.res.status === 403, 'status ' + noOrigin.res.status);
  const evil = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: STRONG }, origin: 'https://evil.example', ip: '10.0.0.11' }));
  check('setup cross-origin -> 403', evil.res.status === 403, 'status ' + evil.res.status);
  const form = await j(req('POST', '/api/admin/setup', { rawBody: 'setupKey=x', contentType: 'application/x-www-form-urlencoded', ip: '10.0.0.11' }));
  check('setup form content-type -> 415', form.res.status === 415, 'status ' + form.res.status);
  for (let i = 0; i < 5; i++) {
    const r = await j(req('POST', '/api/admin/setup', { body: { setupKey: 'wrong-' + i, password: STRONG }, ip: '10.0.0.9' }));
    if (i === 0) check('invalid setup key -> 403', r.res.status === 403, 'status ' + r.res.status);
  }
  const blocked = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: STRONG }, ip: '10.0.0.9' }));
  check('setup brute force -> 429 + Retry-After', blocked.res.status === 429 && !!blocked.res.headers.get('retry-after'), 'status ' + blocked.res.status);
  const weak = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: 'short' }, ip: '10.0.0.10' }));
  check('weak setup password -> 400', weak.res.status === 400, 'status ' + weak.res.status);
  const weak2 = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: 'alllowercase12345' }, ip: '10.0.0.10' }));
  check('single-class setup password -> 400', weak2.res.status === 400);
}

/* ---------- 4. First-time setup ---------- */
let adminCookie;
{
  const r = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: STRONG }, ip: '10.0.0.10' }));
  check('valid setup -> 200', r.res.status === 200 && r.data.ok === true, 'status ' + r.res.status + ' ' + JSON.stringify(r.data));
  const c = cookieFrom(r.res);
  check('session cookie __Host prefix HttpOnly Secure SameSite=Strict', /^__Host-ak_admin=/.test(c.raw) && /HttpOnly/.test(c.raw) && /Secure/.test(c.raw) && /SameSite=Strict/.test(c.raw), c.raw);
  adminCookie = c.header;
  const again = await j(req('POST', '/api/admin/setup', { body: { setupKey: SETUP_KEY, password: STRONG }, ip: '10.0.0.10' }));
  check('second setup blocked -> 409', again.res.status === 409, 'status ' + again.res.status);
  const st = await j(req('GET', '/api/admin/status', { cookie: adminCookie }));
  check('status authenticated', st.data.authenticated === true && st.data.configured === true && st.data.setupAvailable === false);
  const rows = db.prepare('SELECT password_hash FROM admin_users WHERE id = 1').all();
  check('password stored as PBKDF2 hash', rows.length === 1 && /^pbkdf2-sha256\$100000\$/.test(rows[0].password_hash) && !rows[0].password_hash.includes(STRONG));
  const srow = db.prepare('SELECT token_hash FROM sessions').all();
  const tok = adminCookie.split('=')[1];
  check('session token stored hashed only', srow.length >= 1 && srow.every((s) => s.token_hash !== tok && s.token_hash.length === 64));
}

/* ---------- 5. CSRF and content-type on authenticated writes ---------- */
const projectBody = {
  name: 'Security Test Project', category: 'TEST', tagline: 'Draft item', description: 'Testing draft gating.',
  status: 'draft', accent: '#ffb37a', github: 'javascript:alert(1)', liveDemo: 'https://example.com/demo',
  features: ['one'], technologies: ['JS'], process: [], sections: [], gallery: [], extraLinks: [{ label: 'bad', url: 'javascript:alert(2)' }, { label: 'ok', url: 'https://example.org' }],
};
let draftId = '';
{
  const noHeaders = await j(req('POST', '/api/admin/projects', { body: projectBody, cookie: adminCookie, origin: null }));
  check('auth write without origin signal -> 403', noHeaders.res.status === 403, 'status ' + noHeaders.res.status);
  const cross = await j(req('POST', '/api/admin/projects', { body: projectBody, cookie: adminCookie, origin: 'https://evil.example' }));
  check('auth write cross-origin -> 403', cross.res.status === 403, 'status ' + cross.res.status);
  const textPlain = await j(req('POST', '/api/admin/projects', { rawBody: JSON.stringify(projectBody), contentType: 'text/plain', cookie: adminCookie }));
  check('auth write non-JSON content-type -> 415', textPlain.res.status === 415, 'status ' + textPlain.res.status);
  const malformed = await j(req('POST', '/api/admin/projects', { rawBody: '{bad json', cookie: adminCookie }));
  check('malformed JSON -> generic 400', malformed.res.status === 400 && malformed.data.error === 'Invalid request.', JSON.stringify(malformed.data));
  const created = await j(req('POST', '/api/admin/projects', { body: projectBody, cookie: adminCookie }));
  check('valid authenticated create -> 201', created.res.status === 201 && created.data.project && created.data.project.status === 'draft', 'status ' + created.res.status + ' ' + JSON.stringify(created.data).slice(0, 120));
  draftId = created.data.project.id;
  check('javascript: URLs stripped on save', created.data.project.github === '' && created.data.project.extraLinks.length === 1 && created.data.project.extraLinks[0].url === 'https://example.org', JSON.stringify({ gh: created.data.project.github, el: created.data.project.extraLinks }));
  const expectedGithub = created.data.project.github;
  check('XSS payload not returned in links', expectedGithub === '');
}

/* ---------- 5b. Backup export and expired sessions ---------- */
{
  const exp = await req('GET', '/api/admin/export', { cookie: adminCookie });
  const data = await exp.json().catch(() => null);
  check('backup export returns JSON attachment', exp.status === 200 && /attachment; filename="portfolio-content-export.json"/.test(exp.headers.get('content-disposition') || '') && !!data && Array.isArray(data.projects) && data.format === 'ansh-portfolio-cms-v1');
  check('backup export contains site, projects and media', !!data && !!data.site && !!data.site.settings && data.projects.length >= 6 && Array.isArray(data.media) && !!data.exportedAt);
  const token = 'expired-test-token-' + Date.now();
  const hash = createHash('sha256').update(token).digest('hex');
  db.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?,?,?)').run(hash, Date.now() - 100000, Date.now() - 1000);
  const out = await j(req('GET', '/api/admin/site', { cookie: '__Host-ak_admin=' + token }));
  check('expired session -> 401 and deleted', out.res.status === 401 && !db.prepare('SELECT 1 FROM sessions WHERE token_hash = ?').get(hash));
}

/* ---------- 6. Upload content validation + media access gating ---------- */
const PNG_1X1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=', 'base64');
let mediaAsset;
{
  const form = (name, bytes, type) => { const fd = new FormData(); fd.append('file', new File([bytes], name, { type }), name); return fd; };
  let r = await req('POST', '/api/admin/media', { body: form('evil.png', Buffer.from('<html><script>alert(1)</script></html>'), 'image/png'), cookie: adminCookie });
  check('HTML disguised as image/png -> 415', r.status === 415, 'status ' + r.status);
  r = await req('POST', '/api/admin/media', { body: form('x.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'image/svg+xml'), cookie: adminCookie });
  check('SVG upload rejected -> 415', r.status === 415, 'status ' + r.status);
  r = await req('POST', '/api/admin/media', { body: form('x.png', PNG_1X1, 'image/jpeg'), cookie: adminCookie });
  check('mismatched declared MIME -> 415', r.status === 415, 'status ' + r.status);
  r = await req('POST', '/api/admin/media', { body: form('empty.png', Buffer.alloc(0), 'image/png'), cookie: adminCookie });
  check('empty upload -> 400', r.status === 400, 'status ' + r.status);
  const ok = await j(req('POST', '/api/admin/media', { body: form('shot.png', PNG_1X1, 'image/png'), cookie: adminCookie }));
  check('valid PNG upload -> 201', ok.res.status === 201 && ok.data.asset && ok.data.asset.mime === 'image/png' && /^media\/m-[0-9a-f]{16}\.png$/.test(ok.data.asset.key), JSON.stringify(ok.data).slice(0, 160));
  mediaAsset = ok.data.asset;
  const servedUnauth = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { ip: null });
  check('unused upload not public -> 404', servedUnauth.status === 404, 'status ' + servedUnauth.status);
  const servedAdmin = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { cookie: adminCookie });
  check('unused upload visible to signed-in admin', servedAdmin.status === 200 && servedAdmin.headers.get('cache-control') === 'private, no-store' && servedAdmin.headers.get('x-content-type-options') === 'nosniff');
  const traversal = await req('GET', '/media/%2e%2e%2fsecret', { ip: null });
  check('media path traversal -> 404', traversal.status === 404, 'status ' + traversal.status);
}

/* ---------- 7. Draft preview, publishing and media lifecycle ---------- */
{
  const pub = await j(req('GET', '/api/public/content', { ip: null }));
  check('draft hidden from public content', !pub.data.projects.some((p) => p.id === draftId));
  const prevUnauth = await j(req('GET', '/api/public/content?preview=' + draftId, { ip: null }));
  check('draft preview requires auth', !prevUnauth.data.projects.some((p) => p.id === draftId));
  const prevAuth = await j(req('GET', '/api/public/content?preview=' + draftId, { cookie: adminCookie }));
  check('draft preview works for admin', prevAuth.data.projects.some((p) => p.id === draftId));

  const withMedia = { ...projectBody, thumbnail: mediaAsset.key, gallery: [{ mediaId: mediaAsset.id, alt: 'shot' }] };
  let r = await j(req('PUT', '/api/admin/projects/' + draftId, { body: { ...withMedia, status: 'draft' }, cookie: adminCookie }));
  check('attach media to draft path -> 200', r.res.status === 200, 'status ' + r.res.status);
  let m = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { ip: null });
  check('media on draft stays private', m.status === 404, 'status ' + m.status);
  r = await j(req('PUT', '/api/admin/projects/' + draftId, { body: { ...withMedia, status: 'published' }, cookie: adminCookie }));
  check('publish project -> 200', r.res.status === 200 && r.data.project.status === 'published');
  m = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { ip: null });
  check('media on published project becomes public', m.status === 200 && /immutable/.test(m.headers.get('cache-control') || ''));
  check('media headers nosniff + sandbox CSP', m.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(m.headers.get('content-security-policy') || ''));
  const range = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { ip: null, headers: { Range: 'bytes=0-7' } });
  check('media range request works', range.status === 206 && range.headers.get('content-range') === `bytes 0-7/${PNG_1X1.length}`);
  const pub2 = await j(req('GET', '/api/public/content', { ip: null }));
  check('published project appears publicly', pub2.data.projects.some((p) => p.id === draftId));
  const del = await j(req('DELETE', '/api/admin/media/' + mediaAsset.id, { cookie: adminCookie }));
  check('delete media still used -> 409', del.res.status === 409);
  const delProj = await j(req('DELETE', '/api/admin/projects/' + draftId, { cookie: adminCookie }));
  check('delete project -> 200', delProj.res.status === 200);
  m = await req('GET', '/media/' + mediaAsset.key.replace('media/', ''), { ip: null });
  check('media of deleted project becomes private again', m.status === 404, 'status ' + m.status);
}

/* ---------- 8. Injection attempts ---------- */
{
  const injLogin = await j(req('POST', '/api/admin/login', { body: { password: "' OR 1=1 --" }, ip: '10.0.0.30' }));
  check('SQLi login attempt -> 401', injLogin.res.status === 401, 'status ' + injLogin.res.status);
  const pub = await j(req('GET', "/api/public/content?preview='%20OR%20'1'='1", { ip: null }));
  check('SQLi preview param does not expose drafts', pub.res.status === 200 && pub.data.projects.length === 5);
  const badId = await j(req('GET', '/api/admin/projects/..%2f..%2fsettings', { cookie: adminCookie }));
  check('odd project id not found', badId.res.status === 404 || badId.res.status === 401, 'status ' + badId.res.status);
  const unknown = await j(req('GET', '/api/admin/does-not-exist', { cookie: adminCookie }));
  check('unknown admin endpoint -> generic 404', unknown.res.status === 404 && unknown.data.error === 'Not found.');
  const settings = await j(req('PUT', '/api/admin/site/settings', { cookie: adminCookie, body: { title: 'Test <img src=x onerror=alert(1)>', contactLinks: [{ label: 'BAD', value: 'x', href: 'javascript:alert(1)' }, { label: 'MAIL', value: 'a@b.c', href: 'mailto:a@b.c' }] } }));
  check('settings save filters javascript: links', settings.res.status === 200 && settings.data.settings.contactLinks.length === 1 && settings.data.settings.contactLinks[0].href === 'mailto:a@b.c', JSON.stringify(settings.data.settings.contactLinks));
}

/* ---------- 9. Authentication: rate limits + password rotation ---------- */
{
  for (let i = 0; i < 8; i++) {
    const r = await req('POST', '/api/admin/login', { body: { password: 'wrong-password' }, ip: '10.0.0.20' });
    if (i === 0) check('wrong password -> generic 401', r.status === 401 && (await r.json()).error === 'Incorrect credentials.');
  }
  const limited = await j(req('POST', '/api/admin/login', { body: { password: STRONG }, ip: '10.0.0.20' }));
  check('login brute force -> 429 + Retry-After', limited.res.status === 429 && !!limited.res.headers.get('retry-after'));
  const loginNoOrigin = await j(req('POST', '/api/admin/login', { body: { password: STRONG }, origin: null, ip: '10.0.0.21' }));
  check('login without origin signal -> 403', loginNoOrigin.res.status === 403);
  const good = await j(req('POST', '/api/admin/login', { body: { password: STRONG }, ip: '10.0.0.21' }));
  check('correct login -> 200 + cookie', good.res.status === 200 && !!cookieFrom(good.res).token);

  const wrongCur = await j(req('POST', '/api/admin/change-password', { body: { currentPassword: 'nope', newPassword: STRONG2 }, cookie: adminCookie }));
  check('change password wrong current -> 403', wrongCur.res.status === 403);
  const weakNew = await j(req('POST', '/api/admin/change-password', { body: { currentPassword: STRONG, newPassword: 'weakpassword' }, cookie: adminCookie }));
  check('change password weak new -> 400', weakNew.res.status === 400);
  const changed = await j(req('POST', '/api/admin/change-password', { body: { currentPassword: STRONG, newPassword: STRONG2 }, cookie: adminCookie }));
  const newCookie = cookieFrom(changed.res).header;
  check('change password -> 200 and rotated cookie', changed.res.status === 200 && !!newCookie && newCookie !== adminCookie, 'status ' + changed.res.status);
  const oldSession = await j(req('GET', '/api/admin/site', { cookie: adminCookie }));
  check('old session revoked after password change', oldSession.res.status === 401);
  const newSession = await j(req('GET', '/api/admin/site', { cookie: newCookie }));
  check('new session valid after password change', newSession.res.status === 200);
  const oldPw = await j(req('POST', '/api/admin/login', { body: { password: STRONG }, ip: '10.0.0.22' }));
  check('old password rejected', oldPw.res.status === 401);
  adminCookie = newCookie;
  let pwLimited = null;
  for (let i = 0; i < 9; i++) {
    pwLimited = await j(req('POST', '/api/admin/change-password', { body: { currentPassword: 'wrong-' + i, newPassword: STRONG2 }, cookie: adminCookie, ip: '10.0.0.60' }));
  }
  check('change-password brute force -> 429', pwLimited.res.status === 429, 'status ' + pwLimited.res.status);
}

/* ---------- 10. TOTP MFA enrolment, login, replay and recovery ---------- */
{
  let r = await j(req('POST', '/api/admin/mfa/begin', { cookie: adminCookie, body: {} }));
  check('MFA begin returns secret + otpauth', r.res.status === 200 && /^[A-Z2-7]{32}$/.test(r.data.secret) && r.data.otpauth.startsWith('otpauth://totp/'));
  const secret = r.data.secret;
  const badEnable = await j(req('POST', '/api/admin/mfa/enable', { cookie: adminCookie, body: { code: '000000' } }));
  check('MFA enable with wrong code -> 400', badEnable.res.status === 400);
  const enable = await j(req('POST', '/api/admin/mfa/enable', { cookie: adminCookie, body: { code: totp(secret) } }));
  check('MFA enable -> 200 + 8 recovery codes', enable.res.status === 200 && enable.data.recoveryCodes.length === 8, 'status ' + enable.res.status + ' ' + JSON.stringify(enable.data).slice(0, 120));
  const codes = enable.data.recoveryCodes;
  const stored = db.prepare('SELECT recovery FROM admin_mfa WHERE id = 1').get();
  check('recovery codes stored hashed', !stored.recovery.includes(codes[0]));

  const noCode = await j(req('POST', '/api/admin/login', { body: { password: STRONG2 }, ip: '10.0.0.40' }));
  check('login now requires MFA code', noCode.res.status === 200 && noCode.data.mfaRequired === true && !cookieFrom(noCode.res).token);
  const wrongCode = await j(req('POST', '/api/admin/login', { body: { password: STRONG2, code: '111111' }, ip: '10.0.0.40' }));
  check('wrong MFA code -> 401', wrongCode.res.status === 401, 'status ' + wrongCode.res.status);
  const nextCode = totp(secret, 1);
  const withCode = await j(req('POST', '/api/admin/login', { body: { password: STRONG2, code: nextCode }, ip: '10.0.0.40' }));
  const mfaCookie = cookieFrom(withCode.res).header;
  check('correct MFA code -> 200 + session', withCode.res.status === 200 && !!mfaCookie, 'status ' + withCode.res.status + ' ' + JSON.stringify(withCode.data));
  const replay = await j(req('POST', '/api/admin/login', { body: { password: STRONG2, code: nextCode }, ip: '10.0.0.41' }));
  check('replayed TOTP code -> 401', replay.res.status === 401, 'status ' + replay.res.status);
  const rec = await j(req('POST', '/api/admin/login', { body: { password: STRONG2, code: codes[0] }, ip: '10.0.0.42' }));
  const recCookie = cookieFrom(rec.res).header;
  check('recovery code login -> 200', rec.res.status === 200 && !!recCookie, 'status ' + rec.res.status);
  const recReuse = await j(req('POST', '/api/admin/login', { body: { password: STRONG2, code: codes[0] }, ip: '10.0.0.43' }));
  check('used recovery code rejected -> 401', recReuse.res.status === 401);
  const disableBad = await j(req('POST', '/api/admin/mfa/disable', { cookie: mfaCookie, body: { password: 'wrong', code: codes[1] } }));
  check('MFA disable wrong password -> 403', disableBad.res.status === 403);
  const disable = await j(req('POST', '/api/admin/mfa/disable', { cookie: mfaCookie, body: { password: STRONG2, code: codes[1] } }));
  check('MFA disable with recovery code -> 200', disable.res.status === 200, 'status ' + disable.res.status);
  const afterDisable = await j(req('POST', '/api/admin/login', { body: { password: STRONG2 }, ip: '10.0.0.44' }));
  const finalCookie = cookieFrom(afterDisable.res).header;
  check('password-only login works after disabling MFA', afterDisable.res.status === 200 && !!finalCookie);

  const out = await j(req('POST', '/api/admin/logout', { cookie: finalCookie }));
  check('logout clears cookie', out.res.status === 200 && /Max-Age=0/.test(out.res.headers.get('set-cookie') || ''));
  const afterLogout = await j(req('GET', '/api/admin/site', { cookie: finalCookie }));
  check('session invalid after logout', afterLogout.res.status === 401);
}

/* ---------- 11. Audit log ---------- */
{
  const actions = db.prepare('SELECT action, detail FROM security_log').all();
  const names = new Set(actions.map((a) => a.action));
  for (const expected of ['setup_key_failed', 'setup_rate_limited', 'setup_success', 'login_failed', 'login_rate_limited', 'login_success', 'mfa_failed', 'mfa_enabled', 'mfa_disabled', 'password_change_failed', 'password_changed', 'logout', 'media_uploaded', 'project_created', 'project_updated', 'project_deleted', 'content_updated']) {
    check('audit log has ' + expected, names.has(expected), [...names].join(','));
  }
  const flat = actions.map((a) => a.detail || '').join(' ');
  check('audit log contains no passwords/tokens', !flat.includes(STRONG) && !flat.includes(STRONG2) && !flat.includes('__Host-ak_admin') && !/[0-9a-f]{64}/.test(flat));
}

console.log(`\n${results.length - failed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
