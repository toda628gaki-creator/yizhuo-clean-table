'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');
const { FOODS } = require('./foods');

const CACHE_FILE = path.join(store.DATA_DIR, 'ai-recipes.json');
const HEATS = ['小火', '中小火', '中火', '中大火', '大火', '无需加热'];
const SAFETY_NOTE = '安全提示：禽肉、猪肉要熟透（中心约 74°C），鱼虾要完全熟；时间只是参考，请按食材厚度、炉具和实际状态调整。';
const PROMPT_VERSION = 'recipe-v2';

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function itemsFromMeal(meal) {
  const map = new Map();
  for (const dish of meal.dishes || []) {
    for (const item of dish.items || []) {
      if (!item || !item.foodId || !(Number(item.familyGrams) > 0)) continue;
      const existing = map.get(item.foodId);
      if (existing) existing.grams = round1(existing.grams + Number(item.familyGrams));
      else {
        const food = FOODS[item.foodId] || {};
        map.set(item.foodId, {
          foodId: item.foodId,
          name: item.name || food.name || item.foodId,
          short: item.short || food.short || item.name || item.foodId,
          grams: round1(item.familyGrams),
          role: item.role || food.role || '',
        });
      }
    }
  }
  let salt = 0;
  for (const dish of meal.dishes || []) {
    if (dish.saltBearing) salt += Number(dish.saltTotal) || 0;
  }
  if (salt > 0) map.set('salt', { foodId: 'salt', name: '食盐', short: '食盐', grams: round1(salt), role: 'seasoning' });
  return Array.from(map.values());
}

function recipeSignature(mealKey, items) {
  const normalized = items.map((item) => [item.foodId, round1(item.grams)]).sort((a, b) => a[0].localeCompare(b[0]));
  return crypto.createHash('sha256').update(JSON.stringify([PROMPT_VERSION, mealKey, normalized])).digest('hex');
}

