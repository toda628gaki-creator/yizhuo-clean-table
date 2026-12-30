'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test } = require('node:test');
const {
  startServer, startMockServer, tempDataDir, readBody, aiReply,
} = require('./helpers');

function rawRequest(port, hostHeader, pathname) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1', port, path: pathname, headers: { Host: hostHeader },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('API writes require JSON content type', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const res = await app.request('/api/plan/rotate', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ date: boot.today }),
  });
  assert.equal(res.status, 415);
});

test('cross-origin and cross-site writes are rejected, same-origin works', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const body = { date: boot.today };

  const evilOrigin = await app.request('/api/plan/rotate', {
    method: 'POST', headers: { Origin: 'http://evil.example' }, body,
  });
  assert.equal(evilOrigin.status, 403);

  const crossSite = await app.request('/api/plan/rotate', {
    method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' }, body,
  });
  assert.equal(crossSite.status, 403);

  const sameOrigin = await app.request('/api/plan/rotate', {
    method: 'POST',
    headers: { Origin: app.baseUrl, 'Sec-Fetch-Site': 'same-origin' },
    body,
  });
  assert.equal(sameOrigin.status, 200);
  assert.equal(sameOrigin.json.ok, true);
});

test('DNS-rebinding style Host header is rejected', async (t) => {
  const app = await startServer(t);
  const res = await rawRequest(app.port, `evil.example:${app.port}`, '/api/health');
  assert.equal(res.status, 403);
});

test('a hostname that merely starts with 127 is not loopback', async (t) => {
  const app = await startServer(t);
  const res = await rawRequest(app.port, `127.0.0.1.evil.example:${app.port}`, '/api/health');
  assert.equal(res.status, 403);
});

test('AI test with a changed URL does not send the saved Key', async (t) => {
  const seen = [];
  const mock = await startMockServer(t, async (req, res) => {
    seen.push(req.headers.authorization || null);
    await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply('连接成功'));
  });
  const dataDir = tempDataDir(t);
  fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
    enabled: true, baseUrl: 'http://127.0.0.1:9/v1', model: 'saved-model',
    apiKey: 'sk-saved-secret-123456', autoDaily: false, updatedAt: new Date().toISOString(),
  }));
  const app = await startServer(t, { dataDir });

  const noKey = await app.request('/api/ai/test', {
    method: 'POST', body: { baseUrl: `${mock.url}/v1`, model: 'other-model' },
  });
  assert.equal(noKey.status, 200);
  assert.equal(seen[0], null);

  const explicitKey = await app.request('/api/ai/test', {
    method: 'POST',
    body: { baseUrl: `${mock.url}/v1`, model: 'other-model', apiKey: 'sk-explicit-123456' },
  });
  assert.equal(explicitKey.status, 200);
  assert.equal(seen[1], 'Bearer sk-explicit-123456');
});

test('changing the saved provider does not carry the old Key', async (t) => {
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply('连接成功'));
  });
  const dataDir = tempDataDir(t);
  fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
    enabled: true, baseUrl: 'http://127.0.0.1:9/v1', model: 'saved-model',
    apiKey: 'sk-saved-secret-123456', autoDaily: false, updatedAt: new Date().toISOString(),
  }));
  const app = await startServer(t, { dataDir });
  const res = await app.request('/api/ai', {
    method: 'PUT',
    body: { enabled: true, baseUrl: `${mock.url}/v1`, model: 'new-model' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.json.ai.hasKey, false);
  const saved = await app.request('/api/ai');
  assert.equal(saved.json.ai.hasKey, false);
});

test('saving and testing the same provider still keeps and uses its Key', async (t) => {
  const seen = [];
  const mock = await startMockServer(t, async (req, res) => {
    seen.push(req.headers.authorization || null);
    await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply('连接成功'));
  });
  const dataDir = tempDataDir(t);
  const baseUrl = `${mock.url}/v1`;
  fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
    enabled: true, baseUrl, model: 'saved-model',
    apiKey: 'sk-saved-secret-123456', autoDaily: false, updatedAt: new Date().toISOString(),
  }));
  const app = await startServer(t, { dataDir });
  const put = await app.request('/api/ai', {
    method: 'PUT', body: { enabled: true, baseUrl, model: 'saved-model' },
  });
  assert.equal(put.status, 200);
  assert.equal(put.json.ai.hasKey, true);
  const test = await app.request('/api/ai/test', {
    method: 'POST', body: { baseUrl, model: 'saved-model' },
  });
  assert.equal(test.status, 200);
  assert.equal(seen[0], 'Bearer sk-saved-secret-123456');
});
