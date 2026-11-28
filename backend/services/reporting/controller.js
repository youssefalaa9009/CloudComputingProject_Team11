const projects = require('./projectRepository');
const team = require('./teamRepository');
const runs = require('./reportRunRepository');
const { getPaySettings, overtimeCost } = require('./settings');
const v = require('../../shared/validate');
const { callService } = require('../../shared/internal');
const { badRequest, notFound, conflict, forbidden } = require('../../shared/errors');

async function usersById(ids) {
  const map = {};
  if (ids.length === 0) {
    return map;
  }
  const list = await callService('timesheet', 'GET', '/internal/users', { query: { ids: ids } });
  for (const user of list) {
    map[user.id] = user;
  }
  return map;
}

async function requireActiveUser(id, role, label) {
  const people = await usersById([id]);
  const user = people[id];
  if (!user) throw notFound(`${label} not found.`, 'USER_NOT_FOUND');
  if (user.role !== role) throw badRequest(`${label} must be a user with the ${role} role.`, 'WRONG_ROLE');
  if (!user.isActive) throw conflict(`${label} is deactivated.`, 'USER_INACTIVE');
  return user;
}

async function loadProject(id) {
  const project = await projects.findById(v.uuid(id, 'Project id'));
  if (!project) throw notFound('Project not found.', 'PROJECT_NOT_FOUND');
  return project;
}

function isValidCode(code) {
  for (const char of code) {
    const letter = char >= 'A' && char <= 'Z';
    const digit = char >= '0' && char <= '9';
    if (!letter && !digit && char !== '-') {
      return false;
    }
  }
  return true;
}

async function listProjects(req, res) {
  const filters = {};
  if (req.query.status) filters.status = v.oneOf(req.query.status, 'status', ['Active', 'Archived']);
  if (req.query.search) filters.search = v.text(req.query.search, 'search', { max: 60 });
  res.status(200).json(await projects.search(filters));
}

async function myProjects(req, res) {
  res.status(200).json(await projects.activeProjectsOf(req.user.id));
}

async function createProject(req, res) {
  const body = v.requireBody(req);
  const code = v.text(body.code, 'Code', { min: 3, max: 20 }).toUpperCase();
  if (!isValidCode(code)) throw badRequest('Code can only contain letters, digits and "-".');
  const name = v.text(body.name, 'Name', { min: 3, max: 100 });
  const description = v.text(body.description, 'Description', { required: false, max: 500 });
  const project = await projects.create({ code: code, name: name, description: description });
  if (!project) throw conflict(`A project with the code ${code} already exists.`, 'PROJECT_CODE_TAKEN');
  res.status(201).json(project);
}

async function updateProject(req, res) {
  const project = await loadProject(req.params.id);
  const body = v.requireBody(req);
  const changes = {};
  if (body.name !== undefined) {
    changes.name = v.text(body.name, 'Name', { min: 3, max: 100 });
  }
  if (body.description !== undefined) {
    changes.description = v.text(body.description, 'Description', { required: false, max: 500 }) || '';
  }
  if (body.status !== undefined) {
    changes.status = v.oneOf(body.status, 'Status', ['Active', 'Archived']);
  }
  if (Object.keys(changes).length === 0) throw badRequest('Send at least one of: name, description, status.');
  res.status(200).json(await projects.update(project.id, changes));
}

async function listAssignments(req, res) {
  const project = await loadProject(req.params.id);
  const rows = await projects.assignedEmployeeIds(project.id);
  const ids = [];
  for (const row of rows) {
    ids.push(row.employeeId);
  }
  const people = await usersById(ids);

  const result = [];
  for (const row of rows) {
    const person = people[row.employeeId];
    result.push({
      employeeId: row.employeeId,
      assignedAt: row.assignedAt,
      fullName: person ? person.fullName : 'Unknown user',
      email: person ? person.email : null
    });
  }
  res.status(200).json(result);
}

async function assignEmployee(req, res) {
  const project = await loadProject(req.params.id);
  if (project.status !== 'Active') throw conflict('You cannot assign people to an archived project.', 'PROJECT_ARCHIVED');
  const employeeId = v.uuid(v.requireBody(req).employeeId, 'Employee');
  const employee = await requireActiveUser(employeeId, 'Employee', 'Employee');
  const added = await projects.assign(project.id, employeeId);
  if (!added) {
    throw conflict(`${employee.fullName} is already assigned to ${project.code}.`, 'ALREADY_ASSIGNED');
  }
  res.status(201).json({ projectId: project.id, employeeId: employeeId, fullName: employee.fullName });
}