function recipeMessages({ mealKey, mealName, items }) {
  const mealCN = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' }[mealKey] || mealKey;
  const ingredientLines = items.map((item) => `- ${item.foodId}：${item.short}（${item.name}）${item.grams} g`).join('\n');
  const system = `你是「一桌净食」家庭配餐系统的家常菜做法设计师。只根据给定的一餐食材和克数写做法；可以按口味和烹饪方式搭配成 1–4 道菜，但必需让这一餐都齐全。只输出一个 JSON，不要 Markdown 或解释。
硬规则：不能增删食材，也不能改克数；蛋白质、主食和蔬菜每样整份只能放进一道菜，不能拆分；橄榄油、食盐和调味料可以按用量分到多道菜，但每样在所有菜里的克数合计必须等于清单总克数；所有列出的食材必须用完；不要写食材表之外的食材。
每道菜 1–8 步。火候 heat 只能是：小火、中小火、中火、中大火、大火、无需加热；没有加热步骤时用 null。timerSeconds 是 1–7200 的整数（秒），不需要计时就填 null。doneCue 是判断这一步/这道菜好了的视觉或温度提示，没有就填空字符串。
步骤要写成实际可照做的动作；提到某种食材的重量时，用 {{foodId}} 占位（例如 {{chicken_breast}}），系统会替换成「名称 + 克数」；占位只能引用本道菜 items 里的 foodId，不能引用其他菜的食材。不要把占位写成裸的克数。
JSON 结构必须为：{"title":"≤24字本餐标题","dishes":[{"name":"≤20字菜名","items":[{"foodId":"id","grams":数字}],"steps":[{"text":"步骤文字","heat":"中火","timerSeconds":240,"doneCue":"熟度提示"}]}]}`;
  const user = `本餐：${mealCN}
全部食材（必须全部用完；肉、主食、蔬菜不可拆分，油、盐、调味可按菜分但合计不能变）：
${ingredientLines}
请设计这一餐的搭配和做法，只输出 JSON。`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function formatGrams(value) {
  const n = round1(value);
  return Number.isInteger(n) ? String(n) : String(n);
}

function bad(message) {
  throw new Error(message);
}

function validateRecipe(raw, mealKey, items) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) bad('做法不是 JSON 对象');
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title || title.length > 40) bad('标题缺失或过长');
  if (!Array.isArray(raw.dishes) || raw.dishes.length < 1 || raw.dishes.length > 4) bad('菜的数量必须是 1–4 道');

  const allowed = new Map(items.map((item) => [item.foodId, item]));
  const shared = new Set(items.filter((item) => item.foodId === 'salt' || item.foodId === 'olive_oil' || item.role === 'seasoning').map((item) => item.foodId));
  const seen = new Map();
  const dishes = raw.dishes.map((dish, dishIndex) => {
    if (!dish || typeof dish !== 'object' || Array.isArray(dish)) bad(`第 ${dishIndex + 1} 道菜格式不对`);
    const name = typeof dish.name === 'string' ? dish.name.trim() : '';
    if (!name || name.length > 24) bad(`第 ${dishIndex + 1} 道菜缺菜名或菜名过长`);
    if (!Array.isArray(dish.items) || dish.items.length < 1) bad(`「${name}」没有食材`);
    if (dish.items.length > 8) bad(`「${name}」的食材过多`);
    const dishFoodIds = new Set();
    const dishItems = dish.items.map((item) => {
      const foodId = item && typeof item.foodId === 'string' ? item.foodId.trim() : '';
      const source = allowed.get(foodId);
      if (!source) bad(`「${name}」用了本餐没有的食材：${foodId || '空'}`);
      if (dishFoodIds.has(foodId)) bad(`「${name}」里食材 ${foodId} 重复出现`);
      dishFoodIds.add(foodId);
      const grams = Number(item.grams);
      if (!Number.isFinite(grams) || grams <= 0) bad(`食材 ${foodId} 的克数不正确`);
      if (shared.has(foodId)) {
        const used = (seen.get(foodId) || 0) + grams;
        if (used > source.grams + 0.06) bad(`食材 ${foodId} 的总克数超过本餐分配`);
        seen.set(foodId, round1(used));
        return { foodId, name: source.name, short: source.short, grams: round1(grams) };
      }
      if (seen.has(foodId)) bad(`食材 ${foodId} 被分了多次或出现在多道菜里`);
      if (Math.abs(grams - source.grams) > 0.06) bad(`食材 ${foodId} 的克数和本餐分配不一致`);
      seen.set(foodId, source.grams);
      return { foodId, name: source.name, short: source.short, grams: source.grams };
    });
    if (!Array.isArray(dish.steps) || dish.steps.length < 1 || dish.steps.length > 8) bad(`「${name}」的步骤数必须是 1–8`);
    const itemById = new Map(dishItems.map((item) => [item.foodId, item]));
    const steps = dish.steps.map((step, stepIndex) => {
      if (!step || typeof step !== 'object' || Array.isArray(step)) bad(`「${name}」第 ${stepIndex + 1} 步格式不对`);
      const rawText = typeof step.text === 'string' ? step.text.trim() : '';
      if (!rawText || rawText.length > 260) bad(`「${name}」第 ${stepIndex + 1} 步文字缺失或过长`);
      let heat = step.heat == null || step.heat === '' ? null : String(step.heat).trim();
      if (heat !== null && !HEATS.includes(heat)) bad(`「${name}」第 ${stepIndex + 1} 步的火候不合法：${heat}`);
      let timerSeconds = step.timerSeconds == null || step.timerSeconds === '' ? null : Number(step.timerSeconds);
      if (timerSeconds !== null && (!Number.isInteger(timerSeconds) || timerSeconds < 1 || timerSeconds > 7200)) bad(`「${name}」第 ${stepIndex + 1} 步的计时不合法`);
      const doneCue = typeof step.doneCue === 'string' ? step.doneCue.trim() : '';
      if (doneCue.length > 120) bad(`「${name}」第 ${stepIndex + 1} 步的熟度提示过长`);
      const text = rawText.replace(/\{\{([^{}]+)\}\}/g, (_, rawId) => {
        const id = String(rawId).trim();
        if (!itemById.has(id)) bad(`「${name}」的步骤引用了本道菜以外的食材：${id || '空'}`);
        const item = itemById.get(id);
        return `${item.short} ${formatGrams(item.grams)} g`;
      });
      if (text.includes('{{') || text.includes('}}')) bad(`「${name}」第 ${stepIndex + 1} 步有没闭合的食材占位`);
      if (doneCue.includes('{{') || doneCue.includes('}}')) bad(`「${name}」第 ${stepIndex + 1} 步熟度提示不能使用占位`);
      return { text, heat, timerSeconds, doneCue };
    });
    return { name, items: dishItems, steps };
  });
  const missing = [];
  for (const item of items) {
    if (!seen.has(item.foodId)) missing.push(item.foodId);
    else if (shared.has(item.foodId) && Math.abs(seen.get(item.foodId) - item.grams) > 0.06) bad(`食材 ${item.foodId} 的总克数和本餐分配不一致`);
  }
  if (missing.length) bad(`漏掉了食材：${missing.join('、')}`);
  return { recipe: { version: 1, title, dishes, safetyNote: SAFETY_NOTE } };
}

function readCache() {
  try {
    const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    if (raw && raw.version === 1 && raw.entries && typeof raw.entries === 'object') return raw;
  } catch (_) { /* missing or corrupt cache is treated as empty */ }
  return { version: 1, entries: {} };
}

function loadCached(mealKey, items) {
  const signature = recipeSignature(mealKey, items);
  const entry = readCache().entries[signature];
  return entry && entry.recipe ? entry.recipe : null;
}

function saveCached(mealKey, items, recipe) {
  const signature = recipeSignature(mealKey, items);
  const data = readCache();
  const now = Date.now();
  data.entries[signature] = { signature, meal: mealKey, createdAt: new Date(now).toISOString(), recipe };
  const cutoff = now - 30 * 24 * 60 * 60 * 1000;
  const kept = Object.values(data.entries)
    .filter((entry) => Date.parse(entry.createdAt) >= cutoff)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 120);
  data.entries = Object.fromEntries(kept.map((entry) => [entry.signature, entry]));
  store.writeJsonAtomic(CACHE_FILE, data, 0o600);
  return recipe;
}

function attachCached(plan) {
  for (const meal of (plan && plan.meals) || []) {
    try {
      const items = itemsFromMeal(meal);
      const recipe = loadCached(meal.key, items);
      if (recipe) meal.aiRecipe = recipe;
    } catch (_) { /* a bad cache entry must never break a plan */ }
  }
  return plan;
}

module.exports = {
  CACHE_FILE,
  HEATS,
  SAFETY_NOTE,
  itemsFromMeal,
  recipeSignature,
  recipeMessages,
  validateRecipe,
  loadCached,
  saveCached,
  attachCached,
};
