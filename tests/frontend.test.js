'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { startServer, startMockServer, readBody, aiReply, tempDataDir } = require('./helpers');
const { findChrome, launchChrome } = require('./chrome');
const {
  isShopChecked, extractStepDuration, flattenCookSteps, formatCookClock,
} = require('../public/app.js');
const R = require('../lib/recipes');

const shoppingCopy = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HAS_CHROME = Boolean(findChrome());

function todayInShanghai() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function fixtureDataDir(t, templateId = 'classic', opts = {}) {
  const dataDir = tempDataDir(t);
  const now = new Date().toISOString();
  const override = {
    templateId, aiTemplate: null, swaps: {}, source: 'local', note: '',
    createdAt: now, updatedAt: now,
  };
  fs.writeFileSync(path.join(dataDir, 'state.json'), JSON.stringify({
    version: 1, familyName: '测试', revision: 1, updatedAt: now,
    members: [{
      id: 'm_test', name: '测试', weight: 70, training: false, color: 'jade', weightUpdatedAt: now,
    }],
    overrides: { [todayInShanghai()]: override },
  }));
  if (opts.aiUrl) {
    fs.writeFileSync(path.join(dataDir, 'ai-settings.json'), JSON.stringify({
      enabled: true, baseUrl: opts.aiUrl, model: 'mock-model', apiKey: 'sk-test-123456',
      autoDaily: false, updatedAt: now,
    }));
  }
  return dataDir;
}

function aiRecipeForMeal(meal) {
  const items = R.itemsFromMeal(meal);
  const split = Math.max(1, Math.ceil(items.length / 2));
  const groups = [items.slice(0, split), items.slice(split)].filter((group) => group.length);
  return {
    title: 'AI 测试搭配',
    dishes: groups.map((group, index) => ({
      name: index === 0 ? '第一道 AI 菜' : '第二道 AI 菜',
      items: group.map((item) => ({ foodId: item.foodId, grams: item.grams })),
      steps: [{
        text: `处理 {{${group[0].foodId}}}。`,
        heat: index === 0 ? '中火' : '大火',
        timerSeconds: index === 0 ? 120 : null,
        doneCue: '熟透后盛出。',
      }],
    })),
  };
}

async function setupAiRecipeBrowser(t) {
  let reply = null;
  let hits = 0;
  const mock = await startMockServer(t, async (req, res) => {
    hits++;
    await readBody(req);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(aiReply(JSON.stringify(reply)));
  });
  const app = await startServer(t, { dataDir: fixtureDataDir(t, 'classic', { aiUrl: `${mock.url}/v1` }) });
  const plan = (await app.request('/api/plan')).json.plan;
  return {
    app, plan, setReply: (value) => { reply = value; }, hits: () => hits,
  };
}

test('a shopping tick only counts for the exact quantity that was bought', () => {
  const item = { foodId: 'chicken_breast', grams: 250 };
  assert.equal(isShopChecked({ chicken_breast: 250 }, item), true);
  assert.equal(isShopChecked({ chicken_breast: 300 }, item), false);
  assert.equal(isShopChecked({ chicken_breast: true }, item), false);
  assert.equal(isShopChecked({}, item), false);
});

