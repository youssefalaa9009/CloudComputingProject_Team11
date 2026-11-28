const repo = require('./timesheetRepository');
const holidays = require('./holidayService');
const users = require('../auth/userRepository');
const v = require('../../shared/validate');
const dates = require('../../shared/dates');
const { callService } = require('../../shared/internal');
const { badRequest, forbidden, notFound, conflict } = require('../../shared/errors');

const STATUSES = ['Draft', 'Submitted', 'Approved', 'Returned'];
const EDITABLE = ['Draft', 'Returned'];

async function loadSheet(id, user, allowAdmin) {
  const sheetId = v.uuid(id, 'Timesheet id');
  const sheet = await repo.findById(sheetId);
  if (!sheet) throw notFound('Timesheet not found.', 'TIMESHEET_NOT_FOUND');
  const isOwner = sheet.employeeId === user.id;
  if (!isOwner && !(allowAdmin && user.role === 'Admin')) {
    throw forbidden('You can only open your own timesheets.', 'NOT_YOUR_TIMESHEET');
  }
  return sheet;
}

function assertEditable(sheet) {
  if (!EDITABLE.includes(sheet.status)) {
    throw conflict(`This timesheet is ${sheet.status} and can no longer be changed.`, 'TIMESHEET_LOCKED');
  }
}

async function weekDays(weekStart) {
  const dateList = dates.weekDates(weekStart);
  const firstYear = dateList[0].slice(0, 4);
  const lastYear = dateList[6].slice(0, 4);
  let holidayList = await holidays.getHolidays(firstYear);
  if (lastYear !== firstYear) {
    holidayList = holidayList.concat(await holidays.getHolidays(lastYear));
  }

  const days = [];
  for (const date of dateList) {
    const holiday = holidayList.find((h) => h.date === date);
    days.push({
      date: date,
      dayName: dates.DAY_NAMES[dates.dayOfWeek(date)],
      isWeekend: dates.isWeekend(date),
      holidayName: holiday ? holiday.name : null
    });
  }
  return days;
}

async function buildEntry(body, sheet, skipEntryId) {
  const projectId = v.uuid(body.projectId, 'Project');
  const entryDate = v.isoDate(body.entryDate, 'Date');
  const regularHours = v.hours(body.regularHours, 'Regular hours');
  const overtimeHours = v.hours(body.overtimeHours, 'Overtime hours');
  const notes = v.text(body.notes, 'Notes', { required: false, max: 300 });

  if (entryDate < sheet.weekStart || entryDate > sheet.weekEnd) {
    throw badRequest(`The date must be inside this timesheet's week (${sheet.weekStart} to ${sheet.weekEnd}).`, 'DATE_OUTSIDE_WEEK');
  }
  if (entryDate > dates.todayInCairo()) throw badRequest('You cannot log hours for a future date.', 'FUTURE_DATE');
  if (regularHours + overtimeHours <= 0) throw badRequest('Enter regular hours, overtime hours or both.', 'NO_HOURS');

  let overtimeReason = null;
  if (overtimeHours > 0) {
    overtimeReason = v.text(body.overtimeReason, 'Overtime reason', { min: 5, max: 300 });
  }

  const assigned = await callService('reporting', 'GET', '/internal/assignments', { query: { employeeId: sheet.employeeId } });
  if (!assigned.some((p) => p.id === projectId)) {
    throw badRequest('You are not assigned to this project (or it is archived).', 'PROJECT_NOT_ASSIGNED');
  }

  const already = await repo.hoursOnDay(sheet.id, entryDate, skipEntryId);
  if (already + regularHours + overtimeHours > 24) {
    throw badRequest(`A day has at most 24 hours. You already logged ${already} h on ${entryDate}.`, 'DAILY_LIMIT_EXCEEDED');
  }

  const isWeekend = dates.isWeekend(entryDate);
  const holiday = await holidays.findHoliday(entryDate);
  return {
    projectId, entryDate, regularHours, overtimeHours, overtimeReason, notes,
    isWeekend,
    isHoliday: holiday !== null,
    holidayName: holiday ? holiday.name : null,
    overtimeEligible: isWeekend || holiday !== null
  };
}

async function createTimesheet(req, res) {
  const body = v.requireBody(req);
  const weekStart = v.isoDate(body.weekStart, 'Week start');
  if (!dates.isSunday(weekStart)) throw badRequest('A timesheet week must start on a Sunday.', 'WEEK_NOT_SUNDAY');
  if (weekStart > dates.sundayOf(dates.todayInCairo())) throw badRequest('You cannot create a timesheet for a future week.', 'FUTURE_WEEK');

  const sheet = await repo.create(req.user.id, weekStart);
  if (!sheet) throw conflict('You already have a timesheet for this week.', 'TIMESHEET_EXISTS');
  res.status(201).json(sheet);
}

async function listMine(req, res) {
  const filters = {};
  if (req.query.status) filters.status = v.oneOf(req.query.status, 'status', STATUSES);
  if (req.query.from) filters.from = v.isoDate(req.query.from, 'from');
  if (req.query.to) filters.to = v.isoDate(req.query.to, 'to');
  res.status(200).json(await repo.listForEmployee(req.user.id, filters));
}

async function getOne(req, res) {
  const sheet = await loadSheet(req.params.id, req.user, true);
  sheet.entries = await repo.findEntries(sheet.id);
  sheet.days = await weekDays(sheet.weekStart);
  res.status(200).json(sheet);
}

