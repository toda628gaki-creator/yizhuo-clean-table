'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const E = require('../lib/engine');
const R = require('../lib/recipes');
const { FOODS } = require('../lib/foods');
const { startServer, startMockServer, readBody, aiReply } = require('./helpers');

function lunchPlan() {
  return E.computePlan({
    members: [
      { id: 'a', name: '甲', weight: 70, training: false, color: 'jade' },
      { id: 'b', name: '乙', weight: 55, training: false, color: 'indigo' },
    ],
    date: '2026-07-01',
    blueprint: E.getTemplate('classic'),
  }).meals.find((meal) => meal.key === 'lunch');
}

function recipeFrom(items) {
  const byId = Object.fromEntries(items.map((item) => [item.foodId, item]));
  const ids = items.map((item) => item.foodId);
  return {
    title: '鸡胸西兰花配米饭',
    dishes: [
      {
        name: '香煎鸡胸',
        items: ['chicken_breast', 'olive_oil', 'salt'].map((id) => ({ foodId: id, grams: byId[id].grams })),
        steps: [{ text: '把 {{chicken_breast}} 擦干，加入 {{salt}} 和油。', heat: '中火', timerSeconds: 240, doneCue: '中心到 74°C。' }],
      },
      {
        name: '西兰花胡萝卜',
        items: ['broccoli', 'carrot'].map((id) => ({ foodId: id, grams: byId[id].grams })),
        steps: [{ text: '把 {{broccoli}}、{{carrot}} 焯熟。', heat: '大火', timerSeconds: 120, doneCue: '颜色鲜亮。' }],
      },
      {
        name: '米饭',
        items: [{ foodId: 'rice', grams: byId.rice.grams }],
        steps: [{ text: '把 {{rice}} 蒸熟。', heat: null, timerSeconds: null, doneCue: '米粒松软。' }],
      },
    ],
  };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function recipeForMeal(meal) {
  const items = R.itemsFromMeal(meal);
  const split = Math.max(1, Math.ceil(items.length / 2));
  const groups = [items.slice(0, split), items.slice(split)].filter((group) => group.length);
  return {
    title: '测试搭配',
    dishes: groups.map((group, index) => ({
      name: index === 0 ? '第一道' : '第二道',
      items: group.map((item) => ({ foodId: item.foodId, grams: item.grams })),
      steps: [{
        text: `处理 {{${group[0].foodId}}}。`,
        heat: index === 0 ? '中火' : '无需加热',
        timerSeconds: index === 0 ? 120 : null,
        doneCue: '熟透即可。',
      }],
    })),
  };
}

test('recipe items include every meal ingredient and one salt total', () => {
  const meal = lunchPlan();
  const items = R.itemsFromMeal(meal);
  assert.deepEqual(items.map((item) => item.foodId).sort(), ['broccoli', 'carrot', 'chicken_breast', 'olive_oil', 'rice', 'salt']);
  assert.equal(items.find((item) => item.foodId === 'chicken_breast').grams, 274);
  assert.equal(items.find((item) => item.foodId === 'rice').grams, 59);
  assert.equal(items.find((item) => item.foodId === 'salt').grams, 3.8);
  assert.equal(items.find((item) => item.foodId === 'salt').name, '食盐');
  assert.equal(items.find((item) => item.foodId === 'chicken_breast').short, FOODS.chicken_breast.short);
});

test('valid multi-dish recipe is normalized and placeholders become name plus grams', () => {
  const items = R.itemsFromMeal(lunchPlan());
  const { recipe } = R.validateRecipe(recipeFrom(items), 'lunch', items);
  assert.equal(recipe.dishes.length, 3);
  assert.equal(recipe.dishes[0].items.length, 3);
  assert.match(recipe.dishes[0].steps[0].text, /鸡胸肉 274 g/);
  assert.match(recipe.dishes[0].steps[0].text, /食盐 3\.8 g/);
  assert.match(recipe.dishes[1].steps[0].text, /西兰花 230 g/);
  assert.equal(recipe.dishes[0].steps[0].heat, '中火');
  assert.equal(recipe.dishes[0].steps[0].timerSeconds, 240);
  assert.equal(recipe.dishes[0].steps[0].doneCue, '中心到 74°C。');
  assert.match(recipe.safetyNote, /时间.*参考/);
  assert.ok(!JSON.stringify(recipe).includes('{{'));
});

test('recipe validation rejects missing, added, duplicated or altered ingredients', () => {
  const items = R.itemsFromMeal(lunchPlan());
  const valid = recipeFrom(items);
  const caseOf = (mutate) => {
    const recipe = clone(valid);
    mutate(recipe);
    return recipe;
  };
  assert.throws(() => R.validateRecipe(caseOf((r) => { r.dishes[2].items = []; r.dishes[2].steps = [{ text: '蒸熟', heat: null, timerSeconds: null, doneCue: '好' }]; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(caseOf((r) => { r.dishes[0].items.push({ foodId: 'sugar', grams: 5 }); }), 'lunch', items));
  assert.throws(() => R.validateRecipe(caseOf((r) => { r.dishes[0].items.push({ foodId: 'rice', grams: 59 }); }), 'lunch', items));
  assert.throws(() => R.validateRecipe(caseOf((r) => { r.dishes[0].items[0].grams = 275; }), 'lunch', items));
});

test('recipe validation rejects bad placeholders, heat, timers and empty structure', () => {
  const items = R.itemsFromMeal(lunchPlan());
  const valid = recipeFrom(items);
  const bad = (mutate) => {
    const recipe = clone(valid);
    mutate(recipe);
    return recipe;
  };
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes[0].steps[0].text = '加 {{sugar}}'; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes[1].steps[0].text = '加入 {{chicken_breast}}'; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes[0].steps[0].heat = '猛火'; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes[0].steps[0].timerSeconds = 999999; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes[0].steps = []; }), 'lunch', items));
  assert.throws(() => R.validateRecipe(bad((r) => { r.dishes = []; }), 'lunch', items));
});

