const loginPage = document.getElementById('login-page');
const appPage = document.getElementById('app-page');
const content = document.getElementById('content');

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('login-msg');
  const button = e.target.querySelector('button');
  button.disabled = true;
  showMsg(msg, 'Logging in...');
  try {
    const result = await api('POST', '/api/auth/login', {
      email: document.getElementById('login-email').value.trim(),
      password: document.getElementById('login-password').value
    });
    saveLogin({ token: result.token, user: result.user });
    location.hash = '';
    start();
  } catch (err) {
    showMsg(msg, err.message, 'error');
  }
  button.disabled = false;
});

document.getElementById('logout-btn').addEventListener('click', () => {
  saveLogin(null);
  location.hash = '';
  start();
});

function menuFor(user) {
  return Object.keys(pages)
    .filter((name) => pages[name].label && pages[name].roles.includes(user.role))
    .sort((a, b) => pages[a].order - pages[b].order);
}

function start() {
  const user = currentUser();
  if (!user) {
    appPage.hidden = true;
    loginPage.hidden = false;
    return;
  }
  loginPage.hidden = true;
  appPage.hidden = false;
  document.getElementById('who').textContent = user.fullName + ' (' + user.role + ')';
  document.getElementById('nav').innerHTML = menuFor(user)
    .map((name) => '<a href="#' + name + '" data-page="' + name + '">' + esc(pages[name].label) + '</a>')
    .join('');
  showPage();
}

async function showPage() {
  const user = currentUser();
  if (!user) return;
  const parts = location.hash.replace('#', '').split('/');
  let name = parts[0];
  const param = parts[1];
  if (!name) {
    name = menuFor(user)[0];
    location.hash = name;
    return;
  }
  const page = pages[name];
  document.querySelectorAll('#nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.page === name || (page && a.dataset.page === page.parent));
  });
  if (!page) {
    content.innerHTML = '<div class="box error">Page not found.</div>';
    return;
  }
  if (!page.roles.includes(user.role)) {
    content.innerHTML = '<div class="box error">This page is only for ' + page.roles.join(' / ') + ' users.</div>';
    return;
  }
  content.innerHTML = '<p>Loading...</p>';
  try {
    await page.render(content, param);
  } catch (err) {
    content.innerHTML = '<div class="box error">' + esc(err.message) + '</div>';
  }
}

window.addEventListener('hashchange', showPage);
start();
