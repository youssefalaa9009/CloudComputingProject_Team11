pages.users = { label: 'Users', order: 6, roles: ['Admin'], render: renderUsers };

async function renderUsers(el) {
  const me = currentUser();
  el.innerHTML = `
    <h1>Users</h1>
    <div class="row">
      <div class="card">
        <div class="inline">
          <label>Role
            <select id="u-role-filter"><option value="">All</option><option>Employee</option><option>Manager</option><option>Admin</option></select>
          </label>
          <label>Search <input type="text" id="u-search" placeholder="name or email"></label>
          <button type="button" id="u-search-btn">Search</button>
        </div>
        <div id="u-list">Loading...</div>
      </div>
      <div class="card" style="max-width:320px">
        <h2>New account</h2>
        <form id="u-form">
          <label>Full name <input type="text" id="u-name" required></label>
          <label>Email <input type="email" id="u-email" required></label>
          <label>Password <input type="text" id="u-password" required></label>
          <p class="note">At least 8 characters with a letter and a number.</p>
          <label>Role <select id="u-role"><option>Employee</option><option>Manager</option><option>Admin</option></select></label>
          <button type="submit">Create account</button>
          <p id="u-msg" class="msg"></p>
        </form>
      </div>
    </div>`;

  async function loadUsers() {
    const params = new URLSearchParams();
    const role = document.getElementById('u-role-filter').value;
    const search = document.getElementById('u-search').value.trim();
    if (role) params.set('role', role);
    if (search) params.set('search', search);
    const list = await api('GET', '/api/users' + (params.toString() ? '?' + params : ''));
    const box = document.getElementById('u-list');
    if (list.length === 0) {
      box.innerHTML = '<p>No users found.</p>';
      return;
    }
    box.innerHTML = `
      <table>
        <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr>
        ${list.map((u) => `
          <tr>
            <td>${esc(u.fullName)}${u.id === me.id ? ' (you)' : ''}</td>
            <td>${esc(u.email)}</td>
            <td>
              <select data-role="${u.id}" ${u.id === me.id ? 'disabled' : ''}>
                ${['Employee', 'Manager', 'Admin'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}
              </select>
            </td>
            <td>${u.isActive ? 'Active' : 'Deactivated'}</td>
            <td>${u.id === me.id ? '' : `<button class="small ${u.isActive ? 'danger' : 'green'}" data-toggle="${u.id}" data-active="${u.isActive}">${u.isActive ? 'Deactivate' : 'Activate'}</button>`}</td>
          </tr>`).join('')}
      </table>`;

    box.querySelectorAll('[data-role]').forEach((select) => {
      select.addEventListener('change', async () => {
        try {
          await api('PATCH', '/api/users/' + select.dataset.role, { role: select.value });
          alert('Role changed to ' + select.value);
        } catch (err) {
          alert(err.message);
          await loadUsers();
        }
      });
    });
    box.querySelectorAll('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api('PATCH', '/api/users/' + btn.dataset.toggle, { isActive: btn.dataset.active !== 'true' });
          await loadUsers();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  }

  document.getElementById('u-search-btn').addEventListener('click', () => loadUsers().catch((err) => alert(err.message)));
  document.getElementById('u-role-filter').addEventListener('change', () => loadUsers().catch((err) => alert(err.message)));

  document.getElementById('u-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('u-msg');
    try {
      const user = await api('POST', '/api/users', {
        fullName: document.getElementById('u-name').value,
        email: document.getElementById('u-email').value,
        password: document.getElementById('u-password').value,
        role: document.getElementById('u-role').value
      });
      e.target.reset();
      showMsg(msg, 'Account created for ' + user.fullName, 'success');
      await loadUsers();
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  await loadUsers();
}
