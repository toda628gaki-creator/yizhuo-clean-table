'use strict';

const { FOODS, OPTIONS, CATEGORY_ORDER } = require('./foods');

// 每人不高于 5 g 盐（中国居民膳食指南 / WHO 建议）；配餐按 4.5 g 反推每锅加盐量，给天然钠留余量。
const SALT_STANDARD = 5.0;
const SALT_LIMIT = 4.5;

const MEAL_KEYS = ['breakfast', 'lunch', 'dinner'];
const MEAL_INFO = {
  breakfast: { name: '早餐', time: '07:30', intro: '一碗搞定，不额外加糖' },
  lunch: { name: '午餐', time: '12:00', intro: '一锅主菜 + 一份主食，全家同做' },
  dinner: { name: '晚餐', time: '18:30', intro: '少油清蒸或快炒，睡前更轻松' },
};

// 三餐的蛋白 / 碳水 / 脂肪分配比例（每餐分别加总为 100%）。
// 早餐蛋白略低、午餐承担主力，晚餐温和收尾；比例只影响每餐吃什么，不影响全天总量。
const MEAL_SHARES = {
  breakfast: { p: 0.24, c: 0.30, f: 0.22 },
  lunch: { p: 0.40, c: 0.38, f: 0.40 },
  dinner: { p: 0.36, c: 0.32, f: 0.38 },
};

const SWAPPABLE_SLOTS = [
  'breakfast.protein', 'breakfast.carb', 'breakfast.fat',
  'lunch.protein', 'lunch.carb', 'lunch.veg1', 'lunch.veg2',
  'dinner.protein', 'dinner.carb', 'dinner.veg1', 'dinner.veg2',
];

const DISH_DEFS = {
  breakfast: [
    { id: 'breakfast-bowl', kindLabel: '一碗搞定', saltBearing: false, key: 'bowl' },
  ],
  lunch: [
    { id: 'lunch-main', kindLabel: '一锅主菜', saltBearing: true, key: 'main' },
    { id: 'lunch-staple', kindLabel: '主食', saltBearing: false, key: 'staple' },
  ],
  dinner: [
    { id: 'dinner-main', kindLabel: '一锅主菜', saltBearing: true, key: 'main' },
    { id: 'dinner-staple', kindLabel: '主食', saltBearing: false, key: 'staple' },
  ],
};

const MAIN_METHODS = {
  chicken_breast: '香煎',
  chicken_thigh: '香煎',
  shrimp: '白灼',
  sea_bass: '清蒸',
  cod: '清蒸',
  tilapia: '清蒸',
  salmon: '香煎',
  lean_beef: '黑椒',
  pork_tenderloin: '黑椒',
  tuna_water: '凉拌',
};

const STAPLE_TITLES = {
  rice: '白米饭',
  brown_rice: '糙米饭',
  quinoa: '藜麦饭',
  sweet_potato: '蒸红薯',
  corn: '水煮甜玉米',
  potato: '蒸土豆',
  buckwheat_noodles: '水煮荞麦面',
  whole_wheat_pasta: '全麦意面',
  millet: '小米饭',
  barley: '大麦仁饭',
  chickpeas: '煮鹰嘴豆',
  lentils: '煮小扁豆',
  taro: '蒸芋头',
};

