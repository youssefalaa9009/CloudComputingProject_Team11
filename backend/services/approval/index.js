const express = require('express');
const c = require('./controller');
const { authenticate, requireRole } = require('../../shared/auth');
const { requireInternalKey } = require('../../shared/internal');
const { asyncHandler: h } = require('../../shared/errors');

function register(app) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/pending', requireRole('Manager', 'Admin'), h(c.pending));
  router.get('/timesheets/:id', requireRole('Manager', 'Admin'), h(c.review));
  router.post('/timesheets/:id/approve', requireRole('Manager'), h(c.approve));
  router.post('/timesheets/:id/return', requireRole('Manager'), h(c.returnTimesheet));
  router.get('/history/:timesheetId', h(c.history));
  router.post('/reminders/managers', requireRole('Admin'), h(c.remindManagers));
  router.post('/reminders/employees', requireRole('Manager', 'Admin'), h(c.remindEmployees));
  app.use('/api/approvals', router);

  app.post('/internal/approval-events', requireInternalKey, h(c.internalRecord));
}

module.exports = { register };
