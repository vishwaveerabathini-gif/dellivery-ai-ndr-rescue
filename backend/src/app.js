// const express = require('express');
// const cors = require('cors');
// const helmet = require('helmet');
// const env = require('./config/env');
// const logger = require('./utils/logger');
// const { createExpressRateLimiter } = require('./middleware/rateLimiter');
// const healthRoutes = require('./routes/healthRoutes');
// const syncRoutes = require('./routes/syncRoutes');
// const webhookRoutes = require('./routes/webhookRoutes');
// const chatRoutes = require('./routes/chatRoutes');
// const opsRoutes = require('./routes/opsRoutes');
// const evalRoutes = require('./routes/evalRoutes');
// const path = require('path');
// const fs = require('fs');

// function createApp() {
//   const app = express();

//   app.use(helmet());
//   app.use(
//     cors({
//       origin: env.frontendUrl === '*' ? true : [env.frontendUrl, 'http://localhost:5173', 'http://localhost:3000'],
//       credentials: true,
//     })
//   );
//   app.use(express.json({ limit: '1mb' }));
//   app.use(createExpressRateLimiter({ maxRequests: 240, windowMs: 60000 }));

//   app.get('/', (req, res) => {
//     res.json({
//       name: 'Dellivery AI API',
//       health: '/api/health',
//     });
//   });

//   app.use('/api/health', healthRoutes);
//   app.use('/api/sync', syncRoutes);
//   app.use('/api/webhooks', webhookRoutes);
//   app.use('/api/chat', chatRoutes);
//   app.use('/api', opsRoutes);
//   app.use('/api/eval', evalRoutes);

//   // 404 handler
//   app.use((req, res) => {
//     res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
//   });

//   // Centralized error handler (never leaks secrets or raw stack in production)
//   app.use((err, req, res, _next) => {
//     const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
//     logger.error('Request error', {
//       method: req.method,
//       path: req.originalUrl,
//       status,
//       code: err.code || null,
//       error: err.message,
//     });
//     res.status(status).json({
//       error: err.message || 'Internal server error',
//       code: err.code || 'INTERNAL_ERROR',
//     });
//   });

//   return app;
// }

// module.exports = { createApp };

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const fs = require('fs');

const env = require('./config/env');
const logger = require('./utils/logger');
const { createExpressRateLimiter } = require('./middleware/rateLimiter');

const healthRoutes = require('./routes/healthRoutes');
const syncRoutes = require('./routes/syncRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const chatRoutes = require('./routes/chatRoutes');
const opsRoutes = require('./routes/opsRoutes');
const evalRoutes = require('./routes/evalRoutes');

function createApp() {
  const app = express();

  app.use(helmet());

  app.use(
    cors({
      origin:
        env.frontendUrl === '*'
          ? true
          : [
              env.frontendUrl,
              'http://localhost:5173',
              'http://localhost:3000',
            ],
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use(
    createExpressRateLimiter({
      maxRequests: 240,
      windowMs: 60000,
    })
  );

  // API root
  app.get('/api', (req, res) => {
    res.json({
      name: 'Dellivery AI API',
      health: '/api/health',
    });
  });

  // API routes
  app.use('/api/health', healthRoutes);
  app.use('/api/sync', syncRoutes);
  app.use('/api/webhooks', webhookRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api', opsRoutes);
  app.use('/api/eval', evalRoutes);

  // Serve React frontend in production
  const frontendDist = path.resolve(
    __dirname,
    '../../frontend/dist'
  );

  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));

    // Unknown API routes return JSON 404
    app.use('/api', (req, res) => {
      res.status(404).json({
        error: `Route not found: ${req.method} ${req.originalUrl}`,
      });
    });

    // React Router fallback
    app.get('*', (req, res) => {
      res.sendFile(
        path.join(frontendDist, 'index.html')
      );
    });
  } else {
    // Backend-only development fallback
    app.use((req, res) => {
      res.status(404).json({
        error: `Route not found: ${req.method} ${req.originalUrl}`,
      });
    });
  }

  // Centralized error handler
  app.use((err, req, res, _next) => {
    const status =
      err.status && err.status >= 400 && err.status < 600
        ? err.status
        : 500;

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
