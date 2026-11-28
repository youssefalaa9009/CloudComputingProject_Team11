const express = require('express');
const c = require('./controller');
const { authenticate, requireRole } = require('../../shared/auth');
const { requireInternalKey } = require('../../shared/internal');
const { asyncHandler: h } = require('../../shared/errors');

function register(app) {
  const authRouter = express.Router();
  authRouter.post('/login', h(c.login));
  authRouter.get('/me', authenticate, h(c.me));
  app.use('/api/auth', authRouter);

  const usersRouter = express.Router();
  usersRouter.use(authenticate, requireRole('Admin'));
  usersRouter.get('/', h(c.listUsers));
  usersRouter.post('/', h(c.createUser));
  usersRouter.patch('/:id', h(c.updateUser));
  app.use('/api/users', usersRouter);

  app.get('/internal/users', requireInternalKey, h(c.internalUsers));
}

module.exports = { register };
