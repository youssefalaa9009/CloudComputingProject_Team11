require('dotenv').config({ quiet: true });
const db = require('../shared/db');
const { hashPassword } = require('../services/auth/passwords');

const PASSWORD = 'Password123';

const USERS = [
  ['Sara Admin', 'admin@demo.com', 'Admin'],
  ['Omar Manager', 'manager1@demo.com', 'Manager'],
  ['Nour Manager', 'manager2@demo.com', 'Manager'],
  ['Ali Employee', 'employee1@demo.com', 'Employee'],
  ['Mona Employee', 'employee2@demo.com', 'Employee'],
  ['Karim Employee', 'employee3@demo.com', 'Employee'],
  ['Laila Employee', 'employee4@demo.com', 'Employee']
];

const PROJECTS = [
  ['PRJ-ALPHA', 'Alpha Mobile App', 'Customer mobile application'],
  ['PRJ-BETA', 'Beta Data Platform', 'Internal reporting platform'],
  ['PRJ-OPS', 'IT Operations', 'Support and maintenance work']
];

const ASSIGNMENTS = {
  'employee1@demo.com': ['PRJ-ALPHA', 'PRJ-OPS'],
  'employee2@demo.com': ['PRJ-ALPHA', 'PRJ-BETA'],
  'employee3@demo.com': ['PRJ-BETA', 'PRJ-OPS'],
  'employee4@demo.com': ['PRJ-OPS']
};

const TEAMS = {
  'employee1@demo.com': 'manager1@demo.com',
  'employee2@demo.com': 'manager1@demo.com',
  'employee3@demo.com': 'manager2@demo.com',
  'employee4@demo.com': 'manager2@demo.com'
};

async function seed() {
  await db.query('DELETE FROM time_entries');
  await db.query('DELETE FROM timesheets');
  await db.query('DELETE FROM project_assignments');
  await db.query('DELETE FROM team_members');
  await db.query('DELETE FROM projects');
  await db.query('DELETE FROM users');

  for (const [name, email, role] of USERS) {
    const { salt, hash } = await hashPassword(PASSWORD);
    await db.query(
      `INSERT INTO users (full_name, email, password_salt, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)`,
      [name, email, salt, hash, role]
    );
  }
  for (const [code, name, description] of PROJECTS) {
    await db.query(
      'INSERT INTO projects (code, name, description) VALUES ($1, $2, $3)',
      [code, name, description]
    );
  }
  const users = {};
  for (const row of await db.query('SELECT id, email FROM users')) {
    users[row.email] = row.id;
  }
  const projects = {};
  for (const row of await db.query('SELECT id, code FROM projects')) {
    projects[row.code] = row.id;
  }

  for (const [email, codes] of Object.entries(ASSIGNMENTS)) {
    for (const code of codes) {
      await db.query(
        'INSERT INTO project_assignments (project_id, employee_id) VALUES ($1, $2)',
        [projects[code], users[email]]
      );
    }
  }
  for (const [employee, manager] of Object.entries(TEAMS)) {
    await db.query(
      'INSERT INTO team_members (employee_id, manager_id) VALUES ($1, $2)',
      [users[employee], users[manager]]
    );
  }
  console.log(`Seeded ${USERS.length} users, ${PROJECTS.length} projects. Password for every demo account: ${PASSWORD}`);
}

seed().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
