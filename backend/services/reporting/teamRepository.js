const db = require('../../shared/db');

async function listAll() {
  return db.query(
    `SELECT employee_id AS "employeeId", manager_id AS "managerId", assigned_at AS "assignedAt"
     FROM team_members ORDER BY manager_id, assigned_at`
  );
}

async function employeesOf(managerId) {
  const rows = await db.query('SELECT employee_id FROM team_members WHERE manager_id = $1', [managerId]);
  const ids = [];
  for (const row of rows) {
    ids.push(row.employee_id);
  }
  return ids;
}

async function managerOf(employeeId) {
  const rows = await db.query('SELECT manager_id FROM team_members WHERE employee_id = $1', [employeeId]);
  if (rows.length === 0) {
    return null;
  }
  return rows[0].manager_id;
}

async function setManager(employeeId, managerId) {
  const existing = await managerOf(employeeId);
  if (existing) {
    await db.query(
      'UPDATE team_members SET manager_id = $2, assigned_at = now() WHERE employee_id = $1',
      [employeeId, managerId]
    );
  } else {
    await db.query(
      'INSERT INTO team_members (employee_id, manager_id) VALUES ($1, $2)',
      [employeeId, managerId]
    );
  }
  const rows = await db.query(
    `SELECT employee_id AS "employeeId", manager_id AS "managerId", assigned_at AS "assignedAt"
     FROM team_members WHERE employee_id = $1`,
    [employeeId]
  );
  return rows[0];
}

async function removeEmployee(employeeId) {
  const rows = await db.query('DELETE FROM team_members WHERE employee_id = $1 RETURNING employee_id', [employeeId]);
  return rows.length > 0;
}

module.exports = { listAll, employeesOf, managerOf, setManager, removeEmployee };
