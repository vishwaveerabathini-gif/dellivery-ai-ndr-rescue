const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const logger = require('./utils/logger');
const healthRoutes = require('./routes/healthRoutes');
const syncRoutes = require('./routes/syncRoutes');

function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl === '*' ? true : [env.frontendUrl, 'http://localhost:5173', 'http://localhost:3000'],
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (req, res) => {
    res.json({
      name: 'Dellivery AI API',
      health: '/api/health',
    });
  });

  app.use('/api/health', healthRoutes);
  app.use('/api/sync', syncRoutes);

  // 404 handler
  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // Centralized error handler (never leaks secrets or raw stack in production)
  app.use((err, req, res, _next) => {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    logger.error('Request error', {
      method: req.method,
      path: req.originalUrl,
      status,
      code: err.code || null,
      error: err.message,
    });
    res.status(status).json({
      error: err.message || 'Internal server error',
      code: err.code || 'INTERNAL_ERROR',
    });
  });

  return app;
}

module.exports = { createApp };
