'use strict';

/**
 * 食材热量 / 宏量营养接口：USDA FoodData Central
 * - 使用批量 fdcIds 接口（每次最多 20 个 ID），本项目 70 个食材需要 4 次请求。
 * - 结果缓存到 data/nutrition-cache.json，并覆盖内存中 FOODS 的 p / c / f / kcal。
 * - API Key 优先级：页面保存的 Key > 环境变量 USDA_API_KEY > DEMO_KEY。
 * - 未同步或接口不可用时，退回 foods.js 的内置参考值，不阻塞配餐。
 */

const fs = require('fs');
const path = require('path');
const store = require('./store');
const { FOODS } = require('./foods');

const CACHE_FILE = path.join(store.DATA_DIR, 'nutrition-cache.json');
const SETTINGS_FILE = path.join(store.DATA_DIR, 'nutrition-settings.json');
const USDA_BASE = String(process.env.USDA_API_BASE || 'https://api.nal.usda.gov/fdc/v1').replace(/\/+$/, '');
const DEMO_KEY = 'DEMO_KEY';
const BATCH_SIZE = 20;
const CACHE_VERSION = 1;
const REQUEST_TIMEOUT_MS = 25000;

// fdcId 与 USDA FoodData Central（SR Legacy，每 100 g）中的条目一一对应。
// 选择原则：主食材优先“生重 / 干重 / 可食部”的基础条目；乳制品与面包用常见市售营养值。
const FDC_FOODS = {
  greek_yogurt: {
    fdcId: 170894,
    note: 'USDA：Yogurt, Greek, plain, nonfat（无糖脱脂希腊酸奶）',
  },
  skyr: {
    fdcId: 170894,
    note: 'USDA 没有单独的 skyr 条目，采用最接近的无糖脱脂希腊酸奶数据',
  },
  oats: {
    fdcId: 173904,
    note: 'USDA：Cereals, oats, regular and quick, not fortified, dry（干燕麦片）',
  },
  whole_wheat_toast: {
    fdcId: 172688,
    note: 'USDA：Bread, whole-wheat, commercially prepared（市售全麦面包）',
  },
  walnut: {
    fdcId: 170187,
    note: 'USDA：Nuts, walnuts, english（核桃仁）',
  },
  almond: {
    fdcId: 170567,
    note: 'USDA：Nuts, almonds（巴旦木 / 扁桃仁）',
  },
  chicken_breast: {
    fdcId: 171077,
    note: 'USDA：Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw（生鸡胸肉）',
  },
  shrimp: {
    fdcId: 175179,
    note: 'USDA：Crustaceans, shrimp, raw（生虾仁）',
  },
  sea_bass: {
    fdcId: 175142,
    note: 'USDA：Fish, sea bass, mixed species, raw（生鲈鱼）',
  },
  cod: {
    fdcId: 171955,
    note: 'USDA：Fish, cod, Atlantic, raw（生大西洋真鳕）',
  },
  lean_beef: {
    fdcId: 171767,
    note: 'USDA：Beef, loin, tenderloin steak, boneless, separable lean only, trimmed to 0" fat, all grades, raw（生牛里脊瘦肉）',
  },
  rice: {
    fdcId: 169756,
    note: 'USDA：Rice, white, long-grain, regular, raw, unenriched（生大米）',
  },
  brown_rice: {
    fdcId: 169703,
    note: 'USDA：Rice, brown, long-grain, raw（生糙米）',
  },
  quinoa: {
    fdcId: 168874,
    note: 'USDA：Quinoa, uncooked（干藜麦）',
  },
  sweet_potato: {
    fdcId: 168482,
    note: 'USDA：Sweet potato, raw, unprepared（生红薯）',
  },
  corn: {
    fdcId: 169998,
    note: 'USDA：Corn, sweet, yellow, raw（生甜玉米可食部）',
  },
  potato: {
    fdcId: 170026,
    note: 'USDA：Potatoes, flesh and skin, raw（生土豆）',
  },
  buckwheat_noodles: {
    fdcId: 168906,
    note: 'USDA：Noodles, japanese, soba, dry（干荞麦面）',
  },
  olive_oil: {
    fdcId: 171413,
    note: 'USDA：Oil, olive, salad or cooking（橄榄油）',
  },
  broccoli: { fdcId: 170379, note: 'USDA：Broccoli, raw' },
  carrot: { fdcId: 170393, note: 'USDA：Carrots, raw' },
  spinach: { fdcId: 168462, note: 'USDA：Spinach, raw' },
  mushroom: { fdcId: 169242, note: 'USDA：Mushrooms, shiitake, raw（鲜香菇）' },
  asparagus: { fdcId: 168389, note: 'USDA：Asparagus, raw' },
  bell_pepper: { fdcId: 170108, note: 'USDA：Peppers, sweet, red, raw（红甜椒 / 彩椒）' },
  bok_choy: { fdcId: 170390, note: 'USDA：Cabbage, chinese (pak-choi), raw（小白菜 / 上海青）' },
  tomato: { fdcId: 170457, note: 'USDA：Tomatoes, red, ripe, raw, year round average' },
  cucumber: { fdcId: 168409, note: 'USDA：Cucumber, with peel, raw' },
  green_beans: { fdcId: 169961, note: 'USDA：Beans, snap, green, raw' },
  onion: { fdcId: 170000, note: 'USDA：Onions, raw' },
  zucchini: { fdcId: 169291, note: 'USDA：Squash, summer, zucchini, includes skin, raw' },
  lettuce: { fdcId: 169249, note: 'USDA：Lettuce, green leaf, raw' },

  // ---------- 早餐蛋白 / 主食 / 坚果 ----------
  egg_white: { fdcId: 172183, note: 'USDA：Egg, white, raw, fresh（生鸡蛋清）' },
  whole_wheat_bagel: { fdcId: 167533, note: 'USDA：Bagels, wheat（全麦贝果）' },
  whole_wheat_english_muffin: { fdcId: 172762, note: 'USDA：Muffins, English, whole-wheat（全麦英式松饼）' },
  cashew: { fdcId: 170162, note: 'USDA：Nuts, cashew nuts, raw（原味腰果仁）' },
  pistachio: { fdcId: 170184, note: 'USDA：Nuts, pistachio nuts, raw（原味开心果仁）' },
  pumpkin_seed: { fdcId: 170556, note: 'USDA：Seeds, pumpkin and squash seed kernels, dried（原味南瓜籽仁）' },
  chia_seed: { fdcId: 170554, note: 'USDA：Seeds, chia seeds, dried（奇亚籽干）' },
  avocado: { fdcId: 171706, note: 'USDA：Avocados, raw, California（牛油果可食部）' },

  // ---------- 主菜蛋白 ----------
  chicken_thigh: { fdcId: 173627, note: 'USDA：Chicken, broilers or fryers, dark meat, thigh, meat only, raw（去皮鸡腿肉）' },
  pork_tenderloin: { fdcId: 168249, note: 'USDA：Pork, fresh, loin, tenderloin, separable lean only, raw（猪里脊瘦肉）' },
  tilapia: { fdcId: 175176, note: 'USDA：Fish, tilapia, raw（生罗非鱼）' },
  tuna_water: { fdcId: 173709, note: 'USDA：Fish, tuna, light, canned in water, drained solids（水浸金枪鱼沥干）' },

  // ---------- 主食 ----------
  whole_wheat_pasta: { fdcId: 169738, note: 'USDA：Pasta, whole-wheat, dry（干全麦意面）' },
  millet: { fdcId: 169702, note: 'USDA：Millet, raw（干小米）' },
  barley: { fdcId: 170284, note: 'USDA：Barley, pearled, raw（干大麦仁）' },
  chickpeas: { fdcId: 173756, note: 'USDA：Chickpeas (garbanzo beans, bengal gram), mature seeds, raw（干鹰嘴豆）' },
  lentils: { fdcId: 172420, note: 'USDA：Lentils, raw（干小扁豆）' },
  taro: { fdcId: 169308, note: 'USDA：Taro, raw（生芋头）' },

  // ---------- 蔬菜 ----------
  cauliflower: { fdcId: 169986, note: 'USDA：Cauliflower, raw' },
  cabbage: { fdcId: 169975, note: 'USDA：Cabbage, raw' },
  red_cabbage: { fdcId: 169977, note: 'USDA：Cabbage, red, raw' },
  celery: { fdcId: 169988, note: 'USDA：Celery, raw' },
  eggplant: { fdcId: 169228, note: 'USDA：Eggplant, raw' },
  pumpkin: { fdcId: 168448, note: 'USDA：Pumpkin, raw' },
  winter_melon: { fdcId: 170069, note: 'USDA：Waxgourd (chinese preserving melon), raw（冬瓜）' },
  bitter_melon: { fdcId: 168393, note: 'USDA：Balsam-pear (bitter gourd), pods, raw（苦瓜）' },
  okra: { fdcId: 169260, note: 'USDA：Okra, raw' },
  snow_peas: { fdcId: 170010, note: 'USDA：Peas, edible-podded, raw（荷兰豆）' },
  green_peas: { fdcId: 170419, note: 'USDA：Peas, green, raw（青豌豆）' },
  oyster_mushroom: { fdcId: 168580, note: 'USDA：Mushrooms, oyster, raw（平菇）' },
  enoki: { fdcId: 169382, note: 'USDA：Mushrooms, enoki, raw（金针菇）' },
  water_spinach: { fdcId: 169301, note: 'USDA：Water convolvulus, raw（空心菜）' },

  // ---------- 日式菜单 ----------
  salmon: { fdcId: 173691, note: 'USDA：Fish, salmon, sockeye, raw（红鲑，较瘦的三文鱼）' },
  firm_tofu: { fdcId: 172475, note: 'USDA：Tofu, raw, firm, prepared with calcium sulfate（北豆腐）' },
  edamame: { fdcId: 168410, note: 'USDA：Edamame, frozen, unprepared（冷冻去壳毛豆仁）' },
  low_sodium_soy_sauce: { fdcId: 172473, note: 'USDA：Soy sauce made from soy and wheat (shoyu), low sodium（低钠酱油）' },
  rice_vinegar: { fdcId: 172237, note: 'USDA SR Legacy 没有米醋条目，暂用 Vinegar, distilled 的宏量数据近似' },
  miso: { fdcId: 172442, note: 'USDA：Miso（味噌）' },
};

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.warn('[nutrition] 读取失败，使用默认值：', path.basename(file), err.message);
    return fallback;
  }
}

