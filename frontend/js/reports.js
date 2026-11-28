pages.reports = { label: 'Reports', order: 3, roles: ['Admin', 'Manager'], render: renderReports };

async function renderReports(el) {
  const isAdmin = currentUser().role === 'Admin';
  const today = todayIso();
  const projects = await api('GET', '/api/projects');

  el.innerHTML = `
    <h1>Reports</h1>
    <p>${isAdmin ? 'Approved hours for the whole company.' : 'Approved hours of your team.'} Only approved timesheets are counted.</p>
    <div class="card">
      <form id="r-form" class="inline">
        <label>Report
          <select id="r-type"><option value="hours-by-project">Hours per project</option><option value="hours-by-employee">Hours per employee</option></select>
        </label>
        <label>From <input type="date" id="r-from" value="${today.slice(0, 7)}-01"></label>
        <label>To <input type="date" id="r-to" value="${today}"></label>
        <label>Project
          <select id="r-project"><option value="">All</option>${projects.map((p) => `<option value="${p.id}">${esc(p.code)}</option>`).join('')}</select>
        </label>
        <button type="submit">Show report</button>
      </form>
      <p id="r-msg" class="msg"></p>
      <div id="r-result"></div>
    </div>
    <div class="card">
      <h2>Past reports</h2>
      <div id="r-history">Loading...</div>
    </div>`;

  async function loadHistory() {
    const runs = await api('GET', '/api/reports/history');
    document.getElementById('r-history').innerHTML = runs.length === 0 ? '<p>None yet.</p>' : `
      <table>
        <tr><th>When</th><th>Report</th><th>Period</th>${isAdmin ? '<th>By</th>' : ''}<th class="num">Hours</th><th class="num">Overtime cost</th></tr>
        ${runs.map((r) => `
          <tr>
            <td>${niceDateTime(r.generatedAt)}</td>
            <td>${r.reportType === 'hours-by-project' ? 'Per project' : 'Per employee'}</td>
            <td>${niceDate(r.from)} - ${niceDate(r.to)}</td>
            ${isAdmin ? '<td>' + esc(r.generatedByName || '') + '</td>' : ''}
            <td class="num">${hours(r.totals.totalHours)}</td>
            <td class="num">${money(r.totals.overtimeCost, r.settings && r.settings.currency)}</td>
          </tr>`).join('')}
      </table>`;
  }

  document.getElementById('r-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('r-msg');
    const type = document.getElementById('r-type').value;
    const params = new URLSearchParams({ from: document.getElementById('r-from').value, to: document.getElementById('r-to').value });
    const projectId = document.getElementById('r-project').value;
    if (projectId) params.set('projectId', projectId);
    showMsg(msg, 'Loading...');
    try {
      const report = await api('GET', '/api/reports/' + type + '?' + params);
      const s = report.settings;
      const byProject = type === 'hours-by-project';
      showMsg(msg, 'Overtime cost = overtime hours x ' + s.hourlyRate + ' ' + s.currency + ' x ' + s.overtimeMultiplier + ' (from parameter store)');
      document.getElementById('r-result').innerHTML = report.rows.length === 0 ? '<p>No approved hours in this period.</p>' : `
        <table>
          <tr><th>${byProject ? 'Project' : 'Employee'}</th><th class="num">${byProject ? 'People' : 'Projects'}</th>
            <th class="num">Regular</th><th class="num">Overtime</th><th class="num">Total</th><th class="num">Overtime cost</th></tr>
          ${report.rows.map((r) => `
            <tr>
              <td>${byProject ? esc(r.code + ' ' + r.name) : esc(r.fullName)}</td>
              <td class="num">${byProject ? r.employees : r.projects}</td>
              <td class="num">${hours(r.regularHours)}</td>
              <td class="num">${hours(r.overtimeHours)}</td>
              <td class="num">${hours(r.totalHours)}</td>
              <td class="num">${money(r.overtimeCost, s.currency)}</td>
            </tr>`).join('')}
          <tfoot><tr><td colspan="2">Total</td>
            <td class="num">${hours(report.totals.regularHours)}</td><td class="num">${hours(report.totals.overtimeHours)}</td>
            <td class="num">${hours(report.totals.totalHours)}</td><td class="num">${money(report.totals.overtimeCost, s.currency)}</td></tr></tfoot>
        </table>`;
      await loadHistory();
    } catch (err) {
      document.getElementById('r-result').innerHTML = '';
      showMsg(msg, err.message, 'error');
    }
  });

  await loadHistory();
}
