'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const E = require('../lib/engine');
const { FOODS, OPTIONS } = require('../lib/foods');
const { FDC_FOODS } = require('../lib/nutrition');

const EXPECTED = {
  salmon: { p: 22.2, c: 0, f: 4.69, kcal: 131 },
  firm_tofu: { p: 17.3, c: 2.78, f: 8.72, kcal: 144 },
  edamame: { p: 11.2, c: 7.61, f: 4.73, kcal: 109 },
  low_sodium_soy_sauce: { p: 9.05, c: 5.59, f: 0.3, kcal: 57 },
  rice_vinegar: { p: 0, c: 0.04, f: 0, kcal: 18 },
  miso: { p: 12.8, c: 25.4, f: 6.01, kcal: 198 },
};

function member(weight = 70) {
  return [{ id: 'm', name: '测试', weight, training: false, color: 'jade' }];
}

test('Japanese foods are in the food library and mapped to USDA', () => {
  for (const [id, expected] of Object.entries(EXPECTED)) {
    assert.ok(FOODS[id], `missing ${id}`);
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(FOODS[id].builtin[key], value, `${id}.${key}`);
    }
    assert.ok(FDC_FOODS[id], `missing FDC mapping ${id}`);
  }
  assert.equal(Object.keys(FOODS).length, 71);
  assert.equal(Object.keys(FDC_FOODS).length, 70);
});

test('only salmon joins a swappable slot; tofu/edamame/seasonings stay fixed', () => {
  assert.ok(OPTIONS.mainProtein.includes('salmon'));
  for (const id of ['firm_tofu', 'edamame', 'low_sodium_soy_sauce', 'rice_vinegar', 'miso']) {
    assert.equal(OPTIONS.mainProtein.includes(id), false, id);
    assert.equal(OPTIONS.veg.includes(id), false, id);
    assert.equal(OPTIONS.breakfastProtein.includes(id), false, id);
    assert.equal(OPTIONS.breakfastCarb.includes(id), false, id);
    assert.equal(OPTIONS.breakfastFat.includes(id), false, id);
  }
});

test('two Japanese menus use the agreed dishes and per-person extras', () => {
  assert.equal(E.TEMPLATES.length, 12);
  const salmon = E.getTemplate('washoku_salmon');
  const tofu = E.getTemplate('washoku_tofu');
  assert.equal(salmon.name, '和风鲑鱼日');
  assert.equal(tofu.name, '和风豆腐日');
  assert.equal(salmon.lunch.protein, 'salmon');
  assert.equal(salmon.dinner.carb, 'buckwheat_noodles');
  assert.equal(tofu.lunch.protein, 'cod');
  assert.equal(tofu.dinner.protein, 'shrimp');

  const ids = (extra) => extra.map((item) => item.foodId);
  assert.deepEqual(ids(salmon.extras.lunch), ['low_sodium_soy_sauce', 'rice_vinegar']);
  assert.deepEqual(ids(salmon.extras.dinner), ['firm_tofu', 'miso', 'rice_vinegar']);
  assert.deepEqual(ids(tofu.extras.lunch), ['firm_tofu', 'miso', 'rice_vinegar']);
  assert.deepEqual(ids(tofu.extras.dinner), ['edamame', 'low_sodium_soy_sauce', 'rice_vinegar']);
  assert.ok(salmon.extras.dinner.find((item) => item.foodId === 'firm_tofu').grams > 0);
  assert.equal(salmon.extras.dinner.find((item) => item.foodId === 'firm_tofu').grams, 30);
});

test('fixed extras become per-person dish items, shopping items and stay through swaps', () => {
  const template = E.getTemplate('washoku_salmon');
  const plan = E.computePlan({ members: member(), date: '2026-07-01', blueprint: template });
  const lunch = plan.meals.find((meal) => meal.key === 'lunch');
  const items = lunch.dishes.flatMap((dish) => dish.items);
  const soy = items.find((item) => item.foodId === 'low_sodium_soy_sauce');
  const vinegar = items.find((item) => item.foodId === 'rice_vinegar');
  assert.equal(soy.byMember.m, 5);
  assert.equal(vinegar.byMember.m, 4);
  assert.equal(soy.swappable, false);
  assert.equal(plan.shopping.find((item) => item.foodId === 'low_sodium_soy_sauce').grams, 5);
  assert.equal(plan.shopping.find((item) => item.foodId === 'rice_vinegar').grams, 8);
  assert.ok(plan.members[0].salt <= E.SALT_LIMIT + 1e-9);

  const swapped = E.applySwaps(template, { 'lunch.protein': 'chicken_breast' });
  assert.deepEqual(swapped.extras, template.extras);
  const swappedPlan = E.computePlan({ members: member(), date: '2026-07-01', blueprint: swapped });
  assert.ok(swappedPlan.meals.find((meal) => meal.key === 'lunch').dishes
    .flatMap((dish) => dish.items)
    .some((item) => item.foodId === 'low_sodium_soy_sauce'));

  const ai = E.normalizeAiBlueprint({
    name: 'AI 和风', tagline: '', note: '',
    breakfast: template.breakfast, lunch: template.lunch, dinner: template.dinner,
    extras: template.extras,
  });
  assert.equal('extras' in ai, false);
});

test('invalid extra definitions are rejected', () => {
  const template = E.getTemplate('washoku_salmon');
  const unknown = JSON.parse(JSON.stringify(template));
  unknown.extras.lunch = [{ foodId: 'not_a_food', grams: 10 }];
  assert.throws(() => E.validateBlueprint(unknown), (err) => err instanceof E.PlanError);

  const negative = JSON.parse(JSON.stringify(template));
  negative.extras.dinner[0].grams = -5;
  assert.throws(() => E.validateBlueprint(negative), (err) => err instanceof E.PlanError);
});

test('salmon and the fixed extras get real cooking instructions', () => {
  const plan = E.computePlan({
    members: member(), date: '2026-07-01', blueprint: E.getTemplate('washoku_salmon'),
  });
  const lunchMain = plan.meals.find((meal) => meal.key === 'lunch').dishes.find((dish) => dish.id === 'lunch-main');
  assert.match(lunchMain.name, /三文鱼/);
  assert.match(lunchMain.steps.join(' '), /三文鱼/);
  assert.doesNotMatch(lunchMain.steps.join(' '), /牛里脊/);
  assert.match(lunchMain.steps.join(' '), /低钠酱油/);
  assert.match(lunchMain.steps.join(' '), /米醋/);

  const dinnerMain = plan.meals.find((meal) => meal.key === 'dinner').dishes.find((dish) => dish.id === 'dinner-main');
  assert.match(dinnerMain.steps.join(' '), /北豆腐/);
  assert.match(dinnerMain.steps.join(' '), /味噌/);
  assert.match(dinnerMain.steps.join(' '), /米醋/);

  const tofuDinner = E.computePlan({
    members: member(), date: '2026-07-01', blueprint: E.getTemplate('washoku_tofu'),
  }).meals.find((meal) => meal.key === 'dinner').dishes.find((dish) => dish.id === 'dinner-main');
  assert.match(tofuDinner.steps.join(' '), /毛豆仁/);
  assert.match(tofuDinner.steps.join(' '), /低钠酱油/);
});