const writeJsonAtomic = store.writeJsonAtomic;

function round1(n) { return Math.round((Number(n) + Number.EPSILON) * 10) / 10; }
function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

/* ── 设置（USDA API Key） ── */

function loadSettings() {
  const raw = readJson(SETTINGS_FILE, null);
  const base = { apiKey: '', updatedAt: null };
  if (!raw || typeof raw !== 'object') return base;
  return {
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 300) : '',
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function saveSettings(settings) {
  writeJsonAtomic(SETTINGS_FILE, { apiKey: String(settings.apiKey || '').trim().slice(0, 300), updatedAt: new Date().toISOString() }, 0o600);
}

function resolveKey(saved) {
  const s = saved || loadSettings();
  if (s.apiKey) return { key: s.apiKey, source: 'saved' };
  const envKey = String(process.env.USDA_API_KEY || '').trim();
  if (envKey) return { key: envKey, source: 'env' };
  return { key: DEMO_KEY, source: 'demo' };
}

/* ── 缓存 ── */

function validEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  const p = Number(entry.p); const c = Number(entry.c); const f = Number(entry.f); const kcal = Number(entry.kcal);
  if (![p, c, f, kcal].every((v) => Number.isFinite(v) && v >= 0)) return false;
  if (p > 100 || c > 100 || f > 100 || kcal > 1000) return false;
  if (p + c + f > 105) return false;
  return true;
}

