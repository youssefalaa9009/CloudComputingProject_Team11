const db = require('../../shared/db');

const COLUMNS = 'p.id, p.code, p.name, p.description, p.status, p.created_at AS "createdAt"';

async function search(filters) {
  const rows = await db.query(
    `SELECT ${COLUMNS}, COUNT(a.employee_id) AS "assignedCount"
     FROM projects p LEFT JOIN project_assignments a ON a.project_id = p.id
     GROUP BY p.id ORDER BY p.status, p.code`
  );
  const result = [];
  for (const project of rows) {
    project.assignedCount = Number(project.assignedCount);
    if (filters.status && project.status !== filters.status) continue;
    if (filters.search) {
      const text = filters.search.toLowerCase();
      const found = project.code.toLowerCase().includes(text) || project.name.toLowerCase().includes(text);
      if (!found) continue;
    }
    result.push(project);
  }
  return result;
}

async function findById(id) {
  const rows = await db.query(`SELECT ${COLUMNS} FROM projects p WHERE p.id = $1`, [id]);
  if (rows.length === 0) {
    return null;
  }
  return rows[0];
}

async function findByIds(ids) {
  if (ids.length === 0) {
    return [];
  }
  return db.query(`SELECT ${COLUMNS} FROM projects p WHERE p.id = ANY($1::uuid[])`, [ids]);
}

async function create(project) {
  const rows = await db.query(
    `INSERT INTO projects (code, name, description) VALUES ($1, $2, $3)
     ON CONFLICT (code) DO NOTHING RETURNING id`,
    [project.code, project.name, project.description]
  );
  if (rows.length === 0) {
    return null;
  }
  return findById(rows[0].id);
}

async function update(id, changes) {
  const current = await findById(id);
  if (!current) {
    return null;
  }
  const name = changes.name !== undefined ? changes.name : current.name;
  const description = changes.description !== undefined ? changes.description : current.description;
  const status = changes.status !== undefined ? changes.status : current.status;

  await db.query(
    'UPDATE projects SET name = $2, description = $3, status = $4 WHERE id = $1',
    [id, name, description, status]
  );
  return findById(id);
}

async function assignedEmployeeIds(projectId) {
  return db.query(
    `SELECT employee_id AS "employeeId", assigned_at AS "assignedAt"
     FROM project_assignments WHERE project_id = $1 ORDER BY assigned_at`,
    [projectId]
  );
}

async function assign(projectId, employeeId) {
  const rows = await db.query(
    `INSERT INTO project_assignments (project_id, employee_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING RETURNING project_id`,
    [projectId, employeeId]
  );
  return rows.length > 0;
}

async function unassign(projectId, employeeId) {
  const rows = await db.query(
    'DELETE FROM project_assignments WHERE project_id = $1 AND employee_id = $2 RETURNING project_id',
    [projectId, employeeId]
  );
  return rows.length > 0;
}

async function activeProjectsOf(employeeId) {
  return db.query(
    `SELECT p.id, p.code, p.name FROM projects p JOIN project_assignments a ON a.project_id = p.id
     WHERE a.employee_id = $1 AND p.status = 'Active' ORDER BY p.code`,
    [employeeId]
  );
}

module.exports = { search, findById, findByIds, create, update, assignedEmployeeIds, assign, unassign, activeProjectsOf };