async function unassignEmployee(req, res) {
  const project = await loadProject(req.params.id);
  const employeeId = v.uuid(req.params.employeeId, 'Employee id');
  const removed = await projects.unassign(project.id, employeeId);
  if (!removed) throw notFound('This employee is not assigned to the project.', 'ASSIGNMENT_NOT_FOUND');
  res.status(204).end();
}

async function listTeam(req, res) {
  const allRows = await team.listAll();
  const rows = [];
  const ids = [];
  for (const row of allRows) {
    if (req.user.role === 'Manager' && row.managerId !== req.user.id) continue;
    rows.push(row);
    ids.push(row.employeeId);
    ids.push(row.managerId);
  }
  const people = await usersById(ids);

  const result = [];
  for (const row of rows) {
    result.push({
      employeeId: row.employeeId,
      managerId: row.managerId,
      assignedAt: row.assignedAt,
      employeeName: people[row.employeeId] ? people[row.employeeId].fullName : 'Unknown user',
      managerName: people[row.managerId] ? people[row.managerId].fullName : 'Unknown user'
    });
  }
  res.status(200).json(result);
}

async function setManager(req, res) {
  const employeeId = v.uuid(req.params.employeeId, 'Employee id');
  const managerId = v.uuid(v.requireBody(req).managerId, 'Manager');
  const employee = await requireActiveUser(employeeId, 'Employee', 'Employee');
  const manager = await requireActiveUser(managerId, 'Manager', 'Manager');
  const row = await team.setManager(employeeId, managerId);
  row.employeeName = employee.fullName;
  row.managerName = manager.fullName;
  res.status(200).json(row);
}

async function removeFromTeam(req, res) {
  const employeeId = v.uuid(req.params.employeeId, 'Employee id');
  const removed = await team.removeEmployee(employeeId);
  if (!removed) throw notFound('This employee has no manager.', 'NO_MANAGER');
  res.status(204).end();
}

async function reportScope(req) {
  let employeeIds;
  if (req.user.role === 'Manager') {
    employeeIds = await team.employeesOf(req.user.id);
  }
  if (req.query.employeeId) {
    const one = v.uuid(req.query.employeeId, 'employeeId');
    if (employeeIds && !employeeIds.includes(one)) throw forbidden('This employee is not in your team.', 'NOT_YOUR_TEAM');
    employeeIds = [one];
  }
  return employeeIds;
}

async function approvedRows(req) {
  const range = v.dateRange(req.query.from, req.query.to);
  const projectId = req.query.projectId ? v.uuid(req.query.projectId, 'projectId') : undefined;
  const employeeIds = await reportScope(req);
  const settings = await getPaySettings();
  const data = { from: range.from, to: range.to, projectId: projectId, settings: settings, rows: [] };
  if (employeeIds && employeeIds.length === 0) {
    return data;
  }
  data.rows = await callService('timesheet', 'GET', '/internal/approved-hours', {
    query: { from: range.from, to: range.to, employeeIds: employeeIds, projectId: projectId }
  });
  return data;
}

function totalsOf(rows) {
  let regularHours = 0;
  let overtimeHours = 0;
  let cost = 0;
  for (const row of rows) {
    regularHours += row.regularHours;
    overtimeHours += row.overtimeHours;
    cost += row.overtimeCost;
  }
  return {
    regularHours: regularHours,
    overtimeHours: overtimeHours,
    totalHours: regularHours + overtimeHours,
    overtimeCost: Math.round(cost * 100) / 100
  };
}

function sortByTotalHours(rows) {
  rows.sort((a, b) => b.totalHours - a.totalHours);
  return rows;
}

function saveRun(req, reportType, data, totals, rowCount) {
  return runs.record({
    reportType: reportType,
    from: data.from,
    to: data.to,
    projectId: data.projectId,
    employeeId: req.query.employeeId,
    generatedBy: req.user.id,
    generatedByName: req.user.name,
    generatedByRole: req.user.role,
    rowCount: rowCount,
    totals: totals,
    settings: data.settings
  });
}