function loadCache() {
  const raw = readJson(CACHE_FILE, null);
  const cache = { version: CACHE_VERSION, source: 'usda_fdc', fetchedAt: null, foods: {} };
  if (!raw || typeof raw !== 'object' || !raw.foods || typeof raw.foods !== 'object') return cache;
  cache.fetchedAt = typeof raw.fetchedAt === 'string' ? raw.fetchedAt : null;
  for (const [foodId, entry] of Object.entries(raw.foods)) {
    if (!Object.prototype.hasOwnProperty.call(FOODS, foodId)) continue;
    if (!validEntry(entry) || !Number.isFinite(Number(entry.fdcId))) continue;
    cache.foods[foodId] = {
      p: round2(entry.p), c: round2(entry.c), f: round2(entry.f), kcal: round1(entry.kcal),
      fdcId: Number(entry.fdcId),
      description: typeof entry.description === 'string' ? entry.description.slice(0, 240) : '',
      dataType: typeof entry.dataType === 'string' ? entry.dataType.slice(0, 40) : '',
      note: typeof entry.note === 'string' ? entry.note.slice(0, 200) : '',
      fetchedAt: typeof entry.fetchedAt === 'string' ? entry.fetchedAt : (typeof raw.fetchedAt === 'string' ? raw.fetchedAt : null),
    };
  }
  return cache;
}

