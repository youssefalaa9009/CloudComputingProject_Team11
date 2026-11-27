const repo = require('./timesheetRepository');
const users = require('../auth/userRepository');
const dates = require('../../shared/dates');

async function runWeeklyDrafts({ weekStart } = {}) {
  const week = weekStart || dates.sundayOf(dates.todayInCairo());
  const employees = await users.search({ role: 'Employee', active: true });
  const created = await repo.createDrafts(employees.map((e) => e.id), week);
  const result = { job: 'create-weekly-drafts', weekStart: week, employees: employees.length, created, skipped: employees.length - created };
  console.log(`JOB ${JSON.stringify(result)}`);
  return result;
}

module.exports = { runWeeklyDrafts };