async function sendReport(req, res, reportType, data, rows) {
  const totals = totalsOf(rows);
  const run = await saveRun(req, reportType, data, totals, rows.length);
  res.status(200).json({
    from: data.from,
    to: data.to,
    scope: req.user.role === 'Admin' ? 'company' : 'team',
    settings: data.settings,
    rows: rows,
    totals: totals,
    runId: run.runId
  });
}

async function hoursByProject(req, res) {
  const data = await approvedRows(req);

  const grouped = {};
  for (const r of data.rows) {
    if (!grouped[r.projectId]) {
      grouped[r.projectId] = { regularHours: 0, overtimeHours: 0, employees: [] };
    }
    const g = grouped[r.projectId];
    g.regularHours += r.regularHours;
    g.overtimeHours += r.overtimeHours;
    if (!g.employees.includes(r.employeeId)) {
      g.employees.push(r.employeeId);
    }
  }

  const projectIds = Object.keys(grouped);
  const info = {};
  for (const project of await projects.findByIds(projectIds)) {
    info[project.id] = project;
  }

  const rows = [];
  for (const projectId of projectIds) {
    const g = grouped[projectId];
    rows.push({
      projectId: projectId,
      code: info[projectId] ? info[projectId].code : '?',
      name: info[projectId] ? info[projectId].name : 'Unknown project',
      employees: g.employees.length,
      regularHours: g.regularHours,
      overtimeHours: g.overtimeHours,
      totalHours: g.regularHours + g.overtimeHours,
      overtimeCost: overtimeCost(g.overtimeHours, data.settings)
    });
  }
  await sendReport(req, res, 'hours-by-project', data, sortByTotalHours(rows));
}

async function hoursByEmployee(req, res) {
  const data = await approvedRows(req);

  const grouped = {};
  for (const r of data.rows) {
    if (!grouped[r.employeeId]) {
      grouped[r.employeeId] = { regularHours: 0, overtimeHours: 0, projects: [] };
    }
    const g = grouped[r.employeeId];
    g.regularHours += r.regularHours;
    g.overtimeHours += r.overtimeHours;
    if (!g.projects.includes(r.projectId)) {
      g.projects.push(r.projectId);
    }
  }

  const employeeIds = Object.keys(grouped);
  const people = await usersById(employeeIds);

  const rows = [];
  for (const employeeId of employeeIds) {
    const g = grouped[employeeId];
    rows.push({
      employeeId: employeeId,
      fullName: people[employeeId] ? people[employeeId].fullName : 'Unknown user',
      projects: g.projects.length,
      regularHours: g.regularHours,
      overtimeHours: g.overtimeHours,
      totalHours: g.regularHours + g.overtimeHours,
      overtimeCost: overtimeCost(g.overtimeHours, data.settings)
    });
  }
  await sendReport(req, res, 'hours-by-employee', data, sortByTotalHours(rows));
}

async function reportHistory(req, res) {
  const generatedBy = req.user.role === 'Admin' ? undefined : req.user.id;
  res.status(200).json(await runs.listRecent(generatedBy));
}

async function paySettings(req, res) {
  res.status(200).json(await getPaySettings());
}

async function internalAssignments(req, res) {
  const employeeId = v.uuid(req.query.employeeId, 'employeeId');
  res.status(200).json(await projects.activeProjectsOf(employeeId));
}

async function internalProjects(req, res) {
  const ids = req.query.ids.split(',');
  res.status(200).json(await projects.findByIds(ids));
}

async function internalTeam(req, res) {
  const managerId = v.uuid(req.query.managerId, 'managerId');
  const employeeIds = await team.employeesOf(managerId);
  res.status(200).json({ employeeIds: employeeIds });
}

async function internalManagerOf(req, res) {
  const managerId = await team.managerOf(v.uuid(req.params.employeeId, 'employeeId'));
  if (!managerId) throw notFound('This employee has no manager.', 'NO_MANAGER');
  res.status(200).json({ managerId: managerId });
}

module.exports = {
  listProjects, myProjects, createProject, updateProject, listAssignments, assignEmployee, unassignEmployee,
  listTeam, setManager, removeFromTeam, hoursByProject, hoursByEmployee, reportHistory, paySettings,
  internalAssignments, internalProjects, internalTeam, internalManagerOf
};
