const db = require('../../shared/db');
const dates = require('../../shared/dates');
const kms = require('./kmsService');

const SHEET_SELECT = `
  SELECT t.id, t.employee_id AS "employeeId", CAST(t.week_start AS TEXT) AS "weekStart",
         t.status, t.submitted_at AS "submittedAt", t.decided_at AS "decidedAt",
         t.decided_by AS "decidedBy", t.manager_comment AS "managerComment",
         SUM(e.regular_hours) AS "regularHours", SUM(e.overtime_hours) AS "overtimeHours",
         COUNT(e.id) AS "entryCount",
         SUM(CASE WHEN e.overtime_eligible THEN 1 ELSE 0 END) AS "eligibleEntries"
  FROM timesheets t LEFT JOIN time_entries e ON e.timesheet_id = t.id`;

const ENTRY_SELECT = `
  SELECT id, timesheet_id AS "timesheetId", project_id AS "projectId", CAST(entry_date AS TEXT) AS "entryDate",
         regular_hours AS "regularHours", overtime_hours AS "overtimeHours",
         overtime_reason AS "overtimeReason", notes, is_weekend AS "isWeekend", is_holiday AS "isHoliday",
         holiday_name AS "holidayName", overtime_eligible AS "overtimeEligible"
  FROM time_entries`;

function toSheet(row) {
  return {
    id: row.id,
    employeeId: row.employeeId,
    weekStart: row.weekStart,
    weekEnd: dates.addDays(row.weekStart, 6),
    status: row.status,
    submittedAt: row.submittedAt,
    decidedAt: row.decidedAt,
    decidedBy: row.decidedBy,
    managerComment: row.managerComment,
    regularHours: Number(row.regularHours),
    overtimeHours: Number(row.overtimeHours),
    entryCount: Number(row.entryCount),
    hasOvertimeEligibleWork: Number(row.eligibleEntries) > 0
  };
}

async function toEntry(row) {
  return {
    id: row.id,
    timesheetId: row.timesheetId,
    projectId: row.projectId,
    entryDate: row.entryDate,
    regularHours: Number(row.regularHours),
    overtimeHours: Number(row.overtimeHours),
    overtimeReason: await kms.decryptText(row.overtimeReason),
    notes: await kms.decryptText(row.notes),
    isWeekend: row.isWeekend,
    isHoliday: row.isHoliday,
    holidayName: row.holidayName,
    overtimeEligible: row.overtimeEligible
  };
}

async function create(employeeId, weekStart) {
  const rows = await db.query(
    `INSERT INTO timesheets (employee_id, week_start) VALUES ($1, $2)
     ON CONFLICT (employee_id, week_start) DO NOTHING RETURNING id`,
    [employeeId, weekStart]
  );
  if (rows.length === 0) {
    return null;
  }
  return findById(rows[0].id);
}

async function findById(id) {
  const rows = await db.query(`${SHEET_SELECT} WHERE t.id = $1 GROUP BY t.id`, [id]);
  if (rows.length === 0) {
    return null;
  }
  return toSheet(rows[0]);
}

async function listForEmployee(employeeId, filters) {
  const rows = await db.query(
    `${SHEET_SELECT} WHERE t.employee_id = $1 GROUP BY t.id ORDER BY t.week_start DESC`,
    [employeeId]
  );
  const result = [];
  for (const row of rows) {
    const sheet = toSheet(row);
    if (filters.status && sheet.status !== filters.status) continue;
    if (filters.from && sheet.weekStart < filters.from) continue;
    if (filters.to && sheet.weekStart > filters.to) continue;
    result.push(sheet);
  }
  return result;
}

async function listForApproval(status, employeeIds) {
  const rows = await db.query(`${SHEET_SELECT} GROUP BY t.id ORDER BY t.week_start, t.submitted_at`);
  const result = [];
  for (const row of rows) {
    const sheet = toSheet(row);
    if (status && sheet.status !== status) continue;
    if (employeeIds && !employeeIds.includes(sheet.employeeId)) continue;
    result.push(sheet);
  }
  return result;
}

async function findEntries(timesheetId) {
  const rows = await db.query(`${ENTRY_SELECT} WHERE timesheet_id = $1 ORDER BY entry_date, created_at`, [timesheetId]);
  const entries = [];
  for (const row of rows) {
    entries.push(await toEntry(row));
  }
  return entries;
}

async function findEntry(timesheetId, entryId) {
  const rows = await db.query(`${ENTRY_SELECT} WHERE timesheet_id = $1 AND id = $2`, [timesheetId, entryId]);
  if (rows.length === 0) {
    return null;
  }
  return toEntry(rows[0]);
}