test('frontend source carries revision and UI regression guards', () => {
  assert.match(shoppingCopy, /revision:\s*state\.revision/);
  assert.match(shoppingCopy, /function isMemberActionBusy\(\)[\s\S]*state\.busy\.loading \|\| state\.busy\.me/);
  assert.match(shoppingCopy, /function isPlanBusy\(\)\s*\{\s*return isMemberActionBusy\(\) \|\| state\.busy\.members/);
  assert.match(shoppingCopy, /el\.inert = inert/);
  assert.match(shoppingCopy, /beforeprint/);
  assert.doesNotMatch(shoppingCopy, /这里留空会继续使用它/);
});

test('cook helpers: durations, step flattening and clock formatting', () => {
  assert.deepEqual(extractStepDuration('水开后大火蒸 8–10 分钟；捞出蔬菜'), { minutes: 8, label: '8–10 分钟' });
  assert.deepEqual(extractStepDuration('提前浸泡 2 小时，换水'), { minutes: 120, label: '2 小时' });
  assert.equal(extractStepDuration('拌匀后按分餐表盛出。'), null);
  assert.deepEqual(
    flattenCookSteps({
      dishes: [
        { name: '主菜', steps: ['切菜', '下锅'] },
        { name: '主食', steps: ['煮饭'] },
      ],
    }).map((step) => [step.dishName, step.text]),
    [['主菜', '切菜'], ['主菜', '下锅'], ['主食', '煮饭']],
  );
  assert.equal(formatCookClock(0), '0:00');
  assert.equal(formatCookClock(65), '1:05');
  assert.equal(formatCookClock(3600), '1:00:00');
  const timed = flattenCookSteps({ dishes: [{ name: '粥', steps: ['小火煮 5 分钟至稠。'] }] })[0];
  assert.equal(timed.timerSeconds, 300);
  const aiStep = flattenCookSteps({
    dishes: [{ name: '本地菜', steps: ['旧步骤'] }],
    aiRecipe: {
      title: '搭配',
      dishes: [{ name: 'AI 菜', items: [{ foodId: 'rice', short: '米饭', grams: 60 }], steps: [{ text: '蒸熟', heat: '中火', timerSeconds: 120, doneCue: '松软' }] }],
    },
  })[0];
  assert.equal(aiStep.dishName, 'AI 菜');
  assert.equal(aiStep.heat, '中火');
  assert.equal(aiStep.timerSeconds, 120);
  assert.equal(aiStep.doneCue, '松软');
});

test('browser: changed quantities invalidate old shopping ticks', { skip: !HAS_CHROME }, async (t) => {
  const dataDir = fixtureDataDir(t);
  const app = await startServer(t, { dataDir });
  const { json: boot } = await app.request('/api/bootstrap');
  const { json: before } = await app.request(`/api/plan?date=${boot.today}`);
  const beforeGrams = before.plan.shopping.find((item) => item.foodId === 'chicken_breast').grams;
  const page = await launchChrome(t);
  try {
    await page.goto(`${app.baseUrl}/`);
    await page.waitFor("document.querySelector('[data-shop-check=\"chicken_breast\"]')");
    await page.evaluate("document.querySelector('[data-shop-check=\"chicken_breast\"]').click()");
    await page.waitFor("document.querySelector('[data-shop-check=\"chicken_breast\"]').checked");
    const stored = await page.evaluate("(() => { const k=Object.keys(localStorage).find(k=>k.startsWith('yizhuo.shop.')); return k ? JSON.parse(localStorage.getItem(k)) : null; })()");
    assert.equal(stored.chicken_breast, beforeGrams);

    const edit = await app.request('/api/members/m_test', {
      method: 'PATCH', body: { weight: 80, date: boot.today, revision: boot.revision },
    });
    assert.equal(edit.status, 200);
    await page.reload();
    await page.waitFor("document.querySelector('[data-shop-check=\"chicken_breast\"]')");
    assert.equal(await page.evaluate("document.querySelector('[data-shop-check=\"chicken_breast\"]').checked"), false);
  } finally { await page.close?.(); }
});

test('browser: a weight draft survives switching today and tomorrow', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('#me-weight-input')");
  await page.evaluate("(() => { const el=document.querySelector('#me-weight-input'); el.value='77'; el.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await page.evaluate("document.querySelector('[data-day-tab=\"tomorrow\"]').click()");
  await page.waitFor("location.search.includes('day=tomorrow')");
  await page.waitFor("document.querySelector('#me-weight-input').value === '77'");
  await page.evaluate("document.querySelector('[data-day-tab=\"today\"]').click()");
  await page.waitFor("!location.search.includes('day=tomorrow')");
  await page.waitFor("document.querySelector('#me-weight-input').value === '77'");
});

test('browser: modal background is inert and Tab can reach the timer toolbar', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"open-settings\"]')");
  await page.evaluate("document.querySelector('[data-action=\"open-settings\"]').click()");
  await page.waitFor("document.querySelector('#modal-root .modal')");
  assert.equal(await page.evaluate("document.getElementById('app').inert && document.getElementById('topbar-inner').inert"), true);
  await page.evaluate("(() => { const m=document.querySelector('#modal-root .modal'); const els=[...m.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')].filter(e=>e.getClientRects().length); els[els.length-1].focus(); })()");
  await page.pressTab();
  assert.equal(await page.evaluate("document.querySelector('#modal-root .modal').contains(document.activeElement) || document.getElementById('timer-root').contains(document.activeElement)"), true);
});

