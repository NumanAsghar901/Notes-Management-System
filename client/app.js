// ===== Config =====
// Point this at your running backend (see server/README).
const API_BASE = 'http://localhost:5000/api';

// ===== Storage (localStorage with an in-memory fallback for sandboxed previews) =====
const memoryStore = {};
const storage = {
  get(key) {
    try { return window.localStorage.getItem(key); }
    catch (e) { return memoryStore[key] ?? null; }
  },
  set(key, value) {
    try { window.localStorage.setItem(key, value); }
    catch (e) { memoryStore[key] = value; }
  },
  remove(key) {
    try { window.localStorage.removeItem(key); }
    catch (e) { delete memoryStore[key]; }
  }
};

let state = {
  token: storage.get('notes_token'),
  user: JSON.parse(storage.get('notes_user') || 'null'),
  notes: [],
  editingId: null,
  searchTimer: null,
};

// ===== Elements =====
const el = (id) => document.getElementById(id);
const authScreen = el('authScreen');
const dashboard = el('dashboard');

// ===== API helper =====
async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw new Error('Can\u2019t reach the server. Is the backend running at ' + API_BASE + '?');
  }

  let data = {};
  try { data = await res.json(); } catch (e) { /* empty body */ }

  if (!res.ok) {
    if (res.status === 401) logout();
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ===== Auth =====
function setSession(token, user) {
  state.token = token;
  state.user = user;
  storage.set('notes_token', token);
  storage.set('notes_user', JSON.stringify(user));
}

function logout() {
  state.token = null;
  state.user = null;
  storage.remove('notes_token');
  storage.remove('notes_user');
  showAuthScreen();
}

function showAuthScreen() {
  authScreen.style.display = 'flex';
  dashboard.classList.remove('active');
}

function showDashboard() {
  authScreen.style.display = 'none';
  dashboard.classList.add('active');
  el('userName').textContent = state.user.name;
  el('userEmail').textContent = state.user.email;
  el('avatarBtn').setAttribute('data-initial', (state.user.name || '?').trim().charAt(0).toUpperCase());
  loadNotes();
}

function setButtonLoading(btn, loading) {
  btn.classList.toggle('loading', loading);
  btn.disabled = loading;
}

// ---- auth tabs ----
document.querySelectorAll('.auth-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.auth-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
    tab.classList.add('active');
    el(tab.dataset.tab + 'Form').classList.add('active');
  });
});

// ---- login ----
el('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('button[type="submit"]');
  const errorEl = el('loginError');
  errorEl.classList.remove('show');

  const email = form.email.value.trim();
  const password = form.password.value;

  setButtonLoading(btn, true);
  try {
    const data = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    setSession(data.token, data.user);
    showDashboard();
    form.reset();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  } finally {
    setButtonLoading(btn, false);
  }
});

// ---- register ----
el('registerForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('button[type="submit"]');
  const errorEl = el('registerError');
  errorEl.classList.remove('show');

  const name = form.name.value.trim();
  const email = form.email.value.trim();
  const password = form.password.value;

  setButtonLoading(btn, true);
  try {
    const data = await api('/auth/register', { method: 'POST', body: { name, email, password }, auth: false });
    setSession(data.token, data.user);
    showDashboard();
    form.reset();
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  } finally {
    setButtonLoading(btn, false);
  }
});

el('logoutBtn').addEventListener('click', logout);

// ---- user dropdown ----
el('avatarBtn').addEventListener('click', () => el('userDropdown').classList.toggle('open'));
document.addEventListener('click', (e) => {
  if (!e.target.closest('.user-menu')) el('userDropdown').classList.remove('open');
});

// ===== Notes: load + render =====
function showNotesState(name) {
  ['loadingPanel', 'errorPanel', 'emptyPanel'].forEach(id => el(id).classList.remove('show'));
  el('notesGrid').style.display = name === 'notes' ? 'grid' : 'none';
  if (name !== 'notes') el(name).classList.add('show');
}

async function loadNotes(search = '') {
  showNotesState('loadingPanel');
  try {
    const query = search ? `?search=${encodeURIComponent(search)}` : '';
    const data = await api(`/notes${query}`);
    state.notes = data.notes || [];
    renderNotes(search);
  } catch (err) {
    el('errorPanelText').textContent = err.message;
    showNotesState('errorPanel');
  }
}