const TEMPLATES = [
  {
    id: 'classic',
    name: '经典净食日',
    tagline: '香煎鸡胸 · 清蒸鲈鱼 · 酸奶燕麦碗',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'walnut' },
    lunch: { protein: 'chicken_breast', carb: 'rice', veg1: 'broccoli', veg2: 'carrot' },
    dinner: { protein: 'sea_bass', carb: 'sweet_potato', veg1: 'spinach', veg2: 'mushroom' },
  },
  {
    id: 'sea',
    name: '轻盈海味日',
    tagline: '白灼虾仁 · 清蒸鳕鱼 · 藜麦糙米',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'almond' },
    lunch: { protein: 'shrimp', carb: 'brown_rice', veg1: 'asparagus', veg2: 'bell_pepper' },
    dinner: { protein: 'cod', carb: 'quinoa', veg1: 'bok_choy', veg2: 'tomato' },
  },
  {
    id: 'warm',
    name: '中式暖食日',
    tagline: '黑椒牛里脊 · 香煎鸡胸 · 红薯米饭',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'walnut' },
    lunch: { protein: 'lean_beef', carb: 'rice', veg1: 'tomato', veg2: 'onion' },
    dinner: { protein: 'chicken_breast', carb: 'sweet_potato', veg1: 'spinach', veg2: 'mushroom' },
  },
  {
    id: 'poultry',
    name: '高纤禽肉日',
    tagline: '香煎鸡胸 · 白灼虾仁 · 藜麦甜玉米',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'whole_wheat_toast', fat: 'almond' },
    lunch: { protein: 'chicken_breast', carb: 'quinoa', veg1: 'broccoli', veg2: 'bell_pepper' },
    dinner: { protein: 'shrimp', carb: 'corn', veg1: 'asparagus', veg2: 'mushroom' },
  },
  {
    id: 'surf',
    name: '鱼虾交替日',
    tagline: '清蒸鲈鱼 · 白灼虾仁 · 糙米红薯',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'walnut' },
    lunch: { protein: 'sea_bass', carb: 'brown_rice', veg1: 'green_beans', veg2: 'carrot' },
    dinner: { protein: 'shrimp', carb: 'sweet_potato', veg1: 'spinach', veg2: 'tomato' },
  },
  {
    id: 'fiber',
    name: '谷薯换新日',
    tagline: '香煎鸡胸 · 黑椒牛里脊 · 荞麦面土豆',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'whole_wheat_toast', fat: 'almond' },
    lunch: { protein: 'chicken_breast', carb: 'buckwheat_noodles', veg1: 'cucumber', veg2: 'carrot' },
    dinner: { protein: 'lean_beef', carb: 'potato', veg1: 'broccoli', veg2: 'mushroom' },
  },
  {
    id: 'harvest',
    name: '谷物丰收日',
    tagline: '香煎鸡腿肉 · 清蒸罗非鱼 · 小米芋头',
    source: 'local',
    note: '',
    breakfast: { protein: 'skyr', carb: 'whole_wheat_english_muffin', fat: 'pistachio' },
    lunch: { protein: 'chicken_thigh', carb: 'millet', veg1: 'cauliflower', veg2: 'okra' },
    dinner: { protein: 'tilapia', carb: 'taro', veg1: 'cabbage', veg2: 'water_spinach' },
  },
  {
    id: 'meatveg',
    name: '荤素轻食日',
    tagline: '黑椒猪里脊 · 全麦意面 · 香煎鸡胸配鹰嘴豆',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'whole_wheat_bagel', fat: 'walnut' },
    lunch: { protein: 'pork_tenderloin', carb: 'whole_wheat_pasta', veg1: 'tomato', veg2: 'zucchini' },
    dinner: { protein: 'chicken_breast', carb: 'chickpeas', veg1: 'red_cabbage', veg2: 'green_peas' },
  },
  {
    id: 'legume',
    name: '豆谷清盘日',
    tagline: '凉拌金枪鱼 · 小扁豆 · 大麦仁配胡萝卜',
    source: 'local',
    note: '',
    breakfast: { protein: 'egg_white', carb: 'oats', fat: 'cashew' },
    lunch: { protein: 'tuna_water', carb: 'lentils', veg1: 'lettuce', veg2: 'cucumber' },
    dinner: { protein: 'lean_beef', carb: 'barley', veg1: 'carrot', veg2: 'snow_peas' },
  },
  {
    id: 'veggie',
    name: '时蔬鲜味日',
    tagline: '清蒸鲈鱼 · 白灼虾仁 · 土豆甜玉米',
    source: 'local',
    note: '',
    breakfast: { protein: 'skyr', carb: 'whole_wheat_toast', fat: 'avocado' },
    lunch: { protein: 'sea_bass', carb: 'potato', veg1: 'winter_melon', veg2: 'oyster_mushroom' },
    dinner: { protein: 'shrimp', carb: 'corn', veg1: 'bitter_melon', veg2: 'enoki' },
  },
  {
    id: 'washoku_salmon',
    name: '和风鲑鱼日',
    tagline: '香煎三文鱼 · 味噌鸡胸荞麦面 · 豆腐',
    source: 'local',
    note: '',
    breakfast: { protein: 'greek_yogurt', carb: 'oats', fat: 'walnut' },
    lunch: { protein: 'salmon', carb: 'brown_rice', veg1: 'bok_choy', veg2: 'enoki' },
    dinner: { protein: 'chicken_breast', carb: 'buckwheat_noodles', veg1: 'spinach', veg2: 'mushroom' },
    extras: {
      lunch: [
        { foodId: 'low_sodium_soy_sauce', grams: 5 },
        { foodId: 'rice_vinegar', grams: 4 },
      ],
      dinner: [
        { foodId: 'firm_tofu', grams: 30 },
        { foodId: 'miso', grams: 5 },
        { foodId: 'rice_vinegar', grams: 4 },
      ],
    },
  },
  {
    id: 'washoku_tofu',
    name: '和风豆腐日',
    tagline: '味噌鳕鱼豆腐饭 · 和风虾仁荞麦面 · 毛豆',
    source: 'local',
    note: '',
    breakfast: { protein: 'skyr', carb: 'whole_wheat_toast', fat: 'avocado' },
    lunch: { protein: 'cod', carb: 'rice', veg1: 'cabbage', veg2: 'carrot' },
    dinner: { protein: 'shrimp', carb: 'buckwheat_noodles', veg1: 'spinach', veg2: 'mushroom' },
    extras: {
      lunch: [
        { foodId: 'firm_tofu', grams: 40 },
        { foodId: 'miso', grams: 5 },
        { foodId: 'rice_vinegar', grams: 4 },
      ],
      dinner: [
        { foodId: 'edamame', grams: 30 },
        { foodId: 'low_sodium_soy_sauce', grams: 5 },
        { foodId: 'rice_vinegar', grams: 4 },
      ],
    },
  },
];

const TEMPLATE_MAP = new Map(TEMPLATES.map((t) => [t.id, t]));

class PlanError extends Error {
  constructor(message, code = 'PLAN_ERROR', details = null) {
    super(message);
    this.name = 'PlanError';
    this.code = code;
    this.details = details;
  }
}

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

function roundTo5(n) {
  return Math.round(n / 5) * 5;
}

function fmt1(n) {
  return (Math.round((Number(n) + Number.EPSILON) * 10) / 10).toFixed(1);
}

function fmtInt(n) {
  return String(Math.round(n));
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

function parseDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new PlanError('日期格式应为 YYYY-MM-DD', 'BAD_DATE');
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new PlanError('这个日期不存在', 'BAD_DATE');
  }
  return { y, m, d, dt };
}

function weekdayOf(dateStr) {
  const { dt } = parseDate(dateStr);
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getUTCDay()];
}

