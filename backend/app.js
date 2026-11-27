require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const { errorHandler } = require('./shared/errors');

const services = {
  auth: './services/auth',
  timesheet: './services/timesheet',
  approval: './services/approval',
  reporting: './services/reporting'
};

function createApp(names = Object.keys(services)) {
  const app = express();

  app.use((req, res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
    next();
  });

  const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:8080').split(',').map((o) => o.trim());
  app.use(cors({ origin: allowedOrigins }));
  app.use(express.json());

  app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok', services: names });
  });

  names.forEach((name) => require(services[name]).register(app));

  app.use((req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found.' } });
  });
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