function saveCache(cache) {
  writeJsonAtomic(CACHE_FILE, {
    version: CACHE_VERSION,
    source: 'usda_fdc',
    sourceLabel: 'USDA FoodData Central（SR Legacy）',
    fetchedAt: cache.fetchedAt || null,
    updatedAt: new Date().toISOString(),
    foods: cache.foods,
  }, 0o600);
}

let initialized = false;

// 将缓存（或内置基准值）写回内存中的 FOODS，让求解器与所有接口使用同一套数据。
function applyCacheToFoods(cache) {
  const c = cache || loadCache();
  let applied = 0;
  for (const [foodId, food] of Object.entries(FOODS)) {
    const base = food.builtin || { p: food.p, c: food.c, f: food.f, kcal: food.kcal };
    food.p = base.p; food.c = base.c; food.f = base.f; food.kcal = base.kcal;
    food.nutrition = { source: 'builtin', label: '内置参考值' };
    const entry = c.foods[foodId];
    if (entry && validEntry(entry)) {
      food.p = entry.p; food.c = entry.c; food.f = entry.f; food.kcal = entry.kcal;
      food.nutrition = {
        source: 'usda_fdc',
        label: 'USDA FoodData Central',
        fdcId: entry.fdcId,
        description: entry.description,
        dataType: entry.dataType,
        fetchedAt: entry.fetchedAt || c.fetchedAt || null,
        note: entry.note || FDC_FOODS[foodId] && FDC_FOODS[foodId].note || '',
      };
      applied++;
    }
  }
  initialized = true;
  return applied;
}

function init() {
  const cache = loadCache();
  const applied = applyCacheToFoods(cache);
  return { applied, fetchedAt: cache.fetchedAt || null };
}

function ensureInit() {
  if (!initialized) init();
}

/* ── 对外信息 ── */

function publicNutrition() {
  ensureInit();
  const settings = loadSettings();
  const keyInfo = resolveKey(settings);
  const items = Object.entries(FOODS).map(([foodId, food]) => {
    const src = food.nutrition || { source: 'builtin', label: '内置参考值' };
    const base = food.builtin || { p: food.p, c: food.c, f: food.f, kcal: food.kcal };
    return {
      foodId,
      name: food.name,
      short: food.short,
      category: food.category,
      role: food.role,
      p: round1(food.p),
      c: round1(food.c),
      f: round1(food.f),
      kcal: Math.round(food.kcal),
      source: src.source,
      sourceLabel: src.source === 'usda_fdc' ? 'USDA FoodData Central' : '内置参考值',
      fdcId: src.fdcId || null,
      description: src.description || '',
      note: src.note || '',
      fetchedAt: src.fetchedAt || null,
      builtin: { p: round1(base.p), c: round1(base.c), f: round1(base.f), kcal: Math.round(base.kcal) },
    };
  });
  const applied = items.filter((it) => it.source === 'usda_fdc');
  let fetchedAt = null;
  for (const it of applied) {
    if (it.fetchedAt && (!fetchedAt || it.fetchedAt > fetchedAt)) fetchedAt = it.fetchedAt;
  }
  return {
    source: applied.length ? 'usda_fdc' : 'builtin',
    sourceLabel: applied.length ? 'USDA FoodData Central' : '内置参考值',
    fetchedAt,
    appliedCount: applied.length,
    totalCount: items.length,
    mappedCount: Object.keys(FDC_FOODS).length,
    keySource: keyInfo.source,
    hasSavedKey: Boolean(settings.apiKey),
    items,
  };
}

