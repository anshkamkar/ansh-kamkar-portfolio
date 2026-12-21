// ============================================================
//  ANSH KAMKAR — Private Admin CMS front end (talks to /api/admin/*)
// ============================================================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, '<br />');
const fmtDate = (iso) => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' }); };
const fmtDateTime = (iso) => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString(undefined, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const fmtSize = (n) => (!n ? '0 KB' : n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 10);
const mediaPath = (key) => (key ? '/media/' + String(key).replace(/^media\//, '') : '');

const ROUTES = {
  overview: 'OVERVIEW', projects: 'PROJECTS', about: 'ABOUT ME', skills: 'SKILLS & TECHNOLOGIES',
  education: 'EDUCATION & EXPERIENCE', media: 'MEDIA LIBRARY', settings: 'WEBSITE SETTINGS',
};

const state = {
  view: 'overview', site: null, projects: [], media: [], overview: null, mfa: null,
  project: null, isNew: false, dirty: false, booted: false, mediaQuery: '',
};

function passwordIssue(pw) {
  if (!pw || pw.length < 12) return 'Password must be at least 12 characters.';
  const classes = [/[a-z]/.test(pw), /[A-Z]/.test(pw), /[0-9]/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;
  if (classes < 3) return 'Password must mix at least three of: lowercase, uppercase, numbers and symbols.';
  return '';
}

const loginView = $('#login-view');
const appView = $('#app-view');
const mainView = $('#main-view');
let toastTimer = null;

function toast(message, type = 'ok') {
  const wrap = $('#toast-wrap');
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3600);
}

async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', credentials: 'same-origin', headers: {} };
  if (opts.body instanceof FormData) init.body = opts.body;
  else if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch(path, init); } catch (_) { throw new Error('Network error. Check your connection and try again.'); }
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('json')) data = await res.json().catch(() => null);
  if (res.status === 401) {
    const message = (data && data.error) || 'Session expired. Sign in again.';
    if (state.booted) showLogin(message);
    throw Object.assign(new Error(message), { status: 401 });
  }
  if (!res.ok) throw Object.assign(new Error((data && data.error) || `Request failed (${res.status}).`), { status: res.status, data });
  return data;
}

/* ============================================================
   LOGIN / SETUP
   ============================================================ */
async function loadStatus() {
  try {
    const status = await api('/api/admin/status');
    if (status.authenticated) { state.booted = true; enterApp(status); return; }
    state.booted = false;
    appView.hidden = true; loginView.hidden = false;
    const loginForm = $('#login-form'), setupForm = $('#setup-form'), locked = $('#locked-msg');
    loginForm.hidden = true; setupForm.hidden = true; locked.hidden = true;
    if (!status.configured) {
      $('#login-eyebrow').textContent = 'FIRST-TIME SETUP';
      $('#login-title').innerHTML = 'CREATE<br />ACCESS';
      $('#login-sub').textContent = 'Create the single administrator account for this portfolio.';
      if (status.setupAvailable) setupForm.hidden = false; else locked.hidden = false;
    } else {
      $('#login-eyebrow').textContent = 'PRIVATE AREA';
      $('#login-title').innerHTML = 'ADMIN<br />ACCESS';
      $('#login-sub').textContent = 'Enter your administrator password.';
      loginForm.hidden = false;
    }
  } catch (e) {
    loginView.hidden = false; appView.hidden = true;
    $('#login-form').hidden = true; $('#setup-form').hidden = true;
    const locked = $('#locked-msg'); locked.hidden = false;
    locked.innerHTML = `<p>${esc(e.message || 'The admin service is not ready.')}</p><p>If storage was just attached, deploy the site once, then reload.</p>`;
  }
}

function showLogin(message = '') {
  state.booted = false; state.dirty = false;
  appView.hidden = true; loginView.hidden = false;
  const loginForm = $('#login-form'), setupForm = $('#setup-form'), locked = $('#locked-msg');
  loginForm.hidden = true; setupForm.hidden = true; locked.hidden = true;
  $('#login-eyebrow').textContent = 'PRIVATE AREA';
  $('#login-title').innerHTML = 'ADMIN<br />ACCESS';
  $('#login-sub').textContent = 'Enter your administrator password.';
  loginForm.hidden = false;
  const errBox = $('#login-error');
  if (message) { errBox.textContent = message; errBox.hidden = false; } else { errBox.hidden = true; }
  $('#login-password').value = '';
  setTimeout(() => $('#login-password').focus(), 50);
}

function setBusy(btn, busy, busyText) {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span>${esc(busyText || 'WORKING…')}</span>`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

async function onLogin(e) {
  e.preventDefault();
  const errBox = $('#login-error'); errBox.hidden = true;
  const pw = $('#login-password').value;
  const code = ($('#login-code')?.value || '').trim();
  if (!pw) { errBox.textContent = 'Enter your password.'; errBox.hidden = false; return; }
  const btn = $('#login-submit'); setBusy(btn, true, 'CHECKING…');
  try {
    const res = await api('/api/admin/login', { method: 'POST', body: { password: pw, code } });
    if (res && res.mfaRequired) {
      errBox.textContent = 'Enter the 6-digit code from your authenticator app, or a recovery code.';
      errBox.hidden = false;
      $('#login-code')?.focus();
      return;
    }
    $('#login-form').reset();
    state.booted = true; enterApp();
  } catch (err) {
    errBox.textContent = err.message; errBox.hidden = false;
  } finally { setBusy(btn, false); }
}

async function onSetup(e) {
  e.preventDefault();
  const errBox = $('#setup-error'); errBox.hidden = true;
  const setupKey = $('#setup-key').value, password = $('#setup-password').value, confirm = $('#setup-confirm').value;
  const issue = passwordIssue(password);
  if (issue) { errBox.textContent = issue; errBox.hidden = false; return; }
  if (password !== confirm) { errBox.textContent = 'The two passwords do not match.'; errBox.hidden = false; return; }
  const btn = $('#setup-submit'); setBusy(btn, true, 'CREATING…');
  try {
    await api('/api/admin/setup', { method: 'POST', body: { setupKey, password } });
    $('#setup-form').reset();
    state.booted = true; enterApp();
    toast('Administrator created. Welcome to the dashboard.', 'ok');
  } catch (err) {
    errBox.textContent = err.message; errBox.hidden = false;
  } finally { setBusy(btn, false); }
}

function bindLoginUi() {
  $('#login-form').addEventListener('submit', onLogin);
  $('#setup-form').addEventListener('submit', onSetup);
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.pw-toggle');
    if (!btn) return;
    const id = btn.dataset.toggle || (btn.id === 'login-pw-toggle' ? 'login-password' : '');
    const input = id ? document.getElementById(id) : null;
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? 'HIDE' : 'SHOW';
    if (btn.setAttribute) btn.setAttribute('aria-pressed', String(show));
  });
}

/* ============================================================
   SHELL / ROUTING
   ============================================================ */
async function enterApp(status) {
  if (!status) status = await api('/api/admin/status').catch(() => null);
  loginView.hidden = true; appView.hidden = false; state.booted = true; state.dirty = false;
  if (status && status.expiresAt) {
    $('#session-note').textContent = 'SESSION UNTIL ' + new Date(status.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  try { await loadAll(); } catch (e) { if (e.status === 401) return; toast(e.message, 'error'); }
  const hash = location.hash.replace(/^#\/?/, '').split('/')[0];
  const initial = ROUTES[hash] ? hash : 'overview';
  state.view = initial;
  await renderView();
}

async function loadAll() {
  const [site, projects, media, overview, mfa] = await Promise.all([
    api('/api/admin/site'), api('/api/admin/projects'), api('/api/admin/media'), api('/api/admin/overview'), api('/api/admin/mfa'),
  ]);
  state.site = site; state.projects = projects.projects; state.media = media.media; state.overview = overview; state.mfa = mfa;
}

async function refreshProjects() {
  const data = await api('/api/admin/projects');
  state.projects = data.projects;
  state.overview = await api('/api/admin/overview').catch(() => state.overview);
}

async function refreshMedia() {
  const data = await api('/api/admin/media');
  state.media = data.media;
}

function canLeave() {
  if (!state.dirty) return true;
  return window.confirm('You have unsaved changes. Discard them and leave this page?');
}

async function navigate(route) {
  if (!ROUTES[route] || route === state.view) { if (route === state.view) { appView.classList.remove('nav-open'); } return; }
  if (!canLeave()) return;
  state.dirty = false;
  state.view = route;
  appView.classList.remove('nav-open');
  $('#side-toggle').setAttribute('aria-expanded', 'false');
  try { history.replaceState(null, '', '#/' + route); } catch (_) { /* ignore */ }
  await renderView();
}

function updateDirtyUi() {
  const note = $('#dirty-note');
  if (!note) return;
  note.textContent = state.dirty ? 'UNSAVED CHANGES' : 'ALL CHANGES SAVED';
  note.classList.toggle('saved', !state.dirty);
}

function markDirty() {
  if (['project', 'about', 'skills', 'education', 'settings'].indexOf(state.view) === -1) return;
  state.dirty = true;
  updateDirtyUi();
}

async function renderView() {
  $$('#side-nav button').forEach((b) => b.classList.toggle('is-active', b.dataset.route === state.view));
  $('#crumb').textContent = state.view === 'project' ? 'PROJECTS / EDITOR' : (ROUTES[state.view] || 'OVERVIEW');
  mainView.scrollTop = 0; window.scrollTo(0, 0);
  try {
    if (state.view === 'overview') await renderOverview();
    else if (state.view === 'projects') await renderProjects();
    else if (state.view === 'project') renderProjectEditor();
    else if (state.view === 'about') renderAbout();
    else if (state.view === 'skills') renderSkills();
    else if (state.view === 'education') renderEducation();
    else if (state.view === 'media') await renderMedia();
    else if (state.view === 'settings') renderSettings();
  } catch (e) {
    if (e.status === 401) return;
    mainView.innerHTML = `<div class="empty"><b>Could not load this page.</b>${esc(e.message)}</div>`;
  }
}

/* ============================================================
   OVERVIEW
   ============================================================ */
async function renderOverview() {
  const o = await api('/api/admin/overview');
  state.overview = o;
  const recent = (o.recent || []).map((r) => `<li><span>${r.type === 'project' ? `<b>${esc(r.title)}</b> <span class="badge small ${esc(r.status)}">${esc(r.status)}</span>` : '<b>Website content</b> <span class="muted">settings, about, skills</span>'}</span><span class="when">${esc(fmtDateTime(r.updatedAt))}</span></li>`).join('') || '<li class="muted">No edits yet.</li>';
  const security = (o.security || []).map((e) => `<li><span><b>${esc(e.action)}</b>${e.detail ? ` <span class="muted">${esc(e.detail)}</span>` : ''}</span><span class="when">${esc(fmtDateTime(e.at))}${e.ok ? '' : ' · FAILED'}</span></li>`).join('') || '<li class="muted">No security events recorded yet.</li>';
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">DASHBOARD</p><h1 class="page-title">Overview</h1><p class="page-sub">Manage the portfolio content. Published changes appear on the public site without a redeploy.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="new-project">+ NEW PROJECT</button></div>
    </div>
    <div class="stat-grid">
      <div class="stat"><b>${o.published}</b><span>Published projects</span></div>
      <div class="stat"><b>${o.drafts}</b><span>Draft projects</span></div>
      <div class="stat"><b>${o.totalProjects}</b><span>Total projects</span></div>
      <div class="stat"><b>${o.mediaCount}</b><span>Media files</span></div>
    </div>
    <div class="quick" style="margin-bottom:18px">
      <button type="button" data-act="new-project"><b>Add a project →</b><small>Create a draft, add media and publish it to the glass deck.</small></button>
      <button type="button" data-route="settings"><b>Edit website info →</b><small>Hero text, about intro, contact links, footer and navigation.</small></button>
      <button type="button" data-route="media"><b>Open media library →</b><small>Upload images and reuse them across projects.</small></button>
    </div>
    <div class="grid-2">
      <div class="card"><h2 class="card-title">RECENTLY EDITED</h2><ul class="recent">${recent}</ul></div>
      <div class="card">
        <h2 class="card-title">CONTENT STATUS</h2>
        <ul class="status-list">
          <li><span class="dot"></span> Admin account protected by server-side password check</li>
          <li><span class="dot"></span> Database connected. Published projects: ${o.published}</li>
          <li><span class="dot"></span> File storage connected. Media files: ${o.mediaCount}</li>
          <li><span class="dot ${o.published ? '' : 'warn'}"></span> ${o.published ? 'Public website is showing published content' : 'No published projects yet. Publish one to show the deck.'}</li>
          <li><span class="dot ${o.mfaEnabled ? '' : 'warn'}"></span> ${o.mfaEnabled ? 'Two-factor authentication is enabled' : 'Two-factor authentication is not enabled'}</li>
        </ul>
        <hr class="divider" />
        <button type="button" class="btn ghost sm" data-act="export-backup">EXPORT CONTENT BACKUP ↓</button>
        <p class="note" style="margin-top:10px">Downloads projects, site content and media references as one JSON file.</p>
      </div>
    </div>
    <div class="card" style="margin-top:18px"><h2 class="card-title">SECURITY ACTIVITY</h2><ul class="recent">${security}</ul></div>`;
}