test('browser: printing expands personal recipe steps and restores them', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelectorAll('.recipe-details').length > 0");
  assert.equal(await page.evaluate("(() => { window.dispatchEvent(new Event('beforeprint')); return [...document.querySelectorAll('.recipe-details')].every(e=>e.open); })()"), true);
  await page.evaluate("window.dispatchEvent(new Event('afterprint'))");
  assert.equal(await page.evaluate("[...document.querySelectorAll('.recipe-details')].every(e=>!e.open)"), true);
});

test('browser: saving a weight blocks an immediate date switch', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const orig=window.fetch; window.fetch=(u,init)=>{ if(String(u).includes('/api/members/')) return new Promise((resolve,reject)=>{ setTimeout(()=>orig(u,init).then(resolve,reject),900); }); return orig(u,init); }; })()");
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('#me-weight-input')");
  await page.evaluate("(() => { const el=document.querySelector('#me-weight-input'); el.value='77'; el.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await page.evaluate("document.querySelector('#me-weight-save').click()");
  await page.waitFor("document.querySelector('#me-weight-save').disabled");
  await page.evaluate("document.querySelector('[data-day-tab=\"tomorrow\"]').click()");
  await page.sleep(100);
  assert.equal(await page.evaluate("location.search.includes('day=tomorrow')"), false);
  assert.equal(await page.evaluate("document.querySelector('[data-day-tab=\"today\"]').classList.contains('active')"), true);
});

test('browser: member autosave sends the revision and reaches the server', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"open-members\"]')");
  await page.evaluate("document.querySelector('[data-action=\"open-members\"]').click()");
  await page.waitFor("document.querySelector('#members-grid [data-member-field=\"weight\"]')");
  await page.evaluate("(() => { const el=document.querySelector('#members-grid [data-member-field=\"weight\"]'); el.value='75'; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); })()");
  const deadline = Date.now() + 3000;
  let saved;
  while (Date.now() < deadline) {
    saved = await app.request('/api/bootstrap');
    if (saved.json.members.find((m) => m.id === 'm_test').weight === 75) break;
    await page.sleep(50);
  }
  assert.equal(saved.json.members.find((m) => m.id === 'm_test').weight, 75);
  await page.waitFor("!document.querySelector('[data-action=\"rotate-menu\"]').disabled");
});

test('browser: a failed member autosave rolls the card back to the server value', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const orig=window.fetch; window.fetch=(u,init)=>{ if(String(u).includes('/api/members') && init && init.method === 'PUT') return Promise.reject(new TypeError('network down')); return orig(u,init); }; })()");
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"open-members\"]')");
  await page.evaluate("document.querySelector('[data-action=\"open-members\"]').click()");
  await page.waitFor("document.querySelector('#members-grid [data-member-field=\"weight\"]')");
  await page.evaluate("(() => { const el=document.querySelector('#members-grid [data-member-field=\"weight\"]'); el.value='75'; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); })()");
  await page.waitFor("document.querySelector('#members-grid [data-member-field=\"weight\"]').value === '70'");
  const server = await app.request('/api/bootstrap');
  assert.equal(server.json.members.find((m) => m.id === 'm_test').weight, 70);
});

test('browser: a late poll response does not roll back a saved weight', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const f=window.fetch; window.__planFetches=0; window.__delayPlans=false; window.fetch=(u,init)=>{ const p=f(u,init); if(String(u).includes('/api/plan?')){ window.__planFetches++; if(window.__delayPlans) return p.then(res=>new Promise(r=>setTimeout(()=>r(res),900))); } return p; }; const si=window.setInterval; window.setInterval=(fn,ms,...a)=>si(fn,ms===20000?1000:ms,...a); })()");
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('#me-weight-input')");
  await page.evaluate("window.__delayPlans=true; window.__planFetches=0");
  await page.waitFor("window.__planFetches >= 1");
  await page.evaluate("(() => { const el=document.querySelector('#me-weight-input'); el.value='77'; el.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#me-weight-save').click(); })()");
  await page.sleep(250);
  const saved = await app.request('/api/bootstrap');
  assert.equal(saved.json.members.find((m) => m.id === 'm_test').weight, 77);
  await page.sleep(1200);
  assert.equal(await page.evaluate("document.querySelector('#me-weight-input').value"), '77');
});

