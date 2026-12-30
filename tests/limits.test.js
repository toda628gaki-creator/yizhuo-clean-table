'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const ai = require('../lib/ai');
const {
  startServer, startMockServer, tempDataDir, readBody,
} = require('./helpers');

function todayInShanghai() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

test('only today and tomorrow can be planned', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const far = await app.request('/api/plan?date=2099-01-01');
  assert.equal(far.status, 400);
  const tomorrow = await app.request(`/api/plan?date=${boot.tomorrow}`);
  assert.equal(tomorrow.status, 200);
  const write = await app.request('/api/plan/rotate', {
    method: 'POST', body: { date: '2099-01-01' },
  });
  assert.equal(write.status, 400);
});

test('future overrides are pruned and old ones still are', async (t) => {
  const dataDir = tempDataDir(t);
  const now = new Date().toISOString();
  const override = {
    templateId: 'classic', aiTemplate: null, swaps: {}, source: 'local', note: '',
    createdAt: now, updatedAt: now,
  };
  fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify({
    version: 1, familyName: '测试', revision: 1, updatedAt: now,
    members: [{ id: 'm_test', name: '测试', weight: 70, training: false, color: 'jade', weightUpdatedAt: now }],
    overrides: { '2000-01-01': override, '2099-01-01': override },
  }));
  const app = await startServer(t, { dataDir });
  const res = await app.request('/api/members/m_test', {
    method: 'PATCH',
    body: { weight: 71, date: todayInShanghai(), revision: 1 },
  });
  assert.equal(res.status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
  assert.deepEqual(Object.keys(saved.overrides), []);
});

test('reset also drops stale overrides when today has none', async (t) => {
  const dataDir = tempDataDir(t);
  const now = new Date().toISOString();
  const override = {
    templateId: 'classic', aiTemplate: null, swaps: {}, source: 'local', note: '',
    createdAt: now, updatedAt: now,
  };
  fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify({
    version: 1, familyName: '测试', revision: 1, updatedAt: now,
    members: [{ id: 'm_test', name: '测试', weight: 70, training: false, color: 'jade', weightUpdatedAt: now }],
    overrides: { '2099-01-01': override },
  }));
  const app = await startServer(t, { dataDir });
  const res = await app.request('/api/plan/reset', {
    method: 'POST', body: { date: todayInShanghai() },
  });
  assert.equal(res.status, 200);
  const saved = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
  assert.deepEqual(Object.keys(saved.overrides), []);
});

test('an oversized request gets a 413 JSON response', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const res = await app.request('/api/members', {
    method: 'PUT',
    body: { members: boot.members, date: boot.today, revision: boot.revision, padding: 'x'.repeat(600 * 1024) },
  });
  assert.equal(res.status, 413);
  assert.equal(res.json.ok, false);
});

test('private LAN addresses count as local model endpoints', () => {
  for (const url of [
    'http://127.0.0.1:11434/v1',
    'http://localhost:11434/v1',
    'http://192.168.1.20:11434/v1',
    'http://10.0.0.8:8000/v1',
    'http://172.20.1.5:8000/v1',
    'http://[fd00::1]:8000/v1',
    'http://[::1]:8000/v1',
  ]) {
    assert.equal(ai.isLocalBaseUrl(url), true, url);
  }
  assert.equal(ai.isLocalBaseUrl('https://api.deepseek.com/v1'), false);
});

test('environment-only local AI enables without a Key, saved config wins', (t) => {
  const keys = ['LLM_ENABLED', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_API_KEY'];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const key of keys) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  });
  process.env.LLM_ENABLED = 'true';
  process.env.LLM_BASE_URL = 'http://127.0.0.1:11434/v1';
  process.env.LLM_MODEL = 'qwen2.5:7b';
  delete process.env.LLM_API_KEY;
  const envOnly = ai.resolveAiConfig({});
  assert.equal(envOnly.enabled, true);
  assert.equal(ai.isAiReady(envOnly), true);

  process.env.LLM_API_KEY = 'sk-env-123456';
  const saved = {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    apiKey: 'sk-saved-123456',
    autoDaily: false,
    updatedAt: new Date().toISOString(),
  };
  const fromSaved = ai.resolveAiConfig(saved);
  assert.equal(fromSaved.enabled, false);
  assert.equal(fromSaved.baseUrl, saved.baseUrl);
  assert.equal(fromSaved.apiKey, saved.apiKey);
});

test('saving the settings page does not silently drop an environment Key', async (t) => {
  const dataDir = tempDataDir(t);
  const baseUrl = 'http://127.0.0.1:11434/v1';
  const app = await startServer(t, {
    dataDir,
    env: {
      LLM_ENABLED: 'true', LLM_BASE_URL: baseUrl, LLM_MODEL: 'qwen2.5:7b',
      LLM_API_KEY: 'sk-env-123456',
    },
  });
  const save = await app.request('/api/ai', {
    method: 'PUT', body: { enabled: true, baseUrl, model: 'qwen2.5:7b', autoDaily: false },
  });
  assert.equal(save.status, 400);
  assert.equal(fs.existsSync(path.join(dataDir, 'ai-settings.json')), false);
  const explicit = await app.request('/api/ai', {
    method: 'PUT',
    body: { enabled: true, baseUrl, model: 'qwen2.5:7b', apiKey: 'sk-explicit-123456' },
  });
  assert.equal(explicit.status, 200);
  assert.equal(explicit.json.ai.hasKey, true);
});

test('a failed USDA Key replacement keeps the working Key', async (t) => {
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'invalid key' }));
  });
  const dataDir = tempDataDir(t);
  const settingsFile = path.join(dataDir, 'nutrition-settings.json');
  fs.writeFileSync(settingsFile, JSON.stringify({ apiKey: 'GOODKEY123' }));
  const app = await startServer(t, { dataDir, env: { USDA_API_BASE: mock.url } });
  const res = await app.request('/api/nutrition/refresh', {
    method: 'POST', body: { apiKey: 'BADKEY456' },
  });
  assert.equal(res.status, 502);
  assert.equal(JSON.parse(fs.readFileSync(settingsFile, 'utf8')).apiKey, 'GOODKEY123');
});
