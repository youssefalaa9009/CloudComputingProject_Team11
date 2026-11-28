const events = require('./approvalEventRepository');
const { notify, announceOvertime } = require('./notifier');
const v = require('../../shared/validate');
const dates = require('../../shared/dates');
const { callService } = require('../../shared/internal');
const { forbidden, badRequest, conflict } = require('../../shared/errors');

const OVERDUE_DAYS = 3;

function daysWaiting(submittedAt) {
  return Math.floor((Date.now() - new Date(submittedAt).getTime()) / (24 * 60 * 60 * 1000));
}

async function teamOf(managerId) {
  const { employeeIds } = await callService('reporting', 'GET', '/internal/team', { query: { managerId } });
  return employeeIds;
}

async function usersById(ids) {
  if (!ids.length) return {};
  const list = await callService('timesheet', 'GET', '/internal/users', { query: { ids } });
  const map = {};
  list.forEach((u) => { map[u.id] = u; });
  return map;
}

async function projectsById(ids) {
  if (!ids.length) return {};
  const list = await callService('reporting', 'GET', '/internal/projects', { query: { ids } });
  const map = {};
  list.forEach((p) => { map[p.id] = p; });
  return map;
}

function loadTimesheet(id) {
  return callService('timesheet', 'GET', `/internal/timesheets/${v.uuid(id, 'Timesheet id')}`);
}

async function checkMyTeam(user, employeeId) {
  if (user.role === 'Admin') return;
  const team = await teamOf(user.id);
  if (!team.includes(employeeId)) throw forbidden('This employee is not in your team.', 'NOT_YOUR_TEAM');
}

async function historyWithNames(timesheetId) {
  const list = await events.listForTimesheet(timesheetId);
  const people = await usersById(list.map((e) => e.actorId));
  for (const event of list) {
    event.actorName = people[event.actorId] ? people[event.actorId].fullName : 'Unknown';
  }
  return list;
}

async function pending(req, res) {
  let employeeIds;
  if (req.user.role === 'Manager') {
    employeeIds = await teamOf(req.user.id);
    if (employeeIds.length === 0) return res.status(200).json([]);
  }
  if (req.query.employeeId) {
    const one = v.uuid(req.query.employeeId, 'employeeId');
    if (employeeIds && !employeeIds.includes(one)) throw forbidden('This employee is not in your team.', 'NOT_YOUR_TEAM');
    employeeIds = [one];
  }

  let sheets = await callService('timesheet', 'GET', '/internal/timesheets', { query: { status: 'Submitted', employeeIds } });
  if (req.query.weekStart) sheets = sheets.filter((s) => s.weekStart === req.query.weekStart);

  const people = await usersById(sheets.map((s) => s.employeeId));
  for (const sheet of sheets) {
    sheet.employeeName = people[sheet.employeeId] ? people[sheet.employeeId].fullName : 'Unknown';
    sheet.overtimeHighlighted = sheet.overtimeHours > 0;
    sheet.daysWaiting = daysWaiting(sheet.submittedAt);
    sheet.overdue = sheet.daysWaiting >= OVERDUE_DAYS;
  }
  res.status(200).json(sheets);
}

async function review(req, res) {
  const sheet = await loadTimesheet(req.params.id);
  await checkMyTeam(req.user, sheet.employeeId);
  const people = await usersById([sheet.employeeId]);
  const projects = await projectsById(sheet.entries.map((e) => e.projectId));
  sheet.employeeName = people[sheet.employeeId].fullName;
  for (const entry of sheet.entries) {
    const project = projects[entry.projectId];
    entry.projectCode = project ? project.code : '?';
    entry.projectName = project ? project.name : 'Unknown project';
  }
  sheet.history = await historyWithNames(sheet.id);
  res.status(200).json(sheet);
}

async function decide(req, res, decision) {
  const body = v.requireBody(req);
  const comment = decision === 'Returned'
    ? v.text(body.comment, 'Comment', { min: 5, max: 500 })
    : v.text(body.comment, 'Comment', { required: false, max: 500 });

  const sheet = await loadTimesheet(req.params.id);
  await checkMyTeam(req.user, sheet.employeeId);
  if (sheet.status !== 'Submitted') {
    throw conflict(`Only Submitted timesheets can be approved or returned (this one is ${sheet.status}).`, 'NOT_SUBMITTED');
  }

  const event = await events.record({
    timesheetId: sheet.id, type: decision, actorId: req.user.id, actorRole: req.user.role,
    employeeId: sheet.employeeId, weekStart: sheet.weekStart, comment,
    regularHours: sheet.regularHours, overtimeHours: sheet.overtimeHours
  });

  const updated = await callService('timesheet', 'POST', `/internal/timesheets/${sheet.id}/decision`, {
    body: { decision, managerId: req.user.id, comment }
  });

  const people = await usersById([sheet.employeeId]);
  const employee = people[sheet.employeeId];
  const emailStatus = await notify(decision, employee.email, {
    employeeName: employee.fullName, managerName: req.user.name, weekStart: sheet.weekStart, comment
  });

  let overtimeAlert = 'not needed';
  if (decision === 'Approved' && sheet.overtimeHours > 0) {
    overtimeAlert = await announceOvertime({
      timesheetId: sheet.id, employeeName: employee.fullName, managerName: req.user.name,
      weekStart: sheet.weekStart, overtimeHours: sheet.overtimeHours
    });
  }

  res.status(200).json({ timesheet: updated, event, emailStatus, overtimeAlert });
}

