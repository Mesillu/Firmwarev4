/* ═══════════════════════════════════════════
   MESILLU FIRMWARE — MAIN JS
   Works locally (SPCK/localStorage) AND
   on Vercel (real API)
   ═══════════════════════════════════════════ */

const API_URL = './api/snippets';

/* ══════════════════════════════
   LOCAL STORAGE DATA LAYER
══════════════════════════════ */
const LOCAL_KEY = 'mesillu_snippets';

function localGetSnippets() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return getDefaultSnippets();
    return JSON.parse(raw);
  } catch { return getDefaultSnippets(); }
}

function localSaveSnippets(snippets) {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(snippets));
}

function localAddSnippet(data) {
  const snippets = localGetSnippets();
  const snippet = {
    id: Date.now(),
    title:       data.title,
    description: data.description || '',
    date:        data.date || new Date().toISOString().split('T')[0],
    code:        data.code
  };
  snippets.unshift(snippet);
  localSaveSnippets(snippets);
  return snippet;
}

function localDeleteSnippet(id) {
  const snippets = localGetSnippets().filter(s => s.id != id);
  localSaveSnippets(snippets);
}

function getDefaultSnippets() {
  return [
    {
      id: 1,
      title: 'UART Init — STM32',
      description: 'Initialize UART1 at 115200 baud on STM32 using HAL',
      date: '2024-01-15',
      code: `// STM32 UART1 Initialization via HAL\nUART_HandleTypeDef huart1;\n\nvoid MX_USART1_UART_Init(void) {\n  huart1.Instance        = USART1;\n  huart1.Init.BaudRate   = 115200;\n  huart1.Init.WordLength = UART_WORDLENGTH_8B;\n  huart1.Init.StopBits   = UART_STOPBITS_1;\n  huart1.Init.Parity     = UART_PARITY_NONE;\n  huart1.Init.Mode       = UART_MODE_TX_RX;\n  HAL_UART_Init(&huart1);\n}\n\nHAL_UART_Transmit(&huart1, (uint8_t*)"BOOT OK\\r\\n", 9, HAL_MAX_DELAY);`
    },
    {
      id: 2,
      title: 'CRC-16 Checksum',
      description: 'Fast CRC-16/CCITT implementation in C',
      date: '2024-02-03',
      code: `uint16_t crc16(const uint8_t *data, size_t length) {\n  uint16_t crc = 0xFFFF;\n  for (size_t i = 0; i < length; i++) {\n    crc ^= (uint16_t)data[i] << 8;\n    for (int j = 0; j < 8; j++) {\n      crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;\n    }\n  }\n  return crc;\n}`
    },
    {
      id: 3,
      title: 'I2C Read Byte — AVR',
      description: 'Read a single byte from an I2C device register',
      date: '2024-03-10',
      code: `uint8_t i2c_read_byte(uint8_t addr, uint8_t reg) {\n  TWCR = (1<<TWINT)|(1<<TWSTA)|(1<<TWEN);\n  while (!(TWCR & (1<<TWINT)));\n  TWDR = (addr << 1) | TW_WRITE;\n  TWCR = (1<<TWINT)|(1<<TWEN);\n  while (!(TWCR & (1<<TWINT)));\n  TWDR = reg;\n  TWCR = (1<<TWINT)|(1<<TWEN);\n  while (!(TWCR & (1<<TWINT)));\n  uint8_t data = TWDR;\n  TWCR = (1<<TWINT)|(1<<TWSTO)|(1<<TWEN);\n  return data;\n}`
    }
  ];
}

/* ══════════════════════════════
   API LAYER
   Tries real backend first,
   falls back to localStorage
══════════════════════════════ */
let useLocalMode = false;

async function apiGetSnippets() {
  if (useLocalMode) return { snippets: localGetSnippets() };
  try {
    const res  = await fetch(API_URL, { signal: AbortSignal.timeout(4000) });
    const text = await res.text();
    const data = JSON.parse(text);
    return data;
  } catch {
    useLocalMode = true;
    return { snippets: localGetSnippets() };
  }
}