test('shared oil and seasonings can be split only when the total stays exact', () => {
  const items = R.itemsFromMeal(lunchPlan());
  const recipe = recipeFrom(items);
  const oilTotal = items.find((item) => item.foodId === 'olive_oil').grams;
  recipe.dishes[0].items.find((item) => item.foodId === 'olive_oil').grams = oilTotal - 7;
  recipe.dishes[1].items.push({ foodId: 'olive_oil', grams: 7 });
  const { recipe: normalized } = R.validateRecipe(recipe, 'lunch', items);
  const oil = normalized.dishes.flatMap((dish) => dish.items).filter((item) => item.foodId === 'olive_oil');
  assert.deepEqual(oil.map((item) => item.grams), [oilTotal - 7, 7]);
  assert.equal(oil.reduce((sum, item) => sum + item.grams, 0), oilTotal);

  const bad = clone(recipe);
  bad.dishes[1].items.find((item) => item.foodId === 'olive_oil').grams = 8;
  assert.throws(() => R.validateRecipe(bad, 'lunch', items));
});

test('recipe prompt names every allowed ingredient and does not include member data', () => {
  const items = R.itemsFromMeal(lunchPlan());
  const messages = R.recipeMessages({ mealKey: 'lunch', mealName: '午餐', items });
  const text = messages.map((message) => message.content).join('\n');
  for (const item of items) assert.match(text, new RegExp(item.foodId));
  assert.match(text, /不能改克数|不能增删食材|只.*食材/);
  assert.doesNotMatch(text, /体重|训练日|甲|乙/);
});

function writeAiConfig(dataDir, mockUrl) {
  fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
    enabled: true, baseUrl: `${mockUrl}/v1`, model: 'mock-model', apiKey: 'sk-test-123456',
    autoDaily: false, updatedAt: new Date().toISOString(),
  }));
}

