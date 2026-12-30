'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const {
  startServer, startMockServer, tempDataDir, readBody, aiReply,
} = require('./helpers');

const BLUEPRINT = {
  name: '并发测试',
  tagline: '测试菜单',
  note: '',
  breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'walnut' },
  lunch: { protein: 'chicken_breast', carb: 'rice', veg1: 'broccoli', veg2: 'carrot' },
  dinner: { protein: 'sea_bass', carb: 'sweet_potato', veg1: 'spinach', veg2: 'mushroom' },
};

function writeAiConfig(dataDir, baseUrl) {
  fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
    enabled: true, baseUrl: `${baseUrl}/v1`, model: 'mock', apiKey: 'sk-test-123456',
    autoDaily: false, updatedAt: new Date().toISOString(),
  }));
}

function gate() {
  let open;
  const promise = new Promise((resolve) => { open = resolve; });
  let enter;
  const started = new Promise((resolve) => { enter = resolve; });
  return { promise, open, started, enter };
}

test('member PUT with a stale revision is rejected without mutation', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const first = await app.request('/api/members/m_self', {
    method: 'PATCH', body: { weight: 81, date: boot.today, revision: boot.revision },
  });
  assert.equal(first.status, 200);

  const stale = await app.request('/api/members', {
    method: 'PUT', body: { members: boot.members, date: boot.today, revision: boot.revision },
  });
  assert.equal(stale.status, 409);
  const after = await app.request('/api/bootstrap');
  assert.equal(after.json.members.find((m) => m.id === 'm_self').weight, 81);
});

test('member PATCH with a stale revision is rejected without mutation', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const first = await app.request('/api/members/m_self', {
    method: 'PATCH', body: { weight: 81, date: boot.today, revision: boot.revision },
  });
  assert.equal(first.status, 200);

  const stale = await app.request('/api/members/m_family1', {
    method: 'PATCH', body: { training: true, date: boot.today, revision: boot.revision },
  });
  assert.equal(stale.status, 409);
  const after = await app.request('/api/bootstrap');
  assert.equal(after.json.members.find((m) => m.id === 'm_family1').training, false);
});

test('member writes without a revision are rejected', async (t) => {
  const app = await startServer(t);
  const { json: boot } = await app.request('/api/bootstrap');
  const res = await app.request('/api/members/m_self', {
    method: 'PATCH', body: { weight: 81, date: boot.today },
  });
  assert.equal(res.status, 400);
});

test('a weight save survives a delayed successful AI menu', async (t) => {
  const wait = gate();
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    wait.enter();
    await wait.promise;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply(JSON.stringify(BLUEPRINT)));
  });
  const dataDir = tempDataDir(t);
  writeAiConfig(dataDir, mock.url);
  const app = await startServer(t, { dataDir });
  const { json: boot } = await app.request('/api/bootstrap');

  const aiPromise = app.request('/api/plan/ai-variation', {
    method: 'POST', body: { date: boot.today },
  });
  await wait.started;
  const edit = await app.request('/api/members/m_self', {
    method: 'PATCH', body: { weight: 81, date: boot.today, revision: boot.revision },
  });
  assert.equal(edit.status, 200);
  wait.open();
  const ai = await aiPromise;
  assert.equal(ai.status, 200);

  const after = await app.request('/api/bootstrap');
  assert.equal(after.json.members.find((m) => m.id === 'm_self').weight, 81);
  assert.equal(ai.json.plan.members.find((m) => m.id === 'm_self').weight, 81);
});

test('a weight save survives a delayed AI food substitution', async (t) => {
  const wait = gate();
  let change = null;
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    wait.enter();
    await wait.promise;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply(JSON.stringify({ changes: [change], reply: '已经换好' })));
  });
  const dataDir = tempDataDir(t);
  writeAiConfig(dataDir, mock.url);
  const app = await startServer(t, { dataDir });
  const { json: boot } = await app.request('/api/bootstrap');
  const { json: planResponse } = await app.request(`/api/plan?date=${boot.today}`);
  const lunchProtein = planResponse.plan.meals
    .flatMap((meal) => meal.dishes)
    .flatMap((dish) => dish.items)
    .find((item) => item.slot === 'lunch.protein');
  change = { slot: lunchProtein.slot, to: lunchProtein.swapOptions[0].id };

  const swapPromise = app.request('/api/plan/substitute', {
    method: 'POST', body: { date: boot.today, text: '海鲜都买不到，你看着换' },
  });
  await wait.started;
  const edit = await app.request('/api/members/m_self', {
    method: 'PATCH', body: { weight: 81, date: boot.today, revision: boot.revision },
  });
  assert.equal(edit.status, 200);
  wait.open();
  const swapped = await swapPromise;
  assert.equal(swapped.status, 200);

  const after = await app.request('/api/bootstrap');
  assert.equal(after.json.members.find((m) => m.id === 'm_self').weight, 81);
  assert.equal(swapped.json.plan.members.find((m) => m.id === 'm_self').weight, 81);
});

test('a failed AI menu keeps the previously saved custom menu', async (t) => {
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { message: 'upstream down' } }));
  });
  const dataDir = tempDataDir(t);
  writeAiConfig(dataDir, mock.url);
  const app = await startServer(t, { dataDir });
  const { json: boot } = await app.request('/api/bootstrap');
  const rotated = await app.request('/api/plan/rotate', {
    method: 'POST', body: { date: boot.today },
  });
  assert.equal(rotated.status, 200);
  const before = rotated.json.plan.template.name;

  const ai = await app.request('/api/plan/ai-variation', {
    method: 'POST', body: { date: boot.today },
  });
  assert.equal(ai.status, 200);
  assert.equal(ai.json.aiFallback, true);
  assert.equal(ai.json.plan.template.name, before);
  const after = await app.request(`/api/plan?date=${boot.today}`);
  assert.equal(after.json.plan.template.name, before);
});

test('a menu rotated while AI is designing is not overwritten', async (t) => {
  const wait = gate();
  const mock = await startMockServer(t, async (req, res) => {
    await readBody(req);
    wait.enter();
    await wait.promise;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply(JSON.stringify(BLUEPRINT)));
  });
  const dataDir = tempDataDir(t);
  writeAiConfig(dataDir, mock.url);
  const app = await startServer(t, { dataDir });
  const { json: boot } = await app.request('/api/bootstrap');
  const aiPromise = app.request('/api/plan/ai-variation', {
    method: 'POST', body: { date: boot.today },
  });
  await wait.started;
  const rotated = await app.request('/api/plan/rotate', {
    method: 'POST', body: { date: boot.today },
  });
  assert.equal(rotated.status, 200);
  wait.open();
  const ai = await aiPromise;
  assert.equal(ai.status, 409);
  const after = await app.request(`/api/plan?date=${boot.today}`);
  assert.equal(after.json.plan.template.name, rotated.json.plan.template.name);
});