async function apiAddSnippet(payload, adminKey) {
  if (useLocalMode) return { ok: true, snippet: localAddSnippet(payload) };
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': adminKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000)
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, status: res.status, error: data.error };
    return { ok: true, snippet: data.snippet };
  } catch {
    useLocalMode = true;
    return { ok: true, snippet: localAddSnippet(payload) };
  }
}

async function apiDeleteSnippet(id, adminKey) {
  if (useLocalMode) { localDeleteSnippet(id); return { ok: true }; }
  try {
    const res = await fetch(API_URL + '?id=' + id, {
      method: 'DELETE',
      headers: { 'x-admin-key': adminKey },
      signal: AbortSignal.timeout(6000)
    });
    if (!res.ok) { const d = await res.json(); return { ok: false, error: d.error }; }
    return { ok: true };
  } catch {
    useLocalMode = true;
    localDeleteSnippet(id);
    return { ok: true };
  }
}

async function apiValidateKey(key) {
  if (useLocalMode) return true;
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
      body: JSON.stringify({ __validate: true }),
      signal: AbortSignal.timeout(5000)
    });
    if (res.status === 401) return false;
    return true;
  } catch {
    useLocalMode = true;
    return true;
  }
}

/* ══════════════════════════════
   TOAST
══════════════════════════════ */
let toastTimer;
function showToast(msg, isError) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  clearTimeout(toastTimer);
  t.textContent = msg;
  t.className = 'toast' + (isError ? ' error' : '') + ' show';
  toastTimer = setTimeout(() => { t.className = t.className.replace(' show',''); }, 3000);
}

/* ══════════════════════════════
   COPY CODE
══════════════════════════════ */
async function copyCode(btn, code) {
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = code;
    ta.style.cssText = 'position:fixed;opacity:0;';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
  btn.textContent = '✓ COPIED';
  btn.classList.add('copied');
  setTimeout(() => { btn.textContent = 'COPY'; btn.classList.remove('copied'); }, 2000);
  showToast('Copied!');
}

/* ══════════════════════════════
   UTILITIES
══════════════════════════════ */
function formatDate(str) {
  if (!str) return '';
  try { return new Date(str).toLocaleDateString('en-US', { year:'numeric', month:'short', day:'numeric' }); }
  catch { return str; }
}