async function exportBackup() {
  try {
    const res = await fetch('/api/admin/export', { credentials: 'same-origin' });
    if (!res.ok) throw new Error('Export failed.');
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'portfolio-content-export.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Backup downloaded.', 'ok');
  } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================
   PROJECTS LIST
   ============================================================ */
async function renderProjects() {
  await refreshProjects();
  const rows = state.projects.map((p, i) => `
    <div class="proj-row" draggable="true" data-id="${esc(p.id)}">
      <button type="button" class="drag-handle" aria-label="Drag to reorder ${esc(p.name)}" title="Drag to reorder">⠿</button>
      ${p.thumbUrl ? `<img class="proj-thumb" src="${esc(p.thumbUrl)}" alt="" loading="lazy" />` : `<div class="proj-thumb">${esc((p.name || '?').slice(0, 1))}</div>`}
      <div class="proj-info"><b>${esc(p.name)}</b><small>${esc(p.category || 'NO CATEGORY')} · ORDER ${String(i + 1).padStart(2, '0')} · ${p.galleryCount} GALLERY ITEM${p.galleryCount === 1 ? '' : 'S'}</small></div>
      <div class="proj-badges"><span class="badge ${p.status === 'published' ? 'published' : 'draft'}">${p.status === 'published' ? 'Published' : 'Draft'}</span>${p.featured ? '<span class="badge featured">Featured</span>' : ''}</div>
      <div class="proj-actions">
        <button type="button" class="mini-btn" data-act="proj-up" data-id="${esc(p.id)}" title="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="mini-btn" data-act="proj-down" data-id="${esc(p.id)}" title="Move down" ${i === state.projects.length - 1 ? 'disabled' : ''}>↓</button>
        <button type="button" class="btn ghost sm" data-act="edit-project" data-id="${esc(p.id)}">Edit</button>
        <button type="button" class="btn ghost sm" data-act="preview-project" data-id="${esc(p.id)}" title="Open saved draft in the public site">Preview ↗</button>
        <button type="button" class="btn danger sm" data-act="delete-project" data-id="${esc(p.id)}">Delete</button>
      </div>
    </div>`).join('');
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">CONTENT</p><h1 class="page-title">Projects</h1><p class="page-sub">Drag rows to set the deck order. Drafts stay private. Published projects appear as glass cards on the public site.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="new-project">+ NEW PROJECT</button></div>
    </div>
    ${state.projects.length ? `<div class="proj-list" id="proj-list">${rows}</div>` : `<div class="empty"><b>No projects yet.</b>Create your first project to add a card to the glass deck.</div>`}
    <p class="note" style="margin-top:14px">The public deck automatically adapts its spacing when there are more than five published projects. No card is hardcoded.</p>`;

  const list = $('#proj-list');
  if (!list) return;
  let dragId = null;
  list.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.proj-row'); if (!row) return;
    dragId = row.dataset.id; row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', dragId); } catch (_) { /* ignore */ }
  });
  list.addEventListener('dragend', (e) => { const row = e.target.closest('.proj-row'); if (row) row.classList.remove('dragging'); $$('.drag-over', list).forEach((x) => x.classList.remove('drag-over')); });
  list.addEventListener('dragover', (e) => {
    e.preventDefault(); const row = e.target.closest('.proj-row'); if (!row || row.dataset.id === dragId) return;
    $$('.drag-over', list).forEach((x) => x.classList.remove('drag-over')); row.classList.add('drag-over');
  });
  list.addEventListener('drop', async (e) => {
    e.preventDefault(); const row = e.target.closest('.proj-row'); if (!row || !dragId) return;
    const ids = state.projects.map((p) => p.id).filter((id) => id !== dragId);
    const targetIdx = ids.indexOf(row.dataset.id);
    ids.splice(targetIdx < 0 ? ids.length : targetIdx, 0, dragId);
    dragId = null;
    await applyProjectOrder(ids);
  });
}

async function applyProjectOrder(ids) {
  try {
    const data = await api('/api/admin/projects/reorder', { method: 'POST', body: { ids } });
    state.projects = data.projects;
    await renderProjects();
    toast('Deck order saved.', 'ok');
  } catch (e) { toast(e.message, 'error'); await renderProjects(); }
}

async function moveProject(id, dir) {
  const ids = state.projects.map((p) => p.id);
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await applyProjectOrder(ids);
}

async function deleteProject(id) {
  const p = state.projects.find((x) => x.id === id) || (state.project && state.project.id === id ? state.project : null);
  const name = p ? p.name : 'this project';
  if (!window.confirm(`Delete "${name}"? The project and its case file are removed permanently. Uploaded media stays in the Media Library.`)) return;
  try {
    await api('/api/admin/projects/' + encodeURIComponent(id), { method: 'DELETE' });
    state.project = null; state.dirty = false;
    toast('Project deleted.', 'ok');
    if (state.view === 'project') { state.view = 'projects'; history.replaceState(null, '', '#/projects'); await renderView(); }
    else await renderProjects();
    state.overview = await api('/api/admin/overview').catch(() => state.overview);
  } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================
   PROJECT EDITOR
   ============================================================ */
function blankProject() {
  return {
    id: '', name: '', lower: false, tagline: '', category: '', year: '', accent: '#ffb37a', description: '',
    overview: '', motivation: '', problem: '', challenges: '', notes: '',
    features: [], technologies: [], process: [], sections: [], thumbnail: '', heroImage: '',
    github: '', liveDemo: '', extraLinks: [], status: 'draft', featured: false, sortOrder: '', gallery: [],
  };
}

async function openProjectEditor(id) {
  if (!canLeave()) return;
  state.dirty = false;
  try {
    if (id === 'new') {
      const maxOrder = state.projects.reduce((m, p) => Math.max(m, p.order || 0), 0);
      state.project = { ...blankProject(), sortOrder: maxOrder + 1 };
      state.isNew = true;
    } else {
      const data = await api('/api/admin/projects/' + encodeURIComponent(id));
      state.project = data.project;
      state.isNew = false;
    }
    state.view = 'project';
    history.replaceState(null, '', '#/projects');
    await renderView();
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

function processRowHtml(s = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields">
      <div class="field span-2"><input type="text" data-f="title" placeholder="Step title (for example: FRAME)" value="${esc(s.title || '')}" /></div>
      <div class="field span-2"><textarea data-f="text" rows="2" placeholder="What happened in this step">${esc(s.text || '')}</textarea></div>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}
function sectionRowHtml(s = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields">
      <div class="field span-2"><input type="text" data-f="title" placeholder="Section title" value="${esc(s.title || '')}" /></div>
      <div class="field span-2"><textarea data-f="body" rows="3" placeholder="Section content">${esc(s.body || '')}</textarea></div>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}
function linkRowHtml(l = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)">
      <input type="text" data-f="label" placeholder="Label (for example: DESIGN FILE)" value="${esc(l.label || '')}" />
      <input type="url" data-f="url" placeholder="https://…" value="${esc(l.url || '')}" />
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}
function galleryRowHtml(g = {}) {
  const isVideo = String(g.mime || '').startsWith('video/');
  const src = g.src || mediaPath(g.key);
  const preview = isVideo ? `<video class="gallery-thumb" src="${esc(src)}" muted preload="metadata"></video>` : `<img class="gallery-thumb" src="${esc(src)}" alt="" />`;
  return `<div class="gallery-row" data-gallery data-media-id="${esc(g.mediaId || g.id || '')}" data-key="${esc(g.key || '')}" data-mime="${esc(g.mime || '')}" data-name="${esc(g.name || '')}" data-src="${esc(src)}">
    ${preview}
    <input type="text" data-galt placeholder="Alt text or caption" value="${esc(g.alt || '')}" aria-label="Alt text" />
    <span class="gname">${esc(g.name || g.key || '')}</span>
    <div class="repeat-tools" style="flex-direction:row"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove from gallery">✕</button></div>
  </div>`;
}

function mediaPreviewHtml(src, mime, label) {
  if (!src) return `<div class="media-preview empty-prev" data-preview>${esc(label || 'NO IMAGE SELECTED')}</div>`;
  if (String(mime || '').startsWith('video/')) return `<div class="media-preview" data-preview><video src="${esc(src)}" muted preload="metadata"></video></div>`;
  return `<div class="media-preview" data-preview><img src="${esc(src)}" alt="" /></div>`;
}

function renderProjectEditor() {
  const p = state.project;
  if (!p) { state.view = 'projects'; renderView(); return; }
  const processRows = (p.process || []).map(processRowHtml).join('');
  const sectionRows = (p.sections || []).map(sectionRowHtml).join('');
  const linkRows = (p.extraLinks || []).map(linkRowHtml).join('');
  const galleryRows = (p.gallery || []).map(galleryRowHtml).join('');
  const thumbSrc = p.thumbUrl || mediaPath(p.thumbnail);
  const heroSrc = p.heroUrl || mediaPath(p.heroImage);
  const isPublished = p.status === 'published';
  mainView.innerHTML = `
    <div class="editor-head">
      <div>
        <p class="page-kicker"><button type="button" class="link-btn" data-route="projects" style="padding-left:0">← ALL PROJECTS</button></p>
        <h1>${state.isNew ? 'New project' : esc(p.name || 'Untitled project')}</h1>
        <div class="row" style="margin-top:10px"><span class="badge ${isPublished ? 'published' : 'draft'}" id="editor-status-badge">${isPublished ? 'Published' : 'Draft'}</span>${p.id ? `<span class="mono small faint">ID: ${esc(p.id)}</span>` : '<span class="mono small faint">NEW — NOT SAVED YET</span>'}</div>
      </div>
      <div class="editor-actions">
        ${p.id ? `<button type="button" class="btn ghost sm" data-act="preview-project" data-id="${esc(p.id)}">PREVIEW ↗</button>` : ''}
        ${!state.isNew ? `<button type="button" class="btn danger sm" data-act="delete-project" data-id="${esc(p.id)}">DELETE</button>` : ''}
        <button type="button" class="btn primary sm" data-act="save-project">SAVE</button>
      </div>
    </div>
    <form id="project-form" autocomplete="off">
      <div class="card">
        <h2 class="subhead">BASIC INFORMATION</h2>
        <div class="form-grid">
          <div class="field"><label for="p-name">PROJECT NAME *</label><input id="p-name" type="text" maxlength="120" value="${esc(p.name)}" placeholder="For example: NEW EXPERIMENT" /></div>
          <div class="field"><label for="p-tagline">SHORT TAGLINE</label><input id="p-tagline" type="text" maxlength="240" value="${esc(p.tagline)}" placeholder="One italic line shown on the card and case file" /></div>
          <div class="field"><label for="p-category">CATEGORY</label><input id="p-category" type="text" maxlength="120" value="${esc(p.category)}" placeholder="For example: WEB / EXPERIMENT" /></div>
          <div class="field"><label for="p-year">YEAR <span class="hint">(optional)</span></label><input id="p-year" type="text" maxlength="20" value="${esc(p.year)}" placeholder="Leave empty if unknown" /></div>
          <div class="field"><label for="p-description">SHORT DESCRIPTION</label><textarea id="p-description" rows="2" maxlength="1200" placeholder="One or two factual sentences">${esc(p.description)}</textarea></div>
          <div class="field"><label for="p-accent">CARD ACCENT COLOUR</label><div class="row"><input id="p-accent" type="color" value="${esc(p.accent || '#ffb37a')}" /><input id="p-accent-text" type="text" maxlength="7" value="${esc(p.accent || '#ffb37a')}" style="max-width:120px" aria-label="Accent hex value" /></div></div>
          <div class="field"><label for="p-status">STATUS</label><select id="p-status"><option value="draft" ${!isPublished ? 'selected' : ''}>Draft — private</option><option value="published" ${isPublished ? 'selected' : ''}>Published — live on site</option></select></div>
          <div class="field"><label for="p-order">DISPLAY ORDER</label><input id="p-order" type="number" min="0" max="9999" value="${esc(p.sortOrder)}" /><span class="hint">Projects are ordered by this number. You can also drag rows on the Projects page.</span></div>
          <div class="row span-2" style="gap:22px">
            <label class="check"><input id="p-featured" type="checkbox" ${p.featured ? 'checked' : ''} /> Featured project</label>
            <label class="check"><input id="p-lower" type="checkbox" ${p.lower ? 'checked' : ''} /> Keep name lowercase on the card</label>
          </div>
        </div>
      </div>

      <div class="card">
        <h2 class="subhead">PROJECT CONTENT</h2>
        <div class="form-grid">
          <div class="field span-2"><label for="p-overview">FULL OVERVIEW</label><textarea id="p-overview" rows="4" placeholder="The idea, the audience and what makes it useful.">${esc(p.overview)}</textarea></div>
          <div class="field"><label for="p-motivation">MOTIVATION</label><textarea id="p-motivation" rows="3" placeholder="Why this project exists.">${esc(p.motivation)}</textarea></div>
          <div class="field"><label for="p-problem">PROBLEM BEING SOLVED</label><textarea id="p-problem" rows="3" placeholder="What problem does it answer?">${esc(p.problem)}</textarea></div>
          <div class="field"><label for="p-features">FEATURES <span class="hint">(one per line)</span></label><textarea id="p-features" rows="5" placeholder="To-do list workflow&#10;Productivity-focused interface">${esc((p.features || []).join('\n'))}</textarea></div>
          <div class="field"><label for="p-technologies">TECHNOLOGIES USED <span class="hint">(one per line)</span></label><textarea id="p-technologies" rows="5" placeholder="Only list real tools. Leave empty if none.">${esc((p.technologies || []).join('\n'))}</textarea></div>
          <div class="field"><label for="p-challenges">CHALLENGES AND LEARNINGS</label><textarea id="p-challenges" rows="4" placeholder="What was hard and what changed after testing?">${esc(p.challenges)}</textarea></div>
          <div class="field"><label for="p-notes">ADDITIONAL NOTES</label><textarea id="p-notes" rows="4" placeholder="Anything else worth mentioning.">${esc(p.notes)}</textarea></div>
        </div>
        <hr class="divider" />
        <div class="row between" style="margin-bottom:10px"><h3 class="card-title" style="margin:0">DEVELOPMENT PROCESS</h3><button type="button" class="btn ghost sm" data-act="add-process">+ ADD STEP</button></div>
        <div class="repeat-list" id="process-rows">${processRows}</div>
        <p class="note" style="margin-top:8px">Each step has a title and a description. Empty steps are skipped.</p>
        <hr class="divider" />
        <div class="row between" style="margin-bottom:10px"><h3 class="card-title" style="margin:0">EXTRA CONTENT SECTIONS</h3><button type="button" class="btn ghost sm" data-act="add-section">+ ADD SECTION</button></div>
        <div class="repeat-list" id="section-rows">${sectionRows}</div>
        <p class="note" style="margin-top:8px">Use sections for anything that does not fit above: design notes, research, future plans, data, and so on.</p>
      </div>

      <div class="card">
        <h2 class="subhead">MEDIA</h2>
        <div class="form-grid">
          <div class="field"><span class="field-label">PROJECT THUMBNAIL <span class="hint">(shown on the glass card face)</span></span>
            <div class="media-field" data-media-field="thumbnail">
              <div data-preview-wrap>${mediaPreviewHtml(thumbSrc, '', 'NO THUMBNAIL')}</div>
              <div class="media-field-actions">
                <div class="row"><button type="button" class="btn ghost sm" data-act="pick-thumb">CHOOSE / UPLOAD</button><button type="button" class="btn ghost sm" data-act="clear-thumb">REMOVE</button></div>
                <span class="fname" data-fname>${esc(p.thumbnail || 'Using the generated card face')}</span>
                <input type="hidden" id="p-thumbnail" value="${esc(p.thumbnail || '')}" />
              </div>
            </div>
          </div>
          <div class="field"><span class="field-label">PROJECT HERO IMAGE <span class="hint">(top of the case file)</span></span>
            <div class="media-field" data-media-field="hero">
              <div data-preview-wrap>${mediaPreviewHtml(heroSrc, '', 'NO HERO IMAGE')}</div>
              <div class="media-field-actions">
                <div class="row"><button type="button" class="btn ghost sm" data-act="pick-hero">CHOOSE / UPLOAD</button><button type="button" class="btn ghost sm" data-act="clear-hero">REMOVE</button></div>
                <span class="fname" data-fname>${esc(p.heroImage || 'Placeholder shown in the case file')}</span>
                <input type="hidden" id="p-hero-image" value="${esc(p.heroImage || '')}" />
              </div>
            </div>
          </div>
        </div>
        <hr class="divider" />
        <div class="row between" style="margin-bottom:10px"><h3 class="card-title" style="margin:0">SCREENSHOTS / VIDEO GALLERY</h3><button type="button" class="btn ghost sm" data-act="add-gallery">+ ADD FROM MEDIA LIBRARY</button></div>
        <div class="gallery-list" id="gallery-list">${galleryRows}</div>
        ${galleryRows ? '' : '<p class="note">No screenshots yet. Add images or a short MP4/WebM clip from the media library.</p>'}
        <p class="note" style="margin-top:8px">Use ↑ ↓ to set the order. The first six items appear in the public case file.</p>
      </div>

      <div class="card">
        <h2 class="subhead">LINKS</h2>
        <div class="form-grid">
          <div class="field"><label for="p-github">GITHUB REPOSITORY URL</label><input id="p-github" type="url" maxlength="800" value="${esc(p.github)}" placeholder="https://github.com/…" /></div>
          <div class="field"><label for="p-livedemo">LIVE DEMO URL</label><input id="p-livedemo" type="url" maxlength="800" value="${esc(p.liveDemo)}" placeholder="https://…" /></div>
        </div>
        <hr class="divider" />
        <div class="row between" style="margin-bottom:10px"><h3 class="card-title" style="margin:0">ADDITIONAL LINKS</h3><button type="button" class="btn ghost sm" data-act="add-link">+ ADD LINK</button></div>
        <div class="repeat-list" id="link-rows">${linkRows}</div>
      </div>

      <div class="editor-foot">
        <span class="dirty-note saved" id="dirty-note">ALL CHANGES SAVED</span>
        <div class="row">
          ${p.id ? `<button type="button" class="btn ghost sm" data-act="preview-project" data-id="${esc(p.id)}">PREVIEW ↗</button>` : ''}
          ${!state.isNew ? `<button type="button" class="btn danger sm" data-act="delete-project" data-id="${esc(p.id)}">DELETE</button>` : ''}
          <button type="button" class="btn primary sm" data-act="save-project">SAVE PROJECT</button>
        </div>
      </div>
    </form>`;
  state.dirty = false;
  bindAccentSync();
}

function bindAccentSync() {
  const a = $('#p-accent'), b = $('#p-accent-text');
  if (!a || !b) return;
  a.addEventListener('input', () => { b.value = a.value; markDirty(); });
  b.addEventListener('input', () => { if (/^#[0-9a-fA-F]{6}$/.test(b.value)) a.value = b.value; markDirty(); });
}

function collectRows(containerSel, fields) {
  const wrap = $(containerSel);
  if (!wrap) return [];
  return $$('[data-row]', wrap).map((row) => {
    const o = {};
    fields.forEach((f) => { const el = row.querySelector(`[data-f="${f}"]`); o[f] = el ? el.value : ''; });
    return o;
  });
}

function readProjectForm() {
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  const checked = (id) => { const el = document.getElementById(id); return !!(el && el.checked); };
  const features = val('p-features').split('\n').map((s) => s.trim()).filter(Boolean);
  const technologies = val('p-technologies').split('\n').map((s) => s.trim()).filter(Boolean);
  const gallery = $$('#gallery-list [data-gallery]').map((row) => ({
    mediaId: row.dataset.mediaId, key: row.dataset.key, name: row.dataset.name, mime: row.dataset.mime,
    alt: (row.querySelector('[data-galt]') || {}).value || '',
  }));
  return {
    name: val('p-name').trim(),
    lower: checked('p-lower'),
    tagline: val('p-tagline'),
    category: val('p-category'),
    year: val('p-year'),
    accent: val('p-accent-text') || val('p-accent'),
    description: val('p-description'),
    overview: val('p-overview'),
    motivation: val('p-motivation'),
    problem: val('p-problem'),
    challenges: val('p-challenges'),
    notes: val('p-notes'),
    features, technologies,
    process: collectRows('#process-rows', ['title', 'text']),
    sections: collectRows('#section-rows', ['title', 'body']).map((s) => ({ ...s, id: '' })),
    extraLinks: collectRows('#link-rows', ['label', 'url']),
    thumbnail: val('p-thumbnail'),
    heroImage: val('p-hero-image'),
    github: val('p-github'),
    liveDemo: val('p-livedemo'),
    status: val('p-status') === 'published' ? 'published' : 'draft',
    featured: checked('p-featured'),
    sortOrder: val('p-order') === '' ? null : Number(val('p-order')),
    gallery,
  };
}

async function saveProject() {
  const form = $('#project-form');
  if (!form) return null;
  const payload = readProjectForm();
  if (!payload.name) { toast('Project name is required.', 'error'); const n = $('#p-name'); if (n) n.focus(); return null; }
  const btn = document.querySelector('.editor-foot [data-act="save-project"]');
  setBusy(btn, true, 'SAVING…');
  try {
    let data;
    if (state.isNew) data = await api('/api/admin/projects', { method: 'POST', body: payload });
    else data = await api('/api/admin/projects/' + encodeURIComponent(state.project.id), { method: 'PUT', body: payload });
    state.project = data.project; state.isNew = false; state.dirty = false;
    await refreshProjects();
    await renderProjectEditor();
    const isPub = state.project.status === 'published';
    toast(isPub ? 'Saved. Project is published and live.' : 'Saved as draft. It stays private until published.', 'ok');
    return state.project;
  } catch (e) {
    if (e.status !== 401) toast(e.message, 'error');
    return null;
  } finally { setBusy(btn, false); }
}

async function previewProject(id) {
  if (state.view === 'project' && state.dirty) {
    const saved = await saveProject();
    if (!saved) return;
    id = saved.id;
  }
  if (!id) { toast('Save the project first, then preview it.', 'error'); return; }
  window.open('/?preview=' + encodeURIComponent(id), '_blank', 'noopener');
}

/* media picker modal */
function closeModal() { const m = $('#modal'); m.hidden = true; $('#modal-body').innerHTML = ''; }
function openModal(title, bodyHtml) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = bodyHtml;
  $('#modal').hidden = false;
}

async function openMediaPicker(opts = {}) {
  const acceptVideo = opts.accept === 'any';
  const multiple = !!opts.multiple;
  openModal(opts.title || 'Choose media', `
    <p class="picker-hint">${multiple ? 'Click files to add them to the gallery. You can upload new files directly here.' : 'Click a file to select it, or upload a new one.'}</p>
    <div class="row" style="margin-bottom:14px">
      <label class="btn primary sm upload-btn">UPLOAD FILE<input type="file" id="picker-file" accept="${acceptVideo ? 'image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm' : 'image/jpeg,image/png,image/webp,image/gif,image/avif'}" ${multiple ? 'multiple' : ''} /></label>
      <span class="note" id="picker-status"></span>
    </div>
    <div class="media-grid" id="picker-grid"></div>`);
  const grid = $('#picker-grid');
  async function paint() {
    try { await refreshMedia(); } catch (_) { /* ignore */ }
    const items = state.media.filter((m) => (acceptVideo ? (m.isImage || m.isVideo) : m.isImage));
    grid.innerHTML = items.length ? items.map((m) => `
      <button type="button" class="media-card media-select" data-pick-id="${esc(m.id)}" style="text-align:left;padding:0;border-radius:var(--r)">
        <div class="thumb">${m.isImage ? `<img src="${esc(m.src)}" alt="" loading="lazy" />` : `<video src="${esc(m.src)}" muted preload="metadata"></video>`}</div>
        <div class="info"><b>${esc(m.name)}</b><div class="meta"><span>${esc(fmtSize(m.size))}</span><span>${m.isVideo ? 'VIDEO' : 'IMAGE'}</span></div></div>
      </button>`).join('') : '<div class="empty" style="grid-column:1/-1"><b>No media yet.</b>Upload an image to get started.</div>';
    grid.onclick = (e) => {
      const card = e.target.closest('[data-pick-id]'); if (!card) return;
      const asset = state.media.find((m) => m.id === card.dataset.pickId); if (!asset) return;
      if (opts.onPick) opts.onPick(asset);
      if (!multiple) closeModal();
      else { card.style.outline = '2px solid var(--ink)'; card.disabled = true; }
    };
  }
  await paint();
  $('#picker-file').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []); if (!files.length) return;
    const status = $('#picker-status');
    if (status) status.textContent = 'Uploading…';
    const added = [];
    for (const f of files) {
      try { const r = await uploadFile(f); if (r) added.push(r); } catch (err) { toast(f.name + ': ' + err.message, 'error'); }
    }
    if (added.length) toast(added.length + ' file' + (added.length === 1 ? '' : 's') + ' uploaded.', 'ok');
    await paint();
    if (multiple) added.forEach((a) => { if (opts.onPick) opts.onPick(a); });
    else if (added.length && opts.onPick) { opts.onPick(added[0]); closeModal(); }
  });
}

function setMediaField(kind, asset) {
  const input = document.getElementById(kind === 'thumbnail' ? 'p-thumbnail' : 'p-hero-image');
  const wrap = document.querySelector(`[data-media-field="${kind}"]`);
  if (!wrap) return;
  wrap.querySelector('[data-fname]').textContent = asset ? (asset.name + ' · ' + asset.key) : (kind === 'thumbnail' ? 'Using the generated card face' : 'Placeholder shown in the case file');
  wrap.querySelector('[data-preview-wrap]').innerHTML = asset
    ? `<div class="media-preview"><img src="${esc(asset.src)}" alt="" /></div>`
    : mediaPreviewHtml('', '', kind === 'thumbnail' ? 'NO THUMBNAIL' : 'NO HERO IMAGE');
  if (input) input.value = asset ? asset.key : '';
  markDirty();
}

function addGalleryAsset(asset) {
  const list = $('#gallery-list'); if (!list || !asset) return;
  if (list.querySelector(`[data-gallery][data-media-id="${asset.id}"]`)) { toast('That file is already in the gallery.', 'error'); return; }
  list.insertAdjacentHTML('beforeend', galleryRowHtml({ mediaId: asset.id, key: asset.key, name: asset.name, mime: asset.mime, src: asset.src, alt: asset.alt || '' }));
  markDirty();
}

/* ============================================================
   ABOUT / INTERESTS
   ============================================================ */
function interestRowHtml(i = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields" style="grid-template-columns:minmax(0,1fr) auto">
      <input type="text" data-f="name" placeholder="Area of interest" value="${esc(i.name || '')}" />
      <label class="check"><input type="checkbox" data-f="published" ${i.published === 0 || i.published === false ? '' : 'checked'} /> Visible</label>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}

function renderAbout() {
  const a = state.site.about || {}, interests = state.site.interests || [];
  const profileSrc = mediaPath(a.profileImage);
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">CONTENT</p><h1 class="page-title">About Me</h1><p class="page-sub">This text feeds the public About section. Education facts come from the first published Education entry.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="save-about">SAVE ABOUT</button></div>
    </div>
    <form id="about-form" autocomplete="off">
      <div class="card">
        <h2 class="subhead">PROFILE</h2>
        <div class="form-grid">
          <div class="field"><label for="a-name">NAME</label><input id="a-name" type="text" maxlength="80" value="${esc(a.name || '')}" /></div>
          <div class="field"><label for="a-kicker">HEADLINE / KICKER <span class="hint">(line breaks allowed)</span></label><textarea id="a-kicker" rows="2" maxlength="300">${esc(a.kicker || '')}</textarea></div>
          <div class="field span-2"><label for="a-lead">SHORT INTRODUCTION / BIOGRAPHY</label><textarea id="a-lead" rows="5" maxlength="3000">${esc(a.lead || '')}</textarea></div>
          <div class="field"><label for="a-soft">SHORT SOFT LINE</label><input id="a-soft" type="text" maxlength="300" value="${esc(a.soft || '')}" /></div>
          <div class="field"><span class="field-label">PROFILE IMAGE <span class="hint">(optional — not currently shown in the public layout)</span></span>
            <div class="media-field" data-media-field="profile">
              <div data-preview-wrap>${mediaPreviewHtml(profileSrc, '', 'NO PROFILE IMAGE')}</div>
              <div class="media-field-actions">
                <div class="row"><button type="button" class="btn ghost sm" data-act="pick-profile">CHOOSE / UPLOAD</button><button type="button" class="btn ghost sm" data-act="clear-profile">REMOVE</button></div>
                <span class="fname" data-fname>${esc(a.profileImage || 'No image selected')}</span>
                <input type="hidden" id="a-profile-image" value="${esc(a.profileImage || '')}" />
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="row between" style="margin-bottom:12px"><h2 class="card-title" style="margin:0">AREAS OF INTEREST</h2><button type="button" class="btn ghost sm" data-act="add-interest">+ ADD INTEREST</button></div>
        <div class="repeat-list" id="interest-rows">${interests.map(interestRowHtml).join('')}</div>
        <p class="note" style="margin-top:10px">Unpublished items stay hidden on the public site. Order here is the order on the site.</p>
      </div>
      <div class="editor-foot"><span class="dirty-note saved" id="dirty-note">ALL CHANGES SAVED</span><button type="button" class="btn primary sm" data-act="save-about">SAVE ABOUT</button></div>
    </form>`;
  state.dirty = false;
}