function dayNumber(dateStr) {
  const { dt } = parseDate(dateStr);
  return Math.floor(dt.getTime() / 86400000);
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function foodKcalPer100(food) {
  if (Number.isFinite(food.kcal)) return food.kcal;
  return 4 * food.p + 4 * food.c + 9 * food.f;
}

function foodKcal(foodId, grams) {
  const f = FOODS[foodId];
  return foodKcalPer100(f) * (grams / 100);
}

function foodMacros(foodId, grams) {
  const f = FOODS[foodId];
  const k = grams / 100;
  return { p: f.p * k, c: f.c * k, f: f.f * k, kcal: foodKcalPer100(f) * k };
}

function addMacros(a, b) {
  return { p: a.p + b.p, c: a.c + b.c, f: a.f + b.f };
}

function macrosToOut(m) {
  const fallbackKcal = 4 * m.p + 4 * m.c + 9 * m.f;
  return {
    protein: round1(m.p),
    carbs: round1(m.c),
    fat: round1(m.f),
    kcal: Math.round(Number.isFinite(m.kcal) ? m.kcal : fallbackKcal),
  };
}

// ---------------------------------------------------------------------------
// 模板与替换
// ---------------------------------------------------------------------------

function getTemplates() {
  return clone(TEMPLATES);
}

function getTemplate(id) {
  const t = TEMPLATE_MAP.get(id);
  return t ? clone(t) : null;
}

function defaultTemplateId(dateStr) {
  const n = dayNumber(dateStr);
  const idx = ((n % TEMPLATES.length) + TEMPLATES.length) % TEMPLATES.length;
  return TEMPLATES[idx].id;
}

function defaultBlueprintForDate(dateStr) {
  return getTemplate(defaultTemplateId(dateStr));
}

function allowedForSlot(slot) {
  const [meal, key] = String(slot || '').split('.');
  if (meal === 'breakfast') {
    if (key === 'protein') return OPTIONS.breakfastProtein;
    if (key === 'carb') return OPTIONS.breakfastCarb;
    if (key === 'fat') return OPTIONS.breakfastFat;
  }
  if (meal === 'lunch' || meal === 'dinner') {
    if (key === 'protein') return OPTIONS.mainProtein;
    if (key === 'carb') return OPTIONS.mainCarb;
    if (key === 'veg1' || key === 'veg2') return OPTIONS.veg;
  }
  return [];
}

function getSlotValue(bp, slot) {
  const [meal, key] = slot.split('.');
  return bp[meal] ? bp[meal][key] : undefined;
}

function setSlotValue(bp, slot, value) {
  const [meal, key] = slot.split('.');
  bp[meal][key] = value;
}

function validateBlueprint(bp) {
  if (!bp || typeof bp !== 'object') throw new PlanError('菜单格式不正确', 'INVALID_BLUEPRINT');
  for (const meal of ['breakfast', 'lunch', 'dinner']) {
    if (!bp[meal] || typeof bp[meal] !== 'object') {
      throw new PlanError(`菜单缺少 ${meal}`, 'INVALID_BLUEPRINT');
    }
  }
  for (const slot of SWAPPABLE_SLOTS) {
    const val = getSlotValue(bp, slot);
    const allowed = allowedForSlot(slot);
    if (!allowed.includes(val)) {
      throw new PlanError(`菜单里的食材不在可选范围内：${slot}`, 'INVALID_BLUEPRINT', { slot, val });
    }
  }
  for (const meal of ['lunch', 'dinner']) {
    if (bp[meal].veg1 === bp[meal].veg2) {
      throw new PlanError('同一餐的两样配菜不能重复，换一种蔬菜试试', 'DUPLICATE_VEG', { meal });
    }
  }
  if (bp.extras !== undefined) {
    if (!bp.extras || typeof bp.extras !== 'object' || Array.isArray(bp.extras)) {
      throw new PlanError('固定加料格式不正确', 'INVALID_EXTRAS');
    }
    for (const [meal, list] of Object.entries(bp.extras)) {
      if (meal !== 'lunch' && meal !== 'dinner') {
        throw new PlanError('固定加料只能放在午餐或晚餐', 'INVALID_EXTRAS', { meal });
      }
      if (!Array.isArray(list)) throw new PlanError('固定加料格式不正确', 'INVALID_EXTRAS', { meal });
      const seen = new Set();
      for (const item of list) {
        const grams = Number(item && item.grams);
        if (!item || typeof item !== 'object' || !Number.isFinite(grams) || grams <= 0 || grams > 500) {
          throw new PlanError('固定加料克数不正确', 'INVALID_EXTRAS', { meal, item });
        }
        if (!FOODS[item.foodId] || item.foodId === 'salt' || seen.has(item.foodId)) {
          throw new PlanError('固定加料食材不在食材库或重复', 'INVALID_EXTRAS', { meal, foodId: item.foodId });
        }
        seen.add(item.foodId);
      }
    }
  }
  return true;
}

function applySwaps(blueprint, swaps) {
  const next = clone(blueprint);
  for (const [slot, foodId] of Object.entries(swaps || {})) {
    if (!SWAPPABLE_SLOTS.includes(slot)) {
      throw new PlanError('这个食材不能直接替换', 'BAD_SLOT', { slot });
    }
    const allowed = allowedForSlot(slot);
    if (!allowed.includes(foodId)) {
      const f = FOODS[foodId];
      throw new PlanError(`「${f ? f.name : foodId}」不能替换到这个位置`, 'BAD_REPLACEMENT', { slot, foodId });
    }
    setSlotValue(next, slot, foodId);
  }
  validateBlueprint(next);
  return next;
}

function getSlotCandidates(blueprint, slot) {
  if (!SWAPPABLE_SLOTS.includes(slot)) return [];
  const [meal, key] = slot.split('.');
  const current = getSlotValue(blueprint, slot);
  const otherVeg = (key === 'veg1') ? blueprint[meal].veg2 : (key === 'veg2') ? blueprint[meal].veg1 : null;
  return allowedForSlot(slot)
    .filter((id) => id !== current && id !== otherVeg)
    .map((id) => {
      const f = FOODS[id];
      return { id, name: f.name, short: f.short, note: f.note, p: f.p, c: f.c, f: f.f };
    });
}

function normalizeAiBlueprint(raw, fallback = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const bp = {
    id: 'ai',
    name: String(source.name || fallback.name || 'AI 定制日').replace(/\s+/g, ' ').trim().slice(0, 14) || 'AI 定制日',
    tagline: String(source.tagline || fallback.tagline || '按家人口味定制的清洁菜单').replace(/\s+/g, ' ').trim().slice(0, 40) || '按家人口味定制的清洁菜单',
    source: 'ai',
    note: String(source.note || '').replace(/\s+/g, ' ').trim().slice(0, 90),
    breakfast: {
      protein: String(source.breakfast && source.breakfast.protein || ''),
      carb: String(source.breakfast && source.breakfast.carb || ''),
      fat: String(source.breakfast && source.breakfast.fat || ''),
    },
    lunch: {
      protein: String(source.lunch && source.lunch.protein || ''),
      carb: String(source.lunch && source.lunch.carb || ''),
      veg1: String(source.lunch && source.lunch.veg1 || ''),
      veg2: String(source.lunch && source.lunch.veg2 || ''),
    },
    dinner: {
      protein: String(source.dinner && source.dinner.protein || ''),
      carb: String(source.dinner && source.dinner.carb || ''),
      veg1: String(source.dinner && source.dinner.veg1 || ''),
      veg2: String(source.dinner && source.dinner.veg2 || ''),
    },
  };
  validateBlueprint(bp);
  if (bp.lunch.protein === bp.dinner.protein) {
    throw new PlanError('AI 菜单的午餐和晚餐选了同一种蛋白，请换一种', 'DUPLICATE_PROTEIN');
  }
  if (bp.lunch.carb === bp.dinner.carb) {
    throw new PlanError('AI 菜单的午餐和晚餐选了同一种主食，请换一种', 'DUPLICATE_CARB');
  }
  return bp;
}

// ---------------------------------------------------------------------------
// 线性方程与个人份量
// ---------------------------------------------------------------------------

function solve3(A, b) {
  // A: 3x3, b: length 3. Gaussian elimination with partial pivoting.
  const M = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];
  for (let i = 0; i < 3; i++) {
    let piv = i;
    for (let r = i + 1; r < 3; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    }
    if (Math.abs(M[piv][i]) < 1e-10) return null;
    [M[i], M[piv]] = [M[piv], M[i]];
    const d = M[i][i];
    for (let j = i; j < 4; j++) M[i][j] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let j = i; j < 4; j++) M[r][j] -= factor * M[i][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

function vegGrams(foodId, weight) {
  const f = FOODS[foodId];
  const base = (f && f.base) || 100;
  const factor = clamp(weight / 70, 0.7, 1.45);
  return Math.max(40, roundTo5(base * factor));
}

function bestRound(x, vars, fixedItems, target) {
  // 对三个变量分别尝试 floor / ceil，选误差最小的整数克数组合。
  const opts = x.map((val) => {
    const lo = Math.max(0, Math.floor(val + 1e-9));
    const hi = Math.max(0, Math.ceil(val - 1e-9));
    return [...new Set([lo, hi])];
  });
  const fixedMac = { p: 0, c: 0, f: 0 };
  for (const it of fixedItems) {
    const m = foodMacros(it.foodId, it.grams);
    fixedMac.p += m.p; fixedMac.c += m.c; fixedMac.f += m.f;
  }
  let best = null;
  for (const a of opts[0]) {
    for (const b of opts[1]) {
      for (const c of opts[2]) {
        const grams = [a, b, c];
        const mac = { ...fixedMac };
        let ok = true;
        for (let i = 0; i < 3; i++) {
          const g = grams[i];
          if (!Number.isFinite(g) || g < 0) { ok = false; break; }
          const m = foodMacros(vars[i].foodId, g);
          mac.p += m.p; mac.c += m.c; mac.f += m.f;
        }
        if (!ok) continue;
        const err = Math.pow(mac.p - target.p, 2)
          + Math.pow(mac.c - target.c, 2)
          + 0.8 * Math.pow(mac.f - target.f, 2);
        if (!best || err < best.err) best = { grams, err, mac };
      }
    }
  }
  return best;
}

function solveMemberRaw(member, bp) {
  const weight = Number(member.weight);
  const training = Boolean(member.training);
  const mult = training ? 2.0 : 1.5;
  const targets = {
    protein: round1(mult * weight),
    carbs: round1(mult * weight),
    fat: training ? 50 : 40,
    multiplier: mult,
    saltLimit: SALT_LIMIT,
  };
  targets.kcal = Math.round(4 * targets.protein + 4 * targets.carbs + 9 * targets.fat);

  const day = { p: targets.protein, c: targets.carbs, f: targets.fat };
  const mealsRaw = {};
  let dayActual = { p: 0, c: 0, f: 0, kcal: 0 };
  let saltBaseGrams = 0;

  for (const mealKey of MEAL_KEYS) {
    const share = MEAL_SHARES[mealKey];
    const mealTarget = { p: day.p * share.p, c: day.c * share.c, f: day.f * share.f };

    let vars;
    let fixedItems;
    if (mealKey === 'breakfast') {
      vars = [
        { slot: 'breakfast.protein', foodId: bp.breakfast.protein },
        { slot: 'breakfast.carb', foodId: bp.breakfast.carb },
        { slot: 'breakfast.fat', foodId: bp.breakfast.fat },
      ];
      fixedItems = [];
    } else {
      const m = bp[mealKey];
      fixedItems = [
        { slot: `${mealKey}.veg1`, foodId: m.veg1, grams: vegGrams(m.veg1, weight) },
        { slot: `${mealKey}.veg2`, foodId: m.veg2, grams: vegGrams(m.veg2, weight) },
      ];
      vars = [
        { slot: `${mealKey}.protein`, foodId: m.protein },
        { slot: `${mealKey}.carb`, foodId: m.carb },
        { slot: `${mealKey}.fat`, foodId: 'olive_oil' },
      ];
      for (const extra of (bp.extras && bp.extras[mealKey]) || []) {
        fixedItems.push({ slot: `${mealKey}.extra.${extra.foodId}`, foodId: extra.foodId, grams: extra.grams });
      }
    }

    const residual = { ...mealTarget };
    for (const it of fixedItems) {
      const m = foodMacros(it.foodId, it.grams);
      residual.p -= m.p; residual.c -= m.c; residual.f -= m.f;
    }
    const A = [0, 1, 2].map((macroIdx) => vars.map((v) => {
      const f = FOODS[v.foodId];
      return [f.p, f.c, f.f][macroIdx] / 100;
    }));
    const x = solve3(A, [residual.p, residual.c, residual.f]);
    if (!x || x.some((v) => !Number.isFinite(v))) {
      throw new PlanError('这组食材在当前的体重组合下无法配平，请换一套菜单或食材', 'SOLVE_FAILED', { mealKey });
    }

    // 体重较大时，蛋白/主食自带的脂肪可能刚好覆盖本餐脂肪份额，解出的油量为很小的负数
    // （例如 -0.3 g，相当于本餐脂肪只超出不到 0.3 g）。此时把额外烹调油设为 0 即可；
    // 使用 USDA 数据后，牛里脊等瘦肉按真实脂肪计，在体重很大（约 120 kg 以上）且训练日时，单靠肉和大米自带的脂肪就可能略超本餐脂肪份额。
    // 这时不把油算成负数，而是把额外烹调油设为 0，并在“实际值”里如实显示多出的几克脂肪。
    const fatRaw = x[2];
    if (fatRaw < 0.5) {
      if (fatRaw >= -10.0) x[2] = 0;
    }
    const limits = mealKey === 'breakfast'
      ? { protein: [20, 950], carb: [3, 180], fat: [0, 120] }
      : { protein: [20, 1000], carb: [5, 700], fat: [0, 60] };
    if (x[0] < limits.protein[0] || x[0] > limits.protein[1]
      || x[1] < limits.carb[0] || x[1] > limits.carb[1]
      || x[2] < limits.fat[0] || x[2] > limits.fat[1]) {
      throw new PlanError('这组食材在当前的体重组合下份量不合理，请换一套菜单或食材', 'OUT_OF_RANGE', { mealKey, x });
    }

    const rounded = bestRound(x, vars, fixedItems, mealTarget);
    if (!rounded) throw new PlanError('份量取整失败，请换一套菜单', 'ROUND_FAILED', { mealKey });

    const varItems = vars.map((v, idx) => ({ slot: v.slot, foodId: v.foodId, grams: rounded.grams[idx] }));
    const actual = { p: rounded.mac.p, c: rounded.mac.c, f: rounded.mac.f };
    const actualItems = fixedItems.concat(varItems);
    const gramsTotal = actualItems.reduce((s, it) => s + it.grams, 0);
    const actualKcal = actualItems.reduce((s, it) => s + foodKcal(it.foodId, it.grams), 0);
    dayActual.p += actual.p; dayActual.c += actual.c; dayActual.f += actual.f; dayActual.kcal += actualKcal;

    let dishes;
    if (mealKey === 'breakfast') {
      dishes = {
        'breakfast-bowl': varItems,
      };
    } else {
      const mainItems = [varItems[0], ...fixedItems, varItems[2]];
      const stapleItems = [varItems[1]];
      dishes = {
        [`${mealKey}-main`]: mainItems,
        [`${mealKey}-staple`]: stapleItems,
      };
      saltBaseGrams += mainItems.reduce((s, it) => s + it.grams, 0);
    }

    mealsRaw[mealKey] = {
      dishes,
      actual: { p: actual.p, c: actual.c, f: actual.f, kcal: actualKcal, grams: gramsTotal },
    };
  }

  return {
    member,
    targets,
    mealsRaw,
    actual: { p: dayActual.p, c: dayActual.c, f: dayActual.f, kcal: dayActual.kcal },
    saltBaseGrams,
  };
}

// ---------------------------------------------------------------------------
// 菜名与做法
// ---------------------------------------------------------------------------

function breakfastDishName(bp) {
  const protein = FOODS[bp.breakfast.protein];
  const carbTitles = {
    whole_wheat_toast: '全麦吐司',
    whole_wheat_bagel: '全麦贝果',
    whole_wheat_english_muffin: '全麦松饼',
  };
  if (carbTitles[bp.breakfast.carb]) return `${carbTitles[bp.breakfast.carb]}配${protein.short}`;
  return `${protein.short}燕麦碗`;
}

function mainDishName(bp, mealKey) {
  const m = bp[mealKey];
  const method = MAIN_METHODS[m.protein] || '香煎';
  const protein = FOODS[m.protein].short;
  const v1 = FOODS[m.veg1].short;
  const v2 = FOODS[m.veg2].short;
  return `${method}${protein}配${v1}、${v2}`;
}

function stapleDishName(carbId) {
  return STAPLE_TITLES[carbId] || FOODS[carbId].short;
}

function breakfastFatPhrase(fatId) {
  const fat = FOODS[fatId];
  if (fatId === 'avocado') return '配牛油果片（去皮去核后称重）';
  if (fatId === 'chia_seed') return '撒上奇亚籽';
  return `撒上${fat.short}碎`;
}

function breakfastSteps(bp) {
  const proteinId = bp.breakfast.protein;
  const protein = FOODS[proteinId];
  const carbId = bp.breakfast.carb;
  const fatPhrase = breakfastFatPhrase(bp.breakfast.fat);
  if (carbId === 'oats') {
    if (proteinId === 'egg_white') {
      return [
        '燕麦片加少量水，小火煮 5 分钟至浓稠；倒入蛋清搅散，继续煮至凝固。',
        `盛碗后${fatPhrase}即可；不额外加糖、不加盐。`,
      ];
    }
    return [
      '燕麦片加少量温水拌匀，静置 5 分钟至软化。',
      `拌入${protein.name}，${fatPhrase}即可；不额外加糖。`,
    ];
  }
  const carbNames = {
    whole_wheat_toast: '全麦吐司',
    whole_wheat_bagel: '全麦贝果',
    whole_wheat_english_muffin: '全麦松饼',
  };
  const carbName = carbNames[carbId] || FOODS[carbId].short;
  const toastLine = carbId === 'whole_wheat_bagel'
    ? '全麦贝果对半切开，放入烤箱或干锅烘热。'
    : (carbId === 'whole_wheat_english_muffin'
      ? '全麦松饼对半切开，放入烤箱或干锅烘热。'
      : '全麦吐司放入烤箱或干锅，烘到表面微脆。');
  if (proteinId === 'egg_white') {
    return [
      toastLine,
      '蛋清加少许黑胡椒搅匀，不粘锅小火煎成嫩蛋清（或水煮后切块）。',
      `把蛋清夹入${carbName}（或铺在上面），${fatPhrase}即可；不额外加糖。`,
    ];
  }
  return [
    toastLine,
    `抹上${protein.name}，${fatPhrase}即可；不额外加糖。`,
  ];
}

function mainDishStepsCore(bp, mealKey, familyGramsByFood, saltTotal) {
  const m = bp[mealKey];
  const v1 = FOODS[m.veg1].short;
  const v2 = FOODS[m.veg2].short;
  const oilG = Math.round(familyGramsByFood.olive_oil || 0);
  const oil = fmtInt(oilG);
  const salt = fmt1(saltTotal);
  const p = m.protein;

  if (p === 'chicken_breast') {
    return [
      '鸡胸肉切薄片，用少许黑胡椒抓匀；' + v1 + '、' + v2 + ' 洗净切好。',
      v1 + '、' + v2 + ' 沸水焯 1 分钟捞出；' + (oilG > 0 ? '不粘锅倒入橄榄油（全家 ' + oil + ' g）' : '不粘锅烧热') + '，中火把鸡胸两面煎熟。',
      '把蔬菜下锅与鸡胸翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  if (p === 'shrimp') {
    return [
      '虾仁去虾线、吸干水分；' + v1 + '、' + v2 + ' 切段或切块。',
      '沸水焯 ' + v1 + '、' + v2 + ' 1 分钟捞出；擦干锅，' + (oilG > 0 ? '倒入橄榄油（全家 ' + oil + ' g）' : '不粘锅烧热') + '，中火滑炒虾仁至变色。',
      '下蔬菜翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  if (p === 'chicken_thigh') {
    return [
      '鸡腿肉切块或切条，用少许黑胡椒抓匀；' + v1 + '、' + v2 + ' 洗净切好。',
      v1 + '、' + v2 + ' 沸水焯 1 分钟捞出；' + (oilG > 0 ? '不粘锅倒入橄榄油（全家 ' + oil + ' g）' : '不粘锅烧热') + '，中火把鸡腿肉煎至两面金黄、内部熟透。',
      '把蔬菜下锅与鸡腿肉翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  if (p === 'sea_bass' || p === 'cod' || p === 'tilapia') {
    const fish = FOODS[p].short;
    const steam = p === 'sea_bass' ? '水开后大火蒸 8–10 分钟' : '水开后大火蒸 6–8 分钟';
    const oilPhrase = oilG > 0 ? '连同橄榄油（全家 ' + oil + ' g）均匀淋在鱼和菜上' : '不加额外烹调油，直接淋在鱼和菜上';
    return [
      fish + '擦干，铺上姜片；' + v1 + '、' + v2 + ' 洗净切好。',
      steam + '；' + v1 + '、' + v2 + ' 另起锅焯熟' + (oilG > 0 ? '或少油炒熟' : '') + '，沥干。',
      '倒掉蒸盘里的水，把鱼和配菜摆在一起；食盐 ' + salt + ' g 用 2 勺温水化开，' + oilPhrase + '。',
    ];
  }
  if (p === 'salmon') {
    return [
      '三文鱼擦干，撒少许黑胡椒；' + v1 + '、' + v2 + ' 洗净切好。',
      (oilG > 0 ? '不粘锅倒入橄榄油（全家 ' + oil + ' g）' : '不粘锅烧热') + '，中火把三文鱼两面煎至金黄、中心不透明（约 63°C）或能轻松拨开。',
      '把蔬菜下锅与三文鱼翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  if (p === 'tuna_water') {
    const oilLine = oilG > 0 ? '倒入橄榄油（全家 ' + oil + ' g）' : '不加额外烹调油';
    return [
      '金枪鱼罐头沥干水分，按分餐表称好；' + v1 + '、' + v2 + ' 洗净切好。',
      v1 + '、' + v2 + ' 沸水焯 1 分钟捞出、沥干放凉。',
      '把金枪鱼和蔬菜拌匀，' + oilLine + '，加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  if (p === 'pork_tenderloin') {
    const half = fmtInt(Math.max(1, Math.round(oilG / 2)));
    return [
      '猪里脊逆纹切薄片，用少许黑胡椒抓匀；' + v1 + '、' + v2 + ' 切块。',
      oilG > 0
        ? '不粘锅倒入一半橄榄油（约 ' + half + ' g），大火把猪里脊炒至变色盛出；原锅倒入剩余橄榄油，炒软 ' + v1 + '、' + v2 + '。'
        : '不粘锅烧热，大火把猪里脊炒至变色盛出；原锅把 ' + v1 + '、' + v2 + ' 炒软。',
      '倒回猪里脊翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
    ];
  }
  // lean_beef
  const half = fmtInt(Math.max(1, Math.round(oilG / 2)));
  return [
    '牛里脊逆纹切薄片，用少许黑胡椒抓匀；' + v1 + '、' + v2 + ' 切块。',
    oilG > 0
      ? '不粘锅倒入一半橄榄油（约 ' + half + ' g），大火把牛肉炒至变色盛出；原锅倒入剩余橄榄油，炒软 ' + v1 + '、' + v2 + '。'
      : '不粘锅烧热，大火把牛肉炒至变色盛出；原锅把 ' + v1 + '、' + v2 + ' 炒软。',
    '倒回牛肉翻匀，起锅前加入本锅食盐 ' + salt + ' g 拌匀，再按分餐表分餐。',
  ];
}

function mainDishSteps(bp, mealKey, familyGramsByFood, saltTotal) {
  const steps = mainDishStepsCore(bp, mealKey, familyGramsByFood, saltTotal);
  const extras = (bp.extras && bp.extras[mealKey]) || [];
  if (!extras.length) return steps;
  const sideSteps = [];
  if (extras.some((item) => item.foodId === 'firm_tofu')) {
    sideSteps.push('北豆腐 ' + fmtInt(familyGramsByFood.firm_tofu) + ' g 切小块，用厨房纸吸干，沸水焯 30 秒去豆腥');
  }
  if (extras.some((item) => item.foodId === 'edamame')) {
    sideSteps.push('毛豆仁 ' + fmtInt(familyGramsByFood.edamame) + ' g 沸水煮 5–6 分钟，沥干');
  }
  if (sideSteps.length) steps.push('搭配：' + sideSteps.join('；') + '。');
  const seasoningBits = [];
  if (extras.some((item) => item.foodId === 'low_sodium_soy_sauce')) {
    seasoningBits.push('低钠酱油 ' + fmtInt(familyGramsByFood.low_sodium_soy_sauce) + ' g');
  }
  if (extras.some((item) => item.foodId === 'rice_vinegar')) {
    seasoningBits.push('米醋 ' + fmtInt(familyGramsByFood.rice_vinegar) + ' g');
  }
  if (extras.some((item) => item.foodId === 'miso')) {
    seasoningBits.push('味噌 ' + fmtInt(familyGramsByFood.miso) + ' g（先用少量温水化开）');
  }
  if (seasoningBits.length) {
    steps.push('起锅前加入' + seasoningBits.join('、') + '，翻匀后按分餐表分餐。');
  }
  return steps;
}

function stapleSteps(carbId) {
  if (carbId === 'rice') return ['大米淘洗 2 遍，按全家总生重加水（米水约 1:1.2）蒸熟；按分餐表的生重比例盛出。'];
  if (carbId === 'brown_rice') return ['糙米提前浸泡 2 小时，淘洗后按全家总生重加水蒸熟；按分餐表的生重比例盛出。'];
  if (carbId === 'quinoa') return ['藜麦淘洗至水清，按全家总生重加水（约 1:1.5）煮沸后转小火 12–15 分钟至开花；按分餐表的生重比例盛出。'];
  if (carbId === 'sweet_potato') return ['红薯去皮切块，上锅蒸 15–20 分钟至软；按分餐表称重分餐。'];
  if (carbId === 'corn') return ['甜玉米按可食部生重备好，水开后煮 8–10 分钟；按分餐表分餐。'];
  if (carbId === 'potato') return ['土豆去皮切块，上锅蒸 15–20 分钟至软；按分餐表称重分餐。'];
  if (carbId === 'buckwheat_noodles') return ['荞麦面按全家总干重下沸水，煮 4–5 分钟，过凉水沥干；不加盐，按分餐表的生重比例分餐。'];
  if (carbId === 'whole_wheat_pasta') return ['全麦意面按全家总干重下沸水，按包装时间煮 8–12 分钟至弹牙，沥干；不加盐，按分餐表的生重比例分餐。'];
  if (carbId === 'millet') return ['小米淘洗 1–2 遍，按全家总干重加水（约 1:1.8）煮开后转小火 20 分钟至软；按分餐表的生重比例盛出。'];
  if (carbId === 'barley') return ['大麦仁提前浸泡 2 小时，淘洗后按全家总干重加水（约 1:2）煮 30–40 分钟至软；按分餐表的生重比例盛出。'];
  if (carbId === 'chickpeas') return ['鹰嘴豆提前浸泡 8–12 小时，换水后按全家总干重加水煮 30–40 分钟至软（高压锅更快）；按分餐表的生重比例分餐。'];
  if (carbId === 'lentils') return ['小扁豆淘洗后按全家总干重加水（约 1:2）煮 15–20 分钟至软，不用提前浸泡；按分餐表的生重比例分餐。'];
  if (carbId === 'taro') return ['芋头戴手套去皮切块，上锅蒸 15–20 分钟至软；按分餐表称重分餐。'];
  return ['按分餐表称重后煮熟，不额外加盐。'];
}

// ---------------------------------------------------------------------------
// 生成完整计划
// ---------------------------------------------------------------------------

function computePlan({ members, date, blueprint, meta = {}, revision = 0 }) {
  if (!Array.isArray(members) || members.length === 0) {
    throw new PlanError('至少需要一位家庭成员', 'NO_MEMBERS');
  }
  if (!blueprint) throw new PlanError('缺少菜单模板', 'NO_TEMPLATE');
  validateBlueprint(blueprint);

  const memberRaws = members.map((m) => solveMemberRaw(m, blueprint));

  // 食盐：共用一锅时按菜量比例分配。找出主菜总克数最大的人，使其刚好不超过 SALT_LIMIT。
  const maxSaltBase = Math.max(...memberRaws.map((r) => r.saltBaseGrams));
  const saltPerGram = maxSaltBase > 0 ? SALT_LIMIT / maxSaltBase : 0;
  const saltShare = (grams) => Math.floor((saltPerGram * grams + 1e-9) * 10) / 10;

  const memberById = new Map(memberRaws.map((r) => [r.member.id, r]));

  const mealsOut = MEAL_KEYS.map((mealKey) => {
    const defs = DISH_DEFS[mealKey];
    const dishes = defs.map((def) => {
      const firstRaw = memberRaws[0].mealsRaw[mealKey].dishes[def.id];
      const itemDefs = firstRaw.map((it) => ({ slot: it.slot, foodId: it.foodId }));
      const allItems = itemDefs.map((it) => {
        const byMember = {};
        let familyGrams = 0;
        for (const r of memberRaws) {
          const found = r.mealsRaw[mealKey].dishes[def.id].find((x) => x.slot === it.slot);
          const g = found ? found.grams : 0;
          byMember[r.member.id] = g;
          familyGrams += g;
        }
        const food = FOODS[it.foodId];
        return {
          slot: it.slot,
          foodId: it.foodId,
          name: food.name,
          short: food.short,
          note: food.note,
          category: food.category,
          role: food.role,
          tag: food.tag || null,
          cookedYield: food.cookedYield || null,
          familyGrams,
          byMember,
          swappable: SWAPPABLE_SLOTS.includes(it.slot),
          swapOptions: SWAPPABLE_SLOTS.includes(it.slot) ? getSlotCandidates(blueprint, it.slot) : undefined,
        };
      });

      const items = allItems.filter((it) => it.familyGrams > 0);
      const familyGramsByFood = {};
      for (const it of items) familyGramsByFood[it.foodId] = (familyGramsByFood[it.foodId] || 0) + it.familyGrams;
      const familyGrams = items.reduce((s, it) => s + it.familyGrams, 0);

      let saltTotal = 0;
      let saltByMember = null;
      if (def.saltBearing) {
        saltByMember = {};
        for (const r of memberRaws) {
          const grams = r.mealsRaw[mealKey].dishes[def.id].reduce((s, it) => s + it.grams, 0);
          saltByMember[r.member.id] = saltShare(grams);
        }
        saltTotal = round1(Object.values(saltByMember).reduce((s, value) => s + value, 0));
      }

      let name;
      let steps;
      if (def.key === 'bowl') {
        name = breakfastDishName(blueprint);
        steps = breakfastSteps(blueprint);
      } else if (def.key === 'main') {
        name = mainDishName(blueprint, mealKey);
        steps = mainDishSteps(blueprint, mealKey, familyGramsByFood, saltTotal);
      } else {
        const carbId = blueprint[mealKey].carb;
        name = stapleDishName(carbId);
        steps = stapleSteps(carbId);
      }

      return {
        id: def.id,
        name,
        kindLabel: def.kindLabel,
        saltBearing: def.saltBearing,
        saltTotal,
        saltByMember,
        familyGrams,
        items,
        steps,
      };
    });

    const memberTotals = {};
    for (const r of memberRaws) {
      const rawMeal = r.mealsRaw[mealKey];
      let salt = 0;
      for (const d of dishes) {
        if (d.saltBearing && d.saltByMember) salt += d.saltByMember[r.member.id];
      }
      memberTotals[r.member.id] = {
        ...macrosToOut(rawMeal.actual),
        grams: rawMeal.actual.grams,
        salt: round1(salt),
      };
    }

    return {
      key: mealKey,
      name: MEAL_INFO[mealKey].name,
      time: MEAL_INFO[mealKey].time,
      intro: MEAL_INFO[mealKey].intro,
      dishes,
      memberTotals,
    };
  });

  const membersOut = memberRaws.map((r) => {
    const m = r.member;
    const mealSummary = {};
    let salt = 0;
    for (const meal of mealsOut) {
      const mt = meal.memberTotals[m.id];
      mealSummary[meal.key] = mt;
      salt += mt.salt;
    }
    return {
      id: m.id,
      name: m.name,
      weight: Number(m.weight),
      training: Boolean(m.training),
      color: m.color || 'jade',
      weightUpdatedAt: m.weightUpdatedAt || null,
      targets: r.targets,
      actual: macrosToOut(r.actual),
      salt: round1(salt),
      saltByMeal: {
        breakfast: 0,
        lunch: mealSummary.lunch.salt,
        dinner: mealSummary.dinner.salt,
      },
      mealSummary,
    };
  });

  // 全家合计
  const familyTargets = { protein: 0, carbs: 0, fat: 0, kcal: 0 };
  const familyActual = { p: 0, c: 0, f: 0, kcal: 0 };
  let familySalt = 0;
  for (const r of memberRaws) {
    familyTargets.protein += r.targets.protein;
    familyTargets.carbs += r.targets.carbs;
    familyTargets.fat += r.targets.fat;
    familyTargets.kcal += r.targets.kcal;
    familyActual.p += r.actual.p; familyActual.c += r.actual.c; familyActual.f += r.actual.f; familyActual.kcal += r.actual.kcal;
  }
  for (const m of membersOut) familySalt += m.salt;
  const familyActualOut = macrosToOut(familyActual);
  familyTargets.protein = round1(familyTargets.protein);
  familyTargets.carbs = round1(familyTargets.carbs);
  familyTargets.fat = round1(familyTargets.fat);

  const byMeal = {};
  for (const meal of mealsOut) {
    let kcal = 0, protein = 0, carbs = 0, fat = 0, salt = 0;
    for (const m of membersOut) {
      const mt = meal.memberTotals[m.id];
      kcal += mt.kcal; protein += mt.protein; carbs += mt.carbs; fat += mt.fat; salt += mt.salt;
    }
    byMeal[meal.key] = { kcal: Math.round(kcal), protein: round1(protein), carbs: round1(carbs), fat: round1(fat), salt: round1(salt) };
  }

  // 采购清单
  const shopMap = new Map();
  for (const meal of mealsOut) {
    for (const dish of meal.dishes) {
      for (const it of dish.items) {
        if (!shopMap.has(it.foodId)) {
          const f = FOODS[it.foodId];
          shopMap.set(it.foodId, {
            foodId: it.foodId,
            name: f.name,
            short: f.short,
            category: f.category,
            tag: f.tag || null,
            grams: 0,
            note: f.note,
            cookedYield: f.cookedYield || null,
          });
        }
        shopMap.get(it.foodId).grams += it.familyGrams;
      }
    }
  }
  const saltTotalForFamily = round1(membersOut.reduce((s, m) => s + m.salt, 0));
  shopMap.set('salt', {
    foodId: 'salt',
    name: '食盐',
    short: '食盐',
    category: '调味',
    grams: saltTotalForFamily,
    note: '全家全天烹调用盐合计；按各餐做法里标注的「本锅食盐」分别加入',
    cookedYield: null,
  });

  const shopping = [...shopMap.values()].map((it) => ({
    ...it,
    grams: it.foodId === 'salt' ? round1(it.grams) : Math.round(it.grams),
  })).sort((a, b) => {
    const ca = CATEGORY_ORDER.indexOf(a.category);
    const cb = CATEGORY_ORDER.indexOf(b.category);
    if (ca !== cb) return ca - cb;
    return a.name.localeCompare(b.name, 'zh-Hans-CN');
  });

  const templateOut = {
    id: blueprint.id || 'custom',
    name: blueprint.name || '今日净食',
    tagline: blueprint.tagline || '',
    source: blueprint.source || meta.source || 'local',
    note: blueprint.note || '',
    breakfast: clone(blueprint.breakfast),
    lunch: clone(blueprint.lunch),
    dinner: clone(blueprint.dinner),
    swaps: clone(meta.swaps || {}),
    isCustom: Boolean(meta.isCustom),
  };

  return {
    date,
    weekday: weekdayOf(date),
    revision,
    template: templateOut,
    overrideSource: meta.overrideSource || 'default',
    saltInfo: {
      limitPerPerson: SALT_LIMIT,
      standard: SALT_STANDARD,
      per100g: Math.round(saltPerGram * 100 * 1000) / 1000,
    },
    members: membersOut,
    family: {
      targets: familyTargets,
      actual: familyActualOut,
      saltTotal: round1(familySalt),
      byMeal,
    },
    meals: mealsOut,
    shopping,
  };
}

module.exports = {
  PlanError,
  SALT_LIMIT,
  SALT_STANDARD,
  MEAL_KEYS,
  MEAL_INFO,
  MEAL_SHARES,
  SWAPPABLE_SLOTS,
  TEMPLATES,
  getTemplates,
  getTemplate,
  defaultTemplateId,
  defaultBlueprintForDate,
  allowedForSlot,
  getSlotValue,
  setSlotValue,
  validateBlueprint,
  applySwaps,
  getSlotCandidates,
  normalizeAiBlueprint,
  computePlan,
  weekdayOf,
  parseDate,
  dayNumber,
  round1,
};
