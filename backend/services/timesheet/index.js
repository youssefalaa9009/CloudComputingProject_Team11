const express = require('express');
const c = require('./controller');
const { authenticate, requireRole } = require('../../shared/auth');
const { requireInternalKey } = require('../../shared/internal');
const { asyncHandler: h } = require('../../shared/errors');

function register(app) {
  const router = express.Router();
  router.use(authenticate);
  router.get('/:id', requireRole('Employee', 'Admin'), h(c.getOne));
  router.use(requireRole('Employee'));
  router.post('/', h(c.createTimesheet));
  router.get('/', h(c.listMine));
  router.delete('/:id', h(c.deleteTimesheet));
  router.post('/:id/entries', h(c.addEntry));
  router.put('/:id/entries/:entryId', h(c.updateEntry));
  router.delete('/:id/entries/:entryId', h(c.deleteEntry));
  router.post('/:id/submit', h(c.submit));
  app.use('/api/timesheets', router);

  const internal = express.Router();
  internal.use(requireInternalKey);
  internal.get('/timesheets', h(c.internalList));
  internal.get('/timesheets/:id', h(c.internalGet));
  internal.post('/timesheets/:id/decision', h(c.internalDecision));
  internal.get('/approved-hours', h(c.internalApprovedHours));
  app.use('/internal', internal);
}

module.exports = { register };
