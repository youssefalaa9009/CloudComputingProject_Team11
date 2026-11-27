const { badRequest } = require('./errors');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isDigits(text) {
  if (text === '') {
    return false;
  }
  for (const char of text) {
    if (char < '0' || char > '9') {
      return false;
    }
  }
  return true;
}

function isIsoDate(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const parts = value.split('-');
  if (parts.length !== 3 || parts[0].length !== 4 || parts[1].length !== 2 || parts[2].length !== 2) {
    return false;
  }
  if (!isDigits(parts[0]) || !isDigits(parts[1]) || !isDigits(parts[2])) {
    return false;
  }
  const date = new Date(value + 'T00:00:00Z');
  if (isNaN(date.getTime())) {
    return false;
  }
  return date.toISOString().slice(0, 10) === value;
}

function requireBody(req) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw badRequest('Request body must be a JSON object.');
  }
  return req.body;
}

function text(value, label, options = {}) {
  const min = options.min || 1;
  const max = options.max || 200;
  const required = options.required !== false;

  if (value === undefined || value === null || value === '') {
    if (required) {
      throw badRequest(`${label} is required.`);
    }
    return null;
  }
  if (typeof value !== 'string') {
    throw badRequest(`${label} must be text.`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw badRequest(`${label} must contain between ${min} and ${max} characters.`);
  }
  return trimmed;
}

function isEmail(value) {
  if (value.includes(' ')) {
    return false;
  }
  const parts = value.split('@');
  if (parts.length !== 2 || parts[0] === '') {
    return false;
  }
  const domain = parts[1];
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

function email(value, label = 'Email') {
  const checked = text(value, label, { min: 5, max: 120 });
  if (!isEmail(checked)) {
    throw badRequest(`${label} is not a valid email address.`);
  }
  return checked.toLowerCase();
}

function uuid(value, label) {
  if (!isUuid(value)) {
    throw badRequest(`${label} must be a valid id.`);
  }
  return value.toLowerCase();
}

function isoDate(value, label) {
  if (!isIsoDate(value)) {
    throw badRequest(`${label} must be a date in the format YYYY-MM-DD.`);
  }
  return value;
}

function oneOf(value, label, allowed) {
  if (!allowed.includes(value)) {
    throw badRequest(`${label} must be one of: ${allowed.join(', ')}.`);
  }
  return value;
}

function hours(value, label) {
  if (value === undefined || value === null || value === '') {
    return 0;
  }
  const number = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(number)) {
    throw badRequest(`${label} must be a number.`);
  }
  if (number < 0 || number > 24) {
    throw badRequest(`${label} must be between 0 and 24.`);
  }
  const decimals = String(number).split('.')[1] || '';
  if (decimals.length > 2) {
    throw badRequest(`${label} can have at most 2 decimals.`);
  }
  return number;
}

function dateRange(from, to, maxDays = 366) {
  isoDate(from, 'from');
  isoDate(to, 'to');
  if (from > to) {
    throw badRequest('"from" must be on or before "to".');
  }
  const days = (new Date(to) - new Date(from)) / (24 * 60 * 60 * 1000);
  if (days > maxDays) {
    throw badRequest(`The date range can be at most ${maxDays} days.`);
  }
  return { from, to };
}

module.exports = { isUuid, isIsoDate, requireBody, text, email, uuid, isoDate, oneOf, hours, dateRange };
