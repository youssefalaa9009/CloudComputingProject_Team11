pages.projects = { label: 'Projects', order: 4, roles: ['Admin', 'Manager'], render: renderProjects };
pages.project = { roles: ['Admin', 'Manager'], parent: 'projects', render: renderProject };

async function renderProjects(el) {
  const isAdmin = currentUser().role === 'Admin';
  el.innerHTML = `
    <h1>Projects</h1>
    <div class="row">
      <div class="card">
        <div class="inline">
          <label>Status <select id="p-status"><option value="">All</option><option>Active</option><option>Archived</option></select></label>
          <label>Search <input type="text" id="p-search" placeholder="code or name"></label>
          <button type="button" id="p-search-btn">Search</button>
        </div>
        <div id="p-list">Loading...</div>
      </div>
      ${isAdmin ? `
      <div class="card" style="max-width:320px">
        <h2>New project</h2>
        <form id="p-form">
          <label>Code <input type="text" id="p-code" placeholder="PRJ-NAME" required></label>
          <label>Name <input type="text" id="p-name" required></label>
          <label>Description <textarea id="p-desc" rows="2"></textarea></label>
          <button type="submit">Create project</button>
          <p id="p-msg" class="msg"></p>
        </form>
      </div>` : ''}
    </div>`;

  async function loadProjects() {
    const params = new URLSearchParams();
    const status = document.getElementById('p-status').value;
    const search = document.getElementById('p-search').value.trim();
    if (status) params.set('status', status);
    if (search) params.set('search', search);
    const list = await api('GET', '/api/projects' + (params.toString() ? '?' + params : ''));
    const box = document.getElementById('p-list');
    if (list.length === 0) {
      box.innerHTML = '<p>No projects found.</p>';
      return;
    }
    box.innerHTML = `
      <table>
        <tr><th>Code</th><th>Name</th><th>Status</th><th class="num">People</th></tr>
        ${list.map((p) => `
          <tr class="clickable" data-id="${p.id}">
            <td>${esc(p.code)}</td><td>${esc(p.name)}</td><td>${statusLabel(p.status)}</td><td class="num">${p.assignedCount}</td>
          </tr>`).join('')}
      </table>`;
    box.querySelectorAll('tr.clickable').forEach((row) => {
      row.addEventListener('click', () => go('project', row.dataset.id));
    });
  }

  document.getElementById('p-search-btn').addEventListener('click', () => loadProjects().catch((err) => alert(err.message)));
  document.getElementById('p-status').addEventListener('change', () => loadProjects().catch((err) => alert(err.message)));

  if (isAdmin) {
    document.getElementById('p-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = document.getElementById('p-msg');
      try {
        const project = await api('POST', '/api/projects', {
          code: document.getElementById('p-code').value,
          name: document.getElementById('p-name').value,
          description: document.getElementById('p-desc').value || undefined
        });
        e.target.reset();
        showMsg(msg, 'Project ' + project.code + ' created', 'success');
        await loadProjects();
      } catch (err) {
        showMsg(msg, err.message, 'error');
      }
    });
  }

  await loadProjects();
}

async function renderProject(el, id) {
  const isAdmin = currentUser().role === 'Admin';
  const all = await api('GET', '/api/projects');
  const project = all.find((p) => p.id === id);
  if (!project) {
    el.innerHTML = '<div class="box error">Project not found.</div>';
    return;
  }
  const people = await api('GET', '/api/projects/' + id + '/assignments');
  let free = [];
  if (isAdmin) {
    const employees = await api('GET', '/api/users?role=Employee&active=true');
    free = employees.filter((u) => !people.some((a) => a.employeeId === u.id));
  }

  el.innerHTML = `
    <p><a href="#projects">&larr; Back to projects</a></p>
    <h1>${esc(project.code)} ${esc(project.name)} ${statusLabel(project.status)}</h1>
    <p>${esc(project.description || '')}</p>
    <div class="row">
      <div class="card">
        <h2>People on this project</h2>
        ${people.length === 0 ? '<p>Nobody yet.</p>' : `
        <table>
          <tr><th>Employee</th><th>Email</th><th>Since</th>${isAdmin ? '<th></th>' : ''}</tr>
          ${people.map((a) => `
            <tr>
              <td>${esc(a.fullName)}</td><td>${esc(a.email || '')}</td><td>${niceDate(a.assignedAt)}</td>
              ${isAdmin ? `<td><button class="small danger" data-remove="${a.employeeId}">Remove</button></td>` : ''}
            </tr>`).join('')}
        </table>`}
      </div>
      ${isAdmin ? `
      <div class="card" style="max-width:320px">
        <h2>Assign an employee</h2>
        ${project.status !== 'Active' ? '<p>Archived projects can\'t get new people.</p>' : `
        <label>Employee
          <select id="pa-employee">${free.map((u) => `<option value="${u.id}">${esc(u.fullName)}</option>`).join('')}</select>
        </label>
        <button type="button" id="pa-btn" ${free.length === 0 ? 'disabled' : ''}>Assign</button>`}
        <p id="pa-msg" class="msg"></p>
        <h2>Status</h2>
        <button type="button" id="archive-btn" class="${project.status === 'Active' ? 'danger' : 'green'}">${project.status === 'Active' ? 'Archive project' : 'Make active again'}</button>
      </div>` : ''}
    </div>`;

  if (!isAdmin) return;
  const reload = () => renderProject(el, id);

  const assignBtn = document.getElementById('pa-btn');
  if (assignBtn) {
    assignBtn.addEventListener('click', async () => {
      try {
        await api('POST', '/api/projects/' + id + '/assignments', { employeeId: document.getElementById('pa-employee').value });
        await reload();
      } catch (err) {
        showMsg(document.getElementById('pa-msg'), err.message, 'error');
      }
    });
  }

  el.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this employee from the project?')) return;
      try {
        await api('DELETE', '/api/projects/' + id + '/assignments/' + btn.dataset.remove);
        await reload();
      } catch (err) {
        alert(err.message);
      }
    });
  });

  document.getElementById('archive-btn').addEventListener('click', async () => {
    try {
      await api('PATCH', '/api/projects/' + id, { status: project.status === 'Active' ? 'Archived' : 'Active' });
      await reload();
    } catch (err) {
      alert(err.message);
    }
  });
}