function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function renderNotes(search) {
  const grid = el('notesGrid');
  grid.innerHTML = '';
  el('noteCount').textContent = `${state.notes.length} note${state.notes.length !== 1 ? 's' : ''}`;
  el('notesHeading').textContent = search ? `Results for "${search}"` : 'All notes';

  if (state.notes.length === 0) {
    el('emptyPanelText').textContent = search
      ? `No notes match "${search}".`
      : 'No notes yet — create your first one.';
    showNotesState('emptyPanel');
    return;
  }
  showNotesState('notes');

  state.notes.forEach(note => {
    const card = document.createElement('div');
    card.className = 'note-card' + (note.pinned ? ' pinned' : '');
    card.innerHTML = `
      <div class="note-card-head">
        <span class="note-title">${escapeHtml(note.title)}</span>
        ${note.pinned ? '<span class="pin-dot">●</span>' : ''}
      </div>
      <div class="note-snippet">${escapeHtml(note.content || '')}</div>
      ${note.tags && note.tags.length ? `<div class="note-tags">${note.tags.map(t => `<span class="note-tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
      <div class="note-footer">
        <span class="note-date">Edited ${timeAgo(note.updatedAt)}</span>
        <div class="note-actions">
          <button class="note-action-btn edit" title="Edit">✎</button>
          <button class="note-action-btn delete" title="Delete">✕</button>
        </div>
      </div>
    `;
    card.addEventListener('click', (e) => {
      if (e.target.closest('.note-action-btn.delete')) { deleteNote(note); return; }
      openModal(note);
    });
    grid.appendChild(card);
  });
}

// ===== Search =====
el('searchInput').addEventListener('input', (e) => {
  clearTimeout(state.searchTimer);
  const value = e.target.value.trim();
  state.searchTimer = setTimeout(() => loadNotes(value), 350);
});

el('retryLoadBtn').addEventListener('click', () => loadNotes(el('searchInput').value.trim()));

// ===== Modal (create / edit) =====
const overlay = el('modalOverlay');

function openModal(note = null) {
  state.editingId = note ? note._id : null;
  el('modalTitle').textContent = note ? 'Edit note' : 'New note';
  el('noteTitleInput').value = note ? note.title : '';
  el('noteContentInput').value = note ? note.content : '';
  el('noteTagsInput').value = note && note.tags ? note.tags.join(', ') : '';
  el('notePinnedInput').checked = note ? Boolean(note.pinned) : false;
  el('noteFormError').classList.remove('show');
  overlay.classList.add('open');
  setTimeout(() => el('noteTitleInput').focus(), 50);
}

function closeModal() {
  overlay.classList.remove('open');
  state.editingId = null;
}

el('newNoteBtn').addEventListener('click', () => openModal());
el('emptyNewNoteBtn').addEventListener('click', () => openModal());
el('modalClose').addEventListener('click', closeModal);
el('cancelNoteBtn').addEventListener('click', closeModal);
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

el('noteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = el('saveNoteBtn');
  const errorEl = el('noteFormError');
  errorEl.classList.remove('show');

  const title = el('noteTitleInput').value.trim();
  const content = el('noteContentInput').value;
  const tags = el('noteTagsInput').value.split(',').map(t => t.trim()).filter(Boolean);
  const pinned = el('notePinnedInput').checked;

  if (!title) {
    errorEl.textContent = 'A note needs a title.';
    errorEl.classList.add('show');
    return;
  }

  setButtonLoading(btn, true);
  try {
    if (state.editingId) {
      await api(`/notes/${state.editingId}`, { method: 'PUT', body: { title, content, tags, pinned } });
      showToast('Note updated', 'success');
    } else {
      await api('/notes', { method: 'POST', body: { title, content, tags, pinned } });
      showToast('Note created', 'success');
    }
    closeModal();
    loadNotes(el('searchInput').value.trim());
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  } finally {
    setButtonLoading(btn, false);
  }
});

async function deleteNote(note) {
  if (!confirm(`Delete "${note.title}"? This can\u2019t be undone.`)) return;
  try {
    await api(`/notes/${note._id}`, { method: 'DELETE' });
    showToast('Note deleted', 'success');
    loadNotes(el('searchInput').value.trim());
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ===== Toast =====
let toastTimer;
function showToast(message, type = '') {
  const toast = el('toast');
  toast.textContent = message;
  toast.className = 'toast show' + (type ? ' ' + type : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

// ===== Boot =====
if (state.token && state.user) {
  showDashboard();
} else {
  showAuthScreen();
}
