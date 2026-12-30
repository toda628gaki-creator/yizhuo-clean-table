'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, after } = require('node:test');

const source = path.join(__dirname, '..', 'data', 'nutrition-cache.json');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yizhuo-usda-test-'));
process.env.DATA_DIR = dataDir;
const hasCache = fs.existsSync(source);
if (hasCache) fs.copyFileSync(source, path.join(dataDir, 'nutrition-cache.json'));
const nutrition = require('../lib/nutrition');
const E = require('../lib/engine');
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

test('all templates solve across the weight range with the cached USDA data', (t) => {
  if (!hasCache) {
    t.skip('本机没有 data/nutrition-cache.json');
    return;
  }
  nutrition.init();
  const failures = [];
  for (const template of E.TEMPLATES) {
    for (let weight = 30; weight <= 150; weight += 0.5) {
      for (const training of [false, true]) {
        try {
          const plan = E.computePlan({
            members: [{ id: 'm', name: '测试', weight, training, color: 'jade' }],
            date: '2026-07-01',
            blueprint: template,
          });
          assert.ok(plan.members[0].salt <= E.SALT_LIMIT + 1e-9);
          assert.equal(plan.family.saltTotal, E.round1(plan.members[0].salt));
          assert.equal(plan.shopping.find((item) => item.foodId === 'salt').grams, plan.family.saltTotal);
        } catch (err) {
          failures.push(`${template.id} ${weight}kg ${training ? '训练' : '休息'} ${err.code || err.message}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});
