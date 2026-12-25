const request = require('supertest');
const { createApp } = require('../src/app');

describe('Express API health check', () => {
  test('GET /api/health returns 200 with service status', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('dellivery-ai-server');
    expect(res.body).toHaveProperty('db');
  });

  test('unknown route returns 404 JSON', async () => {
    const app = createApp();
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toHaveProperty('error');
  });
});