test('browser: saving is blocked while a date switch is loading', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const f=window.fetch; window.__delayPlans=false; window.fetch=(u,init)=>{ const p=f(u,init); if(window.__delayPlans && String(u).includes('/api/plan?')) return p.then(res=>new Promise(r=>setTimeout(()=>r(res),800))); return p; }; })()");
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('#me-weight-input')");
  await page.evaluate("window.__delayPlans=true");
  await page.evaluate("document.querySelector('[data-day-tab=\"tomorrow\"]').click()");
  await page.waitFor("document.querySelector('[data-day-tab=\"tomorrow\"]').disabled");
  await page.evaluate("(() => { const el=document.querySelector('#me-weight-input'); el.value='77'; el.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('#me-weight-save').click(); })()");
  await page.sleep(250);
  const saved = await app.request('/api/bootstrap');
  assert.equal(saved.json.members.find((m) => m.id === 'm_test').weight, 70);
});

test('browser: a menu operation waits for an in-flight member autosave', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const f=window.fetch; window.fetch=(u,init)=>{ if(String(u).includes('/api/members') && init && init.method === 'PUT') return new Promise((res,rej)=>setTimeout(()=>f(u,init).then(res,rej),900)); return f(u,init); }; })()");
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"open-members\"]')");
  await page.evaluate("document.querySelector('[data-action=\"open-members\"]').click()");
  await page.waitFor("document.querySelector('#members-grid [data-action=\"set-training\"][data-training=\"1\"]')");
  await page.evaluate("document.querySelector('#members-grid [data-action=\"set-training\"][data-training=\"1\"]').click()");
  await page.evaluate("document.querySelector('#modal-root .modal-close').click()");
  await page.evaluate("document.querySelector('[data-action=\"rotate-menu\"]').click()");
  await page.sleep(1200);
  const server = await app.request('/api/bootstrap');
  assert.equal(server.json.members.find((m) => m.id === 'm_test').training, true);
});

test('browser: polling accepts a revision-only update so the next save is not stale', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const { json: boot } = await app.request('/api/bootstrap');
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const si=window.setInterval; window.setInterval=(fn,ms,...a)=>si(fn,ms===20000?100:ms,...a); })()");
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"open-members\"]')");
  const rotated = await app.request('/api/plan/rotate', {
    method: 'POST', body: { date: boot.tomorrow },
  });
  assert.equal(rotated.status, 200);
  await page.sleep(350);
  await page.evaluate("document.querySelector('[data-action=\"open-members\"]').click()");
  await page.waitFor("document.querySelector('#members-grid [data-member-field=\"weight\"]')");
  await page.evaluate("(() => { const el=document.querySelector('#members-grid [data-member-field=\"weight\"]'); el.value='75'; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); })()");
  const deadline = Date.now() + 2000;
  let saved;
  while (Date.now() < deadline) {
    saved = await app.request('/api/bootstrap');
    if (saved.json.members.find((m) => m.id === 'm_test').weight === 75) break;
    await page.sleep(50);
  }
  assert.equal(saved.json.members.find((m) => m.id === 'm_test').weight, 75);
});

test('browser: Japanese seasonings appear once in the condiments card', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t, 'washoku_salmon') });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-shop-check=\"low_sodium_soy_sauce\"]')");
  assert.equal(await page.evaluate("[...document.querySelectorAll('.condiments-card [data-shop-check=\"low_sodium_soy_sauce\"]')].length"), 1);
  assert.equal(await page.evaluate("[...document.querySelectorAll('.shop-card:not(.condiments-card) [data-shop-check=\"low_sodium_soy_sauce\"]')].length"), 0);
  assert.match(await page.evaluate("document.body.textContent"), /另加食盐 ≤/);
  assert.match(await page.evaluate("document.body.textContent"), /三文鱼/);
  await page.evaluate("document.querySelector('.condiments-card [data-shop-check=\"low_sodium_soy_sauce\"]').click()");
  await page.waitFor("document.querySelector('.condiments-card [data-shop-check=\"low_sodium_soy_sauce\"]').checked");
});