async function setupMock(t) {
  const app = await startServer(t);
  let reply = null;
  let hits = 0;
  const mock = await startMockServer(t, async (req, res) => {
    hits++;
    const raw = await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply(JSON.stringify(reply)));
  });
  writeAiConfig(app.dataDir, mock.url);
  return { app, mock, hits: () => hits, setReply: (value) => { reply = value; } };
}

test('AI recipe endpoint generates, caches, attaches to plans and invalidates on weight change', async (t) => {
  const { app, hits, setReply } = await setupMock(t);
  const plan0 = (await app.request('/api/plan')).json.plan;
  const today = plan0.date;
  const lunch = plan0.meals.find((meal) => meal.key === 'lunch');
  setReply(recipeForMeal(lunch));

  const stateBefore = fs.readFileSync(path.join(app.dataDir, 'state.json'), 'utf8');
  const first = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: today, meal: 'lunch' } });
  assert.equal(first.status, 200, first.text);
  assert.equal(first.json.cached, false);
  assert.equal(first.json.recipe.dishes.length, 2);
  assert.equal(first.json.plan.meals.find((meal) => meal.key === 'lunch').aiRecipe.title, '测试搭配');
  assert.equal(hits(), 1);
  assert.equal(fs.readFileSync(path.join(app.dataDir, 'state.json'), 'utf8'), stateBefore);
  assert.equal(fs.statSync(path.join(app.dataDir, 'ai-recipes.json')).mode & 0o777, 0o600);

  const second = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: today, meal: 'lunch' } });
  assert.equal(second.status, 200);
  assert.equal(second.json.cached, true);
  assert.equal(hits(), 1);
  const refreshed = await app.request(`/api/plan?date=${today}`);
  assert.equal(refreshed.json.plan.meals.find((meal) => meal.key === 'lunch').aiRecipe.title, '测试搭配');
  assert.equal(refreshed.json.plan.meals.find((meal) => meal.key === 'dinner').aiRecipe, undefined);

  const boot = (await app.request('/api/bootstrap')).json;
  const me = boot.members[0];
  const patched = await app.request(`/api/members/${me.id}`, {
    method: 'PATCH', body: { weight: me.weight + 1, date: today, revision: boot.revision },
  });
  assert.equal(patched.status, 200, patched.text);
  const lunchAfter = patched.json.plan.meals.find((meal) => meal.key === 'lunch');
  assert.equal(lunchAfter.aiRecipe, undefined);
  setReply(recipeForMeal(lunchAfter));
  const third = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: today, meal: 'lunch' } });
  assert.equal(third.status, 200, third.text);
  assert.equal(third.json.cached, false);
  assert.equal(hits(), 2);
});

test('AI recipe endpoint rejects an invalid recipe without caching and keeps the plan', async (t) => {
  const { app, hits, setReply } = await setupMock(t);
  const plan0 = (await app.request('/api/plan')).json.plan;
  const today = plan0.date;
  const dinner = plan0.meals.find((meal) => meal.key === 'dinner');
  const bad = recipeForMeal(dinner);
  bad.dishes[0].items[0].grams += 10;
  setReply(bad);
  const res = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: today, meal: 'dinner' } });
  assert.equal(res.status, 502);
  assert.equal(hits(), 2);
  assert.equal(fs.existsSync(path.join(app.dataDir, 'ai-recipes.json')), false);
  const after = await app.request(`/api/plan?date=${today}`);
  assert.equal(after.json.plan.meals.find((meal) => meal.key === 'dinner').aiRecipe, undefined);
});

test('AI recipe endpoint needs an enabled provider and a valid meal', async (t) => {
  const app = await startServer(t);
  const plan0 = (await app.request('/api/plan')).json.plan;
  const noAi = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: plan0.date, meal: 'lunch' } });
  assert.equal(noAi.status, 400);
  const badMeal = await app.request('/api/plan/ai-recipe', { method: 'POST', body: { date: plan0.date, meal: 'snack' } });
  assert.equal(badMeal.status, 400);
});