function escapeHtml(str) {
  return (str||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function detectLang(title, code) {
  const t = (title||'').toLowerCase();
  const c = (code||'').slice(0,200).toLowerCase();
  if (t.includes('python') || c.includes('def ') || c.includes('import ')) return 'python';
  if (t.includes('js') || c.includes('const ') || c.includes('=>') || c.includes('function ')) return 'javascript';
  if (t.includes('bash') || t.includes('shell') || c.includes('echo ') || c.startsWith('#!')) return 'bash';
  if (t.includes('rust') || c.includes('fn main') || c.includes('let mut')) return 'rust';
  if (t.includes('json') || c.trim().startsWith('{') || c.trim().startsWith('[')) return 'json';
  if (t.includes('sql') || c.includes('select ') || c.includes('create table')) return 'sql';
  return 'c';
}

/* ══════════════════════════════
   BUILD CARD
══════════════════════════════ */
function buildCard(snippet, idx) {
  const card = document.createElement('div');
  card.className = 'code-card';
  card.style.animationDelay = Math.min(idx * 0.07, 0.5) + 's';
  const raw  = (snippet.code||'').trim();
  const lang = detectLang(snippet.title, raw);
  card.innerHTML =
    '<div class="card-header"><div class="card-meta">' +
    '<div class="card-title">' + escapeHtml(snippet.title) + '</div>' +
    (snippet.description ? '<div class="card-desc">' + escapeHtml(snippet.description) + '</div>' : '') +
    '<div class="card-date">' + escapeHtml(formatDate(snippet.date)) + '</div>' +
    '</div></div>' +
    '<div class="card-code-wrap"><pre class="language-' + lang + '"><code class="language-' + lang + '">' + escapeHtml(raw) + '</code></pre></div>' +
    '<div class="card-footer"><button class="glow-btn" onclick="copyCode(this,' + JSON.stringify(raw) + ')">COPY</button></div>';
  return card;
}

/* ══════════════════════════════
   LOAD SNIPPETS (index page)
══════════════════════════════ */
async function loadSnippets(filter) {
  const container = document.getElementById('snippets-grid');
  if (!container) return;
  container.innerHTML = '<div class="loading-state"><div class="spinner"></div><div class="loading-text">LOADING SNIPPETS...</div></div>';

  const data = await apiGetSnippets();
  const all  = data.snippets || [];
  const list = filter
    ? all.filter(s => (s.title||'').toLowerCase().includes(filter.toLowerCase()) || (s.description||'').toLowerCase().includes(filter.toLowerCase()))
    : all;

  const badge = document.getElementById('snippet-count');
  if (badge) badge.textContent = list.length + ' SNIPPET' + (list.length !== 1 ? 'S' : '');

  container.innerHTML = '';
  if (!list.length) {
    container.innerHTML = '<div class="empty-state"><span class="empty-icon">◈</span><strong>' + (filter ? 'NO RESULTS' : 'NO SNIPPETS YET') + '</strong></div>';
    return;
  }
  list.forEach((s, i) => container.appendChild(buildCard(s, i)));
  if (window.Prism) Prism.highlightAllUnder(container);
}

function initSearch() {
  const input = document.getElementById('search-input');
  if (!input) return;
  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => loadSnippets(input.value.trim()), 260);
  });
}

/* ══════════════════════════════
   ADMIN AUTH
══════════════════════════════ */
const SESSION_KEY = 'mf_admin_auth';
let adminKey = null;

function initAdminLogin() {
  const stored = sessionStorage.getItem(SESSION_KEY);
  if (stored) { adminKey = stored; showAdminPanel(); return; }

  const form  = document.getElementById('login-form');
  const input = document.getElementById('pw-input');
  const err   = document.getElementById('login-error');

  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    const val = input.value.trim();
    if (!val) return;
    err.style.display = 'none';
    const btn = form.querySelector('button');
    btn.textContent = 'CHECKING...';
    btn.disabled = true;
    const valid = await apiValidateKey(val);
    btn.textContent = 'AUTHENTICATE';
    btn.disabled = false;
    if (!valid) {
      err.textContent = 'ACCESS DENIED — INVALID KEY';
      err.style.display = 'block';
      input.value = ''; input.focus();
      return;
    }
    adminKey = val;
    sessionStorage.setItem(SESSION_KEY, val);
    showAdminPanel();
  });
}

async function showAdminPanel() {
  document.getElementById('auth-screen').style.display = 'none';
  document.querySelector('.admin-wrap').classList.add('visible');
  const lbl = document.getElementById('auth-status-label');
  if (lbl) lbl.textContent = useLocalMode ? 'LOCAL MODE' : 'ADMIN ACTIVE';
  await loadAdminSnippets();
}

function adminLogout() {
  sessionStorage.removeItem(SESSION_KEY);
  adminKey = null;
  document.getElementById('auth-screen').style.display = 'flex';
  document.querySelector('.admin-wrap').classList.remove('visible');
  document.getElementById('pw-input').value = '';
  document.getElementById('login-error').style.display = 'none';
}

