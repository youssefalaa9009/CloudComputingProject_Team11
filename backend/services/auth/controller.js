const users = require('./userRepository');
const { hashPassword, verifyPassword, passwordProblem } = require('./passwords');
const { createToken, ROLES } = require('../../shared/auth');
const v = require('../../shared/validate');
const { badRequest, unauthorized, notFound, conflict } = require('../../shared/errors');

async function login(req, res) {
  const body = v.requireBody(req);
  const email = v.email(body.email);
  if (typeof body.password !== 'string' || !body.password) throw badRequest('Password is required.');

  const user = await users.findByEmailWithSecret(email);
  const ok = user && await verifyPassword(body.password, user.passwordSalt, user.passwordHash);
  if (!ok) throw unauthorized('Email or password is incorrect.', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw unauthorized('This account is deactivated. Contact your administrator.', 'ACCOUNT_DISABLED');

  delete user.passwordSalt;
  delete user.passwordHash;
  console.log('login: ' + user.email);
  res.status(200).json({ token: createToken(user), user: user });
}

async function me(req, res) {
  const user = await users.findById(req.user.id);
  if (!user || !user.isActive) throw unauthorized('This account no longer exists or is deactivated.', 'ACCOUNT_DISABLED');
  res.status(200).json(user);
}

async function listUsers(req, res) {
  const role = req.query.role ? v.oneOf(req.query.role, 'role', ROLES) : undefined;
  const search = req.query.search ? v.text(req.query.search, 'search', { max: 60 }) : undefined;
  let active;
  if (req.query.active !== undefined) active = v.oneOf(req.query.active, 'active', ['true', 'false']) === 'true';
  res.status(200).json(await users.search({ role, search, active }));
}

async function createUser(req, res) {
  const body = v.requireBody(req);
  const fullName = v.text(body.fullName, 'Full name', { min: 3, max: 80 });
  const email = v.email(body.email);
  const role = v.oneOf(body.role, 'Role', ROLES);
  const problem = passwordProblem(body.password);
  if (problem) throw badRequest(problem);

  const { salt, hash } = await hashPassword(body.password);
  const user = await users.create({ fullName, email, role, salt, hash });
  if (!user) throw conflict('An account with this email already exists.', 'EMAIL_TAKEN');
  res.status(201).json(user);
}

async function updateUser(req, res) {
  const id = v.uuid(req.params.id, 'User id');
  const body = v.requireBody(req);
  const changes = {};
  if (body.fullName !== undefined) changes.fullName = v.text(body.fullName, 'Full name', { min: 3, max: 80 });
  if (body.role !== undefined) changes.role = v.oneOf(body.role, 'Role', ROLES);
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') throw badRequest('isActive must be true or false.');
    changes.isActive = body.isActive;
  }
  if (body.password !== undefined) {
    const problem = passwordProblem(body.password);
    if (problem) throw badRequest(problem);
    Object.assign(changes, await hashPassword(body.password));
  }
  if (!Object.keys(changes).length) throw badRequest('Send at least one of: fullName, role, isActive, password.');
  if (id === req.user.id && (changes.isActive === false || (changes.role && changes.role !== 'Admin'))) {
    throw conflict('You cannot deactivate your own account or remove your own Admin role.', 'SELF_LOCKOUT');
  }
  const user = await users.update(id, changes);
  if (!user) throw notFound('User not found.', 'USER_NOT_FOUND');
  res.status(200).json(user);
}

async function internalUsers(req, res) {
  if (req.query.ids) {
    return res.status(200).json(await users.findByIds(req.query.ids.split(',')));
  }
  const role = req.query.role ? v.oneOf(req.query.role, 'role', ROLES) : undefined;
  const active = req.query.active === undefined ? undefined : req.query.active === 'true';
  return res.status(200).json(await users.search({ role, active }));
}

module.exports = { login, me, listUsers, createUser, updateUser, internalUsers };
