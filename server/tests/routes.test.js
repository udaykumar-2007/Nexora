import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../app.js';

const startTestServer = async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
};

test('GET /api/health returns structured status without leaking secrets', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.service, 'Nexora AI API');
    assert.ok('integrations' in body);
    assert.equal(typeof body.integrations.groq, 'boolean');
    assert.equal(typeof body.integrations.assemblyai, 'boolean');
    assert.equal(typeof body.integrations.murf, 'boolean');
  } finally {
    server.close();
  }
});

test('Protected endpoints reject unauthenticated requests cleanly with 401', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const endpoints = [
      { method: 'GET', path: '/api/auth/me' },
      { method: 'GET', path: '/api/chat/conversations' },
      { method: 'POST', path: '/api/documents/action' },
      { method: 'POST', path: '/api/language/tts' },
      { method: 'POST', path: '/api/code/review' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, { method: ep.method });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} should require auth`);
      const body = await res.json();
      assert.equal(body.success, false);
      assert.equal(body.code, 'UNAUTHORIZED');
    }
  } finally {
    server.close();
  }
});

test('Unknown API route returns clean JSON 404 without stack trace', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/non-existent-endpoint`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.success, false);
    assert.equal(body.code, 'NOT_FOUND');
    assert.equal('stack' in body, false);
  } finally {
    server.close();
  }
});