/* ══════════════════════════════
   ADMIN SNIPPET LIST
══════════════════════════════ */
async function loadAdminSnippets() {
  const list = document.getElementById('admin-list');
  if (!list) return;
  list.innerHTML = '<div class="loading-state"><div class="spinner"></div><div class="loading-text">LOADING...</div></div>';
  const data = await apiGetSnippets();
  const snippets = data.snippets || [];
  list.innerHTML = '';
  if (!snippets.length) {
    list.innerHTML = '<div style="text-align:center;padding:2rem;font-family:var(--font-mono);font-size:0.78rem;color:var(--text-muted)">NO SNIPPETS YET</div>';
    return;
  }
  snippets.forEach(function(s) {
    const row = document.createElement('div');
    row.className = 'admin-snippet-row';
    row.id = 'row-' + s.id;
    row.innerHTML =
      '<div class="admin-row-inner"><div class="admin-row-info">' +
      '<div class="admin-row-title">' + escapeHtml(s.title) + '</div>' +
      '<div class="admin-row-date">' + escapeHtml(formatDate(s.date)) + '</div>' +
      '</div><button class="glow-btn danger" onclick="deleteSnippet(' + JSON.stringify(s.id) + ',this)">DELETE</button></div>';
    list.appendChild(row);
  });
}

/* ══════════════════════════════
   ADD SNIPPET
══════════════════════════════ */
async function submitSnippet(e) {
  e.preventDefault();
  const title = document.getElementById('f-title').value.trim();
  const desc  = document.getElementById('f-desc').value.trim();
  const date  = document.getElementById('f-date').value || new Date().toISOString().split('T')[0];
  const code  = document.getElementById('f-code').value.trim();
  if (!title) { showToast('Title is required', true); return; }
  if (!code)  { showToast('Code is required', true);  return; }
  const btn = document.getElementById('submit-btn');
  btn.textContent = 'SAVING...'; btn.disabled = true;
  const result = await apiAddSnippet({ title, description: desc, date, code }, adminKey);
  btn.textContent = '⊕ ADD SNIPPET'; btn.disabled = false;
  if (!result.ok) {
    if (result.status === 401) { adminLogout(); return; }
    showToast(result.error || 'Failed', true); return;
  }
  showToast(useLocalMode ? 'Saved locally ✓' : 'Snippet added ✓');
  document.getElementById('snippet-form').reset();
  document.getElementById('file-name-display').textContent = '';
  document.getElementById('f-date').value = new Date().toISOString().split('T')[0];
  await loadAdminSnippets();
}

/* ══════════════════════════════
   DELETE SNIPPET
══════════════════════════════ */
async function deleteSnippet(id, btn) {
  if (!confirm('Delete this snippet?')) return;
  btn.textContent = '...'; btn.disabled = true;
  const result = await apiDeleteSnippet(id, adminKey);
  if (!result.ok) { showToast(result.error || 'Delete failed', true); btn.textContent = 'DELETE'; btn.disabled = false; return; }
  showToast('Deleted');
  const row = document.getElementById('row-' + id);
  if (row) row.remove();
}

/* ══════════════════════════════
   FILE UPLOAD
══════════════════════════════ */
function initFileUpload() {
  const input   = document.getElementById('file-upload');
  const display = document.getElementById('file-name-display');
  const codeTA  = document.getElementById('f-code');
  if (!input) return;
  input.addEventListener('change', function() {
    const file = input.files[0];
    if (!file) return;
    display.textContent = file.name;
    const reader = new FileReader();
    reader.onload = function(e) { codeTA.value = e.target.result; };
    reader.readAsText(file);
  });
}

/* ══════════════════════════════
   INIT
══════════════════════════════ */
document.addEventListener('DOMContentLoaded', function() {
  if (document.getElementById('snippets-grid')) {
    loadSnippets();
    initSearch();
  }
  if (document.getElementById('auth-screen')) {
    initAdminLogin();
    initFileUpload();
    const dateInput = document.getElementById('f-date');
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
    const form = document.getElementById('snippet-form');
    if (form) form.addEventListener('submit', submitSnippet);
  }
});