async function deleteTimesheet(req, res) {
  const sheet = await loadSheet(req.params.id, req.user);
  if (sheet.status !== 'Draft') throw conflict('Only Draft timesheets can be deleted.', 'TIMESHEET_LOCKED');
  await repo.deleteDraft(sheet.id);
  res.status(204).end();
}

async function addEntry(req, res) {
  const sheet = await loadSheet(req.params.id, req.user);
  assertEditable(sheet);
  const entry = await buildEntry(v.requireBody(req), sheet);
  res.status(201).json(await repo.insertEntry(sheet.id, entry));
}

async function updateEntry(req, res) {
  const sheet = await loadSheet(req.params.id, req.user);
  assertEditable(sheet);
  const entryId = v.uuid(req.params.entryId, 'Entry id');
  if (!await repo.findEntry(sheet.id, entryId)) throw notFound('Entry not found.', 'ENTRY_NOT_FOUND');
  const entry = await buildEntry(v.requireBody(req), sheet, entryId);
  res.status(200).json(await repo.updateEntry(sheet.id, entryId, entry));
}

async function deleteEntry(req, res) {
  const sheet = await loadSheet(req.params.id, req.user);
  assertEditable(sheet);
  const entryId = v.uuid(req.params.entryId, 'Entry id');
  if (!await repo.deleteEntry(sheet.id, entryId)) throw notFound('Entry not found.', 'ENTRY_NOT_FOUND');
  res.status(204).end();
}

async function submit(req, res) {
  const sheet = await loadSheet(req.params.id, req.user);
  if (sheet.status === 'Submitted') throw conflict('This timesheet is already waiting for approval.', 'ALREADY_SUBMITTED');
  assertEditable(sheet);
  if (sheet.entryCount === 0) throw badRequest('Add at least one entry before submitting.', 'EMPTY_TIMESHEET');

  let managerId;
  try {
    ({ managerId } = await callService('reporting', 'GET', `/internal/team/manager/${sheet.employeeId}`));
  } catch (error) {
    if (error.status === 404) {
      throw conflict('You have no manager assigned yet. Ask an Admin to set your manager.', 'NO_MANAGER_ASSIGNED');
    }
    throw error;
  }

  const people = await users.findByIds([sheet.employeeId, managerId]);
  const employee = people.find((u) => u.id === sheet.employeeId);
  const manager = people.find((u) => u.id === managerId);

  const event = await callService('approval', 'POST', '/internal/approval-events', {
    body: {
      timesheetId: sheet.id,
      type: sheet.status === 'Returned' ? 'Resubmitted' : 'Submitted',
      actorId: req.user.id,
      employeeId: sheet.employeeId,
      managerId,
      weekStart: sheet.weekStart,
      regularHours: sheet.regularHours,
      overtimeHours: sheet.overtimeHours,
      employee: { fullName: employee.fullName, email: employee.email },
      manager: { fullName: manager.fullName, email: manager.email }
    }
  });
  await repo.markSubmitted(sheet.id);

  const updated = await repo.findById(sheet.id);
  updated.event = event;
  res.status(200).json(updated);
}

async function internalList(req, res) {
  const status = req.query.status ? v.oneOf(req.query.status, 'status', STATUSES) : undefined;
  const employeeIds = req.query.employeeIds ? req.query.employeeIds.split(',') : undefined;
  res.status(200).json(await repo.listForApproval(status, employeeIds));
}

async function internalGet(req, res) {
  const sheet = await repo.findById(v.uuid(req.params.id, 'Timesheet id'));
  if (!sheet) throw notFound('Timesheet not found.', 'TIMESHEET_NOT_FOUND');
  sheet.entries = await repo.findEntries(sheet.id);
  sheet.days = await weekDays(sheet.weekStart);
  res.status(200).json(sheet);
}

async function internalDecision(req, res) {
  const id = v.uuid(req.params.id, 'Timesheet id');
  const body = v.requireBody(req);
  const decision = v.oneOf(body.decision, 'decision', ['Approved', 'Returned']);
  const managerId = v.uuid(body.managerId, 'managerId');
  const comment = v.text(body.comment, 'Comment', { required: decision === 'Returned', min: decision === 'Returned' ? 5 : 1, max: 500 });

  const sheet = await repo.findById(id);
  if (!sheet) throw notFound('Timesheet not found.', 'TIMESHEET_NOT_FOUND');
  if (!await repo.decide(id, decision, managerId, comment)) {
    throw conflict(`Only Submitted timesheets can be approved or returned (this one is ${sheet.status}).`, 'NOT_SUBMITTED');
  }
  res.status(200).json(await repo.findById(id));
}

async function internalApprovedHours(req, res) {
  const { from, to } = v.dateRange(req.query.from, req.query.to);
  const employeeIds = req.query.employeeIds ? req.query.employeeIds.split(',') : undefined;
  const projectId = req.query.projectId ? v.uuid(req.query.projectId, 'projectId') : undefined;
  res.status(200).json(await repo.approvedHours({ from, to, employeeIds, projectId }));
}

module.exports = {
  createTimesheet, listMine, getOne, deleteTimesheet, addEntry, updateEntry, deleteEntry, submit,
  internalList, internalGet, internalDecision, internalApprovedHours
};
