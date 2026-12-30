'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const E = require('../lib/engine');

function oneMember(weight, training = false) {
  return [{ id: 'm', name: '测试', weight, training, color: 'jade' }];
}

function assertSaltInvariants(plan) {
  for (const meal of plan.meals) {
    for (const dish of meal.dishes) {
      if (!dish.saltBearing) continue;
      const shareSum = Object.values(dish.saltByMember).reduce((sum, value) => sum + value, 0);
      assert.equal(dish.saltTotal, E.round1(shareSum), `${meal.key} 锅盐与份额不一致`);
    }
  }
  for (const member of plan.members) {
    assert.ok(member.salt <= E.SALT_LIMIT + 1e-9, `${member.id} 盐 ${member.salt} 超过 ${E.SALT_LIMIT}`);
    const mealSalt = Object.values(member.mealSummary).reduce((sum, meal) => sum + meal.salt, 0);
    assert.equal(member.salt, E.round1(mealSalt));
  }
  const memberSum = E.round1(plan.members.reduce((sum, member) => sum + member.salt, 0));
  assert.equal(plan.family.saltTotal, memberSum);
  assert.equal(plan.shopping.find((item) => item.foodId === 'salt').grams, memberSum);
}

test('salt budget and totals agree for the known rounding cases', () => {
  const warm = E.computePlan({
    members: oneMember(106), date: '2026-12-26', blueprint: E.getTemplate('warm'),
  });
  assertSaltInvariants(warm);

  const sea = E.computePlan({
    members: [
      { id: 'a', name: '甲', weight: 30, training: false, color: 'jade' },
      { id: 'b', name: '乙', weight: 30, training: false, color: 'indigo' },
    ],
    date: '2026-12-26',
    blueprint: E.getTemplate('sea'),
  });
  assertSaltInvariants(sea);
});

test('all templates solve at every allowed weight in both training states', () => {
  const failures = [];
  for (const template of E.TEMPLATES) {
    for (let weight = 30; weight <= 150; weight += 0.5) {
      for (const training of [false, true]) {
        try {
          const plan = E.computePlan({
            members: oneMember(weight, training),
            date: '2026-07-01',
            blueprint: template,
          });
          assertSaltInvariants(plan);
        } catch (err) {
          failures.push(`${template.id} ${weight}kg ${training ? '训练' : '休息'} ${err.code || err.message}`);
        }
      }
    }
  }
  assert.deepEqual(failures, []);
});
