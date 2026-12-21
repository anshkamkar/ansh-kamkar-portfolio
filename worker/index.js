// ============================================================
//  ANSH KAMKAR — Portfolio Worker + private admin CMS API
//  Cloudflare Worker. Bindings: DB (D1), FILES (R2), ASSETS, ADMIN_SETUP_KEY (secret).
// ============================================================

const JSON_H = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const SESSION_COOKIE = 'ak_admin';
const SESSION_TTL = 12 * 60 * 60; // 12 hours
const SETUP_TTL = 0;
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_VIDEO = 25 * 1024 * 1024;
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm' };

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_H, ...extra } });
const err = (message, status = 400, extra = {}) => json({ error: message }, status, extra);

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const out = {};
  raw.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function b64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
function b64url(buf) {
  return b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomHex(bytes = 16) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
async function sha256hex(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function pbkdf2(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations }, key, 256);
  return new Uint8Array(bits);
}
// Cloudflare Workers production caps PBKDF2 at 100,000 iterations (higher counts throw).
const ITERATIONS = 100000;
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iters = Number(parts[1]);
  if (!iters || iters > 100000) return false;
  const salt = Uint8Array.from(atob(parts[2]), (c) => c.charCodeAt(0));
  const expected = Uint8Array.from(atob(parts[3]), (c) => c.charCodeAt(0));
  const actual = await pbkdf2(password, salt, iters);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