function publicSummary() {
  const full = publicNutrition();
  const { items, ...summary } = full;
  return summary;
}

/* ── USDA FoodData Central 同步 ── */

function extractNutrients(food) {
  const map = {};
  for (const fn of food.foodNutrients || []) {
    const num = String((fn.nutrient && fn.nutrient.number) || fn.number || '');
    const amount = Number(fn.amount != null ? fn.amount : fn.value);
    if (num && Number.isFinite(amount)) map[num] = amount;
  }
  const p = map['203']; const c = map['205']; const f = map['204'];
  let kcal = map['208'];
  if (!Number.isFinite(kcal)) kcal = map['2047'];
  if (!Number.isFinite(kcal)) kcal = map['2048'];
  if (!Number.isFinite(kcal) && [p, c, f].every(Number.isFinite)) kcal = 4 * p + 4 * c + 9 * f;
  if (![p, c, f, kcal].every(Number.isFinite)) return null;
  return { p: round2(p), c: round2(c), f: round2(f), kcal: round1(kcal) };
}

function friendlyUpstreamError(status, bodyText) {
  let detail = '';
  try {
    const j = JSON.parse(bodyText || '{}');
    if (j && j.error) detail = String(j.error).slice(0, 160);
  } catch (_) {
    detail = String(bodyText || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  }
  if (status === 401 || status === 403) return store.httpError(`USDA API Key 无效或没有权限（HTTP ${status}）${detail ? '：' + detail : ''}`, 502, 'USDA_BAD_KEY');
  if (status === 429) return store.httpError('USDA 接口提示请求过于频繁或额度已用尽（HTTP 429）。DEMO_KEY 每小时限 10 次；本应用每次同步会分 4 批发请求，也可以填写自己的免费 USDA API Key。', 429, 'USDA_RATE_LIMIT');
  if (status === 404) return store.httpError('USDA 接口地址或食材编号不存在（HTTP 404）', 502, 'USDA_NOT_FOUND');
  if (status >= 500) return store.httpError(`USDA 接口暂时不可用（HTTP ${status}），当前继续使用已有的营养数据。`, 502, 'USDA_UNAVAILABLE');
  return store.httpError(`USDA 接口返回错误（HTTP ${status}）${detail ? '：' + detail : ''}`, 502, 'USDA_ERROR');
}

async function fetchUsdaFoods(fdcIds, apiKey) {
  const url = `${USDA_BASE}/foods?api_key=${encodeURIComponent(apiKey)}`;
  const body = JSON.stringify({ fdcIds, format: 'full', nutrients: [203, 204, 205, 208] });
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let res;
    let text = '';
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      });
      text = await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
        throw store.httpError('USDA 接口请求超时，请检查网络后再试。', 504, 'USDA_TIMEOUT');
      }
      const cause = err && err.cause && (err.cause.code || err.cause.message);
      throw store.httpError(`无法连接 USDA 接口，请检查这台电脑的网络后再试。${cause ? '（' + cause + '）' : ''}`, 502, 'USDA_NETWORK');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      if (attempt === 0 && res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}`);
        await new Promise((resolve) => setTimeout(resolve, 700));
        continue;
      }
      throw friendlyUpstreamError(res.status, text);
    }
    try {
      return JSON.parse(text);
    } catch (_) {
      throw store.httpError('USDA 接口返回了无法解析的数据', 502, 'USDA_BAD_RESPONSE');
    }
  }
  throw store.httpError(`无法连接 USDA 接口，请检查这台电脑的网络后再试。${lastErr ? '（' + (lastErr.message || 'network') + '）' : ''}`, 502, 'USDA_NETWORK');
}

async function syncFromUsda(opts = {}) {
  ensureInit();
  const settings = loadSettings();
  const keyInfo = resolveKey(settings);
  const apiKey = String(opts.apiKey || keyInfo.key).trim() || DEMO_KEY;
  const nowIso = opts.now || new Date().toISOString();

  const byFdc = new Map();
  for (const [foodId, map] of Object.entries(FDC_FOODS)) {
    if (!byFdc.has(map.fdcId)) byFdc.set(map.fdcId, []);
    byFdc.get(map.fdcId).push(foodId);
  }
  const ids = Array.from(byFdc.keys());
  const batches = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) batches.push(ids.slice(i, i + BATCH_SIZE));

  const results = new Map();
  const warnings = [];
  let requestsOk = 0;
  for (const batch of batches) {
    const data = await fetchUsdaFoods(batch, apiKey);
    if (!Array.isArray(data)) throw store.httpError('USDA 接口返回格式不符合预期', 502, 'USDA_BAD_RESPONSE');
    requestsOk++;
    for (const food of data) {
      const id = Number(food && food.fdcId);
      if (!byFdc.has(id)) continue;
      const entry = extractNutrients(food);
      if (!entry || !validEntry(entry)) {
        warnings.push(`USDA 条目 ${id} 的营养字段不完整或超出合理范围，已跳过`);
        continue;
      }
      for (const foodId of byFdc.get(id)) {
        results.set(foodId, {
          ...entry,
          fdcId: id,
          description: String(food.description || '').slice(0, 240),
          dataType: String(food.dataType || '').slice(0, 40),
          note: (FDC_FOODS[foodId] && FDC_FOODS[foodId].note) || '',
          fetchedAt: nowIso,
        });
      }
    }
  }

  if (!results.size) {
    throw store.httpError('USDA 接口没有返回可用的食材营养数据，请稍后再试。', 502, 'USDA_EMPTY');
  }

  const cache = loadCache();
  let updated = 0;
  for (const [foodId, entry] of results) {
    if (!validEntry(entry)) { warnings.push(`${foodId} 的数据异常，已保留原值`); continue; }
    cache.foods[foodId] = entry;
    updated++;
  }
  cache.fetchedAt = nowIso;
  saveCache(cache);
  applyCacheToFoods(cache);

  return {
    ok: true,
    updated,
    requested: batches.length,
    mappedCount: Object.keys(FDC_FOODS).length,
    warnings,
    message: `已从 USDA FoodData Central 同步 ${updated} 种食材（${requestsOk} 次批量请求），并缓存到本机。`,
    nutrition: publicSummary(),
  };
}

function validateApiKey(apiKey) {
  const clean = String(apiKey == null ? '' : apiKey).replace(/\s+/g, '').trim();
  if (!clean) throw store.httpError('请填写 USDA API Key', 400, 'USDA_KEY_EMPTY');
  if (clean.length < 8 || clean.length > 200 || !/^[A-Za-z0-9_-]+$/.test(clean)) {
    throw store.httpError('USDA API Key 格式看起来不正确（通常是一串字母和数字）', 400, 'USDA_KEY_FORMAT');
  }
  return clean;
}

function saveApiKey(apiKey) {
  const clean = validateApiKey(apiKey);
  saveSettings({ apiKey: clean });
}

function clearApiKey() {
  saveSettings({ apiKey: '' });
}

module.exports = {
  CACHE_FILE,
  SETTINGS_FILE,
  FDC_FOODS,
  init,
  publicNutrition,
  publicSummary,
  syncFromUsda,
  validateApiKey,
  saveApiKey,
  clearApiKey,
  loadSettings,
  loadCache,
};