async function hoursOnDay(timesheetId, entryDate, skipEntryId) {
  const rows = await db.query(
    'SELECT id, regular_hours, overtime_hours FROM time_entries WHERE timesheet_id = $1 AND entry_date = $2',
    [timesheetId, entryDate]
  );
  let total = 0;
  for (const row of rows) {
    if (row.id !== skipEntryId) {
      total += Number(row.regular_hours) + Number(row.overtime_hours);
    }
  }
  return total;
}

async function insertEntry(timesheetId, e) {
  const reason = await kms.encryptText(e.overtimeReason);
  const notes = await kms.encryptText(e.notes);
  const rows = await db.query(
    `INSERT INTO time_entries (timesheet_id, project_id, entry_date, regular_hours, overtime_hours, overtime_reason,
       notes, is_weekend, is_holiday, holiday_name, overtime_eligible)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [timesheetId, e.projectId, e.entryDate, e.regularHours, e.overtimeHours, reason,
      notes, e.isWeekend, e.isHoliday, e.holidayName, e.overtimeEligible]
  );
  return findEntry(timesheetId, rows[0].id);
}

async function updateEntry(timesheetId, entryId, e) {
  const reason = await kms.encryptText(e.overtimeReason);
  const notes = await kms.encryptText(e.notes);
  const rows = await db.query(
    `UPDATE time_entries SET project_id = $3, entry_date = $4, regular_hours = $5, overtime_hours = $6,
       overtime_reason = $7, notes = $8, is_weekend = $9, is_holiday = $10, holiday_name = $11,
       overtime_eligible = $12
     WHERE timesheet_id = $1 AND id = $2 RETURNING id`,
    [timesheetId, entryId, e.projectId, e.entryDate, e.regularHours, e.overtimeHours, reason,
      notes, e.isWeekend, e.isHoliday, e.holidayName, e.overtimeEligible]
  );
  if (rows.length === 0) {
    return null;
  }
  return findEntry(timesheetId, entryId);
}

async function deleteEntry(timesheetId, entryId) {
  const rows = await db.query('DELETE FROM time_entries WHERE timesheet_id = $1 AND id = $2 RETURNING id', [timesheetId, entryId]);
  return rows.length > 0;
}

async function markSubmitted(id) {
  await db.query(`UPDATE timesheets SET status = 'Submitted', submitted_at = now() WHERE id = $1`, [id]);
}

async function decide(id, decision, managerId, comment) {
  const rows = await db.query(
    `UPDATE timesheets SET status = $2, decided_at = now(), decided_by = $3, manager_comment = $4
     WHERE id = $1 AND status = 'Submitted' RETURNING id`,
    [id, decision, managerId, comment]
  );
  return rows.length > 0;
}

async function deleteDraft(id) {
  const rows = await db.query(`DELETE FROM timesheets WHERE id = $1 AND status = 'Draft' RETURNING id`, [id]);
  return rows.length > 0;
}

async function approvedHours(filters) {
  const rows = await db.query(
    `SELECT t.employee_id AS "employeeId", e.project_id AS "projectId",
            SUM(e.regular_hours) AS "regularHours", SUM(e.overtime_hours) AS "overtimeHours"
     FROM time_entries e JOIN timesheets t ON t.id = e.timesheet_id
     WHERE t.status = 'Approved' AND e.entry_date BETWEEN $1 AND $2
     GROUP BY t.employee_id, e.project_id`,
    [filters.from, filters.to]
  );
  const result = [];
  for (const row of rows) {
    if (filters.employeeIds && !filters.employeeIds.includes(row.employeeId)) continue;
    if (filters.projectId && row.projectId !== filters.projectId) continue;
    result.push({
      employeeId: row.employeeId,
      projectId: row.projectId,
      regularHours: Number(row.regularHours),
      overtimeHours: Number(row.overtimeHours)
    });
  }
  return result;
}

async function createDrafts(employeeIds, weekStart) {
  let created = 0;
  for (const employeeId of employeeIds) {
    const rows = await db.query(
      `INSERT INTO timesheets (employee_id, week_start) VALUES ($1, $2)
       ON CONFLICT (employee_id, week_start) DO NOTHING RETURNING id`,
      [employeeId, weekStart]
    );
    created += rows.length;
  }
  return created;
}

module.exports = {
  create, findById, listForEmployee, listForApproval, findEntries, findEntry, hoursOnDay,
  insertEntry, updateEntry, deleteEntry, markSubmitted, decide, deleteDraft,
  approvedHours, createDrafts
};