test('browser: cooking mode steps through a family meal to the portion table', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"start-cook\"][data-meal=\"lunch\"]')");
  assert.ok(await page.evaluate("document.querySelectorAll('[data-action=\"start-cook\"]').length >= 3"));
  await page.evaluate("document.querySelector('[data-action=\"start-cook\"][data-meal=\"lunch\"]').click()");
  await page.waitFor("document.querySelector('.cook-modal .cook-step-text')");
  assert.match(await page.evaluate("document.querySelector('.cook-step-text').textContent"), /鸡胸肉/);
  assert.match(await page.evaluate("document.querySelector('.cook-ingredients').textContent"), /鸡胸肉/);
  assert.match(await page.evaluate("document.querySelector('.cook-count').textContent"), /第 1 \//);
  await page.evaluate("document.querySelector('[data-action=\"cook-next\"]').click()");
  await page.waitFor("document.querySelector('.cook-timer-btn')");
  let guard = 0;
  while (!(await page.evaluate("!!document.querySelector('.cook-finish')")) && guard < 20) {
    await page.evaluate("document.querySelector('[data-action=\"cook-next\"]').click()");
    await page.sleep(40);
    guard++;
  }
  assert.equal(await page.evaluate("!!document.querySelector('.cook-finish')"), true);
  assert.ok(await page.evaluate("!!document.querySelector('.cook-finish .alloc-table')"));
  assert.match(await page.evaluate("document.querySelector('.cook-finish').textContent"), /鸡胸肉/);
  await page.evaluate("document.querySelector('[data-action=\"cook-prev\"]').click()");
  await page.waitFor("document.querySelector('.cook-step-text')");

  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('[data-action=\"start-cook\"][data-meal=\"dinner\"]')");
});

test('browser: floating timer sets custom minutes, pauses, resumes and resets', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"timer-toggle\"]')");
  await page.evaluate("document.querySelector('[data-action=\"timer-toggle\"]').click()");
  await page.waitFor("document.querySelector('#timer-minutes')");
  await page.evaluate("document.querySelector('#timer-minutes').value = '2'; document.querySelector('[data-action=\"timer-start\"]').click()");
  await page.waitFor("/^[12]:\\d{2}$/.test(document.querySelector('#timer-remaining').textContent)");
  await page.evaluate("document.querySelector('[data-action=\"timer-pause\"]').click()");
  await page.waitFor("document.querySelector('[data-action=\"timer-pause\"]').textContent.includes('继续')");
  const frozen = await page.evaluate("document.querySelector('#timer-remaining').textContent");
  await page.evaluate("window.__realNow = Date.now; Date.now = () => window.__realNow() + 60 * 1000");
  await page.sleep(1100);
  assert.equal(await page.evaluate("document.querySelector('#timer-remaining').textContent"), frozen);
  await page.evaluate("document.querySelector('[data-action=\"timer-pause\"]').click(); Date.now = () => window.__realNow() + 66 * 1000");
  await page.sleep(1100);
  assert.notEqual(await page.evaluate("document.querySelector('#timer-remaining').textContent"), frozen);
  await page.evaluate("document.querySelector('[data-action=\"timer-reset\"]').click()");
  await page.waitFor("document.querySelector('#timer-minutes')");
  assert.equal(await page.evaluate("!!document.querySelector('#timer-remaining')"), false);
});

test('browser: AI recipe steps start the floating timer, which survives close and refresh', { skip: !HAS_CHROME }, async (t) => {
  const { app, plan, setReply } = await setupAiRecipeBrowser(t);
  setReply(aiRecipeForMeal(plan.meals.find((meal) => meal.key === 'lunch')));
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"start-cook\"][data-meal=\"lunch\"]')");
  await page.evaluate("document.querySelector('[data-action=\"start-cook\"][data-meal=\"lunch\"]').click()");
  await page.waitFor("document.querySelector('.cook-modal .cook-step-text')");
  assert.match(await page.evaluate("document.querySelector('.cook-modal').textContent"), /第一道 AI 菜/);
  assert.match(await page.evaluate("document.querySelector('.cook-modal .cook-step-meta').textContent"), /中火/);
  assert.match(await page.evaluate("document.querySelector('.cook-modal').textContent"), /熟透后盛出/);
  await page.waitFor("document.querySelector('.cook-timer-btn')");
  await page.evaluate("document.querySelector('.cook-timer-btn').click()");
  await page.waitFor("document.querySelector('#timer-remaining')");
  assert.match(await page.evaluate("document.querySelector('#timer-remaining').textContent"), /^[12]:\d{2}$/);
  assert.match(await page.evaluate("document.querySelector('#timer-panel').textContent"), /第一道 AI 菜/);
  await page.evaluate("document.querySelector('#modal-root .modal-close').click()");
  await page.waitFor("!document.querySelector('.cook-modal')");
  assert.ok(await page.evaluate("!!document.querySelector('#timer-remaining')"));
  await page.reload();
  await page.waitFor("document.querySelector('[data-action=\"timer-toggle\"]')");
  if (!(await page.evaluate("!!document.querySelector('#timer-remaining')"))) {
    await page.evaluate("document.querySelector('[data-action=\"timer-toggle\"]').click()");
  }
  await page.waitFor("document.querySelector('#timer-remaining')");
  await page.evaluate("window.__realNow = Date.now; Date.now = () => window.__realNow() + 180 * 1000");
  await page.sleep(1100);
  await page.waitFor("document.querySelector('#toast-root').textContent.includes('计时结束')");
});