const approve = (req, res) => decide(req, res, 'Approved');
const returnTimesheet = (req, res) => decide(req, res, 'Returned');

async function history(req, res) {
  const sheet = await loadTimesheet(req.params.timesheetId);
  if (req.user.role === 'Employee' && sheet.employeeId !== req.user.id) {
    throw forbidden('You can only see the history of your own timesheets.', 'NOT_YOUR_TIMESHEET');
  }
  if (req.user.role === 'Manager') await checkMyTeam(req.user, sheet.employeeId);
  res.status(200).json(await historyWithNames(sheet.id));
}

async function remindManagers(req, res) {
  const sheets = await callService('timesheet', 'GET', '/internal/timesheets', { query: { status: 'Submitted' } });
  const overdue = sheets.filter((s) => daysWaiting(s.submittedAt) >= OVERDUE_DAYS);

  const byManager = {};
  for (const s of overdue) {
    let managerId;
    try {
      const result = await callService('reporting', 'GET', `/internal/team/manager/${s.employeeId}`);
      managerId = result.managerId;
    } catch (error) {
      continue;
    }
    if (!byManager[managerId]) byManager[managerId] = [];
    byManager[managerId].push(s);
  }

  const ids = Object.keys(byManager);
  for (const s of overdue) {
    ids.push(s.employeeId);
  }
  const people = await usersById(ids);
  const emails = [];
  for (const managerId of Object.keys(byManager)) {
    const manager = people[managerId];
    const items = [];
    for (const s of byManager[managerId]) {
      items.push({ employeeName: people[s.employeeId].fullName, weekStart: s.weekStart, daysWaiting: daysWaiting(s.submittedAt) });
    }
    const status = await notify('OverdueReminder', manager.email, { managerName: manager.fullName, items });
    emails.push({ managerName: manager.fullName, count: items.length, status });
  }
  res.status(200).json({ overdueCount: overdue.length, emails });
}

async function remindEmployees(req, res) {
  const weekStart = v.isoDate(v.requireBody(req).weekStart, 'weekStart');
  if (!dates.isSunday(weekStart)) throw badRequest('weekStart must be a Sunday.', 'WEEK_NOT_SUNDAY');
  if (weekStart > dates.todayInCairo()) throw badRequest('You cannot send reminders for a future week.', 'FUTURE_WEEK');

  let employees;
  if (req.user.role === 'Manager') {
    const teamIds = await teamOf(req.user.id);
    const people = await usersById(teamIds);
    employees = [];
    for (const id of teamIds) {
      if (people[id] && people[id].isActive) {
        employees.push(people[id]);
      }
    }
  } else {
    employees = await callService('timesheet', 'GET', '/internal/users', { query: { role: 'Employee', active: 'true' } });
  }
  if (employees.length === 0) return res.status(200).json({ weekStart, alreadySubmitted: 0, reminded: [] });

  const sheets = await callService('timesheet', 'GET', '/internal/timesheets', { query: { employeeIds: employees.map((e) => e.id) } });
  const statusOf = {};
  for (const sheet of sheets) {
    if (sheet.weekStart === weekStart) {
      statusOf[sheet.employeeId] = sheet.status;
    }
  }

  const reminded = [];
  let alreadySubmitted = 0;
  for (const e of employees) {
    const status = statusOf[e.id] || 'Not started';
    if (status === 'Submitted' || status === 'Approved') {
      alreadySubmitted += 1;
    } else {
      const emailStatus = await notify('SubmitReminder', e.email, { employeeName: e.fullName, weekStart, status });
      reminded.push({ employeeName: e.fullName, status, emailStatus });
    }
  }
  res.status(200).json({ weekStart, alreadySubmitted, reminded });
}

async function internalRecord(req, res) {
  const b = req.body;
  const type = v.oneOf(b.type, 'type', ['Submitted', 'Resubmitted']);
  const event = await events.record({
    timesheetId: b.timesheetId, type, actorId: b.actorId, actorRole: 'Employee', employeeId: b.employeeId,
    managerId: b.managerId, weekStart: b.weekStart, regularHours: b.regularHours, overtimeHours: b.overtimeHours
  });
  const emailStatus = await notify(type, b.manager.email, {
    employeeName: b.employee.fullName, managerName: b.manager.fullName,
    weekStart: b.weekStart, regularHours: b.regularHours, overtimeHours: b.overtimeHours
  });
  event.emailStatus = emailStatus;
  res.status(201).json(event);
}

module.exports = { pending, review, approve, returnTimesheet, history, remindManagers, remindEmployees, internalRecord };