async function constantTimeEqual(a, b) {
  const ha = await sha256hex('cmp:' + a);
  const hb = await sha256hex('cmp:' + b);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

const str = (v, max = 200) => (v == null ? '' : String(v)).slice(0, max).trim();
const multi = (v, max = 20000) => (v == null ? '' : String(v)).slice(0, max).replace(/\r\n/g, '\n').trim();
const safeUrl = (v, max = 800) => {
  const s = str(v, max);
  if (!s) return '';
  return /^(https?:\/\/|mailto:)/i.test(s) ? s : '';
};
const listText = (v, maxItems = 60, maxLen = 300) => {
  if (!Array.isArray(v)) v = String(v || '').split('\n');
  return v.map((s) => str(s, maxLen)).filter(Boolean).slice(0, maxItems);
};
const clip = (v) => (v == null ? '' : String(v));
const nowIso = () => new Date().toISOString();

// ============================================================
//  SEED DATA — migrated from projects.js and the static site
// ============================================================
const SEED_PROJECTS = [
  {
    id: 'ta-ding', name: 'TA-DING!', lower: false, tagline: 'An idea for a more intentional day.',
    category: 'PRODUCTIVITY / TO-DO', year: '', accent: '#ffb37a',
    description: 'A productivity and to-do list application.',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: ['To-do list workflow', 'Productivity-focused interface'],
    technologies: [], process: [],
    thumbnail: '', hero_image: '', github: '', live_demo: '', extra_links: [],
  },
  {
    id: 'recordo', name: 'RECORDO', lower: false, tagline: 'Capturing moments, differently.',
    category: 'VOICE / AUDIO', year: '', accent: '#c3a6ff',
    description: 'A voice recorder featuring a distinctive vinyl-inspired recording experience.',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: ['Voice recording', 'Vinyl-inspired recording experience'],
    technologies: [], process: [],
    thumbnail: '', hero_image: '', github: '', live_demo: '', extra_links: [],
  },
  {
    id: 'focusknob', name: 'focusknob.', lower: true, tagline: 'Finding focus in a noisy world.',
    category: 'FOCUS / TIMER', year: '', accent: '#8fb8ff',
    description: 'A Pomodoro timer and focus management application.',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: ['Pomodoro timer', 'Focus management tools'],
    technologies: [], process: [],
    thumbnail: '', hero_image: '', github: '', live_demo: '', extra_links: [],
  },
  {
    id: 'notecards', name: 'NOTECARDS', lower: false, tagline: 'Thoughts, arranged beautifully.',
    category: 'NOTES / MINIMAL UI', year: '', accent: '#ffe0c2',
    description: 'A minimal card-based note-taking application.',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: ['Card-based note-taking', 'Minimal writing interface'],
    technologies: [], process: [],
    thumbnail: '', hero_image: '', github: '', live_demo: '', extra_links: [],
  },
  {
    id: 'ai-ml', name: 'AI / MACHINE LEARNING', lower: false, tagline: 'Experiments in machine curiosity.',
    category: 'ARTIFICIAL INTELLIGENCE / ML', year: '', accent: '#9fb7ff',
    description: 'A collection of artificial intelligence and machine learning experiments.',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: ['Artificial intelligence experiments', 'Machine learning experiments'],
    technologies: [], process: [],
    thumbnail: '', hero_image: '', github: '', live_demo: '', extra_links: [],
  },
];

const DEFAULT_SETTINGS = {
  title: 'Ansh Kamkar — AI & ML Student, Independent App Developer',
  heroName: 'ANSH KAMKAR',
  heroRole: 'AI & ML STUDENT /\nINDEPENDENT APP DEVELOPER',
  heroNote: 'Independently built.\nConstantly experimenting.',
  heroTagline: 'creating beyond\nthe expected.',
  introLead: "I'm an engineering student, technology enthusiast and creative developer fascinated by the intersection of artificial intelligence, software, design and interactive experiences.",
  introAside: 'Curiosity drives the idea.\nExperimentation brings it to life.',
  contactLead: 'Have an idea? An interesting project? Or just want to talk about technology?',
  contactNote: 'Open to conversations, collaborations and experiments.',
  footerName: 'ANSH KAMKAR',
  footerTag: 'designed with curiosity.',
  footerMeta: '© 2026 ANSH KAMKAR',
  nav: { work: true, about: true, contact: true },
  contactLinks: [
    { label: 'EMAIL', value: 'ansh.kamkar@gmail.com', href: 'mailto:ansh.kamkar@gmail.com' },
    { label: 'GITHUB', value: 'github.com/anshkamkar', href: 'https://github.com/anshkamkar' },
    { label: 'LINKEDIN', value: 'linkedin.com/in/ansh-kamkar-39459a454', href: 'https://www.linkedin.com/in/ansh-kamkar-39459a454/' },
  ],
};
const DEFAULT_ABOUT = {
  name: 'ANSH KAMKAR',
  kicker: 'STUDENT. DEVELOPER.\nTECHNOLOGY ENTHUSIAST.',
  lead: 'I study Artificial Intelligence and Machine Learning at MIT ADT University. My interests sit where software, design and interactive experiences overlap.',
  soft: 'I learn best by building.',
  profileImage: '',
};
const SEED_SKILLS = [
  'Artificial Intelligence & Machine Learning',
  'Software Development',
  'Creative Coding',
  'UI/UX Design',
  'Interactive Experiences',
  'Rapid Prototyping — from idea to interactive object',
].map((name, i) => ({ id: 'skill-' + (i + 1), name, category: '', proficiency_label: '', sort_order: i + 1, published: 1 }));
const SEED_INTERESTS = [
  'Artificial Intelligence', 'Software development', 'Creative technology',
  'UI/UX design', 'Interactive experiences', 'Emerging technologies',
].map((name, i) => ({ id: 'interest-' + (i + 1), name, sort_order: i + 1, published: 1 }));
const SEED_EDUCATION = [{
  id: 'edu-1', institution: 'MIT ADT UNIVERSITY', course: 'BTECH — ARTIFICIAL INTELLIGENCE AND MACHINE LEARNING.',
  start_year: '', end_year: '', description: '', sort_order: 1, published: 1,
}];

// ============================================================
//  DATABASE SETUP AND SEEDING
// ============================================================
let schemaReady = false;

async function ensureDb(env) {
  if (!env.DB) throw new Error('Database binding DB is missing');
  if (schemaReady) return;
  const ddl = [
    `CREATE TABLE IF NOT EXISTS admin_users (id INTEGER PRIMARY KEY CHECK (id = 1), password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS login_attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, first_at INTEGER NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, name TEXT NOT NULL, lower INTEGER NOT NULL DEFAULT 0, tagline TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', year TEXT NOT NULL DEFAULT '', accent TEXT NOT NULL DEFAULT '#ffb37a', description TEXT NOT NULL DEFAULT '', overview TEXT NOT NULL DEFAULT '', motivation TEXT NOT NULL DEFAULT '', problem TEXT NOT NULL DEFAULT '', challenges TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', features TEXT NOT NULL DEFAULT '[]', technologies TEXT NOT NULL DEFAULT '[]', process TEXT NOT NULL DEFAULT '[]', thumbnail TEXT NOT NULL DEFAULT '', hero_image TEXT NOT NULL DEFAULT '', github TEXT NOT NULL DEFAULT '', live_demo TEXT NOT NULL DEFAULT '', extra_links TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'draft', featured INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS project_sections (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS media_assets (id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS project_media (project_id TEXT NOT NULL, media_id TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'screenshot', sort_order INTEGER NOT NULL DEFAULT 0, alt TEXT NOT NULL DEFAULT '', PRIMARY KEY (project_id, media_id, role))`,
    `CREATE TABLE IF NOT EXISTS skills (id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', proficiency_label TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS education (id TEXT PRIMARY KEY, institution TEXT NOT NULL DEFAULT '', course TEXT NOT NULL DEFAULT '', start_year TEXT NOT NULL DEFAULT '', end_year TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS experience (id TEXT PRIMARY KEY, organisation TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', start_date TEXT NOT NULL DEFAULT '', end_date TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS interests (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 1)`,
    `CREATE INDEX IF NOT EXISTS idx_projects_order ON projects (sort_order, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_sections_project ON project_sections (project_id, sort_order)`,
    `CREATE INDEX IF NOT EXISTS idx_media_project ON project_media (project_id, role, sort_order)`,
  ];
  await env.DB.batch(ddl.map((sql) => env.DB.prepare(sql)));

  const pCount = await env.DB.prepare('SELECT COUNT(*) AS n FROM projects').first();
  if (!pCount || !pCount.n) {
    const now = nowIso();
    const stmts = SEED_PROJECTS.map((p, i) => env.DB.prepare(
      `INSERT INTO projects (id, name, lower, tagline, category, year, accent, description, overview, motivation, problem, challenges, notes, features, technologies, process, thumbnail, hero_image, github, live_demo, extra_links, status, featured, sort_order, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(
      p.id, p.name, p.lower ? 1 : 0, p.tagline, p.category, p.year, p.accent, p.description, p.overview, p.motivation,
      p.problem, p.challenges, p.notes, JSON.stringify(p.features), JSON.stringify(p.technologies), JSON.stringify(p.process),
      p.thumbnail, p.hero_image, p.github, p.live_demo, JSON.stringify(p.extra_links), 'published', i === 2 ? 1 : 0, i + 1, now, now
    ));
    await env.DB.batch(stmts);
  }
  const sCount = await env.DB.prepare('SELECT COUNT(*) AS n FROM settings').first();
  if (!sCount || !sCount.n) {
    const now = nowIso();
    const stmts = [
      env.DB.prepare('INSERT OR IGNORE INTO settings (key,value,updated_at) VALUES (?,?,?)').bind('settings', JSON.stringify(DEFAULT_SETTINGS), now),
      env.DB.prepare('INSERT OR IGNORE INTO settings (key,value,updated_at) VALUES (?,?,?)').bind('about', JSON.stringify(DEFAULT_ABOUT), now),
      ...SEED_SKILLS.map((s) => env.DB.prepare('INSERT OR IGNORE INTO skills (id,name,category,proficiency_label,sort_order,published) VALUES (?,?,?,?,?,?)').bind(s.id, s.name, s.category, s.proficiency_label, s.sort_order, s.published)),
      ...SEED_INTERESTS.map((s) => env.DB.prepare('INSERT OR IGNORE INTO interests (id,name,sort_order,published) VALUES (?,?,?,?)').bind(s.id, s.name, s.sort_order, s.published)),
      ...SEED_EDUCATION.map((s) => env.DB.prepare('INSERT OR IGNORE INTO education (id,institution,course,start_year,end_year,description,sort_order,published) VALUES (?,?,?,?,?,?,?,?)').bind(s.id, s.institution, s.course, s.start_year, s.end_year, s.description, s.sort_order, s.published)),
    ];
    await env.DB.batch(stmts);
  }
  schemaReady = true;
}

async function getSetting(env, key, fallback) {
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch (_) { return fallback; }
}
async function putSetting(env, key, value) {
  await env.DB.prepare('INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), nowIso()).run();
}

// ============================================================
//  AUTH HELPERS
// ============================================================
async function getAuth(request, env) {
  await ensureDb(env);
  const token = parseCookies(request)[SESSION_COOKIE];
  if (!token) return null;
  const hash = await sha256hex(token);
  const row = await env.DB.prepare('SELECT token_hash, expires_at FROM sessions WHERE token_hash = ?').bind(hash).first();
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return null;
  }
  return { hash, expiresAt: row.expires_at };
}
async function adminCount(env) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM admin_users').first();
  return row ? row.n : 0;
}
function sessionCookie(token, maxAge) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
function isSameOrigin(request) {
  // Browsers send Sec-Fetch-Site and it cannot be forged by page scripts. It also
  // stays correct behind preview proxies that rewrite the Host header.
  const sfs = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
  if (sfs) return sfs === 'same-origin' || sfs === 'none';
  const origin = request.headers.get('Origin');
  if (!origin) return true; // non-browser client without Origin; cookies are SameSite=Strict
  let originHost;
  try { originHost = new URL(origin).host.toLowerCase(); } catch (_) { return false; }
  const hosts = [new URL(request.url).host, request.headers.get('Host'), request.headers.get('X-Forwarded-Host')]
    .filter(Boolean).map((h) => String(h).split(',')[0].trim().toLowerCase());
  return hosts.includes(originHost);
}
function clientKey(request) {
  return str(request.headers.get('CF-Connecting-IP') || 'local', 80);
}

async function startSession(env) {
  const token = randomHex(32);
  const hash = await sha256hex(token);
  const now = Date.now();
  await env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
  await env.DB.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?,?,?)').bind(hash, now, now + SESSION_TTL * 1000).run();
  return { token, maxAge: SESSION_TTL };
}

// ============================================================
//  PUBLIC CONTENT SERIALIZATION
// ============================================================
function parseJson(value, fallback) {
  try { const v = JSON.parse(value); return v == null ? fallback : v; } catch (_) { return fallback; }
}
function mediaUrl(key) {
  return key ? '/media/' + String(key).replace(/^media\//, '') : '';
}
async function projectRowsToPublic(env, opts = {}) {
  const rows = await env.DB.prepare('SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC').all();
  const all = rows.results || [];
  const sections = (await env.DB.prepare('SELECT * FROM project_sections ORDER BY project_id, sort_order ASC').all()).results || [];
  const pmedia = (await env.DB.prepare('SELECT pm.*, m.key AS mkey, m.mime AS mmime, m.name AS mname, m.alt AS malt FROM project_media pm JOIN media_assets m ON m.id = pm.media_id ORDER BY pm.project_id, pm.sort_order ASC').all()).results || [];
  const out = [];
  for (const r of all) {
    if (r.status !== 'published' && !(opts.includeDraftId && opts.includeDraftId === r.id)) continue;
    const shots = pmedia.filter((m) => m.project_id === r.id && m.role === 'screenshot').map((m) => ({
      src: mediaUrl(m.mkey), alt: m.alt || m.malt || '', kind: m.mmime && m.mmime.startsWith('video/') ? 'video' : 'image',
    }));
    out.push({
      id: r.id,
      order: r.sort_order,
      name: r.name,
      lower: !!r.lower,
      tagline: r.tagline || '',
      category: r.category || '',
      year: r.year || null,
      accent: r.accent || '#ffb37a',
      description: r.description || '',
      overview: r.overview || null,
      motivation: r.motivation || null,
      problem: r.problem || null,
      challenges: r.challenges || null,
      notes: r.notes || null,
      features: parseJson(r.features, []),
      technologies: parseJson(r.technologies, []),
      process: parseJson(r.process, []),
      sections: sections.filter((s) => s.project_id === r.id).map((s) => ({ title: s.title || '', body: s.body || '' })),
      thumbnail: mediaUrl(r.thumbnail),
      heroImage: mediaUrl(r.hero_image),
      screenshots: shots,
      github: r.github || null,
      liveDemo: r.live_demo || null,
      extraLinks: parseJson(r.extra_links, []),
      status: r.status,
      featured: !!r.featured,
    });
  }
  return out;
}

async function publicContent(env, previewId) {
  const settings = await getSetting(env, 'settings', DEFAULT_SETTINGS);
  const about = await getSetting(env, 'about', DEFAULT_ABOUT);
  const interests = (await env.DB.prepare('SELECT name FROM interests WHERE published = 1 ORDER BY sort_order ASC').all()).results || [];
  const skills = (await env.DB.prepare('SELECT name FROM skills WHERE published = 1 ORDER BY sort_order ASC').all()).results || [];
  const education = (await env.DB.prepare('SELECT id, institution, course, start_year, end_year, description FROM education WHERE published = 1 ORDER BY sort_order ASC').all()).results || [];
  const experience = (await env.DB.prepare('SELECT id, organisation, role, description, start_date, end_date, link FROM experience WHERE published = 1 ORDER BY sort_order ASC').all()).results || [];
  const projects = await projectRowsToPublic(env, { includeDraftId: previewId || null });
  return {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    about: { ...DEFAULT_ABOUT, ...about },
    interests: interests.map((i) => i.name),
    skills: skills.map((s) => s.name),
    education,
    experience,
    projects,
  };
}

// ============================================================
//  ADMIN DATA HELPERS
// ============================================================
async function fullProject(env, id) {
  const r = await env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first();
  if (!r) return null;
  const sections = (await env.DB.prepare('SELECT id, title, body, sort_order FROM project_sections WHERE project_id = ? ORDER BY sort_order ASC').bind(id).all()).results || [];
  const mediaRows = (await env.DB.prepare('SELECT pm.media_id, pm.role, pm.sort_order, pm.alt, m.key, m.name, m.mime FROM project_media pm JOIN media_assets m ON m.id = pm.media_id WHERE pm.project_id = ? ORDER BY pm.sort_order ASC').bind(id).all()).results || [];
  return {
    id: r.id, name: r.name, lower: !!r.lower, tagline: r.tagline, category: r.category, year: r.year, accent: r.accent,
    description: r.description, overview: r.overview, motivation: r.motivation, problem: r.problem,
    challenges: r.challenges, notes: r.notes,
    features: parseJson(r.features, []), technologies: parseJson(r.technologies, []), process: parseJson(r.process, []),
    thumbnail: r.thumbnail || '', heroImage: r.hero_image || '',
    github: r.github || '', liveDemo: r.live_demo || '', extraLinks: parseJson(r.extra_links, []),
    status: r.status, featured: !!r.featured, sortOrder: r.sort_order, createdAt: r.created_at, updatedAt: r.updated_at,
    sections: sections.map((s) => ({ id: s.id, title: s.title, body: s.body })),
    gallery: mediaRows.filter((m) => m.role === 'screenshot').map((m) => ({ mediaId: m.media_id, alt: m.alt || '', key: m.key, name: m.name, mime: m.mime, src: mediaUrl(m.key) })),
    thumbUrl: mediaUrl(r.thumbnail), heroUrl: mediaUrl(r.hero_image),
  };
}

async function allProjectsAdmin(env) {
  const rows = (await env.DB.prepare('SELECT * FROM projects ORDER BY sort_order ASC, created_at ASC').all()).results || [];
  const counts = (await env.DB.prepare("SELECT project_id, COUNT(*) AS n FROM project_media WHERE role = 'screenshot' GROUP BY project_id").all()).results || [];
  const cmap = {}; counts.forEach((c) => { cmap[c.project_id] = c.n; });
  return rows.map((r) => ({
    id: r.id, name: r.name, status: r.status, featured: !!r.featured, order: r.sort_order,
    category: r.category, tagline: r.tagline, accent: r.accent, updatedAt: r.updated_at,
    thumbnail: r.thumbnail || '', thumbUrl: mediaUrl(r.thumbnail), galleryCount: cmap[r.id] || 0,
  }));
}

function normalizeProjectBody(body) {
  const name = str(body.name, 120);
  if (!name) return { error: 'Project name is required.' };
  const status = body.status === 'published' ? 'published' : 'draft';
  const features = listText(body.features, 60, 300);
  const technologies = listText(body.technologies, 60, 120);
  const process = (Array.isArray(body.process) ? body.process : []).map((s) => ({ title: str(s.title, 140), text: multi(s.text, 4000) })).filter((s) => s.title || s.text).slice(0, 40);
  const sections = (Array.isArray(body.sections) ? body.sections : []).map((s) => ({ title: str(s.title, 140), body: multi(s.body, 12000) })).filter((s) => s.title || s.body).slice(0, 30);
  const extraLinks = (Array.isArray(body.extraLinks) ? body.extraLinks : []).map((l) => ({ label: str(l.label, 80), url: safeUrl(l.url) })).filter((l) => l.url).slice(0, 20);
  const gallery = (Array.isArray(body.gallery) ? body.gallery : []).map((g) => ({ mediaId: str(g.mediaId, 80), alt: str(g.alt, 200) })).filter((g) => g.mediaId).slice(0, 40);
  let accent = str(body.accent, 20) || '#ffb37a';
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) accent = '#ffb37a';
  return {
    data: {
      name, lower: body.lower ? 1 : 0, tagline: str(body.tagline, 240), category: str(body.category, 120), year: str(body.year, 20),
      accent, description: multi(body.description, 1200), overview: multi(body.overview, 12000), motivation: multi(body.motivation, 12000),
      problem: multi(body.problem, 12000), challenges: multi(body.challenges, 12000), notes: multi(body.notes, 12000),
      features, technologies, process,
      thumbnail: str(body.thumbnail, 400), hero_image: str(body.heroImage, 400),
      github: safeUrl(body.github), live_demo: safeUrl(body.liveDemo), extra_links: extraLinks,
      status, featured: body.featured ? 1 : 0, sort_order: Number.isFinite(Number(body.sortOrder)) ? Math.max(0, Math.floor(Number(body.sortOrder))) : null,
    },
    sections, gallery,
  };
}

async function saveProjectChildren(env, id, sections, gallery) {
  const stmts = [env.DB.prepare('DELETE FROM project_sections WHERE project_id = ?').bind(id), env.DB.prepare("DELETE FROM project_media WHERE project_id = ? AND role = 'screenshot'").bind(id)];
  sections.forEach((s, i) => {
    stmts.push(env.DB.prepare('INSERT INTO project_sections (id, project_id, title, body, sort_order) VALUES (?,?,?,?,?)').bind('sec-' + randomHex(8), id, s.title, s.body, i + 1));
  });
  const seen = new Set();
  for (let i = 0; i < gallery.length; i++) {
    const g = gallery[i];
    if (seen.has(g.mediaId)) continue;
    seen.add(g.mediaId);
    const asset = await env.DB.prepare('SELECT id FROM media_assets WHERE id = ?').bind(g.mediaId).first();
    if (!asset) continue;
    stmts.push(env.DB.prepare("INSERT INTO project_media (project_id, media_id, role, sort_order, alt) VALUES (?,?, 'screenshot', ?, ?)").bind(id, g.mediaId, i + 1, g.alt));
  }
  if (stmts.length) await env.DB.batch(stmts);
}

// ============================================================
//  MEDIA HELPERS
// ============================================================
async function mediaUsedIn(env, key) {
  if (!key) return [];
  const used = [];
  const p = await env.DB.prepare('SELECT id, name FROM projects WHERE thumbnail = ? OR hero_image = ?').bind(key, key).all();
  (p.results || []).forEach((r) => used.push({ type: 'project', id: r.id, name: r.name }));
  return used;
}

// ============================================================
//  ROUTE HANDLERS
// ============================================================
async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();
  await ensureDb(env);

  // ---------- public ----------
  if (path === '/api/public/content' && method === 'GET') {
    let previewId = url.searchParams.get('preview') || '';
    if (previewId) {
      const auth = await getAuth(request, env);
      if (!auth) previewId = '';
    }
    try {
      const data = await publicContent(env, previewId);
      return json(data, 200, { 'cache-control': 'no-store' });
    } catch (e) {
      return err('Content is temporarily unavailable.', 500);
    }
  }

  // ---------- admin status / setup / login ----------
  if (path === '/api/admin/status' && method === 'GET') {
    const count = await adminCount(env);
    const auth = await getAuth(request, env);
    return json({
      configured: count > 0,
      setupAvailable: count === 0 && !!env.ADMIN_SETUP_KEY,
      authenticated: !!auth,
      expiresAt: auth ? auth.expiresAt : null,
    }, 200, { 'cache-control': 'no-store' });
  }

  const isWrite = method !== 'GET' && method !== 'HEAD';
  if (path.startsWith('/api/admin/') && isWrite && !isSameOrigin(request)) return err('Cross-origin request blocked.', 403);

  if (path === '/api/admin/setup' && method === 'POST') {
    const count = await adminCount(env);
    if (count > 0) return err('Administrator already exists. Use the login form.', 409);
    if (!env.ADMIN_SETUP_KEY) return err('Setup is locked. Add the ADMIN_SETUP_KEY secret in Sites → Secrets first.', 503);
    let body;
    try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    const setupKey = str(body.setupKey, 500);
    const password = typeof body.password === 'string' ? body.password : '';
    const okKey = await constantTimeEqual(setupKey, env.ADMIN_SETUP_KEY);
    if (!okKey) return err('Invalid setup key.', 403);
    if (password.length < 10) return err('Password must be at least 10 characters.', 400);
    if (password.length > 200) return err('Password is too long.', 400);
    const hash = await hashPassword(password);
    const now = nowIso();
    await env.DB.prepare('INSERT INTO admin_users (id, password_hash, created_at, updated_at) VALUES (1, ?, ?, ?)').bind(hash, now, now).run();
    await env.DB.prepare('DELETE FROM login_attempts').run();
    const s = await startSession(env);
    return json({ ok: true, expiresAt: Date.now() + SESSION_TTL * 1000 }, 200, { 'Set-Cookie': sessionCookie(s.token, s.maxAge) });
  }

  if (path === '/api/admin/login' && method === 'POST') {
    const key = clientKey(request);
    const now = Date.now();
    const att = await env.DB.prepare('SELECT count, first_at FROM login_attempts WHERE key = ?').bind(key).first();
    if (att) {
      if (now - att.first_at > 15 * 60 * 1000) {
        await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
      } else if (att.count >= 8) {
        const wait = Math.ceil((15 * 60 * 1000 - (now - att.first_at)) / 1000);
        return json({ error: 'Too many attempts. Try again later.', retryAfter: wait }, 429, { 'Retry-After': String(wait) });
      }
    }
    const row = await env.DB.prepare('SELECT password_hash FROM admin_users WHERE id = 1').first();
    if (!row) return err('Administrator is not set up yet.', 409);
    let body;
    try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    const password = typeof body.password === 'string' ? body.password : '';
    const ok = password.length <= 200 && await verifyPassword(password, row.password_hash);
    if (!ok) {
      await env.DB.prepare('INSERT INTO login_attempts (key, count, first_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1, first_at = CASE WHEN ? - first_at > 900000 THEN ? ELSE first_at END')
        .bind(key, now, now, now).run();
      return err('Incorrect password.', 401);
    }
    await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
    const s = await startSession(env);
    return json({ ok: true, expiresAt: Date.now() + SESSION_TTL * 1000 }, 200, { 'Set-Cookie': sessionCookie(s.token, s.maxAge) });
  }

  if (path === '/api/admin/logout' && method === 'POST') {
    const token = parseCookies(request)[SESSION_COOKIE];
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }

  if (path === '/api/admin/change-password' && method === 'POST') {
    const auth = await getAuth(request, env);
    if (!auth) return err('Session expired. Sign in again.', 401);
    let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    const current = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const next = typeof body.newPassword === 'string' ? body.newPassword : '';
    const row = await env.DB.prepare('SELECT password_hash FROM admin_users WHERE id = 1').first();
    if (!row || !(await verifyPassword(current, row.password_hash))) return err('Current password is incorrect.', 403);
    if (next.length < 10 || next.length > 200) return err('New password must be 10–200 characters.', 400);
    const hash = await hashPassword(next);
    await env.DB.prepare('UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = 1').bind(hash, nowIso()).run();
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash != ?').bind(auth.hash).run();
    return json({ ok: true });
  }

  // ---------- everything below requires auth ----------
  const auth = await getAuth(request, env);
  const expired = parseCookies(request)[SESSION_COOKIE] && !auth;
  if (!auth) return json({ error: expired ? 'Session expired. Sign in again.' : 'Authentication required.', expired: !!expired }, 401, { 'cache-control': 'no-store' });

  if (path === '/api/admin/overview' && method === 'GET') {
    const projects = await allProjectsAdmin(env);
    const mediaCount = (await env.DB.prepare('SELECT COUNT(*) AS n FROM media_assets').first()).n || 0;
    const settingsUpdated = (await env.DB.prepare("SELECT MAX(updated_at) AS t FROM settings").first()).t || null;
    const recent = [];
    projects.forEach((p) => recent.push({ type: 'project', id: p.id, title: p.name, updatedAt: p.updatedAt, status: p.status }));
    if (settingsUpdated) recent.push({ type: 'settings', id: 'settings', title: 'Website content', updatedAt: settingsUpdated });
    recent.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return json({
      published: projects.filter((p) => p.status === 'published').length,
      drafts: projects.filter((p) => p.status === 'draft').length,
      totalProjects: projects.length,
      mediaCount,
      recent: recent.slice(0, 6),
      aboutConfigured: !!(await env.DB.prepare("SELECT 1 FROM settings WHERE key = 'about'").first()),
      siteUrl: url.origin,
    });
  }

  if (path === '/api/admin/export' && method === 'GET') {
    const projects = [];
    const rows = (await env.DB.prepare('SELECT id FROM projects ORDER BY sort_order ASC').all()).results || [];
    for (const r of rows) {
      const p = await fullProject(env, r.id);
      if (p) projects.push(p);
    }
    const site = await adminSite(env);
    const media = (await env.DB.prepare('SELECT id, key, name, alt, mime, size, created_at FROM media_assets ORDER BY created_at DESC').all()).results || [];
    return json({ exportedAt: nowIso(), format: 'ansh-portfolio-cms-v1', site, projects, media }, 200, { 'Content-Disposition': 'attachment; filename="portfolio-content-export.json"' });
  }

  // ---------- site content ----------
  if (path === '/api/admin/site' && method === 'GET') {
    return json(await adminSite(env));
  }
  if (path === '/api/admin/site/change-password' && method === 'POST') {
    return err('Use /api/admin/change-password.', 404);
  }
  if (path.startsWith('/api/admin/site/') && method === 'PUT') {
    const group = path.slice('/api/admin/site/'.length);
    let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    if (group === 'settings') {
      const cur = { ...DEFAULT_SETTINGS, ...(await getSetting(env, 'settings', DEFAULT_SETTINGS)) };
      const b = body || {};
      const next = {
        ...cur,
        title: str(b.title, 160) || cur.title,
        heroName: str(b.heroName, 40).toUpperCase() || cur.heroName,
        heroRole: multi(b.heroRole, 300),
        heroNote: multi(b.heroNote, 300),
        heroTagline: multi(b.heroTagline, 300),
        introLead: multi(b.introLead, 2000),
        introAside: multi(b.introAside, 600),
        contactLead: multi(b.contactLead, 600),
        contactNote: multi(b.contactNote, 600),
        footerName: str(b.footerName, 80),
        footerTag: str(b.footerTag, 160),
        footerMeta: str(b.footerMeta, 160),
        nav: {
          work: b.nav ? !!b.nav.work : cur.nav.work,
          about: b.nav ? !!b.nav.about : cur.nav.about,
          contact: b.nav ? !!b.nav.contact : cur.nav.contact,
        },
        contactLinks: (Array.isArray(b.contactLinks) ? b.contactLinks : []).map((l) => ({ label: str(l.label, 60) || 'LINK', value: str(l.value, 200), href: safeUrl(l.href, 500) })).filter((l) => l.value || l.href).slice(0, 12),
      };
      await putSetting(env, 'settings', next);
      return json({ ok: true, settings: next });
    }
    if (group === 'about') {
      const cur = { ...DEFAULT_ABOUT, ...(await getSetting(env, 'about', DEFAULT_ABOUT)) };
      const b = body || {};
      const next = {
        name: str(b.name, 80) || cur.name,
        kicker: multi(b.kicker, 300),
        lead: multi(b.lead, 3000),
        soft: multi(b.soft, 300),
        profileImage: str(b.profileImage, 400),
      };
      await putSetting(env, 'about', next);
      return json({ ok: true, about: next });
    }
    if (group === 'skills') {
      const items = (Array.isArray(body.items) ? body.items : []).map((s, i) => ({
        id: str(s.id, 80) || 'skill-' + randomHex(6), name: str(s.name, 160), category: str(s.category, 120),
        proficiency_label: str(s.proficiency_label, 60), sort_order: i + 1, published: s.published === false ? 0 : 1,
      })).filter((s) => s.name).slice(0, 80);
      const stmts = [env.DB.prepare('DELETE FROM skills')];
      items.forEach((s) => stmts.push(env.DB.prepare('INSERT INTO skills (id,name,category,proficiency_label,sort_order,published) VALUES (?,?,?,?,?,?)').bind(s.id, s.name, s.category, s.proficiency_label, s.sort_order, s.published)));
      await env.DB.batch(stmts);
      return json({ ok: true, items });
    }
    if (group === 'interests') {
      const items = (Array.isArray(body.items) ? body.items : []).map((s, i) => ({ id: str(s.id, 80) || 'interest-' + randomHex(6), name: str(s.name, 160), sort_order: i + 1, published: s.published === false ? 0 : 1 })).filter((s) => s.name).slice(0, 60);
      const stmts = [env.DB.prepare('DELETE FROM interests')];
      items.forEach((s) => stmts.push(env.DB.prepare('INSERT INTO interests (id,name,sort_order,published) VALUES (?,?,?,?)').bind(s.id, s.name, s.sort_order, s.published)));
      await env.DB.batch(stmts);
      return json({ ok: true, items });
    }
    if (group === 'education') {
      const items = (Array.isArray(body.items) ? body.items : []).map((s, i) => ({
        id: str(s.id, 80) || 'edu-' + randomHex(6), institution: str(s.institution, 160), course: str(s.course, 200),
        start_year: str(s.start_year, 20), end_year: str(s.end_year, 20), description: multi(s.description, 4000),
        sort_order: i + 1, published: s.published === false ? 0 : 1,
      })).filter((s) => s.institution || s.course || s.description).slice(0, 40);
      const stmts = [env.DB.prepare('DELETE FROM education')];
      items.forEach((s) => stmts.push(env.DB.prepare('INSERT INTO education (id,institution,course,start_year,end_year,description,sort_order,published) VALUES (?,?,?,?,?,?,?,?)').bind(s.id, s.institution, s.course, s.start_year, s.end_year, s.description, s.sort_order, s.published)));
      await env.DB.batch(stmts);
      return json({ ok: true, items });
    }
    if (group === 'experience') {
      const items = (Array.isArray(body.items) ? body.items : []).map((s, i) => ({
        id: str(s.id, 80) || 'exp-' + randomHex(6), organisation: str(s.organisation, 160), role: str(s.role, 160),
        description: multi(s.description, 4000), start_date: str(s.start_date, 40), end_date: str(s.end_date, 40),
        link: safeUrl(s.link, 500), sort_order: i + 1, published: s.published === false ? 0 : 1,
      })).filter((s) => s.organisation || s.role || s.description).slice(0, 60);
      const stmts = [env.DB.prepare('DELETE FROM experience')];
      items.forEach((s) => stmts.push(env.DB.prepare('INSERT INTO experience (id,organisation,role,description,start_date,end_date,link,sort_order,published) VALUES (?,?,?,?,?,?,?,?,?)').bind(s.id, s.organisation, s.role, s.description, s.start_date, s.end_date, s.link, s.sort_order, s.published)));
      await env.DB.batch(stmts);
      return json({ ok: true, items });
    }
    return err('Unknown content group.', 404);
  }

  // ---------- projects ----------
  if (path === '/api/admin/projects' && method === 'GET') {
    return json({ projects: await allProjectsAdmin(env) });
  }
  if (path === '/api/admin/projects/reorder' && method === 'POST') {
    let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    const ids = Array.isArray(body.ids) ? body.ids.map((x) => str(x, 80)).filter(Boolean) : [];
    if (!ids.length) return err('No project order received.');
    const existing = (await env.DB.prepare('SELECT id FROM projects').all()).results.map((r) => r.id);
    if (ids.length !== existing.length || !existing.every((id) => ids.includes(id))) return err('Project order does not match the saved projects.', 400);
    const now = nowIso();
    await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE projects SET sort_order = ?, updated_at = ? WHERE id = ?').bind(i + 1, now, id)));
    return json({ ok: true, projects: await allProjectsAdmin(env) });
  }
  if (path === '/api/admin/projects' && method === 'POST') {
    let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
    const norm = normalizeProjectBody(body || {});
    if (norm.error) return err(norm.error);
    const d = norm.data;
    const maxRow = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM projects').first();
    const id = 'p-' + randomHex(8);
    const now = nowIso();
    const order = d.sort_order == null ? (maxRow.m || 0) + 1 : d.sort_order;
    await env.DB.prepare(
      `INSERT INTO projects (id,name,lower,tagline,category,year,accent,description,overview,motivation,problem,challenges,notes,features,technologies,process,thumbnail,hero_image,github,live_demo,extra_links,status,featured,sort_order,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).bind(
      id, d.name, d.lower, d.tagline, d.category, d.year, d.accent, d.description, d.overview, d.motivation, d.problem, d.challenges, d.notes,
      JSON.stringify(d.features), JSON.stringify(d.technologies), JSON.stringify(d.process), d.thumbnail, d.hero_image, d.github, d.live_demo,
      JSON.stringify(d.extra_links), d.status, d.featured, order, now, now
    ).run();
    await saveProjectChildren(env, id, norm.sections, norm.gallery);
    return json({ ok: true, project: await fullProject(env, id) }, 201);
  }
  const projMatch = path.match(/^\/api\/admin\/projects\/([A-Za-z0-9_-]+)$/);
  if (projMatch) {
    const id = projMatch[1];
    if (method === 'GET') {
      const p = await fullProject(env, id);
      if (!p) return err('Project not found.', 404);
      return json({ project: p });
    }
    if (method === 'PUT') {
      const existing = await env.DB.prepare('SELECT id, sort_order FROM projects WHERE id = ?').bind(id).first();
      if (!existing) return err('Project not found.', 404);
      let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
      const norm = normalizeProjectBody(body || {});
      if (norm.error) return err(norm.error);
      const d = norm.data;
      const order = d.sort_order == null ? existing.sort_order : d.sort_order;
      const now = nowIso();
      await env.DB.prepare(
        `UPDATE projects SET name=?, lower=?, tagline=?, category=?, year=?, accent=?, description=?, overview=?, motivation=?, problem=?, challenges=?, notes=?, features=?, technologies=?, process=?, thumbnail=?, hero_image=?, github=?, live_demo=?, extra_links=?, status=?, featured=?, sort_order=?, updated_at=? WHERE id=?`
      ).bind(
        d.name, d.lower, d.tagline, d.category, d.year, d.accent, d.description, d.overview, d.motivation, d.problem, d.challenges, d.notes,
        JSON.stringify(d.features), JSON.stringify(d.technologies), JSON.stringify(d.process), d.thumbnail, d.hero_image, d.github, d.live_demo,
        JSON.stringify(d.extra_links), d.status, d.featured, order, now, id
      ).run();
      await saveProjectChildren(env, id, norm.sections, norm.gallery);
      return json({ ok: true, project: await fullProject(env, id) });
    }
    if (method === 'DELETE') {
      const existing = await env.DB.prepare('SELECT id FROM projects WHERE id = ?').bind(id).first();
      if (!existing) return err('Project not found.', 404);
      await env.DB.batch([
        env.DB.prepare('DELETE FROM project_sections WHERE project_id = ?').bind(id),
        env.DB.prepare('DELETE FROM project_media WHERE project_id = ?').bind(id),
        env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id),
      ]);
      // media assets stay in the library; files shared with other projects are never removed here
      return json({ ok: true });
    }
  }

  // ---------- media ----------
  if (path === '/api/admin/media' && method === 'GET') {
    const q = str(url.searchParams.get('q') || '', 100).toLowerCase();
    const rows = (await env.DB.prepare('SELECT id, key, name, alt, mime, size, created_at FROM media_assets ORDER BY created_at DESC').all()).results || [];
    const refs = (await env.DB.prepare('SELECT thumbnail AS key, id AS pid, name AS pname FROM projects WHERE thumbnail != \'\' UNION ALL SELECT hero_image AS key, id AS pid, name AS pname FROM projects WHERE hero_image != \'\' UNION ALL SELECT m.key AS key, p.id AS pid, p.name AS pname FROM project_media pm JOIN media_assets m ON m.id = pm.media_id JOIN projects p ON p.id = pm.project_id').all()).results || [];
    const out = rows.map((r) => ({
      id: r.id, key: r.key, name: r.name, alt: r.alt, mime: r.mime, size: r.size, createdAt: r.created_at,
      src: mediaUrl(r.key), isImage: String(r.mime).startsWith('image/'), isVideo: String(r.mime).startsWith('video/'),
      usedIn: [...new Set(refs.filter((x) => x.key === r.key).map((x) => x.pname))],
    })).filter((r) => !q || r.name.toLowerCase().includes(q));
    return json({ media: out });
  }
  if (path === '/api/admin/media' && method === 'POST') {
    let form;
    try { form = await request.formData(); } catch (_) { return err('Upload must be multipart form data.', 400); }
    const file = form.get('file');
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') return err('No file received.', 400);
    const type = String(file.type || '').toLowerCase();
    const isImage = !!IMAGE_TYPES[type], isVideo = !!VIDEO_TYPES[type];
    if (!isImage && !isVideo) return err('Unsupported file type. Use JPG, PNG, WebP, GIF, AVIF, MP4 or WebM.', 415);
    const limit = isImage ? MAX_IMAGE : MAX_VIDEO;
    if (file.size > limit) return err(`File is too large. Maximum size is ${Math.round(limit / (1024 * 1024))} MB.`, 413);
    if (file.size === 0) return err('File is empty.', 400);
    const buf = await file.arrayBuffer();
    const id = 'm-' + randomHex(8);
    const ext = IMAGE_TYPES[type] || VIDEO_TYPES[type];
    const key = `media/${id}.${ext}`;
    const originalName = str(file.name || 'upload', 160) || 'upload';
    const mime = isImage ? type : type;
    const put = await env.FILES.put(key, buf, { httpMetadata: { contentType: mime, cacheControl: 'public, max-age=31536000, immutable' } });
    if (!put) return err('Storage write failed.', 500);
    await env.DB.prepare('INSERT INTO media_assets (id, key, name, alt, mime, size, created_at) VALUES (?,?,?,?,?,?,?)').bind(id, key, originalName, str(form.get('alt') || '', 200), mime, file.size, nowIso()).run();
    return json({ ok: true, asset: { id, key, name: originalName, alt: str(form.get('alt') || '', 200), mime, size: file.size, src: mediaUrl(key), isImage, isVideo } }, 201);
  }
  const mediaMatch = path.match(/^\/api\/admin\/media\/([A-Za-z0-9_-]+)$/);
  if (mediaMatch) {
    const id = mediaMatch[1];
    const asset = await env.DB.prepare('SELECT * FROM media_assets WHERE id = ?').bind(id).first();
    if (!asset) return err('Media not found.', 404);
    if (method === 'PATCH') {
      let body; try { body = await request.json(); } catch (_) { return err('Invalid request.'); }
      const name = str(body.name, 160) || asset.name;
      const alt = body.alt === undefined ? asset.alt : str(body.alt, 200);
      await env.DB.prepare('UPDATE media_assets SET name = ?, alt = ? WHERE id = ?').bind(name, alt, id).run();
      return json({ ok: true, asset: { id, key: asset.key, name, alt, src: mediaUrl(asset.key) } });
    }
    if (method === 'DELETE') {
      const used = await mediaUsedIn(env, asset.key);
      if (used.length) return json({ error: 'This file is still used by a project. Remove it from those projects before deleting it.', usedIn: used }, 409);
      const link = await env.DB.prepare('SELECT project_id FROM project_media WHERE media_id = ? LIMIT 1').bind(id).first();
      if (link) return err('This file is still used in a project gallery. Remove it there before deleting it.', 409);
      await env.FILES.delete(asset.key);
      await env.DB.prepare('DELETE FROM media_assets WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  return err('Not found.', 404);
}

async function adminSite(env) {
  return {
    settings: { ...DEFAULT_SETTINGS, ...(await getSetting(env, 'settings', DEFAULT_SETTINGS)) },
    about: { ...DEFAULT_ABOUT, ...(await getSetting(env, 'about', DEFAULT_ABOUT)) },
    skills: (await env.DB.prepare('SELECT id, name, category, proficiency_label, sort_order, published FROM skills ORDER BY sort_order ASC').all()).results || [],
    interests: (await env.DB.prepare('SELECT id, name, sort_order, published FROM interests ORDER BY sort_order ASC').all()).results || [],
    education: (await env.DB.prepare('SELECT id, institution, course, start_year, end_year, description, sort_order, published FROM education ORDER BY sort_order ASC').all()).results || [],
    experience: (await env.DB.prepare('SELECT id, organisation, role, description, start_date, end_date, link, sort_order, published FROM experience ORDER BY sort_order ASC').all()).results || [],
  };
}

async function serveMedia(request, env, rawKey) {
  const key = rawKey && !rawKey.startsWith('media/') ? 'media/' + rawKey : rawKey;
  if (!key || key.includes('..') || !/^media\/[A-Za-z0-9._-]+$/.test(key)) return err('Not found.', 404);
  const rangeHeader = request.headers.get('Range');
  let object;
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (m && (m[1] || m[2])) {
      const head = await env.FILES.head(key);
      if (!head) return err('Not found.', 404);
      const size = head.size;
      let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      let end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      }
      object = await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
      if (!object) return err('Not found.', 404);
      const headers = new Headers({
        'content-type': object.httpMetadata?.contentType || head.httpMetadata?.contentType || 'application/octet-stream',
        'cache-control': 'public, max-age=31536000, immutable',
        'accept-ranges': 'bytes',
        'content-range': `bytes ${start}-${end}/${size}`,
        'content-length': String(end - start + 1),
      });
      return new Response(object.body, { status: 206, headers });
    }
  }
  object = await env.FILES.get(key);
  if (!object) return err('Not found.', 404);
  const headers = new Headers({
    'content-type': object.httpMetadata?.contentType || 'application/octet-stream',
    'cache-control': 'public, max-age=31536000, immutable',
    'accept-ranges': 'bytes',
    'etag': object.httpEtag || '',
  });
  return new Response(object.body, { status: 200, headers });
}

// ============================================================
//  MAIN FETCH
// ============================================================
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    try {
      if (path.startsWith('/api/public/')) {
        // public API also serves preview for authenticated admins
        if (path.startsWith('/api/admin/')) return err('Not found.', 404);
      }
      if (path.startsWith('/api/')) {
        if (!env.DB) return err('CMS database is not attached yet.', 503);
        return await handleApi(request, env, url);
      }
      if (path.startsWith('/media/')) {
        if (!env.FILES) return err('Media storage is not attached yet.', 503);
        return await serveMedia(request, env, decodeURIComponent(path.slice('/media/'.length)));
      }
      if (path === '/admin' || path === '/admin/' || path === '/admin.html') {
        const assetUrl = new URL('/admin.html', url);
        const res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: 'GET', headers: request.headers }));
        const headers = new Headers(res.headers);
        headers.set('cache-control', 'no-store');
        headers.set('x-frame-options', 'DENY');
        headers.set('x-content-type-options', 'nosniff');
        headers.set('referrer-policy', 'same-origin');
        return new Response(res.body, { status: res.status, headers });
      }
      // admin APIs must never be cached or indexed
      return await env.ASSETS.fetch(request);
    } catch (e) {
      console.error('Worker error', e && e.stack || e);
      if (path.startsWith('/api/')) return err('Server error. Please try again.', 500);
      return new Response('Server error', { status: 500 });
    }
  },
};
