const express = require('express');
const c = require('./controller');
const { authenticate, requireRole } = require('../../shared/auth');
const { requireInternalKey } = require('../../shared/internal');
const { asyncHandler: h } = require('../../shared/errors');

function register(app) {
  const admin = requireRole('Admin');
  const adminOrManager = requireRole('Admin', 'Manager');

  const p = express.Router();
  p.use(authenticate);
  p.get('/mine', requireRole('Employee'), h(c.myProjects));
  p.get('/', adminOrManager, h(c.listProjects));
  p.post('/', admin, h(c.createProject));
  p.patch('/:id', admin, h(c.updateProject));
  p.get('/:id/assignments', adminOrManager, h(c.listAssignments));
  p.post('/:id/assignments', admin, h(c.assignEmployee));
  p.delete('/:id/assignments/:employeeId', admin, h(c.unassignEmployee));
  app.use('/api/projects', p);

  const t = express.Router();
  t.use(authenticate);
  t.get('/', adminOrManager, h(c.listTeam));
  t.put('/:employeeId', admin, h(c.setManager));
  t.delete('/:employeeId', admin, h(c.removeFromTeam));
  app.use('/api/team', t);

  const r = express.Router();
  r.use(authenticate, adminOrManager);
  r.get('/hours-by-project', h(c.hoursByProject));
  r.get('/hours-by-employee', h(c.hoursByEmployee));
  r.get('/history', h(c.reportHistory));
  r.get('/settings', h(c.paySettings));
  app.use('/api/reports', r);

  const i = express.Router();
  i.use(requireInternalKey);
  i.get('/assignments', h(c.internalAssignments));
  i.get('/projects', h(c.internalProjects));
  i.get('/team', h(c.internalTeam));
  i.get('/team/manager/:employeeId', h(c.internalManagerOf));
  app.use('/internal', i);
}

module.exports = { register };
