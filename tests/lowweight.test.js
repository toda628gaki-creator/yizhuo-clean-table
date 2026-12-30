'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { startServer, tempDataDir } = require('./helpers');
const E = require('../lib/engine');

function todayInShanghai() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function lowWeightDataDir(t) {
  const dataDir = tempDataDir(t);
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify({
    version: 1,
    familyName: '回退测试',
    revision: 1,
    updatedAt: now,
    members: [{
      id: 'm_test', name: '低体重', weight: 30, training: false, color: 'jade', weightUpdatedAt: now,
    }],
    overrides: {
      [todayInShanghai()]: {
        templateId: 'ai',
        aiTemplate: {
          name: '低体重旧菜单',
          tagline: '原本无法配平',
          note: '',
          breakfast: { protein: 'greek_yogurt', carb: 'whole_wheat_bagel', fat: 'chia_seed' },
          lunch: { protein: 'pork_tenderloin', carb: 'whole_wheat_pasta', veg1: 'tomato', veg2: 'zucchini' },
          dinner: { protein: 'chicken_breast', carb: 'chickpeas', veg1: 'red_cabbage', veg2: 'green_peas' },
        },
        swaps: {},
        source: 'ai',
        note: '',
        createdAt: now,
        updatedAt: now,
      },
    },
  }, null, 2));
  return dataDir;
}

test('a fallback menu offers a swap that the server accepts', async (t) => {
  const app = await startServer(t, { dataDir: lowWeightDataDir(t) });
  const date = todayInShanghai();
  const shown = await app.request(`/api/plan?date=${date}`);
  assert.equal(shown.status, 200);
  assert.ok(shown.json.warning);
  const item = shown.json.plan.meals
    .flatMap((meal) => meal.dishes)
    .flatMap((dish) => dish.items)
    .find((entry) => entry.slot === 'lunch.protein');
  assert.ok(item && item.swapOptions.length);
  const swapped = await app.request('/api/plan/substitute', {
    method: 'POST',
    body: { date, slot: item.slot, replacementId: item.swapOptions[0].id },
  });
  assert.equal(swapped.status, 200);
  assert.equal(swapped.json.plan.template.name, shown.json.plan.template.name);
});

test('changing a fallback menu reports the template that is actually shown', async (t) => {
  const app = await startServer(t, { dataDir: lowWeightDataDir(t) });
  const date = todayInShanghai();
  const before = await app.request(`/api/plan?date=${date}`);
  assert.ok(before.json.warning);
  const rotated = await app.request('/api/plan/rotate', {
    method: 'POST', body: { date, direction: 1 },
  });
  assert.equal(rotated.status, 200);
  const shownIndex = E.TEMPLATES.findIndex((tpl) => tpl.name === before.json.plan.template.name);
  const expected = E.TEMPLATES[(shownIndex + 1) % E.TEMPLATES.length].name;
  assert.equal(rotated.json.plan.template.name, expected);
  assert.ok(rotated.json.message.includes(expected), rotated.json.message);
});
