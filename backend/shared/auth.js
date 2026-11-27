const jwt = require('jsonwebtoken');
const { unauthorized, forbidden } = require('./errors');

const ROLES = ['Employee', 'Manager', 'Admin'];

function getSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET is missing or shorter than 16 characters.');
  }
  return secret;
}

function createToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, name: user.fullName, email: user.email },
    getSecret(),
    { expiresIn: '8h' }
  );
}

function verifyToken(token) {
  try {
    const payload = jwt.verify(token, getSecret(), { algorithms: ['HS256'] });
    return ROLES.includes(payload.role) ? payload : null;
  } catch {
    return null;
  }
}

function authenticate(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) return next(unauthorized());
  const payload = verifyToken(token);
  if (!payload) return next(unauthorized('Your session is invalid or has expired. Please log in again.', 'INVALID_TOKEN'));
  req.user = { id: payload.sub, role: payload.role, name: payload.name, email: payload.email };
  return next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(forbidden(`Only ${roles.join(' or ')} users can do this.`, 'ROLE_NOT_ALLOWED'));
    }
    return next();
  };
}

module.exports = { ROLES, createToken, verifyToken, authenticate, requireRole };
