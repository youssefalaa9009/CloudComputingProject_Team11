pages.timesheets = { label: 'My timesheets', order: 1, roles: ['Employee'], render: renderMyTimesheets };
pages.timesheet = { roles: ['Employee', 'Admin'], parent: 'timesheets', render: renderTimesheet };

async function renderMyTimesheets(el) {
  const thisSunday = sundayOf(todayIso());
  let weekOptions = '';
  for (let i = 0; i < 8; i++) {
    const d = addDays(thisSunday, -7 * i);
    weekOptions += '<option value="' + d + '">' + (i === 0 ? 'This week' : 'Week of') + ' ' + niceDate(d) + '</option>';
  }

  el.innerHTML = `
    <h1>My timesheets</h1>
    <div class="row">
      <div class="card">
        <div class="inline">
          <label>Status
            <select id="ts-filter">
              <option value="">All</option>
              <option>Draft</option><option>Submitted</option><option>Returned</option><option>Approved</option>
            </select>
          </label>
        </div>
        <div id="ts-list">Loading...</div>
      </div>
      <div class="card" style="max-width:320px">
        <h2>Start a week</h2>
        <form id="ts-start">
          <label>Week (starts on Sunday) <select id="ts-week">${weekOptions}</select></label>
          <button type="submit">Start timesheet</button>
          <p id="ts-start-msg" class="msg"></p>
        </form>
      </div>
    </div>`;

  async function loadList() {
    const status = document.getElementById('ts-filter').value;
    const list = await api('GET', '/api/timesheets' + (status ? '?status=' + status : ''));
    const box = document.getElementById('ts-list');
    if (list.length === 0) {
      box.innerHTML = '<p>No timesheets yet. Start one on the right.</p>';
      return;
    }
    box.innerHTML = `
      <table>
        <tr><th>Week</th><th>Status</th><th class="num">Regular</th><th class="num">Overtime</th><th>Manager comment</th></tr>
        ${list.map((t) => `
          <tr class="clickable" data-id="${t.id}">
            <td>${niceDate(t.weekStart)} - ${niceDate(t.weekEnd)}</td>
            <td>${statusLabel(t.status)}</td>
            <td class="num">${hours(t.regularHours)}</td>
            <td class="num">${hours(t.overtimeHours)}</td>
            <td>${esc(t.managerComment || '')}</td>
          </tr>`).join('')}
      </table>`;
    box.querySelectorAll('tr.clickable').forEach((row) => {
      row.addEventListener('click', () => go('timesheet', row.dataset.id));
    });
  }

  document.getElementById('ts-filter').addEventListener('change', () => loadList().catch((err) => alert(err.message)));

  document.getElementById('ts-start').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('ts-start-msg');
    try {
      const sheet = await api('POST', '/api/timesheets', { weekStart: document.getElementById('ts-week').value });
      go('timesheet', sheet.id);
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  await loadList();
}

async function renderTimesheet(el, id) {
  const user = currentUser();
  const sheet = await api('GET', '/api/timesheets/' + id);
  const projects = user.role === 'Admin' ? await api('GET', '/api/projects') : await api('GET', '/api/projects/mine');
  const projectName = {};
  projects.forEach((p) => { projectName[p.id] = p.code + ' ' + p.name; });
  const canEdit = sheet.employeeId === user.id && (sheet.status === 'Draft' || sheet.status === 'Returned');
  const today = todayIso();

  const perDay = {};
  sheet.entries.forEach((e) => { perDay[e.entryDate] = (perDay[e.entryDate] || 0) + e.regularHours + e.overtimeHours; });

  let notices = '';
  if (sheet.status === 'Returned') notices += `<div class="box error">Returned by your manager: "${esc(sheet.managerComment)}". Fix it and submit again.</div>`;
  if (sheet.status === 'Submitted') notices += '<div class="box info">Waiting for your manager. You can\'t change it until they decide.</div>';
  if (sheet.status === 'Approved') notices += '<div class="box info">Approved. This timesheet is locked.</div>';

  el.innerHTML = `
    <p><a href="#${user.role === 'Admin' ? 'approvals' : 'timesheets'}">&larr; Back</a></p>
    <h1>Week of ${niceDate(sheet.weekStart)} - ${niceDate(sheet.weekEnd)} ${statusLabel(sheet.status)}</h1>
    ${notices}
    <div class="row">
      <div class="card">
        <h2>Days</h2>
        <table>
          <tr><th>Day</th><th>Date</th><th>Note</th><th class="num">Hours</th></tr>
          ${sheet.days.map((d) => `
            <tr>
              <td>${d.dayName}</td>
              <td>${niceDate(d.date)}</td>
              <td>${d.holidayName ? '<span class="tag">' + esc(d.holidayName) + '</span>' : ''} ${d.isWeekend ? '<span class="tag weekend">Weekend</span>' : ''}</td>
              <td class="num">${perDay[d.date] ? hours(perDay[d.date]) : ''}</td>
            </tr>`).join('')}
          <tfoot><tr><td colspan="3">Total (regular + overtime)</td><td class="num">${hours(sheet.regularHours + sheet.overtimeHours)}</td></tr></tfoot>
        </table>
      </div>
      ${canEdit ? `
      <div class="card" style="max-width:340px">
        <h2 id="entry-title">Add hours</h2>
        <form id="entry-form">
          <label>Project
            <select id="e-project">${projects.map((p) => `<option value="${p.id}">${esc(p.code + ' ' + p.name)}</option>`).join('')}</select>
          </label>
          <label>Day
            <select id="e-date">${sheet.days.map((d) => `<option value="${d.date}" ${d.date > today ? 'disabled' : ''}>${d.dayName} ${niceDate(d.date)}</option>`).join('')}</select>
          </label>
          <label>Regular hours <input type="number" id="e-regular" min="0" max="24" step="0.25" value="8"></label>
          <label>Overtime hours <input type="number" id="e-overtime" min="0" max="24" step="0.25" value="0"></label>
          <label>Overtime reason (needed if overtime &gt; 0) <textarea id="e-reason" rows="2"></textarea></label>
          <label>Notes (optional) <input type="text" id="e-notes"></label>
          <button type="submit" id="e-save">Add hours</button>
          <button type="button" id="e-cancel" class="secondary" hidden>Cancel edit</button>
          <p id="entry-msg" class="msg"></p>
        </form>
        ${projects.length === 0 ? '<p class="msg error">You are not on any project yet, ask the admin.</p>' : ''}
      </div>` : ''}
    </div>

    <div class="card">
      <h2>Entries</h2>
      ${sheet.entries.length === 0 ? '<p>No hours yet.</p>' : `
      <table>
        <tr><th>Date</th><th>Project</th><th class="num">Regular</th><th class="num">Overtime</th><th>Reason / notes</th><th>Flags</th>${canEdit ? '<th></th>' : ''}</tr>
        ${sheet.entries.map((e) => `
          <tr>
            <td>${niceDate(e.entryDate)}</td>
            <td>${esc(projectName[e.projectId] || 'Project')}</td>
            <td class="num">${hours(e.regularHours)}</td>
            <td class="num">${e.overtimeHours ? '<span class="tag overtime">' + hours(e.overtimeHours) + '</span>' : hours(0)}</td>
            <td>${esc([e.overtimeReason, e.notes].filter(Boolean).join(' / '))}</td>
            <td>${e.isHoliday ? '<span class="tag">' + esc(e.holidayName) + '</span> ' : ''}${e.isWeekend ? '<span class="tag weekend">Weekend</span> ' : ''}${e.overtimeEligible ? 'overtime eligible' : ''}</td>
            ${canEdit ? `<td><button class="small secondary" data-edit="${e.id}">Edit</button> <button class="small danger" data-delete="${e.id}">Delete</button></td>` : ''}
          </tr>`).join('')}
        <tfoot><tr><td colspan="2">Total</td><td class="num">${hours(sheet.regularHours)}</td><td class="num">${hours(sheet.overtimeHours)}</td><td colspan="${canEdit ? 3 : 2}"></td></tr></tfoot>
      </table>`}
      ${canEdit ? `
        <p>
          <button type="button" id="submit-btn" class="green">${sheet.status === 'Returned' ? 'Resubmit for approval' : 'Submit for approval'}</button>
          ${sheet.status === 'Draft' ? '<button type="button" id="delete-sheet-btn" class="danger">Delete draft</button>' : ''}
        </p>
        <p id="submit-msg" class="msg"></p>` : ''}
    </div>

    <div class="card">
      <h2>Approval history</h2>
      <div id="history">Loading...</div>
    </div>`;

  api('GET', '/api/approvals/history/' + sheet.id)
    .then((events) => {
      const box = document.getElementById('history');
      if (!box) return;
      box.innerHTML = events.length === 0
        ? '<p>Nothing yet, it starts when you submit.</p>'
        : '<ul>' + events.map((ev) => `<li><b>${esc(ev.type)}</b> by ${esc(ev.actorName)} on ${niceDateTime(ev.createdAt)}${ev.comment ? ': "' + esc(ev.comment) + '"' : ''}</li>`).join('') + '</ul>';
    })
    .catch((err) => {
      const box = document.getElementById('history');
      if (box) box.textContent = err.message;
    });

  if (!canEdit) return;

  const reload = () => renderTimesheet(el, id);
  let editingId = null;

  document.getElementById('entry-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('entry-msg');
    const overtime = Number(document.getElementById('e-overtime').value || 0);
    const body = {
      projectId: document.getElementById('e-project').value,
      entryDate: document.getElementById('e-date').value,
      regularHours: Number(document.getElementById('e-regular').value || 0),
      overtimeHours: overtime,
      overtimeReason: overtime > 0 ? document.getElementById('e-reason').value.trim() : undefined,
      notes: document.getElementById('e-notes').value.trim() || undefined
    };
    try {
      if (editingId) await api('PUT', '/api/timesheets/' + sheet.id + '/entries/' + editingId, body);
      else await api('POST', '/api/timesheets/' + sheet.id + '/entries', body);
      await reload();
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  el.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = sheet.entries.find((x) => x.id === btn.dataset.edit);
      editingId = entry.id;
      document.getElementById('e-project').value = entry.projectId;
      document.getElementById('e-date').value = entry.entryDate;
      document.getElementById('e-regular').value = entry.regularHours;
      document.getElementById('e-overtime').value = entry.overtimeHours;
      document.getElementById('e-reason').value = entry.overtimeReason || '';
      document.getElementById('e-notes').value = entry.notes || '';
      document.getElementById('entry-title').textContent = 'Edit entry';
      document.getElementById('e-save').textContent = 'Save changes';
      document.getElementById('e-cancel').hidden = false;
      window.scrollTo(0, 0);
    });
  });
  document.getElementById('e-cancel').addEventListener('click', reload);

  el.querySelectorAll('[data-delete]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this entry?')) return;
      try {
        await api('DELETE', '/api/timesheets/' + sheet.id + '/entries/' + btn.dataset.delete);
        await reload();
      } catch (err) {
        alert(err.message);
      }
    });
  });

  document.getElementById('submit-btn').addEventListener('click', async () => {
    const msg = document.getElementById('submit-msg');
    try {
      await api('POST', '/api/timesheets/' + sheet.id + '/submit');
      await reload();
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  const deleteBtn = document.getElementById('delete-sheet-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', async () => {
      if (!confirm('Delete this draft timesheet?')) return;
      try {
        await api('DELETE', '/api/timesheets/' + sheet.id);
        go('timesheets');
      } catch (err) {
        showMsg(document.getElementById('submit-msg'), err.message, 'error');
      }
    });
  }
}