test('browser: cooking mode requests a screen wake lock and releases it on close', { skip: !HAS_CHROME }, async (t) => {
  const app = await startServer(t, { dataDir: fixtureDataDir(t) });
  const page = await launchChrome(t);
  await page.addInitScript("(() => { const state={requests:0,releases:0}; Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{state.requests++; return {addEventListener(){}, release:async()=>{state.releases++;}};}}}); window.__wake=state; })()");
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"start-cook\"][data-meal=\"breakfast\"]')");
  await page.evaluate("document.querySelector('[data-action=\"start-cook\"][data-meal=\"breakfast\"]').click()");
  await page.waitFor("window.__wake.requests === 1");
  await page.evaluate("document.querySelector('#modal-root .modal-close').click()");
  await page.waitFor("window.__wake.releases === 1");
});

test('browser: AI writes a multi-dish meal recipe on demand and reloads it from cache', { skip: !HAS_CHROME }, async (t) => {
  const { app, plan, setReply, hits } = await setupAiRecipeBrowser(t);
  const lunch = plan.meals.find((meal) => meal.key === 'lunch');
  setReply(aiRecipeForMeal(lunch));
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"ai-recipe\"][data-meal=\"lunch\"]')");
  assert.equal(await page.evaluate("!!document.querySelector('.meal-card[data-meal=\"lunch\"] [data-ai-recipe]')"), false);
  assert.ok(await page.evaluate("!!document.querySelector('.meal-card[data-meal=\"lunch\"] .dish-steps')"));
  await page.evaluate("document.querySelector('[data-action=\"ai-recipe\"][data-meal=\"lunch\"]').click()");
  await page.waitFor("document.querySelector('.meal-card[data-meal=\"lunch\"] [data-ai-recipe]')");
  const text = await page.evaluate("document.querySelector('.meal-card[data-meal=\"lunch\"] [data-ai-recipe]').textContent");
  assert.match(text, /第一道 AI 菜/);
  assert.match(text, /第二道 AI 菜/);
  assert.match(text, /中火/);
  assert.match(text, /熟透后盛出/);
  assert.doesNotMatch(text, /\{\{/);
  assert.equal(await page.evaluate("document.querySelectorAll('.meal-card[data-meal=\"lunch\"] .alloc-table .group-row').length"), 0);
  assert.equal(hits(), 1);

  await page.reload();
  await page.waitFor("document.querySelector('.meal-card[data-meal=\"lunch\"] [data-ai-recipe]')");
  assert.equal(hits(), 1);
  await page.goto(`${app.baseUrl}/?me=m_test`);
  await page.waitFor("document.querySelector('.me-meal-card[data-meal=\"lunch\"] .ai-recipe')");
  assert.equal(hits(), 1);
});

test('browser: an AI recipe failure keeps the local recipe visible', { skip: !HAS_CHROME }, async (t) => {
  const { app, setReply, hits } = await setupAiRecipeBrowser(t);
  setReply('not-a-recipe');
  const page = await launchChrome(t);
  await page.goto(`${app.baseUrl}/`);
  await page.waitFor("document.querySelector('[data-action=\"ai-recipe\"][data-meal=\"lunch\"]')");
  await page.evaluate("document.querySelector('[data-action=\"ai-recipe\"][data-meal=\"lunch\"]').click()");
  await page.waitFor("document.querySelector('#toast-root').textContent.includes('AI')");
  assert.equal(await page.evaluate("!!document.querySelector('.meal-card[data-meal=\"lunch\"] [data-ai-recipe]')"), false);
  assert.ok(await page.evaluate("!!document.querySelector('.meal-card[data-meal=\"lunch\"] .dish-steps')"));
  assert.equal(hits(), 2);
});
