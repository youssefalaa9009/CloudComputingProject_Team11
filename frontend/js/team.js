pages.team = { label: 'Team', order: 5, roles: ['Admin', 'Manager'], render: renderTeam };

async function renderTeam(el) {
  const isAdmin = currentUser().role === 'Admin';
  const team = await api('GET', '/api/team');

  if (!isAdmin) {
    el.innerHTML = `
      <h1>My team</h1>
      <div class="card">
        ${team.length === 0 ? '<p>Nobody reports to you yet.</p>' : `
        <table>
          <tr><th>Employee</th><th>In your team since</th></tr>
          ${team.map((t) => `<tr><td>${esc(t.employeeName)}</td><td>${niceDate(t.assignedAt)}</td></tr>`).join('')}
        </table>`}
      </div>`;
    return;
  }

  const employees = await api('GET', '/api/users?role=Employee&active=true');
  const managers = await api('GET', '/api/users?role=Manager&active=true');
  const managerOf = {};
  team.forEach((t) => { managerOf[t.employeeId] = t.managerId; });
  const noManager = employees.filter((e) => !managerOf[e.id]).length;

  el.innerHTML = `
    <h1>Team structure</h1>
    <p>Each employee reports to one manager, who approves their timesheets.</p>
    ${noManager ? '<div class="box warning">' + noManager + ' employee(s) have no manager and can\'t submit timesheets.</div>' : ''}
    <div class="card">
      <table>
        <tr><th>Employee</th><th>Email</th><th>Reports to</th></tr>
        ${employees.map((e) => `
          <tr>
            <td>${esc(e.fullName)}</td>
            <td>${esc(e.email)}</td>
            <td>
              <select data-employee="${e.id}">
                <option value="">No manager</option>
                ${managers.map((m) => `<option value="${m.id}" ${managerOf[e.id] === m.id ? 'selected' : ''}>${esc(m.fullName)}</option>`).join('')}
              </select>
            </td>
          </tr>`).join('')}
      </table>
      <p id="t-msg" class="msg"></p>
    </div>`;

  el.querySelectorAll('[data-employee]').forEach((select) => {
    select.addEventListener('change', async () => {
      const msg = document.getElementById('t-msg');
      try {
        if (select.value) {
          const r = await api('PUT', '/api/team/' + select.dataset.employee, { managerId: select.value });
          showMsg(msg, r.employeeName + ' now reports to ' + r.managerName, 'success');
        } else {
          await api('DELETE', '/api/team/' + select.dataset.employee);
          showMsg(msg, 'Manager removed', 'success');
        }
      } catch (err) {
        showMsg(msg, err.message, 'error');
      }
    });
  });
}
