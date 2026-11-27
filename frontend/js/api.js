const pages = {};

function getLogin() {
  try {
    return JSON.parse(sessionStorage.getItem('login'));
  } catch {
    return null;
  }
}
function saveLogin(login) {
  if (login) sessionStorage.setItem('login', JSON.stringify(login));
  else sessionStorage.removeItem('login');
}
function currentUser() {
  const login = getLogin();
  return login ? login.user : null;
}

async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const login = getLogin();
  if (login) headers.Authorization = 'Bearer ' + login.token;

  let response;
  try {
    response = await fetch(API_ROOT + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Cannot reach the server. Is the API running?');
  }

  if (response.status === 204) return null;
  let data = null;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  }
  if (!response.ok) {
    if (response.status === 401 && path !== '/api/auth/login') {
      saveLogin(null);
      alert('Your session ended, please log in again.');
      location.reload();
    }
    let message = 'Request failed (' + response.status + ')';
    if (data && data.error) {
      message = data.error.message;
    }
    throw new Error(message);
  }
  return data;
}

function esc(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function showMsg(el, text, type) {
  el.textContent = text;
  el.className = 'msg ' + (type || '');
}

function hours(n) {
  return Number(n || 0) + ' h';
}

function money(n, currency) {
  return Number(n || 0).toFixed(2) + ' ' + (currency || '');
}

function niceDate(iso) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function niceDateTime(iso) {
  return iso ? new Date(iso).toLocaleString('en-GB') : '';
}

function statusLabel(status) {
  return '<span class="status ' + esc(status) + '">' + esc(status) + '</span>';
}

function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function todayIso() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
}
function sundayOf(iso) {
  return addDays(iso, -new Date(iso + 'T00:00:00Z').getUTCDay());
}

function go(page, param) {
  location.hash = param ? page + '/' + param : page;
}
