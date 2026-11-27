pages.approvals = { label: 'Approvals', order: 2, roles: ['Manager', 'Admin'], render: renderApprovals };
pages.review = { roles: ['Manager', 'Admin'], parent: 'approvals', render: renderReview };

async function renderApprovals(el) {
  const user = currentUser();
  const team = await api('GET', '/api/team');

  el.innerHTML = `
    <h1>Approvals</h1>
    <p>${user.role === 'Admin' ? 'All timesheets waiting for a decision (only the employee\'s manager can decide).' : 'Timesheets your team submitted.'}</p>
    <div class="card">
      <div class="inline">
        <label>Employee
          <select id="a-employee">
            <option value="">Everyone</option>
            ${team.map((t) => `<option value="${t.employeeId}">${esc(t.employeeName)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div id="a-list">Loading...</div>
    </div>
    <div class="card">
      <h2>Reminders</h2>
      <div class="inline">
        <label>Week
          <select id="rem-week">${weekChoices()}</select>
        </label>
        <button type="button" id="rem-employees">Email ${user.role === 'Admin' ? 'employees' : 'my team'} who haven't submitted</button>
        ${user.role === 'Admin' ? '<button type="button" id="rem-managers" class="secondary">Email managers about overdue approvals</button>' : ''}
      </div>
      <p id="rem-msg" class="msg"></p>
      <div id="rem-result"></div>
    </div>`;

  async function loadPending() {
    const employeeId = document.getElementById('a-employee').value;
    const list = await api('GET', '/api/approvals/pending' + (employeeId ? '?employeeId=' + employeeId : ''));
    const box = document.getElementById('a-list');
    if (list.length === 0) {
      box.innerHTML = '<p>Nothing is waiting for approval.</p>';
      return;
    }
    box.innerHTML = `
      <table>
        <tr><th>Employee</th><th>Week</th><th>Submitted</th><th>Waiting</th><th class="num">Regular</th><th class="num">Overtime</th><th></th></tr>
        ${list.map((s) => `
          <tr class="clickable" data-id="${s.id}">
            <td>${esc(s.employeeName)}</td>
            <td>${niceDate(s.weekStart)} - ${niceDate(s.weekEnd)}</td>
            <td>${niceDateTime(s.submittedAt)}</td>
            <td>${s.daysWaiting} day(s) ${s.overdue ? '<span class="status Returned">Overdue</span>' : ''}</td>
            <td class="num">${hours(s.regularHours)}</td>
            <td class="num">${s.overtimeHighlighted ? '<span class="tag overtime">' + hours(s.overtimeHours) + '</span>' : hours(0)}</td>
            <td>${s.hasOvertimeEligibleWork ? '<span class="tag">weekend / holiday work</span>' : ''}</td>
          </tr>`).join('')}
      </table>`;
    box.querySelectorAll('tr.clickable').forEach((row) => {
      row.addEventListener('click', () => go('review', row.dataset.id));
    });
  }

  document.getElementById('a-employee').addEventListener('change', () => loadPending().catch((err) => alert(err.message)));

  document.getElementById('rem-employees').addEventListener('click', async () => {
    const msg = document.getElementById('rem-msg');
    if (!confirm('Send a reminder email to everyone who has not submitted this week?')) return;
    try {
      const r = await api('POST', '/api/approvals/reminders/employees', { weekStart: document.getElementById('rem-week').value });
      showMsg(msg, r.reminded.length + ' reminder(s) sent, ' + r.alreadySubmitted + ' already submitted.', 'success');
      document.getElementById('rem-result').innerHTML = r.reminded.length === 0 ? '' : `
        <table>
          <tr><th>Employee</th><th>Timesheet</th><th>Email</th></tr>
          ${r.reminded.map((x) => `<tr><td>${esc(x.employeeName)}</td><td>${esc(x.status)}</td><td>${esc(x.emailStatus)}</td></tr>`).join('')}
        </table>`;
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  });

  const managersBtn = document.getElementById('rem-managers');
  if (managersBtn) {
    managersBtn.addEventListener('click', async () => {
      const msg = document.getElementById('rem-msg');
      try {
        const r = await api('POST', '/api/approvals/reminders/managers', {});
        showMsg(msg, r.overdueCount + ' overdue timesheet(s), ' + r.emails.length + ' manager(s) emailed.', 'success');
        document.getElementById('rem-result').innerHTML = r.emails.length === 0 ? '' : `
          <table>
            <tr><th>Manager</th><th class="num">Overdue</th><th>Email</th></tr>
            ${r.emails.map((x) => `<tr><td>${esc(x.managerName)}</td><td class="num">${x.count}</td><td>${esc(x.status)}</td></tr>`).join('')}
          </table>`;
      } catch (err) {
        showMsg(msg, err.message, 'error');
      }
    });
  }

  await loadPending();
}

function weekChoices() {
  const thisSunday = sundayOf(todayIso());
  let html = '';
  [-7, 0, -14, -21, -28].forEach((n) => {
    const d = addDays(thisSunday, n);
    html += '<option value="' + d + '">' + (n === 0 ? 'This week' : 'Week of ' + niceDate(d)) + '</option>';
  });
  return html;
}

async function renderReview(el, id) {
  const user = currentUser();
  const sheet = await api('GET', '/api/approvals/timesheets/' + id);
  const canDecide = user.role === 'Manager' && sheet.status === 'Submitted';

  el.innerHTML = `
    <p><a href="#approvals">&larr; Back to approvals</a></p>
    <h1>${esc(sheet.employeeName)} - week of ${niceDate(sheet.weekStart)} ${statusLabel(sheet.status)}</h1>
    ${sheet.overtimeHours > 0 ? '<div class="box warning">This week has ' + hours(sheet.overtimeHours) + ' overtime, check the reasons before approving.</div>' : ''}
    <div class="card">
      <h2>Hours</h2>
      <table>
        <tr><th>Date</th><th>Project</th><th class="num">Regular</th><th class="num">Overtime</th><th>Reason / notes</th><th>Flags</th></tr>
        ${sheet.entries.map((e) => `
          <tr>
            <td>${niceDate(e.entryDate)}</td>
            <td>${esc(e.projectCode + ' ' + e.projectName)}</td>
            <td class="num">${hours(e.regularHours)}</td>
            <td class="num">${e.overtimeHours ? '<span class="tag overtime">' + hours(e.overtimeHours) + '</span>' : hours(0)}</td>
            <td>${esc([e.overtimeReason, e.notes].filter(Boolean).join(' / '))}</td>
            <td>${e.isHoliday ? '<span class="tag">' + esc(e.holidayName) + '</span> ' : ''}${e.isWeekend ? '<span class="tag weekend">Weekend</span>' : ''}</td>
          </tr>`).join('')}
        <tfoot><tr><td colspan="2">Total</td><td class="num">${hours(sheet.regularHours)}</td><td class="num">${hours(sheet.overtimeHours)}</td><td colspan="2"></td></tr></tfoot>
      </table>
    </div>
    <div class="row">
      ${canDecide ? `
      <div class="card">
        <h2>Decision</h2>
        <label>Comment (needed when returning) <textarea id="r-comment" rows="3"></textarea></label>
        <button type="button" id="approve-btn" class="green">Approve</button>
        <button type="button" id="return-btn" class="danger">Return to employee</button>
        <p id="r-msg" class="msg"></p>
      </div>` : ''}
      <div class="card">
        <h2>History</h2>
        ${sheet.history.length === 0 ? '<p>No history.</p>' : '<ul>' + sheet.history.map((ev) => `<li><b>${esc(ev.type)}</b> by ${esc(ev.actorName)} on ${niceDateTime(ev.createdAt)}${ev.comment ? ': "' + esc(ev.comment) + '"' : ''}</li>`).join('') + '</ul>'}
      </div>
    </div>`;

  if (!canDecide) return;

  async function decide(action) {
    const msg = document.getElementById('r-msg');
    const comment = document.getElementById('r-comment').value.trim();
    if (action === 'return' && comment.length < 5) {
      showMsg(msg, 'Write a comment (at least 5 characters) so the employee knows what to fix.', 'error');
      return;
    }
    try {
      const result = await api('POST', '/api/approvals/timesheets/' + sheet.id + '/' + action, { comment: comment || undefined });
      let text = 'Timesheet ' + (action === 'approve' ? 'approved' : 'returned') + '.';
      if (result.emailStatus === 'sent') text += ' The employee got an email.';
      alert(text);
      go('approvals');
    } catch (err) {
      showMsg(msg, err.message, 'error');
    }
  }

  document.getElementById('approve-btn').addEventListener('click', () => decide('approve'));
  document.getElementById('return-btn').addEventListener('click', () => decide('return'));
}
