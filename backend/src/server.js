const http = require('http');
const { Server } = require('socket.io');
const env = require('./config/env');
const { connectDB } = require('./config/db');
const { createApp } = require('./app');
const { startBackgroundJobs } = require('./services/jobs/backgroundJobs');
const logger = require('./utils/logger');

async function start() {
  await connectDB(env.mongodbUri);

  const app = createApp();
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: env.frontendUrl === '*' ? true : [env.frontendUrl, 'http://localhost:5173', 'http://localhost:3000'],
      methods: ['GET', 'POST'],
    },
  });

  app.set('io', io);

  io.on('connection', (socket) => {
    socket.on('join:awb', (awb) => {
      if (awb) socket.join(`awb:${awb}`);
    });
    socket.on('join:ops', () => {
      socket.join('ops');
    });
  });

  startBackgroundJobs({ io });

  server.listen(env.port, () => {
    logger.info('Dellivery AI server listening', { port: env.port, env: env.nodeEnv });
  });
}

start().catch((err) => {
  logger.error('Failed to start server', { error: err.message });
  process.exit(1);
});