function readRepeat(containerSel, fields) {
  const wrap = $(containerSel); if (!wrap) return [];
  return $$('[data-row]', wrap).map((row) => {
    const o = {};
    fields.forEach((f) => {
      const el = row.querySelector(`[data-f="${f}"]`);
      if (!el) return;
      o[f] = el.type === 'checkbox' ? el.checked : el.value;
    });
    return o;
  });
}

async function saveAbout() {
  const val = (id) => (document.getElementById(id) || {}).value || '';
  const about = { name: val('a-name'), kicker: val('a-kicker'), lead: val('a-lead'), soft: val('a-soft'), profileImage: val('a-profile-image') };
  const interests = readRepeat('#interest-rows', ['name', 'published']).filter((i) => i.name.trim());
  try {
    const r = await api('/api/admin/site/about', { method: 'PUT', body: about });
    const r2 = await api('/api/admin/site/interests', { method: 'PUT', body: { items: interests } });
    state.site.about = r.about; state.site.interests = r2.items;
    state.dirty = false; updateDirtyUi();
    toast('About section saved. It is live on the public site.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

/* ============================================================
   SKILLS
   ============================================================ */
function skillRowHtml(s = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields">
      <div class="field"><input type="text" data-f="name" placeholder="Skill or technology" value="${esc(s.name || '')}" /></div>
      <div class="field"><input type="text" data-f="category" placeholder="Category (optional)" value="${esc(s.category || '')}" /></div>
      <div class="field"><input type="text" data-f="proficiency_label" placeholder="Proficiency label (optional, no percentages needed)" value="${esc(s.proficiency_label || '')}" /></div>
      <div class="field" style="justify-content:flex-end"><label class="check"><input type="checkbox" data-f="published" ${s.published === 0 || s.published === false ? '' : 'checked'} /> Visible on site</label></div>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}

function renderSkills() {
  const items = state.site.skills || [];
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">CONTENT</p><h1 class="page-title">Skills &amp; Technologies</h1><p class="page-sub">Shown as “Areas of Practice” in the About section. Order here is the order on the site.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="save-skills">SAVE SKILLS</button></div>
    </div>
    <form id="skills-form" autocomplete="off">
      <div class="card">
        <div class="row between" style="margin-bottom:12px"><h2 class="card-title" style="margin:0">SKILLS LIST</h2><button type="button" class="btn ghost sm" data-act="add-skill">+ ADD SKILL</button></div>
        <div class="repeat-list" id="skill-rows">${items.map(skillRowHtml).join('')}</div>
        ${items.length ? '' : '<div class="empty"><b>No skills yet.</b>Add a skill to show it in the About section.</div>'}
      </div>
      <div class="editor-foot"><span class="dirty-note saved" id="dirty-note">ALL CHANGES SAVED</span><button type="button" class="btn primary sm" data-act="save-skills">SAVE SKILLS</button></div>
    </form>`;
  state.dirty = false;
}

async function saveSkills() {
  const items = readRepeat('#skill-rows', ['name', 'category', 'proficiency_label', 'published']).filter((s) => s.name.trim())
    .map((s) => ({ ...s, id: '', sort_order: 0 }));
  try {
    const r = await api('/api/admin/site/skills', { method: 'PUT', body: { items } });
    state.site.skills = r.items;
    state.dirty = false; updateDirtyUi();
    toast('Skills saved.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

/* ============================================================
   EDUCATION & EXPERIENCE
   ============================================================ */
function eduRowHtml(s = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields">
      <div class="field"><input type="text" data-f="institution" placeholder="Institution" value="${esc(s.institution || '')}" /></div>
      <div class="field"><input type="text" data-f="course" placeholder="Course / degree" value="${esc(s.course || '')}" /></div>
      <div class="field"><input type="text" data-f="start_year" placeholder="Start year" value="${esc(s.start_year || '')}" /></div>
      <div class="field"><input type="text" data-f="end_year" placeholder="End year (or expected)" value="${esc(s.end_year || '')}" /></div>
      <div class="field span-2"><textarea data-f="description" rows="2" placeholder="Description (optional)">${esc(s.description || '')}</textarea></div>
      <div class="field" style="justify-content:flex-end"><label class="check"><input type="checkbox" data-f="published" ${s.published === 0 || s.published === false ? '' : 'checked'} /> Visible on site</label></div>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}
function expRowHtml(s = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields">
      <div class="field"><input type="text" data-f="organisation" placeholder="Organisation" value="${esc(s.organisation || '')}" /></div>
      <div class="field"><input type="text" data-f="role" placeholder="Role / activity" value="${esc(s.role || '')}" /></div>
      <div class="field"><input type="text" data-f="start_date" placeholder="Start date (for example: 2025)" value="${esc(s.start_date || '')}" /></div>
      <div class="field"><input type="text" data-f="end_date" placeholder="End date (or Present)" value="${esc(s.end_date || '')}" /></div>
      <div class="field span-2"><textarea data-f="description" rows="2" placeholder="Description">${esc(s.description || '')}</textarea></div>
      <div class="field"><input type="url" data-f="link" placeholder="External link (optional)" value="${esc(s.link || '')}" /></div>
      <div class="field" style="justify-content:flex-end"><label class="check"><input type="checkbox" data-f="published" ${s.published === 0 || s.published === false ? '' : 'checked'} /> Visible on site</label></div>
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}

function renderEducation() {
  const edu = state.site.education || [], exp = state.site.experience || [];
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">CONTENT</p><h1 class="page-title">Education &amp; Experience</h1><p class="page-sub">The first published education entry fills the degree and university facts in the About section. Other entries and experience appear in an extra list when present.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="save-education">SAVE ALL</button></div>
    </div>
    <form id="education-form" autocomplete="off">
      <div class="card">
        <div class="row between" style="margin-bottom:12px"><h2 class="card-title" style="margin:0">EDUCATION</h2><button type="button" class="btn ghost sm" data-act="add-edu">+ ADD EDUCATION</button></div>
        <div class="repeat-list" id="edu-rows">${edu.map(eduRowHtml).join('')}</div>
        ${edu.length ? '' : '<p class="note">No education entries yet.</p>'}
      </div>
      <div class="card">
        <div class="row between" style="margin-bottom:12px"><h2 class="card-title" style="margin:0">EXPERIENCE &amp; ACTIVITIES</h2><button type="button" class="btn ghost sm" data-act="add-exp">+ ADD EXPERIENCE</button></div>
        <div class="repeat-list" id="exp-rows">${exp.map(expRowHtml).join('')}</div>
        ${exp.length ? '' : '<p class="note">No experience entries yet. Only add real roles, activities or programmes.</p>'}
      </div>
      <div class="editor-foot"><span class="dirty-note saved" id="dirty-note">ALL CHANGES SAVED</span><button type="button" class="btn primary sm" data-act="save-education">SAVE ALL</button></div>
    </form>`;
  state.dirty = false;
}

async function saveEducation() {
  const education = readRepeat('#edu-rows', ['institution', 'course', 'start_year', 'end_year', 'description', 'published']).filter((s) => s.institution || s.course || s.description);
  const experience = readRepeat('#exp-rows', ['organisation', 'role', 'description', 'start_date', 'end_date', 'link', 'published']).filter((s) => s.organisation || s.role || s.description);
  try {
    const r = await api('/api/admin/site/education', { method: 'PUT', body: { items: education } });
    const r2 = await api('/api/admin/site/experience', { method: 'PUT', body: { items: experience } });
    state.site.education = r.items; state.site.experience = r2.items;
    state.dirty = false; updateDirtyUi();
    toast('Education and experience saved.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

/* ============================================================
   MEDIA LIBRARY
   ============================================================ */
async function uploadFile(file) {
  if (!file) return null;
  const fd = new FormData(); fd.append('file', file, file.name);
  const data = await api('/api/admin/media', { method: 'POST', body: fd });
  return data.asset;
}

async function uploadFiles(files) {
  let ok = 0;
  for (const f of files) {
    try { const a = await uploadFile(f); if (a) { ok++; state.media.unshift({ ...a, key: a.key, createdAt: new Date().toISOString(), usedIn: [] }); } }
    catch (e) { if (e.status !== 401) toast(f.name + ': ' + e.message, 'error'); }
  }
  if (ok) { toast(ok + ' file' + (ok === 1 ? '' : 's') + ' uploaded.', 'ok'); await refreshMedia(); state.overview = await api('/api/admin/overview').catch(() => state.overview); }
}

function mediaCardsHtml(items) {
  if (!items.length) return `<div class="empty" style="grid-column:1/-1"><b>No media files.</b>${state.mediaQuery ? 'No file matches your search.' : 'Upload an image or video to use it in projects.'}</div>`;
  return items.map((m) => `
    <div class="media-card" data-media-id="${esc(m.id)}">
      <div class="thumb">${m.isImage ? `<img src="${esc(m.src)}" alt="${esc(m.alt || '')}" loading="lazy" />` : m.isVideo ? `<video src="${esc(m.src)}" muted preload="metadata"></video>` : '<span class="fileicon">FILE</span>'}</div>
      <div class="info">
        <b title="${esc(m.name)}">${esc(m.name)}</b>
        <div class="meta"><span>${esc(fmtSize(m.size))}</span><span>${m.isVideo ? 'VIDEO' : m.isImage ? 'IMAGE' : 'FILE'}</span></div>
        <div class="used">${(m.usedIn || []).length ? m.usedIn.map((u) => `<span class="badge small">${esc(u)}</span>`).join('') : '<span class="badge small">Unused</span>'}</div>
        <div class="actions">
          <button type="button" class="mini-btn" data-act="copy-media" data-id="${esc(m.id)}" title="Copy file URL" style="width:auto;padding:0 8px;font-family:var(--mono);font-size:9px">COPY URL</button>
          <button type="button" class="mini-btn" data-act="rename-media" data-id="${esc(m.id)}" title="Rename" style="width:auto;padding:0 8px;font-family:var(--mono);font-size:9px">RENAME</button>
          <button type="button" class="mini-btn danger" data-act="delete-media" data-id="${esc(m.id)}" title="Delete unused file" style="width:auto;padding:0 8px;font-family:var(--mono);font-size:9px">DELETE</button>
        </div>
      </div>
    </div>`).join('');
}

async function renderMedia() {
  await refreshMedia();
  const q = state.mediaQuery.toLowerCase();
  const items = state.media.filter((m) => !q || m.name.toLowerCase().includes(q));
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">FILES</p><h1 class="page-title">Media Library</h1><p class="page-sub">Upload images and short videos once, then reuse them in any project. Files are stored outside the database and survive redeploys.</p></div>
    </div>
    <div class="dropzone" id="dropzone">Drag and drop files here, or use the upload button. JPG, PNG, WebP, GIF, AVIF up to 8 MB · MP4, WebM up to 25 MB.</div>
    <div class="media-toolbar">
      <label class="btn primary upload-btn">UPLOAD FILES<input type="file" id="media-upload" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm" multiple /></label>
      <input type="search" id="media-search" placeholder="Search uploaded media" value="${esc(state.mediaQuery)}" aria-label="Search media" data-nodirty />
      <span class="note" id="media-count">${items.length} of ${state.media.length} file${state.media.length === 1 ? '' : 's'}</span>
    </div>
    <div class="media-grid" id="media-grid">${mediaCardsHtml(items)}</div>`;

  const search = $('#media-search');
  search.addEventListener('input', () => {
    state.mediaQuery = search.value;
    const list = state.media.filter((m) => !state.mediaQuery || m.name.toLowerCase().includes(state.mediaQuery.toLowerCase()));
    $('#media-grid').innerHTML = mediaCardsHtml(list);
    $('#media-count').textContent = `${list.length} of ${state.media.length} file${state.media.length === 1 ? '' : 's'}`;
  });
  $('#media-upload').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []); if (!files.length) return;
    const dz = $('#dropzone'); const old = dz.textContent; dz.textContent = 'Uploading ' + files.length + ' file' + (files.length === 1 ? '' : 's') + '…';
    await uploadFiles(files);
    await renderMedia();
  });
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', async (e) => {
    const files = Array.from(e.dataTransfer.files || []); if (!files.length) return;
    dz.textContent = 'Uploading ' + files.length + ' file' + (files.length === 1 ? '' : 's') + '…';
    await uploadFiles(files);
    await renderMedia();
  });
}

async function handleMediaAct(act, id) {
  const asset = state.media.find((m) => m.id === id);
  if (!asset) return;
  if (act === 'copy-media') {
    const url = location.origin + asset.src;
    try { await navigator.clipboard.writeText(url); toast('File URL copied.', 'ok'); }
    catch (_) { window.prompt('Copy this file URL:', url); }
    return;
  }
  if (act === 'rename-media') {
    const next = window.prompt('New name for this file:', asset.name);
    if (next == null) return;
    const name = next.trim(); if (!name) { toast('Name cannot be empty.', 'error'); return; }
    try {
      await api('/api/admin/media/' + encodeURIComponent(id), { method: 'PATCH', body: { name } });
      toast('File renamed.', 'ok'); await refreshMedia(); await renderView();
    } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
    return;
  }
  if (act === 'delete-media') {
    if (!window.confirm(`Delete "${asset.name}" permanently from file storage? This only works when no project uses the file.`)) return;
    try {
      await api('/api/admin/media/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('File deleted.', 'ok');
      await refreshMedia();
      state.overview = await api('/api/admin/overview').catch(() => state.overview);
      await renderView();
    } catch (e) {
      if (e.status === 401) return;
      const used = e.data && e.data.usedIn ? e.data.usedIn.map((u) => u.name).filter(Boolean).join(', ') : '';
      toast(e.message + (used ? ' Used in: ' + used + '.' : ''), 'error');
    }
  }
}

/* ============================================================
   WEBSITE SETTINGS
   ============================================================ */
function contactRowHtml(l = {}) {
  return `<div class="repeat-row" data-row>
    <div class="repeat-fields" style="grid-template-columns:minmax(0,1fr) minmax(0,1.5fr) minmax(0,1.5fr)">
      <input type="text" data-f="label" placeholder="LABEL (EMAIL)" value="${esc(l.label || '')}" />
      <input type="text" data-f="value" placeholder="Display text (ansh.kamkar@gmail.com)" value="${esc(l.value || '')}" />
      <input type="text" data-f="href" placeholder="Link (mailto:… or https://…)" value="${esc(l.href || '')}" />
    </div>
    <div class="repeat-tools"><button type="button" class="mini-btn" data-act="row-up" title="Move up">↑</button><button type="button" class="mini-btn" data-act="row-down" title="Move down">↓</button><button type="button" class="mini-btn danger" data-act="row-remove" title="Remove">✕</button></div>
  </div>`;
}

function renderSettings() {
  const s = state.site.settings || {};
  const nav = s.nav || { work: true, about: true, contact: true };
  mainView.innerHTML = `
    <div class="page-head">
      <div><p class="page-kicker">SITE</p><h1 class="page-title">Website Settings</h1><p class="page-sub">These fields control the hero, intro, contact and footer. The hero name keeps its Bodoni Moda type and liquid interaction.</p></div>
      <div class="page-actions"><button type="button" class="btn primary" data-act="save-settings">SAVE SETTINGS</button></div>
    </div>
    <form id="settings-form" autocomplete="off">
      <div class="card">
        <h2 class="subhead">IDENTITY &amp; HERO</h2>
        <div class="form-grid">
          <div class="field"><label for="s-title">WEBSITE TITLE <span class="hint">(browser tab)</span></label><input id="s-title" type="text" maxlength="160" value="${esc(s.title || '')}" /></div>
          <div class="field"><label for="s-hero-name">HERO NAME</label><input id="s-hero-name" type="text" maxlength="40" value="${esc(s.heroName || '')}" /><span class="hint">Letters are fitted automatically to the screen. Keep it short, like ANSH KAMKAR.</span></div>
          <div class="field"><label for="s-hero-role">HERO ROLE <span class="hint">(top left, line breaks allowed)</span></label><textarea id="s-hero-role" rows="2" maxlength="300">${esc(s.heroRole || '')}</textarea></div>
          <div class="field"><label for="s-hero-note">HERO NOTE <span class="hint">(top right, line breaks allowed)</span></label><textarea id="s-hero-note" rows="2" maxlength="300">${esc(s.heroNote || '')}</textarea></div>
          <div class="field"><label for="s-hero-tagline">HERO TAGLINE <span class="hint">(bottom left italic line)</span></label><textarea id="s-hero-tagline" rows="2" maxlength="300">${esc(s.heroTagline || '')}</textarea></div>
        </div>
      </div>
      <div class="card">
        <h2 class="subhead">INTRODUCTION &amp; CONTACT COPY</h2>
        <div class="form-grid">
          <div class="field span-2"><label for="s-intro-lead">INTRO LEAD PARAGRAPH</label><textarea id="s-intro-lead" rows="3" maxlength="2000">${esc(s.introLead || '')}</textarea></div>
          <div class="field"><label for="s-intro-aside">INTRO SIDE NOTE</label><textarea id="s-intro-aside" rows="2" maxlength="600">${esc(s.introAside || '')}</textarea></div>
          <div class="field"><label for="s-contact-lead">CONTACT LEAD</label><textarea id="s-contact-lead" rows="2" maxlength="600">${esc(s.contactLead || '')}</textarea></div>
          <div class="field"><label for="s-contact-note">CONTACT CLOSING NOTE</label><textarea id="s-contact-note" rows="2" maxlength="600">${esc(s.contactNote || '')}</textarea></div>
        </div>
        <hr class="divider" />
        <div class="row between" style="margin-bottom:10px"><h3 class="card-title" style="margin:0">CONTACT LINKS</h3><button type="button" class="btn ghost sm" data-act="add-contact">+ ADD LINK</button></div>
        <div class="repeat-list" id="contact-rows">${(s.contactLinks || []).map(contactRowHtml).join('')}</div>
        <p class="note" style="margin-top:8px">Links must start with <code>mailto:</code> or <code>https://</code>. Invalid links are removed when saved.</p>
      </div>
      <div class="card">
        <h2 class="subhead">FOOTER &amp; NAVIGATION</h2>
        <div class="form-grid">
          <div class="field"><label for="s-footer-name">FOOTER NAME</label><input id="s-footer-name" type="text" maxlength="80" value="${esc(s.footerName || '')}" /></div>
          <div class="field"><label for="s-footer-tag">FOOTER TAGLINE</label><input id="s-footer-tag" type="text" maxlength="160" value="${esc(s.footerTag || '')}" /></div>
          <div class="field"><label for="s-footer-meta">FOOTER COPYRIGHT LINE</label><input id="s-footer-meta" type="text" maxlength="160" value="${esc(s.footerMeta || '')}" /></div>
          <div class="field"><span class="field-label">NAVIGATION VISIBILITY</span><div class="row" style="gap:18px;padding-top:8px">
            <label class="check"><input id="s-nav-work" type="checkbox" ${nav.work ? 'checked' : ''} /> Work</label>
            <label class="check"><input id="s-nav-about" type="checkbox" ${nav.about ? 'checked' : ''} /> About</label>
            <label class="check"><input id="s-nav-contact" type="checkbox" ${nav.contact ? 'checked' : ''} /> Contact</label>
          </div></div>
        </div>
      </div>
      <div class="editor-foot"><span class="dirty-note saved" id="dirty-note">ALL CHANGES SAVED</span><button type="button" class="btn primary sm" data-act="save-settings">SAVE SETTINGS</button></div>
    </form>

    <div class="card" style="margin-top:22px">
      <h2 class="subhead">CHANGE ADMIN PASSWORD</h2>
      <form id="password-form" class="form-grid" autocomplete="off" data-nodirty>
        <div class="field"><label for="cp-current">CURRENT PASSWORD</label><input id="cp-current" type="password" autocomplete="current-password" maxlength="200" /></div>
        <div class="field"><label for="cp-new">NEW PASSWORD <span class="hint">(at least 12 characters, three character types)</span></label><input id="cp-new" type="password" autocomplete="new-password" minlength="12" maxlength="200" /></div>
        <div class="field"><label for="cp-confirm">CONFIRM NEW PASSWORD</label><input id="cp-confirm" type="password" autocomplete="new-password" minlength="12" maxlength="200" /></div>
        <div class="field" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="change-password">UPDATE PASSWORD</button></div>
      </form>
      <p class="note" style="margin-top:10px">Changing the password signs out every session, then signs this browser in again with a new session.</p>
    </div>

    <div class="card" style="margin-top:22px" id="mfa-card">
      <h2 class="subhead">TWO-FACTOR AUTHENTICATION</h2>
      <div id="mfa-area">${mfaHtml()}</div>
    </div>`;
  state.dirty = false;
}

function mfaHtml() {
  const on = !!(state.mfa && state.mfa.enabled);
  if (on) {
    return `<p class="note" style="margin-bottom:12px">Two-factor authentication is enabled with an authenticator app. Disabling requires your password and a current code or recovery code.</p>
      <form id="mfa-disable-form" class="form-grid" autocomplete="off" data-nodirty>
        <div class="field"><label for="mfa-off-pw">CURRENT PASSWORD</label><input id="mfa-off-pw" type="password" autocomplete="current-password" maxlength="200" /></div>
        <div class="field"><label for="mfa-off-code">AUTHENTICATOR OR RECOVERY CODE</label><input id="mfa-off-code" type="text" autocomplete="off" maxlength="20" /></div>
        <div class="field" style="justify-content:flex-end"><button type="button" class="btn danger" data-act="mfa-disable">DISABLE 2FA</button></div>
      </form>`;
  }
  return `<p class="note" style="margin-bottom:12px">Add a second login step with any TOTP authenticator app. You get 8 single-use recovery codes when you turn it on.</p>
    <button type="button" class="btn ghost" data-act="mfa-begin">ENABLE 2FA</button>`;
}

async function mfaBegin() {
  try {
    const r = await api('/api/admin/mfa/begin', { method: 'POST', body: {} });
    const area = $('#mfa-area');
    if (!area) return;
    area.innerHTML = `<p class="note" style="margin-bottom:10px">Add this key to your authenticator app by manual entry, then enter the 6-digit code it shows. The setup link below is the same key in otpauth format.</p>
      <div class="field"><span class="field-label">MANUAL KEY</span><div style="font-family:var(--mono);word-break:break-all;padding:8px 0">${esc(r.secret)}</div></div>
      <p class="note" style="margin-bottom:10px;word-break:break-all">Setup link: ${esc(r.otpauth)}</p>
      <form id="mfa-confirm-form" class="form-grid" autocomplete="off" data-nodirty>
        <div class="field"><label for="mfa-code">6-DIGIT CODE</label><input id="mfa-code" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" /></div>
        <div class="field" style="justify-content:flex-end"><button type="button" class="btn primary" data-act="mfa-confirm">VERIFY &amp; ENABLE</button></div>
      </form>`;
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

async function mfaConfirm() {
  const code = ($('#mfa-code')?.value || '').trim();
  if (!code) { toast('Enter the code from your authenticator app.', 'error'); return; }
  try {
    const r = await api('/api/admin/mfa/enable', { method: 'POST', body: { code } });
    state.mfa = { enabled: true };
    const area = $('#mfa-area');
    if (area) area.innerHTML = `<p class="note" style="margin-bottom:10px">Two-factor authentication is now on. Save these recovery codes somewhere safe. Each code works once and will not be shown again.</p>
      <ul class="recent">${(r.recoveryCodes || []).map((c) => `<li><span>${esc(c)}</span></li>`).join('')}</ul>
      <p class="note" style="margin-top:10px">Reload the page to see the disable form in this section.</p>`;
    toast('Two-factor authentication enabled.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

async function mfaDisable() {
  const password = $('#mfa-off-pw')?.value || '', code = ($('#mfa-off-code')?.value || '').trim();
  if (!password || !code) { toast('Enter your password and a current or recovery code.', 'error'); return; }
  try {
    await api('/api/admin/mfa/disable', { method: 'POST', body: { password, code } });
    state.mfa = { enabled: false };
    const area = $('#mfa-area'); if (area) area.innerHTML = mfaHtml();
    toast('Two-factor authentication disabled.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

async function saveSettings() {
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  const chk = (id) => { const el = document.getElementById(id); return !!(el && el.checked); };
  const payload = {
    title: val('s-title'), heroName: val('s-hero-name'), heroRole: val('s-hero-role'), heroNote: val('s-hero-note'), heroTagline: val('s-hero-tagline'),
    introLead: val('s-intro-lead'), introAside: val('s-intro-aside'), contactLead: val('s-contact-lead'), contactNote: val('s-contact-note'),
    footerName: val('s-footer-name'), footerTag: val('s-footer-tag'), footerMeta: val('s-footer-meta'),
    nav: { work: chk('s-nav-work'), about: chk('s-nav-about'), contact: chk('s-nav-contact') },
    contactLinks: readRepeat('#contact-rows', ['label', 'value', 'href']).filter((l) => (l.value || l.href)),
  };
  try {
    const r = await api('/api/admin/site/settings', { method: 'PUT', body: payload });
    state.site.settings = r.settings;
    state.dirty = false; updateDirtyUi();
    toast('Website settings saved. Changes are live.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

async function changePassword() {
  const cur = $('#cp-current').value, next = $('#cp-new').value, conf = $('#cp-confirm').value;
  if (!cur) { toast('Enter your current password.', 'error'); return; }
  const issue = passwordIssue(next);
  if (issue) { toast(issue, 'error'); return; }
  if (next !== conf) { toast('The new passwords do not match.', 'error'); return; }
  try {
    const r = await api('/api/admin/change-password', { method: 'POST', body: { currentPassword: cur, newPassword: next } });
    $('#cp-current').value = ''; $('#cp-new').value = ''; $('#cp-confirm').value = '';
    if (r && r.expiresAt) $('#session-note').textContent = 'SESSION UNTIL ' + new Date(r.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    toast('Password updated. All sessions were reset and this browser has a new session.', 'ok');
  } catch (e) { if (e.status !== 401) toast(e.message, 'error'); }
}

/* ============================================================
   EVENT DELEGATION
   ============================================================ */
function moveRow(row, dir) {
  if (!row) return;
  const wrap = row.parentElement;
  if (dir < 0 && row.previousElementSibling) wrap.insertBefore(row, row.previousElementSibling);
  if (dir > 0 && row.nextElementSibling) wrap.insertBefore(row.nextElementSibling, row);
  markDirty();
}

document.addEventListener('click', async (e) => {
  const routeBtn = e.target.closest('[data-route]');
  if (routeBtn && !e.target.closest('.side-brand')) { e.preventDefault(); await navigate(routeBtn.dataset.route); return; }
  const modalClose = e.target.closest('[data-modal-close]');
  if (modalClose) { closeModal(); return; }
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act, id = btn.dataset.id;
  const row = btn.closest('.repeat-row, .gallery-row');

  if (act === 'new-project') { await openProjectEditor('new'); return; }
  if (act === 'edit-project') { await openProjectEditor(id); return; }
  if (act === 'proj-up') { await moveProject(id, -1); return; }
  if (act === 'proj-down') { await moveProject(id, 1); return; }
  if (act === 'delete-project') { await deleteProject(id); return; }
  if (act === 'preview-project') { await previewProject(id); return; }
  if (act === 'save-project') { await saveProject(); return; }
  if (act === 'export-backup') { await exportBackup(); return; }
  if (act === 'row-up') { moveRow(row, -1); return; }
  if (act === 'row-down') { moveRow(row, 1); return; }
  if (act === 'row-remove') {
    if (row && row.classList.contains('gallery-row')) { row.remove(); markDirty(); }
    else if (row) { row.remove(); markDirty(); }
    return;
  }
  if (act === 'add-process') { const w = $('#process-rows'); if (w) { w.insertAdjacentHTML('beforeend', processRowHtml()); markDirty(); } return; }
  if (act === 'add-section') { const w = $('#section-rows'); if (w) { w.insertAdjacentHTML('beforeend', sectionRowHtml()); markDirty(); } return; }
  if (act === 'add-link') { const w = $('#link-rows'); if (w) { w.insertAdjacentHTML('beforeend', linkRowHtml()); markDirty(); } return; }
  if (act === 'add-interest') { const w = $('#interest-rows'); if (w) { w.insertAdjacentHTML('beforeend', interestRowHtml()); markDirty(); } return; }
  if (act === 'add-skill') { const w = $('#skill-rows'); if (w) { w.insertAdjacentHTML('beforeend', skillRowHtml()); markDirty(); } return; }
  if (act === 'add-edu') { const w = $('#edu-rows'); if (w) { w.insertAdjacentHTML('beforeend', eduRowHtml()); markDirty(); } return; }
  if (act === 'add-exp') { const w = $('#exp-rows'); if (w) { w.insertAdjacentHTML('beforeend', expRowHtml()); markDirty(); } return; }
  if (act === 'add-contact') { const w = $('#contact-rows'); if (w) { w.insertAdjacentHTML('beforeend', contactRowHtml()); markDirty(); } return; }
  if (act === 'save-about') { await saveAbout(); return; }
  if (act === 'save-skills') { await saveSkills(); return; }
  if (act === 'save-education') { await saveEducation(); return; }
  if (act === 'save-settings') { await saveSettings(); return; }
  if (act === 'change-password') { await changePassword(); return; }
  if (act === 'mfa-begin') { await mfaBegin(); return; }
  if (act === 'mfa-confirm') { await mfaConfirm(); return; }
  if (act === 'mfa-disable') { await mfaDisable(); return; }
  if (act === 'pick-thumb') { await openMediaPicker({ title: 'Choose thumbnail', accept: 'image', onPick: (a) => setMediaField('thumbnail', a) }); return; }
  if (act === 'pick-hero') { await openMediaPicker({ title: 'Choose hero image', accept: 'image', onPick: (a) => setMediaField('hero', a) }); return; }
  if (act === 'clear-thumb') { setMediaField('thumbnail', null); return; }
  if (act === 'clear-hero') { setMediaField('hero', null); return; }
  if (act === 'pick-profile') {
    await openMediaPicker({ title: 'Choose profile image', accept: 'image', onPick: (a) => {
      const input = $('#a-profile-image'), wrap = document.querySelector('[data-media-field="profile"]');
      if (input) input.value = a.key;
      if (wrap) { wrap.querySelector('[data-fname]').textContent = a.name + ' · ' + a.key; wrap.querySelector('[data-preview-wrap]').innerHTML = `<div class="media-preview"><img src="${esc(a.src)}" alt="" /></div>`; }
      markDirty();
    } });
    return;
  }
  if (act === 'clear-profile') {
    const input = $('#a-profile-image'), wrap = document.querySelector('[data-media-field="profile"]');
    if (input) input.value = '';
    if (wrap) { wrap.querySelector('[data-fname]').textContent = 'No image selected'; wrap.querySelector('[data-preview-wrap]').innerHTML = mediaPreviewHtml('', '', 'NO PROFILE IMAGE'); }
    markDirty(); return;
  }
  if (act === 'add-gallery') {
    await openMediaPicker({ title: 'Add to gallery', accept: 'any', multiple: true, onPick: (a) => addGalleryAsset(a) });
    return;
  }
  if (act === 'copy-media' || act === 'rename-media' || act === 'delete-media') { await handleMediaAct(act, id); return; }
});

document.addEventListener('input', (e) => {
  if (e.target.closest('[data-nodirty]') || e.target.id === 'media-search' || e.target.id === 'picker-file') return;
  markDirty();
});
document.addEventListener('change', (e) => {
  if (e.target.closest('[data-nodirty]') || e.target.id === 'media-search' || e.target.id === 'picker-file' || e.target.id === 'media-upload') return;
  markDirty();
});

function bindShell() {
  document.addEventListener('submit', (e) => { if (e.target.closest('#main-view')) e.preventDefault(); });
  $$('#side-nav button').forEach((b) => b.addEventListener('click', () => navigate(b.dataset.route)));
  const brand = document.querySelector('.side-brand');
  if (brand) brand.addEventListener('click', (e) => { e.preventDefault(); navigate('overview'); });
  $('#logout-btn').addEventListener('click', async () => {
    if (!window.confirm('Log out of the admin dashboard?')) return;
    try { await api('/api/admin/logout', { method: 'POST' }); } catch (_) { /* ignore */ }
    state.dirty = false; state.site = null; state.projects = []; state.media = []; state.mfa = null; state.view = 'overview';
    showLogin('');
  });
  $('#side-toggle').addEventListener('click', () => {
    const open = appView.classList.toggle('nav-open');
    $('#side-toggle').setAttribute('aria-expanded', String(open));
  });
  window.addEventListener('beforeunload', (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
}

bindLoginUi();
bindShell();
loadStatus();
