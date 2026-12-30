/* 一桌净食 · 前端逻辑（零依赖原生 JS） */
(function () {
  'use strict';

  function isShopChecked(checked, item) {
    return !!checked && checked[item.foodId] === item.grams;
  }
  function extractStepDuration(text) {
    const match = String(text || '').match(/(\d+(?:\.\d+)?)(?:\s*[–—~～至到-]\s*(\d+(?:\.\d+)?))?\s*(分钟|小时)/);
    if (!match) return null;
    const minutes = Math.max(1, Math.round(match[3] === '小时' ? Number(match[1]) * 60 : Number(match[1])));
    return { minutes, label: match[0].replace(/\s+/g, ' ').trim() };
  }
  function flattenCookSteps(meal) {
    if (meal && meal.aiRecipe && Array.isArray(meal.aiRecipe.dishes)) {
      return meal.aiRecipe.dishes.flatMap((dish) => (dish.steps || []).map((step) => ({
        text: step.text, dishName: dish.name, dish,
        heat: step.heat || null, timerSeconds: step.timerSeconds || null, doneCue: step.doneCue || '',
      })));
    }
    return (meal && meal.dishes || []).flatMap((dish) => (dish.steps || []).map((text) => {
      const duration = extractStepDuration(text);
      return {
        text, dishName: dish.name, dish, heat: null,
        timerSeconds: duration ? duration.minutes * 60 : null, doneCue: '',
      };
    }));
  }
  function formatCookClock(seconds) {
    const total = Math.max(0, Math.ceil(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return `${minutes}:${String(secs).padStart(2, '0')}`;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { isShopChecked, extractStepDuration, flattenCookSteps, formatCookClock };
    return;
  }

  const MEMBER_COLORS = ['jade', 'persimmon', 'indigo', 'honey', 'rose', 'teal'];
  const AI_PRESETS = [
    {
      id: 'deepseek', name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat',
      hint: 'DeepSeek 开放平台：在控制台创建 API Key 后粘贴到下面。',
    },
    {
      id: 'qwen', name: '通义千问',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus',
      hint: '阿里云百炼：使用 OpenAI 兼容模式，填百炼 API Key。',
    },
    {
      id: 'ark', name: '豆包方舟',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: '',
      hint: '火山方舟：Model 填控制台里的推理接入点 ID（ep-…）或模型名。',
    },
    {
      id: 'ollama', name: 'Ollama 本地',
      baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b',
      hint: '指运行本站的这台 Mac；若模型在另一台电脑上，请把 127.0.0.1 改成那台电脑的局域网 IP，本地地址可不填 Key。',
    },
    {
      id: 'omlx', name: 'oMLX 本地',
      baseUrl: 'http://127.0.0.1:8000/v1', model: 'Qwen4-35B-A3B-oQ3h-mtp',
      hint: '本机 oMLX（OpenAI 兼容，默认端口 8000）：Model 填 oMLX 里已加载的模型名（本机当前为 Qwen4-35B-A3B-oQ3h-mtp），API Key 填 oMLX 设置里的密钥。',
    },
    {
      id: 'custom', name: '自定义',
      baseUrl: '', model: '',
      hint: '任何 OpenAI 兼容的 /chat/completions 接口都可以，Base URL 与 Model 以你的服务商文档为准。',
    },
  ];

  const svg = (inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICON = {
    chevronLeft: svg('<path d="m14.5 5-7 7 7 7"/>'),
    chevronRight: svg('<path d="m9.5 5 7 7-7 7"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    users: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
    sliders: svg('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="13" cy="17" r="2"/>'),
    sparkles: svg('<path d="M12 3.5 13.7 8l4.5 1.7-4.5 1.7L12 16l-1.7-4.6L5.8 9.7 10.3 8 12 3.5Z"/><path d="m19 15.5.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7.7-1.9ZM5 3l.6 1.6L7.2 5.2 5.6 5.8 5 7.4l-.6-1.6L2.8 5.2l1.6-.6L5 3Z"/>'),
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
    arrowRight: svg('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    swap: svg('<path d="M4 7h13l-3-3M20 17H7l3 3"/>'),
    trash: svg('<path d="M4 7h16M9 7V4h6v3M7 7l.8 13h8.4L17 7M10 11v5M14 11v5"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    check: svg('<path d="m5 12.5 4.5 4.5L19 6.5"/>'),
    print: svg('<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>'),
    eye: svg('<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>'),
    eyeOff: svg('<path d="M3 3l18 18M10.6 5.7A10.5 10.5 0 0 1 12 5.5c6.5 0 10 6.5 10 6.5a17 17 0 0 1-3.2 4.1M6.3 7.2A16.7 16.7 0 0 0 2 12s3.5 6.5 10 6.5c1.2 0 2.3-.2 3.3-.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>'),
    shuffle: svg('<path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.5 0 2.8-1.1 3.9-2.8M21 7h-3.5c-1.5 0-2.8 1.1-3.9 2.8M18 4l3 3-3 3M18 14l3 3-3 3"/>'),
    calendar: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h2M12 14h4M8 17h4"/>'),
  };

  const state = {
    booted: false,
    today: '',
    tomorrow: '',
    date: '',
    dayLoading: null,
    view: 'family',
    meId: null,
    members: [],
    plan: null,
    ai: {},
    nutrition: {},
    server: { urls: [], port: 8787, hostname: '' },
    warning: null,
    revision: 0,
    busy: { rotate: false, ai: false, swap: false, loading: false, testing: false, setting: false, me: false, nutrition: false, members: false },
    membersQueued: false,
    modal: null,
    lastFocused: null,
    editSeq: 0,
    syncTimer: null,
    planSeq: 0,
    pollTimer: null,
    swapDraft: '',
    autoAiInFlight: false,
    meDraft: null,
    aiRecipeBusy: null,
    timer: null,
    timerOpen: false,
    timerInterval: null,
    timerMinutes: '5',
    wakeLock: null,
    nutritionData: null,
    nutritionDataError: null,
    nutritionKeyDraft: '',
    nutritionMsg: null,
  };

  /* ───────────── 基础工具 ───────────── */
  const $ = (sel, root = document) => (root || document).querySelector(sel);
  const $$ = (sel, root = document) => Array.from((root || document).querySelectorAll(sel));

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function round1(n) { return Math.round((Number(n) || 0) * 10) / 10; }
  function round5(n) { return Math.round((Number(n) || 0) / 5) * 5; }
  function fmtGroup(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
  function fmtMacro(n) {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }
  function fmt1(n) { return (Math.round((Number(n) || 0) * 10) / 10).toFixed(1); }
  function fmtG(n) {
    const v = Math.round(Number(n) || 0);
    return v > 0 ? String(v) : '—';
  }
  function fmtWeight(n) {
    const v = round1(n);
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  }
  function isValidWeight(w) {
    if (w === '' || w == null) return false;
    const n = Number(w);
    return Number.isFinite(n) && n >= 30 && n <= 150;
  }
  function nameInitial(name) {
    let s = String(name == null ? '' : name).trim();
    if (!s) return '家';
    const m = s.match(/^家人\s*(.+)$/);
    if (m && m[1]) s = m[1];
    return Array.from(s)[0] || '家';
  }
  function genHex(len) {
    const bytes = new Uint8Array(Math.ceil(len / 2));
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
  }
  function uniqueDefaultName(preferredIndex) {
    let n = Math.max(1, Number(preferredIndex) || 1);
    while (state.members.some((m) => String(m.name || '').trim() === `家人 ${n}`)) n++;
    return `家人 ${n}`;
  }
  function isValidDateStr(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')); }
  function parseLocalDate(str) {
    const p = String(str).split('-').map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1, 12, 0, 0, 0);
  }
  function toDateStr(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function shiftDate(str, delta) {
    const d = parseLocalDate(str);
    d.setDate(d.getDate() + delta);
    return toDateStr(d);
  }
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function weekdayOf(str) { return WEEKDAYS[parseLocalDate(str).getDay()]; }
  function dateMain(str) {
    const d = parseLocalDate(str);
    return `${d.getMonth() + 1}月${d.getDate()}日`;
  }
  function dateRelative(str) {
    const diff = Math.round((parseLocalDate(str) - parseLocalDate(state.today)) / 86400000);
    return diff === 0 ? '今天' : diff === 1 ? '明天' : diff === -1 ? '昨天' : diff === 2 ? '后天' : diff === -2 ? '前天' : '';
  }
  function dateSub(str) {
    const rel = dateRelative(str);
    return `${rel ? rel + ' · ' : ''}${weekdayOf(str)}`;
  }
  function dateHeading(str) {
    const rel = dateRelative(str);
    return `${rel ? rel + ' · ' : ''}${dateMain(str)} ${weekdayOf(str)}`;
  }
  function isTomorrowView() { return !!state.date && state.date === state.tomorrow; }
  function relDayWord() { return isTomorrowView() ? '明天' : '今天'; }
  function dayWordCN() { return isTomorrowView() ? '明日' : '今日'; }
  function fmtUpdatedAt(iso) {
    if (!iso) return '尚未记录';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '尚未记录';
    const ds = toDateStr(d);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const ref = state.today || toDateStr(new Date());
    const diff = Math.round((parseLocalDate(ref) - parseLocalDate(ds)) / 86400000);
    if (diff === 0) return `今天 ${hm}`;
    if (diff === 1) return `昨天 ${hm}`;
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  }
  function fmtDateTime(iso) {
    if (!iso) return '尚未同步';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '尚未同步';
    const p2 = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  }
  function latestWeightUpdatedAt() {
    let latest = null;
    for (const m of state.members || []) {
      if (m && m.weightUpdatedAt && (!latest || m.weightUpdatedAt > latest)) latest = m.weightUpdatedAt;
    }
    return latest;
  }

  /* ───────────── 采购清单、提前准备与食材换算 ───────────── */
  function prepItemQty(item) {
    return item.foodId === 'salt' ? `${fmt1(item.grams)} g` : `${Math.round(Number(item.grams) || 0)} g`;
  }

  function prepGrouped(plan) {
    const all = Array.isArray(plan.shopping) ? plan.shopping : [];
    const salt = all.find((it) => it.foodId === 'salt') || null;
    const oil = all.find((it) => it.foodId === 'olive_oil') || null;
    const seasonings = all.filter((it) => it.category === '调味' && it.foodId !== 'salt');
    const map = new Map();
    for (const item of all) {
      if (item.foodId === 'salt' || item.foodId === 'olive_oil' || item.category === '调味') continue;
      const cat = item.category || '其他';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(item);
    }
    const order = ['主食', '肉蛋奶', '蔬菜', '坚果油脂', '其他'];
    const groups = Array.from(map.keys())
      .sort((a, b) => {
        const ia = order.indexOf(a); const ib = order.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      })
      .map((cat) => ({ cat, items: map.get(cat) }));

    const stepsText = (plan.meals || [])
      .flatMap((meal) => meal.dishes || [])
      .flatMap((dish) => dish.steps || [])
      .join('\n');
    const condiments = [];
    if (salt) condiments.push({ foodId: 'salt', name: salt.name || '食盐', grams: salt.grams, qty: fmt1(salt.grams), unit: 'g', note: '全天另加食盐合计（不含调味料里的盐）；按各餐做法称取', optional: false });
    if (oil) condiments.push({ foodId: 'olive_oil', name: oil.name || '特级初榨橄榄油', grams: oil.grams, qty: String(Math.round(Number(oil.grams) || 0)), unit: 'g', note: '全天烹调用油合计；按各餐做法称取', optional: false });
    for (const item of seasonings) {
      condiments.push({
        foodId: item.foodId, name: item.name, grams: item.grams,
        qty: Number.isInteger(item.grams) ? String(item.grams) : fmt1(item.grams),
        unit: 'g', note: item.note || '日式调味，按本锅用量加入', optional: false,
      });
    }
    if (stepsText.includes('黑胡椒')) condiments.push({ foodId: '', name: '黑胡椒碎', qty: '少许', unit: '', note: '可选，厨房常备；腌鸡胸 / 牛里脊用', optional: true });
    if (stepsText.includes('姜片')) condiments.push({ foodId: '', name: '生姜', qty: '几片', unit: '', note: '厨房常备；蒸鱼去腥用', optional: true });

    return {
      groups,
      condiments,
      shopCount: all.length,
      condCount: condiments.filter((c) => c.foodId).length,
    };
  }

  function prepNotes(plan) {
    const ids = new Set((plan.shopping || []).map((it) => it.foodId));
    const has = (id) => ids.has(id);
    const notes = [];

    const hasFish = has('sea_bass') || has('cod') || has('tilapia') || has('salmon');
    const hasShrimp = has('shrimp');
    if (hasFish || hasShrimp) {
      const bits = [];
      if (hasFish) bits.push('鱼如果是冷冻的，前一晚连袋放冷藏解冻，当天再冲净擦干、铺姜片');
      if (hasShrimp) bits.push('虾仁如果是冷冻的，前一晚放冷藏解冻，可先去虾线、吸干水分后冷藏');
      notes.push(`${bits.join('；')}。`);
    }
    if (has('chicken_breast') || has('chicken_thigh') || has('lean_beef') || has('pork_tenderloin')) {
      const bits = [];
      if (has('chicken_breast')) bits.push('鸡胸肉切片');
      if (has('chicken_thigh')) bits.push('鸡腿肉切块或切条');
      if (has('lean_beef')) bits.push('牛里脊逆纹切薄片');
      if (has('pork_tenderloin')) bits.push('猪里脊逆纹切薄片');
      notes.push(`${bits.join('、')}，用少许黑胡椒抓匀（没有可省略），装保鲜盒冷藏；第二天直接下锅。`);
    }
    if (has('firm_tofu')) notes.push('北豆腐前一晚可先沥去表面水分、装盒冷藏；当天切块后再用厨房纸吸干。');
    if (has('edamame')) notes.push('冷冻毛豆仁不用提前解冻；开做前沸水煮 5–6 分钟。');
    if (has('tuna_water')) notes.push('水浸金枪鱼罐头前一晚不用开，冷藏保存；第二天沥干后按分餐表称重即可。');
    if (has('brown_rice') || has('barley')) {
      const soak = [has('brown_rice') && '糙米', has('barley') && '大麦仁'].filter(Boolean).join('、');
      notes.push(`${soak}前一晚洗净，加水浸泡 2 小时后连水冷藏（或直接煮好冷藏），第二天蒸热或煮熟更省时间。`);
    }
    if (has('chickpeas')) notes.push('鹰嘴豆前一晚洗净，换清水浸泡 8–12 小时冷藏；第二天彻底煮熟。');
    if (has('quinoa')) notes.push('藜麦前一晚淘洗至水清、沥干冷藏，第二天按做法煮 12–15 分钟即可。');
    if (has('lentils') || has('millet')) {
      const bits = [has('lentils') && '小扁豆', has('millet') && '小米'].filter(Boolean).join('、');
      notes.push(`${bits}前一晚淘洗沥干冷藏即可，第二天直接下锅，不用提前浸泡。`);
    }
    if (has('potato') || has('sweet_potato') || has('taro')) {
      notes.push('土豆、红薯、芋头前一晚不用削皮切块，整颗避光放着；第二天蒸之前再去皮切块，避免氧化发黑（芋头去皮戴手套）。');
    }
    if ((plan.shopping || []).some((it) => it.category === '蔬菜')) {
      notes.push('蔬菜前一晚不用洗切，按种类装袋冷藏；绿叶菜和菌菇临下锅再洗切。');
    }
    if (has('avocado')) notes.push('牛油果按软硬程度室温放熟或冷藏；第二天去皮去核后称重。');
    if (['greek_yogurt', 'skyr', 'whole_wheat_toast', 'whole_wheat_bagel', 'whole_wheat_english_muffin', 'oats', 'walnut', 'almond', 'cashew', 'pistachio', 'pumpkin_seed', 'chia_seed'].some(has)) {
      notes.push('酸奶、吐司/贝果/松饼、燕麦、坚果和奇亚籽都是即食的，前一晚按明早人数分好即可，不用提前加工。');
    }
    if (!notes.length) {
      notes.push('今晚按清单买齐后，按主食、肉蛋奶、蔬菜、调味分袋冷藏，第二天按做法称重开做。');
    }
    return notes.slice(0, 8);
  }

  function prepNotesForView(plan) {
    const notes = prepNotes(plan);
    if (isTomorrowView()) return notes;
    return notes.map((n) => String(n)
      .replace(/前一晚不用/g, '不用提前')
      .replace(/前一晚/g, '提前')
      .replace(/明早/g, '今天')
      .replace(/今晚/g, '现在')
      .replace(/第二天/g, '随后'));
  }

  function isMemberActionBusy() {
    return !!(state.busy.rotate || state.busy.ai || state.busy.swap || state.busy.nutrition || state.busy.loading || state.busy.me);
  }
  function isPlanBusy() {
    return isMemberActionBusy() || state.busy.members || !!state.aiRecipeBusy;
  }
  function memberCardEl(id) {
    return $$('.member-card').find((c) => c.dataset.id === id) || null;
  }
  function planMember(id) {
    return state.plan && Array.isArray(state.plan.members) ? state.plan.members.find((m) => m.id === id) || null : null;
  }
  function syncMembersFromPlan() {
    if (!state.plan || !Array.isArray(state.plan.members)) return;
    state.members = state.plan.members.map((pm) => ({
      id: pm.id,
      name: pm.name,
      weight: pm.weight,
      training: !!pm.training,
      color: pm.color,
      weightUpdatedAt: pm.weightUpdatedAt || null,
      _lastValidWeight: pm.weight,
    }));
  }
  function acceptPlanResponse(res) {
    const incoming = res.plan && Number.isFinite(res.plan.revision) ? res.plan.revision : null;
    if (incoming !== null && Number.isFinite(state.revision) && incoming < state.revision) return false;
    state.plan = res.plan;
    state.warning = res.warning || null;
    if (incoming !== null) state.revision = incoming;
    return true;
  }
  async function reloadPlanFromServer() {
    try {
      const res = await api(`/api/plan?date=${encodeURIComponent(state.date)}`);
      if (!acceptPlanResponse(res)) return false;
      syncMembersFromPlan();
      if (state.view === 'me') {
        const member = planMember(state.meId);
        if (member) renderPersonalView(member);
      } else if (document.getElementById('summary-slot')) {
        renderPlanSections();
      } else {
        renderFamilyShell();
      }
      if (state.modal && state.modal.type === 'members') renderMembers();
      return true;
    } catch (_) {
      syncMembersFromPlan();
      if (state.modal && state.modal.type === 'members') renderMembers();
      return false;
    }
  }
  function preferredBase() {
    const origin = (location.origin && location.origin !== 'null') ? location.origin : '';
    const host = location.hostname;
    if (origin && host && host !== 'localhost' && host !== '127.0.0.1' && host !== '[::1]') return origin;
    const urls = (state.server && Array.isArray(state.server.urls)) ? state.server.urls : [];
    if (urls.length && urls[0].url) return String(urls[0].url).replace(/\/+$/, '');
    return origin || 'http://localhost:8787';
  }
  function memberLink(id) {
    return `${preferredBase()}/?me=${encodeURIComponent(id)}`;
  }
  function familyHref() {
    return `${location.pathname}${isTomorrowView() ? '?day=tomorrow' : ''}`;
  }
  function memberPageHref(id) {
    return `${location.pathname}?me=${encodeURIComponent(id)}${isTomorrowView() ? '&day=tomorrow' : ''}`;
  }

  /* ───────────── 热量数据展示文案 ───────────── */
  function nutritionSummaryText() {
    const n = state.nutrition || {};
    if (n.source === 'usda_fdc') return `USDA FoodData Central · ${Number(n.appliedCount) || 0}/${Number(n.totalCount) || 0} 种已同步`;
    return '内置参考值（可同步 USDA）';
  }
  function updateNutritionLabels() {
    const text = nutritionSummaryText();
    $$('[data-nutrition-label]').forEach((el) => { el.textContent = text; });
  }

  /* ───────────── 网络 / Toast / 复制 ───────────── */
  async function api(path, options = {}) {
    const init = { method: options.method || 'GET', headers: {} };
    if (options.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    let res;
    try {
      res = await fetch(path, init);
    } catch (_) {
      throw new Error('连不上本地服务，请确认电脑上的「一桌净食」还在运行，并且手机和电脑在同一个 WiFi。');
    }
    let data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok || !data || data.ok === false) {
      const msg = (data && data.error && data.error.message) ? data.error.message : `请求失败（${res.status}）`;
      const err = new Error(msg);
      err.code = data && data.error ? data.error.code : '';
      err.status = res.status;
      err.revision = data && data.revision;
      throw err;
    }
    return data;
  }

  function toast(message, type = 'info') {
    const root = document.getElementById('toast-root');
    if (!root || !message) return;
    const icon = type === 'ok' || type === 'error' || type === 'warn' ? (type === 'ok' ? ICON.check : ICON.info) : ICON.info;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.innerHTML = `${icon}<span>${esc(message)}</span>`;
    while (root.children.length >= 3) root.firstElementChild.remove();
    root.appendChild(el);
    const remove = () => {
      if (!el.isConnected) return;
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    };
    setTimeout(remove, type === 'error' ? 5600 : 3400);
  }

  async function copyText(text) {
    const value = String(text == null ? '' : text);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (_) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;font-size:16px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, value.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  /* ───────────── 启动 ───────────── */
  async function boot() {
    try {
      const bootData = await api('/api/bootstrap');
      state.booted = true;
      state.today = bootData.today;
      state.tomorrow = bootData.tomorrow || shiftDate(bootData.today, 1);
      state.revision = Number.isFinite(bootData.revision) ? bootData.revision : 0;
      const params = new URLSearchParams(location.search);
      const wantTomorrow = params.get('day') === 'tomorrow';
      state.date = wantTomorrow ? state.tomorrow : state.today;
      state.members = Array.isArray(bootData.members) ? bootData.members : [];
      state.ai = bootData.ai || {};
      state.nutrition = bootData.nutrition || {};
      state.server = bootData.server || state.server;
      const me = params.get('me');
      if (me) {
        const found = state.members.find((m) => m.id === me);
        if (found) {
          state.view = 'me';
          state.meId = me;
        } else {
          state.view = 'family';
          state.meId = null;
          try { history.replaceState(null, '', `${location.pathname}${wantTomorrow ? '?day=tomorrow' : ''}`); } catch (_) { /* noop */ }
          toast('没有找到这位成员，可能已被移除，已回到全家视图。', 'warn');
        }
      }
      const res = await api(`/api/plan?date=${encodeURIComponent(state.date)}`);
      acceptPlanResponse(res);
      syncMembersFromPlan();
      renderHeader();
      renderView();
      restoreFloatingTimer();
      renderFloatingTimer();
      startPolling();
      maybeAutoAi();
    } catch (err) {
      renderFatal(err);
    }
  }

  function renderFatal(err) {
    const topActions = document.getElementById('top-actions');
    if (topActions) topActions.innerHTML = '';
    const main = document.getElementById('app');
    if (!main) return;
    main.innerHTML = `<div class="fatal">
      <div class="overline">无法加载</div>
      <h1>页面没把菜单端上来。</h1>
      <p>${esc(err && err.message ? err.message : '未知错误')}</p>
      <p>请确认电脑上的「一桌净食」服务还在运行，然后重试。如果是在手机上打开的，请确认手机和电脑连的是同一个 WiFi。</p>
      <button type="button" class="btn btn-primary" data-action="reload-page">重新加载</button>
    </div>`;
  }

  /* ───────────── 顶栏 ───────────── */
  function brandHtml() {
    return `<a class="brand" href="./" aria-label="一桌净食 首页">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 40 40" aria-hidden="true">
          <rect width="40" height="40" rx="12" fill="#244535"/>
          <path d="M9 21h22c0 6.2-4.8 10-11 10S9 27.2 9 21Z" fill="#F6F0E4"/>
          <path d="M14 28.5h12" stroke="#244535" stroke-width="1.4" stroke-linecap="round"/>
          <path d="M19.6 17c0-4 2.8-6.8 7.2-7-.2 4.4-2.8 6.8-7.2 7Z" fill="#E07A52"/>
          <path d="M18.4 18.6c-.2-3.2-2-5.6-5.4-6.8" stroke="#F6F0E4" stroke-width="1.6" stroke-linecap="round" fill="none"/>
        </svg>
      </span>
      <span class="brand-text">
        <span class="brand-name">一桌净食</span>
        <span class="brand-sub">CLEAN TABLE · 家庭配餐</span>
      </span>
    </a>`;
  }

  function renderHeader() {
    const el = document.getElementById('topbar-inner');
    if (!el) return;
    const brand = brandHtml();
    if (state.view === 'me') {
      el.innerHTML = `${brand}
        <div class="top-actions">
          <button type="button" class="nav-pill" data-action="copy-my-link" aria-label="复制我的固定链接" title="复制我的固定链接">${ICON.copy}<span>复制我的链接</span></button>
          <a class="nav-pill nav-pill-solid" href="${esc(familyHref())}" aria-label="返回全家视图" title="返回全家视图">${ICON.users}<span>全家视图</span></a>
        </div>`;
    } else {
      const ready = !!(state.ai && state.ai.ready);
      el.innerHTML = `${brand}
        <div class="top-actions">
          <button type="button" class="nav-pill" data-action="open-members" aria-label="成员设置" title="单独管理家庭成员的体重和训练状态">${ICON.sliders}<span>成员设置</span></button>
          <button type="button" class="nav-pill" data-action="open-share" aria-label="分享给家人" title="同一 WiFi 的家人怎么打开">${ICON.users}<span>分享给家人</span></button>
          <button type="button" class="nav-pill" data-action="open-settings" aria-label="AI 设置" title="${ready ? 'AI 已就绪' : 'AI 未启用'}">${ICON.sparkles}<span>AI 设置</span><i class="status-dot ${ready ? 'on' : ''}" aria-hidden="true"></i></button>
        </div>`;
    }
  }

  function daySwitchHtml(extraClass = '') {
    const active = state.dayLoading || state.date;
    const isTom = active === state.tomorrow;
    const dis = state.busy.loading ? ' disabled' : '';
    return `<div class="day-switch ${extraClass}" role="group" aria-label="选择今天或明天的菜谱">
      <button type="button" class="day-tab ${isTom ? '' : 'active'}" data-action="set-day" data-day="today" data-day-tab="today" aria-pressed="${!isTom}"${dis}>今日食谱</button>
      <button type="button" class="day-tab ${isTom ? 'active' : ''}" data-action="set-day" data-day="tomorrow" data-day-tab="tomorrow" aria-pressed="${isTom}"${dis}>明日食谱</button>
    </div>`;
  }

  function updateDateControls() {
    if (!state.date) return;
    const activeDate = state.dayLoading || state.date;
    const main = dateMain(activeDate);
    const sub = dateSub(activeDate);
    const heading = dateHeading(activeDate);
    const isTom = activeDate === state.tomorrow;
    $$('[data-date-main]').forEach((el) => { el.textContent = main; });
    $$('[data-date-sub]').forEach((el) => { el.textContent = sub; });
    $$('[data-date-label]').forEach((el) => { el.textContent = heading; });
    $$('[data-day-kicker]').forEach((el) => { el.textContent = isTom ? '明日菜谱' : '今日菜谱'; });
    $$('[data-day-tab]').forEach((btn) => {
      const on = btn.dataset.day === (isTom ? 'tomorrow' : 'today');
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.disabled = !!state.busy.loading;
    });
  }

  async function switchDayByKey(dayKey) {
    const target = dayKey === 'tomorrow' ? state.tomorrow : state.today;
    if (!target || target === state.date) return;
    if (isPlanBusy()) { toast('等当前操作完成后再切换日期。', 'info'); return; }
    if (state.modal) return;
    const token = ++state.planSeq;
    state.dayLoading = target;
    state.busy.loading = true;
    updateDateControls();
    try {
      let res = await api(`/api/plan?date=${encodeURIComponent(target)}`);
      if (token !== state.planSeq) return;
      if (Number.isFinite(res.plan.revision) && res.plan.revision < state.revision) {
        res = await api(`/api/plan?date=${encodeURIComponent(target)}`);
        if (token !== state.planSeq) return;
      }
      if (!acceptPlanResponse(res)) throw new Error('菜单刚刚有其他更新，请再试一次。');
      state.date = target;
      state.swapDraft = '';
      state.dayLoading = null;
      state.busy.loading = false;
      syncMembersFromPlan();
      try {
        const href = state.view === 'me' && state.meId ? memberPageHref(state.meId) : familyHref();
        history.replaceState(state.view === 'me' && state.meId ? { me: state.meId } : null, '', href);
      } catch (_) { /* noop */ }
      renderHeader();
      if (state.view === 'me') {
        const m = planMember(state.meId);
        if (m) { renderPersonalView(m); maybeAutoAi(); return; }
        state.view = 'family';
        state.meId = null;
        try { history.replaceState(null, '', familyHref()); } catch (_) { /* noop */ }
        renderHeader();
      }
      renderFamilyShell();
      maybeAutoAi();
    } catch (err) {
      if (token !== state.planSeq) return;
      state.dayLoading = null;
      state.busy.loading = false;
      updateDateControls();
      toast(err.message || '切换日期失败，请稍后再试。', 'error');
    }
  }

  /* ───────────── 视图切换 ───────────── */
  function renderView() {
    if (!state.plan) return;
    if (state.view === 'me') {
      const m = planMember(state.meId);
      if (!m) {
        state.view = 'family';
        state.meId = null;
        try { history.replaceState(null, '', location.pathname); } catch (_) { /* noop */ }
        renderHeader();
        renderFamilyShell();
        return;
      }
      renderPersonalView(m);
    } else {
      renderFamilyShell();
    }
  }

  function refreshPlanUI() {
    if (state.view === 'me') {
      const m = state.plan && planMember(state.meId);
      if (m) { renderPersonalView(m); return; }
      state.view = 'family';
      state.meId = null;
      try { history.replaceState(null, '', location.pathname); } catch (_) { /* noop */ }
      renderHeader();
      renderFamilyShell();
      toast('这位成员已被移除，已回到全家视图。', 'warn');
      return;
    }
    if (document.getElementById('summary-slot')) renderPlanSections();
    else { renderHeader(); renderFamilyShell(); }
  }

  function switchToMember(id) {
    if (isPlanBusy()) { toast('等当前操作完成后再切换页面。', 'info'); return; }
    const m = planMember(id);
    if (!m) { toast('没有找到这位家人。', 'error'); return; }
    state.view = 'me';
    state.meId = id;
    state.swapDraft = '';
    state.meDraft = null;
    try { history.pushState({ me: id }, '', memberPageHref(id)); } catch (_) { /* noop */ }
    renderHeader();
    renderPersonalView(m);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ───────────── 家庭视图骨架（今日 / 明日切换） ───────────── */
  function renderFamilyShell() {
    const app = document.getElementById('app');
    if (!app) return;
    const tomorrow = isTomorrowView();
    const dayWord = tomorrow ? '明日' : '今日';
    app.innerHTML = `
      <section class="hero">
        <div class="hero-copy">
          <div class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span><span data-date-label>—</span></div>
          <h1>一桌做，<br><span class="hero-em">按人分。<svg class="scribble" viewBox="0 0 220 14" preserveAspectRatio="none" aria-hidden="true"><path d="M4 9 C 50 2, 105 12, 216 5"/></svg></span></h1>
          <div class="hero-actions">
            ${daySwitchHtml()}
            <div class="hero-date" aria-live="polite"><span class="hero-date-kicker" data-day-kicker>${dayWord}菜谱</span><strong data-date-main>—</strong><span data-date-sub>—</span></div>
          </div>
        </div>
        <div id="summary-slot"></div>
      </section>

      <section class="section menu-section" id="menu" aria-label="${dayWord}食谱">
        <div id="menu-head-slot"></div>
        <div id="swap-bar-slot"></div>
        <div id="meals-slot"></div>
      </section>

      <section class="section shop-section" id="shopping" aria-label="${dayWord}采购清单与提前准备">
        <div id="shopping-slot"></div>
      </section>

      <footer class="footer footer-mini">
        <div class="footer-links footer-links-mini">
          <button type="button" class="text-btn" data-action="open-members">成员设置</button>
          <button type="button" class="text-btn" data-action="open-nutrition">热量数据</button>
          <button type="button" class="text-btn" data-action="open-settings">AI 设置</button>
          <button type="button" class="text-btn" data-action="open-share">分享给家人</button>
        </div>
        <button type="button" class="info-entry" data-action="open-rules" aria-haspopup="dialog">
          <span class="info-entry-icon">${ICON.info}</span>
          <span class="info-entry-label">使用说明与计算规则</span>
          <span class="info-entry-arrow">${ICON.arrowRight}</span>
        </button>
      </footer>`;
    renderPlanSections();
  }

  /* ───────────── 家庭成员（只在成员设置弹窗里展示） ───────────── */
  function memberTargetsHtml(m) {
    if (!isValidWeight(m.weight)) return '<span class="target-invalid">请输入 30–150 kg 之间的体重</span>';
    const w = Number(m.weight);
    const mult = m.training ? 2 : 1.5;
    const p = round1(w * mult);
    const c = p;
    const f = m.training ? 50 : 40;
    const kcal = Math.round(4 * p + 4 * c + 9 * f);
    return `<div class="target-chips">
      <span class="target-chip"><span class="target-label"><i class="dot p"></i>蛋白</span><span class="target-val"><strong>${fmtMacro(p)}</strong><small>g</small></span></span>
      <span class="target-chip"><span class="target-label"><i class="dot c"></i>碳水</span><span class="target-val"><strong>${fmtMacro(c)}</strong><small>g</small></span></span>
      <span class="target-chip"><span class="target-label"><i class="dot f"></i>脂肪</span><span class="target-val"><strong>${fmtMacro(f)}</strong><small>g</small></span></span>
    </div>
    <div class="target-kcal">约 <strong>${fmtGroup(kcal)}</strong> kcal / 天${m.training ? ' · 训练日 2.0×' : ' · 休息日 1.5×'}</div>`;
  }

  function memberCardHtml(m, index) {
    const id = esc(m.id);
    const color = MEMBER_COLORS.includes(m.color) ? m.color : 'jade';
    const valid = isValidWeight(m.weight);
    const canRemove = state.members.length > 1;
    return `<article class="member-card m-${esc(color)}" data-id="${id}">
      <div class="member-top">
        <div class="avatar" aria-hidden="true">${esc(nameInitial(m.name))}</div>
        <div class="member-name-wrap">
          <input class="member-name-input" data-member-field="name" data-id="${id}" type="text" value="${esc(m.name)}" maxlength="12" placeholder="称呼" aria-label="第 ${index + 1} 位成员的称呼" autocomplete="off" spellcheck="false">
        </div>
        ${canRemove ? `<button type="button" class="remove-btn" data-action="remove-member" data-id="${id}" aria-label="移除 ${esc(m.name)}" title="移除这位家人">${ICON.trash}</button>` : ''}
      </div>
      <div>
        <div class="weight-label"><span>体重</span><span class="weight-updated">更新于 ${esc(fmtUpdatedAt(m.weightUpdatedAt))}</span></div>
        <div class="weight-control">
          <button type="button" class="step-btn" data-action="weight-step" data-id="${id}" data-step="-1" aria-label="减少 0.5 公斤">−</button>
          <input class="weight-input ${valid ? '' : 'is-invalid'}" data-member-field="weight" data-id="${id}" type="number" inputmode="decimal" min="30" max="150" step="0.5" value="${valid ? esc(fmtWeight(m.weight)) : ''}" placeholder="60" aria-label="体重（公斤）">
          <span class="weight-unit">kg</span>
          <button type="button" class="step-btn" data-action="weight-step" data-id="${id}" data-step="1" aria-label="增加 0.5 公斤">＋</button>
        </div>
      </div>
      <div class="seg-toggle" role="group" aria-label="${esc(m.name)} 今天是否训练">
        <button type="button" class="seg-btn ${m.training ? '' : 'active'}" data-action="set-training" data-id="${id}" data-training="0" aria-pressed="${!m.training}"><span>休息日</span><small>1.5×</small></button>
        <button type="button" class="seg-btn train ${m.training ? 'active' : ''}" data-action="set-training" data-id="${id}" data-training="1" aria-pressed="${m.training}"><span>训练日</span><small>2.0×</small></button>
      </div>
      <div class="member-targets" id="targets-${id}">${memberTargetsHtml(m)}</div>
      <div class="member-foot">
        <button type="button" class="view-me-btn" data-action="view-member" data-id="${id}">看我的份量 ${ICON.arrowRight}</button>
        <span class="member-hint">有专属固定链接</span>
      </div>
    </article>`;
  }

  function renderMembers() {
    const grid = document.getElementById('members-grid');
    if (!grid) return;
    grid.innerHTML = state.members.map((m, i) => memberCardHtml(m, i)).join('') + `
      <button type="button" class="add-card" data-action="add-member" aria-label="添加一位家人">
        <span class="add-icon" aria-hidden="true">${ICON.plus}</span>
        <strong>添加一位家人</strong>
        <small>最多 12 人<br>体重和训练状态随时可改</small>
      </button>`;
  }

  function updateMemberCard(id) {
    const m = state.members.find((x) => x.id === id);
    const card = memberCardEl(id);
    if (!m || !card) return;
    const avatar = card.querySelector('.avatar');
    if (avatar) avatar.textContent = nameInitial(m.name);
    const targets = card.querySelector('.member-targets');
    if (targets) targets.innerHTML = memberTargetsHtml(m);
    const upd = card.querySelector('.weight-updated');
    if (upd) upd.textContent = `更新于 ${fmtUpdatedAt(m.weightUpdatedAt)}`;
  }
  function updateAllMemberCards() {
    state.members.forEach((m) => updateMemberCard(m.id));
  }

  function scheduleSync(delay = 380) {
    clearTimeout(state.syncTimer);
    state.syncTimer = setTimeout(() => { syncMembers(); }, delay);
  }
  function syncMembersNow() {
    clearTimeout(state.syncTimer);
    state.editSeq++;
    syncMembers();
  }
  async function syncMembers() {
    clearTimeout(state.syncTimer);
    if (state.busy.members) {
      state.membersQueued = true;
      return;
    }
    const seq = state.editSeq;
    const requestDate = state.date;
    const revision = state.revision;
    const payload = state.members.map((m, idx) => ({
      id: m.id,
      name: (String(m.name || '').trim() || uniqueDefaultName(idx + 1)).slice(0, 12),
      weight: Number(m.weight),
      training: !!m.training,
      color: m.color,
    }));
    if (payload.some((m) => !isValidWeight(m.weight))) {
      toast('有成员的体重还没填好（30–150 kg），先修正一下再同步。', 'warn');
      return;
    }
    state.busy.members = true;
    state.membersQueued = false;
    try {
      const res = await api('/api/members', { method: 'PUT', body: { members: payload, date: requestDate, revision } });
      if (seq !== state.editSeq) {
        if (res.plan && Number.isFinite(res.plan.revision)) state.revision = res.plan.revision;
        state.membersQueued = true;
        return;
      }
      state.members = (res.members || []).map((m) => ({ ...m, _lastValidWeight: m.weight }));
      if (state.date !== requestDate) {
        if (res.plan && Number.isFinite(res.plan.revision)) state.revision = res.plan.revision;
        await reloadPlanFromServer();
        return;
      }
      acceptPlanResponse(res);
      updateAllMemberCards();
      if (state.view === 'family') renderPlanSections();
      else {
        const m = planMember(state.meId);
        if (m) renderPersonalView(m);
      }
    } catch (err) {
      if (err.status === 409) {
        clearTimeout(state.syncTimer);
        state.membersQueued = false;
        await reloadPlanFromServer();
        toast('家里数据刚被其他设备更新，已刷新到最新数据，请重新修改。', 'warn');
      } else if (seq === state.editSeq) {
        syncMembersFromPlan();
        if (state.modal && state.modal.type === 'members') renderMembers();
        toast(`保存失败，已恢复到上次保存的数据。${err.message ? ' ' + err.message : ''}`, 'error');
      }
    } finally {
      state.busy.members = false;
      if (state.membersQueued) {
        state.membersQueued = false;
        syncMembers();
      } else if (state.view === 'family' && document.getElementById('summary-slot')) {
        renderPlanSections();
      }
    }
  }

  function handleMemberInput(el) {
    const id = el.dataset.id;
    const field = el.dataset.memberField;
    const m = state.members.find((x) => x.id === id);
    if (!m) return;
    if (field === 'name') {
      m.name = el.value.slice(0, 12);
      updateMemberCard(id);
      if (el.value.trim()) {
        state.editSeq++;
        scheduleSync();
      }
    } else if (field === 'weight') {
      const raw = el.value.trim();
      const val = Number(raw);
      const valid = raw !== '' && Number.isFinite(val) && val >= 30 && val <= 150;
      el.classList.toggle('is-invalid', !valid);
      if (valid) {
        m.weight = val;
        m._lastValidWeight = val;
        updateMemberCard(id);
        state.editSeq++;
        scheduleSync();
      } else {
        m.weight = NaN;
        updateMemberCard(id);
      }
    }
  }

  function handleMemberChange(el) {
    const id = el.dataset.id;
    const field = el.dataset.memberField;
    const m = state.members.find((x) => x.id === id);
    if (!m) return;
    if (field === 'name') {
      let name = el.value.trim().replace(/\s+/g, ' ').slice(0, 12);
      if (!name) name = uniqueDefaultName(state.members.indexOf(m) + 1);
      const before = m.name;
      const visuallyDifferent = el.value !== name;
      m.name = name;
      el.value = name;
      updateMemberCard(id);
      if (before !== name || visuallyDifferent) syncMembersNow();
    } else if (field === 'weight') {
      const wasValid = isValidWeight(m.weight);
      const before = wasValid ? round1(Number(m.weight)) : null;
      const raw = el.value.trim();
      let val = Number(raw);
      if (raw === '' || !Number.isFinite(val) || val < 30 || val > 150) {
        val = wasValid ? Number(m.weight) : (isValidWeight(m._lastValidWeight) ? Number(m._lastValidWeight) : 60);
      }
      val = Math.min(150, Math.max(30, round1(val)));
      const normalized = fmtWeight(val);
      const visuallyDifferent = el.value !== normalized;
      m.weight = val;
      m._lastValidWeight = val;
      el.value = normalized;
      el.classList.remove('is-invalid');
      updateMemberCard(id);
      if (!wasValid || before !== val || visuallyDifferent) syncMembersNow();
    }
  }

  function stepWeight(id, step) {
    if (!step) return;
    const m = state.members.find((x) => x.id === id);
    if (!m) return;
    const wasValid = isValidWeight(m.weight);
    const cur = wasValid ? Number(m.weight) : (isValidWeight(m._lastValidWeight) ? Number(m._lastValidWeight) : 60);
    const next = Math.min(150, Math.max(30, round1(cur + step * 0.5)));
    m.weight = next;
    m._lastValidWeight = next;
    const card = memberCardEl(id);
    const input = card && card.querySelector('[data-member-field="weight"]');
    if (input) {
      input.value = fmtWeight(next);
      input.classList.remove('is-invalid');
    }
    updateMemberCard(id);
    if (!wasValid || cur !== next) syncMembersNow();
  }

  function setTraining(id, training) {
    if (isMemberActionBusy()) return;
    const m = state.members.find((x) => x.id === id);
    if (!m) return;
    const next = !!training;
    if (!!m.training === next) return;
    m.training = next;
    renderMembers();
    syncMembersNow();
  }

  function addMember() {
    if (isMemberActionBusy()) return;
    if (state.members.length >= 12) { toast('最多 12 位家人，已经满了。', 'warn'); return; }
    const color = MEMBER_COLORS.find((c) => !state.members.some((m) => m.color === c)) || MEMBER_COLORS[state.members.length % MEMBER_COLORS.length];
    const id = `m_${genHex(8)}`;
    const name = uniqueDefaultName(state.members.length + 1);
    const m = { id, name, weight: 60, training: false, color, _lastValidWeight: 60 };
    state.members.push(m);
    renderMembers();
    const card = memberCardEl(id);
    const input = card && card.querySelector('[data-member-field="name"]');
    if (input) { input.focus(); input.select(); }
    syncMembersNow();
  }

  function removeMember(id) {
    if (isMemberActionBusy()) return;
    if (state.members.length <= 1) { toast('至少要保留一位家人。', 'info'); return; }
    const m = state.members.find((x) => x.id === id);
    if (!m) return;
    state.members = state.members.filter((x) => x.id !== id);
    renderMembers();
    syncMembersNow();
    toast(`已移除「${m.name}」。`, 'info');
  }

  /* ───────────── 全家总览 / 菜单渲染 ───────────── */
  function summaryCardHtml() {
    const plan = state.plan;
    const t = plan.family.targets;
    const a = plan.family.actual;
    const n = plan.members.length;
    const rel = dateRelative(state.date) || weekdayOf(state.date);
    const tomorrow = isTomorrowView();
    const dayWord = tomorrow ? '明日' : '今日';
    const relDay = tomorrow ? '明天' : '今天';
    const limit = fmt1(plan.saltInfo.limitPerPerson);
    const latest = latestWeightUpdatedAt();
    return `<aside class="summary-card" aria-label="全家${dayWord}总览">
      <div class="sum-head">
        <div><div class="sum-kicker">全家${dayWord}总摄入</div><div class="sum-title">${esc(plan.template.name)}</div></div>
        <span class="sum-badge">${n} 人 · ${esc(rel)}</span>
      </div>
      <div class="sum-energy"><span class="sum-kcal">${fmtGroup(t.kcal)}</span><span class="sum-unit">kcal<small>/ 全家${relDay}目标</small></span></div>
      <div class="sum-sub">实际菜单约 ${fmtGroup(a.kcal)} kcal${latest ? ` · 体重更新 ${esc(fmtUpdatedAt(latest))}` : ''}</div>
      <div class="sum-macros">
        <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot p"></i>蛋白质</span><strong>${fmtMacro(t.protein)}<small>g</small></strong></div>
        <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot c"></i>碳水</span><strong>${fmtMacro(t.carbs)}<small>g</small></strong></div>
        <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot f"></i>脂肪</span><strong>${fmtMacro(t.fat)}<small>g</small></strong></div>
      </div>
      <div class="sum-salt">
        <span class="sum-salt-icon">盐</span>
        <div><strong title="不含酱油、味噌等调味料里的盐">另加食盐 ≤ ${limit} g</strong></div>
      </div>
    </aside>`;
  }

  function menuHeadHtml() {
    const plan = state.plan;
    const t = plan.template;
    const busy = isPlanBusy();
    const swapCount = Object.keys(t.swaps || {}).length;
    const sourceBadge = t.source === 'ai'
      ? `<span class="badge badge-ai">${ICON.sparkles}AI 定制</span>`
      : `<span class="badge badge-local">本地营养规则</span>`;
    const swapBadge = swapCount ? `<span class="badge badge-soft">已替换 ${swapCount} 样</span>` : '';
    const fallbackBadge = plan.overrideSource === 'fallback' ? '<span class="badge badge-warn">原菜单配不平，已自动换一套</span>' : '';
    const aiLabel = state.busy.ai ? '<span class="spinner"></span>AI 正在配菜…' : `${ICON.sparkles}AI 再设计一桌`;
    const rotateLabel = state.busy.rotate ? '<span class="spinner"></span>正在换…' : `${ICON.shuffle}换一桌`;
    const aiReady = !!(state.ai && state.ai.ready);
    return `<div class="section-head menu-head">
      <div class="menu-title-block">
        <div class="overline">01 / ${dayWordCN()}食谱</div>
        <div class="menu-name-row"><h2 class="section-title">${esc(t.name)}</h2>${sourceBadge}${swapBadge}${fallbackBadge}</div>
        ${state.warning ? `<p class="menu-warning">${ICON.info} ${esc(state.warning)}</p>` : ''}
      </div>
      <div class="menu-actions">
        <button type="button" class="btn btn-ghost" data-action="rotate-menu" ${busy ? 'disabled' : ''} title="换一套本地菜单">${rotateLabel}</button>
        <button type="button" class="btn btn-accent" data-action="ai-variation" ${busy ? 'disabled' : ''} title="${aiReady ? '让 AI 从食材库里重新设计一桌，克数由本地校验' : '先接入大模型 API'}">${aiLabel}</button>
      </div>
    </div>`;
  }

  function swapBarHtml() {
    const busy = isPlanBusy();
    const btn = state.busy.swap ? '<span class="spinner"></span>正在换…' : '帮我换';
    return `<div class="swap-bar swap-bar-slim">
      <form class="swap-form swap-form-wide" data-form="swap-text" autocomplete="off">
        <input class="swap-input" id="swap-input" name="text" type="text" maxlength="140" value="${esc(state.swapDraft || '')}" placeholder="买不到什么食材？直接说，例如「鲈鱼换成虾仁」" aria-label="告诉我哪样食材想换">
        <button type="submit" class="btn btn-primary btn-sm" ${busy ? 'disabled' : ''}>${btn}</button>
      </form>
    </div>`;
  }

  function rawTag(it) {
    if (it.tag) return it.tag;
    if (it.cookedYield) return '干重';
    const n = String(it.name || '');
    if (n.includes('（生）') || n.includes('(生)')) return '生重';
    if (n.includes('（干）') || n.includes('(干)')) return '干重';
    if (n.includes('可食部')) return '可食部';
    if (['greek_yogurt', 'skyr', 'whole_wheat_toast'].includes(it.foodId)) return '即食';
    if (['walnut', 'almond'].includes(it.foodId)) return '原味';
    if (it.foodId === 'olive_oil') return '烹调用';
    if (it.category === '蔬菜') return '生重';
    return '';
  }

  function tableFoodNote(it) {
    const g = Number(it.familyGrams) || 0;
    if (it.cookedYield && g > 0) return `生/干重 · 全家约 ${round5(g * it.cookedYield.mult)} g ${it.cookedYield.label}`;
    if (it.foodId === 'olive_oil') return '全家总量，直接下锅';
    if (it.foodId === 'greek_yogurt' || it.foodId === 'skyr') return '即食 · 无糖';
    if (it.foodId === 'whole_wheat_toast') return '即食 · 全麦无糖';
    if (it.foodId === 'whole_wheat_bagel' || it.foodId === 'whole_wheat_english_muffin') return '即食 · 全麦';
    if (it.foodId === 'egg_white') return '生重 · 煎熟或水煮后称重';
    if (it.foodId === 'tuna_water') return '沥干后称重，按可食部计';
    if (it.foodId === 'avocado') return '可食部生重';
    if (it.tag === '原味' || it.foodId === 'walnut' || it.foodId === 'almond') return '原味 · 称重后撒入';
    if (it.role === 'protein' || it.category === '蔬菜') return '可食部生重';
    return '';
  }

  function allocationTableHtml(meal) {
    const members = state.plan.members;
    const cols = members.length;
    const byMeal = state.plan.family.byMeal[meal.key] || { kcal: 0, salt: 0 };
    const minWidth = 196 + 70 + cols * 74;
    let html = `<table class="alloc-table" style="min-width:${minWidth}px" aria-label="${esc(meal.name)}分餐表">
      <thead><tr>
        <th scope="col">食材</th>
        <th scope="col" class="family-col">全家合计<small>g</small></th>
        ${members.map((m) => `<th scope="col">${esc(m.name)}<small>g</small></th>`).join('')}
      </tr></thead><tbody>`;
    for (const dish of meal.dishes) {
      if (!meal.aiRecipe) html += `<tr class="group-row"><td colspan="${cols + 2}"><strong>${esc(dish.kindLabel)}</strong> · ${esc(dish.name)}</td></tr>`;
      for (const it of dish.items) {
        const canSwap = !!(it.swappable && Array.isArray(it.swapOptions) && it.swapOptions.length && !isPlanBusy());
        const tag = rawTag(it);
        const note = tableFoodNote(it);
        html += `<tr>
          <td>
            <div class="food-name"><span>${esc(it.short)}</span>${tag ? `<span class="food-tag">${esc(tag)}</span>` : ''}${canSwap ? `<button type="button" class="swap-btn" data-action="open-swap" data-slot="${esc(it.slot)}" aria-label="替换${esc(it.short)}" title="买不到？换一样">${ICON.swap}</button>` : ''}</div>
            ${note ? `<span class="food-note" title="${esc(it.note || '')}">${esc(note)}</span>` : ''}
          </td>
          <td class="num family-col">${fmtG(it.familyGrams)}</td>
          ${members.map((m) => `<td class="num">${fmtG(it.byMember && it.byMember[m.id])}</td>`).join('')}
        </tr>`;
      }
      if (dish.saltBearing) {
        const saltByMember = dish.saltByMember || {};
        html += `<tr class="salt-row">
          <td><div class="food-name"><span>食盐</span><span class="salt-pill">本锅</span></div><span class="food-note">称重后加入，按菜量比例分</span></td>
          <td class="num family-col">${fmt1(dish.saltTotal)}</td>
          ${members.map((m) => `<td class="num">${fmt1(saltByMember[m.id] || 0)}</td>`).join('')}
        </tr>`;
      }
    }
    html += `<tr class="total-row">
      <td>本餐热量</td>
      <td class="num family-col">${fmtGroup(byMeal.kcal)}<small>kcal</small></td>
      ${members.map((m) => `<td class="num">${fmtGroup(meal.memberTotals && meal.memberTotals[m.id] ? meal.memberTotals[m.id].kcal : 0)}<small>kcal</small></td>`).join('')}
    </tr></tbody></table>`;
    return html;
  }

  function dishBlockHtml(dish) {
    return `<div class="dish-block">
      <div class="dish-head">
        <div><span class="dish-kind">${esc(dish.kindLabel)}</span><h4>${esc(dish.name)}</h4></div>
        ${dish.saltBearing ? `<span class="dish-salt">本锅加盐 ${fmt1(dish.saltTotal)} g</span>` : ''}
      </div>
      <ol class="dish-steps">${dish.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('')}</ol>
    </div>`;
  }

  function aiRecipeTimerButtonHtml(seconds, label) {
    const safe = Math.max(1, Math.round(Number(seconds) || 0));
    return `<button type="button" class="btn btn-ghost btn-sm ai-timer-btn" data-action="start-floating-timer" data-seconds="${safe}" data-label="${esc(label)}">计时 ${esc(formatCookClock(safe))}</button>`;
  }

  function aiRecipeHtml(meal) {
    const recipe = meal.aiRecipe;
    if (!recipe) return '';
    const fallback = meal.dishes.map(dishBlockHtml).join('');
    return `<div class="ai-recipe" data-ai-recipe="${esc(meal.key)}">
      <div class="ai-recipe-head"><span class="badge badge-ai">${ICON.sparkles}AI 做法</span><strong>${esc(recipe.title)}</strong></div>
      ${recipe.dishes.map((dish, index) => `<section class="dish-block ai-dish">
        <div class="dish-head"><div><span class="dish-kind">第 ${index + 1} 道</span><h4>${esc(dish.name)}</h4></div></div>
        <div class="ai-dish-items">${dish.items.map((item) => `<span class="ai-item"><span>${esc(item.short)}</span><strong>${fmtG(item.grams)}</strong><small>g</small></span>`).join('')}</div>
        <ol class="dish-steps ai-steps">${dish.steps.map((step) => `<li><span>${esc(step.text)}</span>${(step.heat || step.timerSeconds || step.doneCue) ? `<span class="ai-step-meta">${step.heat ? `<span class="heat-tag">${esc(step.heat)}</span>` : ''}${step.timerSeconds ? aiRecipeTimerButtonHtml(step.timerSeconds, dish.name) : ''}${step.doneCue ? `<span class="done-cue">${esc(step.doneCue)}</span>` : ''}</span>` : ''}</li>`).join('')}</ol>
      </section>`).join('')}
      <p class="recipe-note ai-safety">${esc(recipe.safetyNote || '')}</p>
      <details class="local-recipe-fallback"><summary>查看本地做法</summary>${fallback}</details>
    </div>`;
  }

  async function generateAiRecipe(mealKey) {
    if (state.aiRecipeBusy || !state.plan) return false;
    const meal = state.plan.meals.find((item) => item.key === mealKey);
    if (!meal || !(state.ai && state.ai.ready)) return false;
    state.aiRecipeBusy = mealKey;
    refreshPlanUI();
    try {
      const res = await api('/api/plan/ai-recipe', { method: 'POST', body: { date: state.date, meal: mealKey } });
      if (!acceptPlanResponse(res)) throw new Error('菜单刚刚有其他更新，请再试一次。');
      syncMembersFromPlan();
      state.aiRecipeBusy = null;
      refreshPlanUI();
      toast(`AI 已经把这餐写成 ${res.recipe.dishes.length} 道菜，份量不变。`, 'ok');
      return true;
    } catch (err) {
      state.aiRecipeBusy = null;
      refreshPlanUI();
      toast(`AI 写做法没成功：${err.message || '请稍后再试'}；先用本地做法。`, 'error');
      return false;
    }
  }

  async function startCooking(mealKey) {
    if (isPlanBusy()) return;
    const meal = state.plan && state.plan.meals.find((item) => item.key === mealKey);
    if (!meal) return;
    if (state.ai && state.ai.ready && !meal.aiRecipe) await generateAiRecipe(mealKey);
    if (state.aiRecipeBusy) return;
    openCook(mealKey);
  }

  function mealCookRowHtml(meal) {
    const busy = isPlanBusy();
    const writing = state.aiRecipeBusy === meal.key;
    const aiReady = !!(state.ai && state.ai.ready);
    const recipeBtn = aiReady && !meal.aiRecipe
      ? `<button type="button" class="btn btn-ghost btn-sm ai-recipe-btn" data-action="ai-recipe" data-meal="${esc(meal.key)}" ${busy ? 'disabled' : ''}>${writing ? '<span class="spinner" aria-hidden="true"></span>AI 正在写做法…' : `${ICON.sparkles}AI 写做法`}</button>`
      : '';
    return `<div class="meal-cook-row"><button type="button" class="btn btn-primary btn-sm cook-launch" data-action="start-cook" data-meal="${esc(meal.key)}" ${busy ? 'disabled' : ''}>${writing ? 'AI 写做法后开做' : '开始做这餐'}</button>${recipeBtn}</div>`;
  }

  function mealCardHtml(meal, idx) {
    const byMeal = state.plan.family.byMeal[meal.key] || { kcal: 0, salt: 0 };
    return `<article class="meal-card" data-meal="${esc(meal.key)}" aria-labelledby="meal-title-${esc(meal.key)}">
      <div class="meal-head">
        <div class="meal-title-group">
          <span class="meal-index" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>
          <div>
            <div class="meal-title-line"><h3 id="meal-title-${esc(meal.key)}">${esc(meal.name)}</h3><span class="meal-time">${esc(meal.time)}</span></div>
          </div>
        </div>
        <div class="meal-kpis">
          <div class="meal-kpi"><span>全家热量</span><strong>${fmtGroup(byMeal.kcal)}<small>kcal</small></strong></div>
          <div class="meal-kpi"><span>本锅加盐</span><strong>${meal.key === 'breakfast' ? '0' : fmt1(byMeal.salt || 0)}<small>g</small></strong></div>
        </div>
      </div>
      ${mealCookRowHtml(meal)}
      <div class="meal-body">
        <div class="meal-recipe">${meal.aiRecipe ? aiRecipeHtml(meal) : meal.dishes.map(dishBlockHtml).join('')}</div>
        <div class="meal-table-wrap">${allocationTableHtml(meal)}</div>
      </div>
    </article>`;
  }

  function mealsHtml() {
    return `<div class="meals-list">${state.plan.meals.map((meal, idx) => mealCardHtml(meal, idx)).join('')}</div>`;
  }

  function catIcon(cat) {
    return ({ 主食: '谷', 肉蛋奶: '蛋', 蔬菜: '蔬', 坚果: '果', 坚果油脂: '油', 调味: '盐' })[cat] || '食';
  }
  function shopKey(date) { return `yizhuo.shop.${date}`; }
  function loadShopChecked(date) {
    try {
      const raw = localStorage.getItem(shopKey(date));
      const obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (_) { return {}; }
  }
  function saveShopChecked(date, obj) {
    try { localStorage.setItem(shopKey(date), JSON.stringify(obj)); } catch (_) { /* noop */ }
  }
  function shopSub(item) {
    if (item.foodId === 'salt') return '全家三餐烹调用盐合计';
    if (item.cookedYield) return `生/干重 · 熟重约 ${round5(item.grams * item.cookedYield.mult)} g ${item.cookedYield.label}`;
    if (item.foodId === 'avocado') return '可食部生重';
    if (item.tag) return item.tag;
    const n = String(item.name || '');
    if (n.includes('（生）') || n.includes('(生)')) return '生重';
    if (n.includes('（干）') || n.includes('(干)')) return '干重';
    if (n.includes('可食部')) return '可食部生重';
    if (['greek_yogurt', 'skyr', 'whole_wheat_toast'].includes(item.foodId)) return '即食';
    if (['walnut', 'almond'].includes(item.foodId)) return '原味';
    if (item.foodId === 'olive_oil') return '烹调用';
    if (item.category === '蔬菜') return '可食部生重';
    if (['chicken_breast', 'chicken_thigh', 'shrimp', 'sea_bass', 'cod', 'tilapia', 'lean_beef', 'pork_tenderloin', 'tuna_water'].includes(item.foodId)) return '可食部生重';
    return '';
  }

  function shopItemHtml(item, checked) {
    const isChecked = isShopChecked(checked, item);
    const qty = item.foodId === 'salt' ? fmt1(item.grams) : String(Math.round(Number(item.grams) || 0));
    const sub = shopSub(item);
    return `<label class="shop-item ${isChecked ? 'checked' : ''}">
      <input class="shop-check" type="checkbox" data-shop-check="${esc(item.foodId)}" ${isChecked ? 'checked' : ''}>
      <span class="shop-box" aria-hidden="true">${ICON.check}</span>
      <span class="shop-name">${esc(item.name)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>
      <span class="shop-qty">${qty}<small>g</small></span>
    </label>`;
  }

  function condimentHtml(c, checked) {
    if (!c.foodId) {
      return `<div class="shop-item pantry-item">
        <span class="pantry-tag">常备</span>
        <span class="shop-name">${esc(c.name)}<small>${esc(c.note)}</small></span>
        <span class="shop-qty pantry-qty">${esc(c.qty)}</span>
      </div>`;
    }
    const isChecked = isShopChecked(checked, c);
    return `<label class="shop-item ${isChecked ? 'checked' : ''}">
      <input class="shop-check" type="checkbox" data-shop-check="${esc(c.foodId)}" ${isChecked ? 'checked' : ''}>
      <span class="shop-box" aria-hidden="true">${ICON.check}</span>
      <span class="shop-name">${esc(c.name)}<small>${esc(c.note)}</small></span>
      <span class="shop-qty">${esc(c.qty)}${c.unit === 'g' ? '<small>g</small>' : ''}</span>
    </label>`;
  }

  function shoppingHtml() {
    const plan = state.plan;
    const tomorrow = isTomorrowView();
    const g = prepGrouped(plan);
    const notes = prepNotesForView(plan);
    const checked = loadShopChecked(state.date);
    const totalCount = plan.shopping.length;
    const checkedCount = plan.shopping.filter((x) => isShopChecked(checked, x)).length;
    const foodCount = g.groups.reduce((n, grp) => n + grp.items.length, 0);

    const groupsHtml = g.groups.map((grp) => `<div class="shop-card">
      <div class="shop-card-head"><span class="shop-cat-icon" aria-hidden="true">${esc(catIcon(grp.cat))}</span><h3 class="shop-cat-name">${esc(grp.cat)}</h3><span class="shop-cat-count">${grp.items.length} 样</span></div>
      ${grp.items.map((item) => shopItemHtml(item, checked)).join('')}
    </div>`).join('');

    const condimentsHtml = `<div class="shop-card condiments-card">
      <div class="shop-card-head"><span class="shop-cat-icon" aria-hidden="true">盐</span><h3 class="shop-cat-name">调味品</h3><span class="shop-cat-count">${g.condCount} 样要买</span></div>
      ${g.condiments.map((c) => condimentHtml(c, checked)).join('')}
    </div>`;

    return `<div class="shop-head">
      <div>
        <div class="overline">02 / 采购清单 · 提前准备</div>
        <h2 class="section-title">${tomorrow ? '今晚买齐，明天开做' : '今天买齐，今天开做'}</h2>
        <p class="section-note" style="margin-top:8px">全家一天总量 · ${foodCount} 样食材 + ${g.condCount} 样调味 · 已勾选 <strong id="shop-checked-count">${checkedCount}</strong> / ${totalCount} 样</p>
      </div>
      <div class="shop-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-action="copy-shopping">${ICON.copy}复制清单</button>
        <button type="button" class="text-btn" data-action="reset-shopping">清空勾选</button>
      </div>
    </div>
    <div class="shop-grid">${groupsHtml}${condimentsHtml}</div>
    <div class="prep-notes-card" aria-label="可以提前做的准备">
      <div class="prep-notes-head">
        <span class="shop-cat-icon" aria-hidden="true">备</span>
        <div><h3 class="shop-cat-name">可以提前做的准备</h3></div>
      </div>
      <ol class="prep-notes">${notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ol>
    </div>`;
  }

  function renderPlanSections() {
    if (state.view !== 'family' || !state.plan) return;
    const sumSlot = document.getElementById('summary-slot');
    if (!sumSlot) return;
    sumSlot.innerHTML = summaryCardHtml();
    updateDateControls();
    const menuHead = document.getElementById('menu-head-slot');
    if (menuHead) menuHead.innerHTML = menuHeadHtml();
    const swapBar = document.getElementById('swap-bar-slot');
    if (swapBar) swapBar.innerHTML = swapBarHtml();
    const mealsSlot = document.getElementById('meals-slot');
    if (mealsSlot) mealsSlot.innerHTML = mealsHtml();
    const shopSlot = document.getElementById('shopping-slot');
    if (shopSlot) shopSlot.innerHTML = shoppingHtml();
    updateNutritionLabels();
  }

  function updateShopCheckedCount() {
    const el = document.getElementById('shop-checked-count');
    if (!el) return;
    el.textContent = String($$('#shopping-slot .shop-check:checked').length);
  }

  /* ───────────── 个人视图 ───────────── */
  function personalFoodSub(it, grams) {
    if (it.cookedYield) return `干重 ${Math.round(grams)} g · 约 ${round5(grams * it.cookedYield.mult)} g ${it.cookedYield.label}`;
    if (it.foodId === 'olive_oil') return '烹调用油 · 按全家用量加入';
    if (it.foodId === 'greek_yogurt' || it.foodId === 'skyr') return `${rawTag(it)} · 无糖`;
    if (it.foodId === 'whole_wheat_toast') return '即食 · 全麦无糖';
    if (it.foodId === 'whole_wheat_bagel' || it.foodId === 'whole_wheat_english_muffin') return '即食 · 全麦';
    if (it.foodId === 'egg_white') return '生重 · 煎熟后称重';
    if (it.foodId === 'tuna_water') return '沥干重 · 可食部';
    if (it.foodId === 'avocado') return '可食部生重';
    if (it.tag === '原味' || it.foodId === 'walnut' || it.foodId === 'almond') return '原味 · 称重后撒入';
    if (it.category === '蔬菜' || it.role === 'protein') return '可食部生重';
    return rawTag(it);
  }

  function personalDishHtml(dish, member, includeSteps = true) {
    const hasSeasoning = dish.items.some((it) => it.role === 'seasoning' && it.foodId !== 'salt');
    const rows = dish.items
      .filter((it) => Number(it.byMember && it.byMember[member.id]) > 0)
      .map((it) => {
        const g = Number(it.byMember[member.id]) || 0;
        return `<div class="me-food-row">
          <div class="me-food-main"><span class="me-food-name">${esc(it.short)}</span><span class="me-food-note">${esc(personalFoodSub(it, g))}</span></div>
          <div class="me-food-amount"><strong>${Math.round(g)}</strong><span>g</span></div>
        </div>`;
      }).join('');
    const salt = dish.saltBearing
      ? `<div class="me-food-row salt">
          <div class="me-food-main"><span class="me-food-name">食盐（本餐你的份额）</span><span class="me-food-note">${hasSeasoning ? '菜谱另有调味料，其盐不计入 4.5 g 预算' : '按你的主菜克数从本锅分得，不要再额外加酱油'}</span></div>
          <div class="me-food-amount"><strong>${fmt1(dish.saltByMember && dish.saltByMember[member.id])}</strong><span>g</span></div>
        </div>`
      : '';
    const steps = dish.steps.map((s) => `<li><span>${esc(s)}</span></li>`).join('');
    const details = includeSteps ? `<details class="recipe-details">
        <summary><span class="summary-label">做法 · 全家一锅出</span>${dish.saltBearing ? `<span class="summary-salt">本锅共加盐 ${fmt1(dish.saltTotal)} g</span>` : ''}</summary>
        <ol class="dish-steps compact">${steps}</ol>
        ${dish.saltBearing ? `<p class="recipe-note">本锅盐量是全家总量，已按每人主菜份量比例分到个人；你的份额见上面的「食盐」。${hasSeasoning ? '菜谱里的酱油、味噌等调味料另外计入热量，其盐不计入 4.5 g 食盐预算。' : '不要再额外加酱油、蚝油或鸡精。'}</p>` : ''}
      </details>` : '';
    return `<div class="me-dish">
      <div class="me-dish-head"><div><span class="dish-kind">${esc(dish.kindLabel)}</span><h4>${esc(dish.name)}</h4></div></div>
      <div class="me-food-rows">${rows}${salt}</div>
      ${details}
    </div>`;
  }

  function personalMealHtml(meal, member, idx) {
    const sum = (member.mealSummary && member.mealSummary[meal.key]) || {};
    return `<article class="me-meal-card" data-meal="${esc(meal.key)}" aria-labelledby="me-meal-title-${esc(meal.key)}">
      <div class="me-meal-head">
        <div class="meal-title-group">
          <span class="meal-index" aria-hidden="true">${String(idx + 1).padStart(2, '0')}</span>
          <div>
            <div class="meal-title-line"><h3 id="me-meal-title-${esc(meal.key)}">${esc(meal.name)}</h3><span class="meal-time">${esc(meal.time)}</span></div>
          </div>
        </div>
        <div class="me-meal-kcal"><strong>${fmtGroup(sum.kcal || 0)}</strong><span>kcal</span></div>
      </div>
      ${mealCookRowHtml(meal)}
      ${meal.dishes.map((dish) => personalDishHtml(dish, member, !meal.aiRecipe)).join('')}
      ${meal.aiRecipe ? aiRecipeHtml(meal) : ''}
      <div class="me-meal-foot">
        <span>本餐合计：蛋白 ${fmtMacro(sum.protein)} g · 碳水 ${fmtMacro(sum.carbs)} g · 脂肪 ${fmtMacro(sum.fat)} g</span>
        <span class="meal-salt">盐约 ${fmt1(sum.salt || 0)} g</span>
      </div>
    </article>`;
  }

  function mePreviewTargetsHtml(weightRaw, training) {
    if (!isValidWeight(weightRaw)) return '<span class="me-preview-invalid">体重请填写 30–150 kg 之间的数字</span>';
    const w = Number(weightRaw);
    const mult = training ? 2 : 1.5;
    const p = round1(w * mult);
    const f = training ? 50 : 40;
    const kcal = Math.round(4 * p + 4 * p + 9 * f);
    return `按当前填写：蛋白 <strong>${fmtMacro(p)} g</strong> · 碳水 <strong>${fmtMacro(p)} g</strong> · 脂肪 <strong>${f} g</strong> · 约 <strong>${fmtGroup(kcal)} kcal</strong> <small>· ${training ? '训练日 2.0×' : '休息日 1.5×'}</small>`;
  }

  function personalWeightCardHtml(member) {
    const draft = state.meDraft || {};
    const rawWeight = draft.weight !== undefined ? draft.weight : member.weight;
    const training = draft.training !== undefined ? !!draft.training : !!member.training;
    const valid = isValidWeight(rawWeight);
    const busy = !!state.busy.me;
    return `<section class="me-weight-card" id="me-weight-card" aria-labelledby="me-weight-title">
      <div class="me-weight-copy">
        <div class="overline">我的体重</div>
        <h2 class="me-weight-title" id="me-weight-title">更新我的体重</h2>
      </div>
      <form class="me-weight-form" data-form="me-weight" autocomplete="off" novalidate>
        <div class="me-weight-field">
          <div class="weight-label"><span>体重（kg）</span><span>30–150</span></div>
          <div class="weight-control">
            <button type="button" class="step-btn" data-action="me-weight-step" data-step="-1" aria-label="减少 0.5 公斤" ${busy ? 'disabled' : ''}>−</button>
            <input class="weight-input ${valid ? '' : 'is-invalid'}" id="me-weight-input" name="weight" type="number" inputmode="decimal" min="30" max="150" step="0.5" value="${rawWeight == null ? '' : esc(rawWeight)}" placeholder="60" aria-label="我的体重（公斤）" ${busy ? 'disabled' : ''}>
            <span class="weight-unit">kg</span>
            <button type="button" class="step-btn" data-action="me-weight-step" data-step="1" aria-label="增加 0.5 公斤" ${busy ? 'disabled' : ''}>＋</button>
          </div>
        </div>
        <div class="me-weight-field">
          <div class="seg-toggle" role="group" aria-label="今天是否训练">
            <button type="button" class="seg-btn ${training ? '' : 'active'}" data-action="me-set-training" data-training="0" aria-pressed="${!training}" ${busy ? 'disabled' : ''}><span>休息日</span><small>1.5×</small></button>
            <button type="button" class="seg-btn train ${training ? 'active' : ''}" data-action="me-set-training" data-training="1" aria-pressed="${training}" ${busy ? 'disabled' : ''}><span>训练日</span><small>2.0×</small></button>
          </div>
        </div>
        <button type="submit" class="btn btn-primary me-weight-save" id="me-weight-save" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>正在保存…' : '保存我的体重'}</button>
        <div class="me-weight-preview" id="me-weight-preview">${mePreviewTargetsHtml(rawWeight, training)}</div>
        <div class="modal-error" id="me-weight-error" role="alert"></div>
      </form>
    </section>`;
  }

  function currentMeForm() {
    const member = planMember(state.meId);
    const draft = state.meDraft || {};
    const weightRaw = draft.weight !== undefined ? draft.weight : (member ? member.weight : '');
    const training = draft.training !== undefined ? !!draft.training : !!(member && member.training);
    return { member, weightRaw, training };
  }

  function updateMeDraft(patch) {
    state.meDraft = { ...(state.meDraft || {}), ...patch };
    const { weightRaw, training } = currentMeForm();
    const preview = $('#me-weight-preview');
    if (preview) preview.innerHTML = mePreviewTargetsHtml(weightRaw, training);
    const input = $('#me-weight-input');
    if (input && patch.weight !== undefined) input.classList.toggle('is-invalid', !isValidWeight(weightRaw));
    const err = $('#me-weight-error');
    if (err) { err.classList.remove('show'); err.textContent = ''; }
  }

  function stepMeWeight(step) {
    if (state.busy.me || !step) return;
    const { weightRaw } = currentMeForm();
    const cur = isValidWeight(weightRaw) ? Number(weightRaw) : 60;
    const next = Math.min(150, Math.max(30, round1(cur + step * 0.5)));
    const input = $('#me-weight-input');
    if (input) { input.value = fmtWeight(next); input.classList.remove('is-invalid'); }
    updateMeDraft({ weight: fmtWeight(next) });
  }

  function setMeTraining(training) {
    if (state.busy.me) return;
    const next = !!training;
    const { training: cur } = currentMeForm();
    if (cur === next) return;
    updateMeDraft({ training: next });
    $$('#me-weight-card [data-action="me-set-training"]').forEach((btn) => {
      const on = (btn.dataset.training === '1') === next;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  async function saveMyWeight() {
    if (isPlanBusy()) { toast('等当前操作完成后再保存体重。', 'info'); return; }
    const { member, weightRaw, training } = currentMeForm();
    if (!member) { toast('没有找到你的成员信息。', 'error'); return; }
    const errEl = $('#me-weight-error');
    const showErr = (msg) => {
      if (errEl) { errEl.textContent = msg; errEl.classList.add('show'); }
      const input = $('#me-weight-input');
      if (input) input.classList.add('is-invalid');
    };
    if (errEl) { errEl.classList.remove('show'); errEl.textContent = ''; }
    if (!isValidWeight(weightRaw)) {
      showErr('体重请填写 30–150 kg 之间的数字，比如 62.5。');
      const input = $('#me-weight-input');
      if (input) input.focus();
      return;
    }
    const weight = round1(Number(weightRaw));
    if (weight === round1(member.weight) && training === !!member.training) {
      state.meDraft = null;
      renderPersonalView(member);
      toast('没有变化，仍按原数据计算。', 'info');
      return;
    }
    state.busy.me = true;
    const requestDate = state.date;
    renderPersonalView(member);
    try {
      const res = await api(`/api/members/${encodeURIComponent(member.id)}`, {
        method: 'PATCH',
        body: { weight, training, date: requestDate, revision: state.revision },
      });
      state.busy.me = false;
      state.meDraft = null;
      state.members = (res.members || []).map((m) => ({ ...m, _lastValidWeight: m.weight }));
      if (state.date !== requestDate) {
        if (res.plan && Number.isFinite(res.plan.revision)) state.revision = res.plan.revision;
        await reloadPlanFromServer();
        toast('已保存，今天和明天的份量已经按新数据更新。', 'ok');
        return;
      }
      acceptPlanResponse(res);
      const updated = planMember(member.id);
      if (updated && state.view === 'me' && state.meId === member.id) {
        renderPersonalView(updated);
      } else {
        refreshPlanUI();
      }
      toast('已保存，今天和明天的份量已经按新数据更新。', 'ok');
    } catch (err) {
      state.busy.me = false;
      if (err.status === 409) {
        await reloadPlanFromServer();
        const conflictError = $('#me-weight-error');
        if (conflictError) {
          conflictError.textContent = '家里数据刚被其他设备更新，已刷新。请确认后重新保存。';
          conflictError.classList.add('show');
        }
        toast('家里数据刚被其他设备更新，已刷新，请确认后重新保存。', 'warn');
        return;
      }
      const m = planMember(member.id) || member;
      if (state.view === 'me' && state.meId === member.id) renderPersonalView(m);
      const e2 = $('#me-weight-error');
      if (e2) { e2.textContent = err.message || '保存失败，请稍后再试。'; e2.classList.add('show'); }
      toast(err.message, 'error');
    }
  }

  function renderPersonalView(member) {
    const app = document.getElementById('app');
    if (!app) return;
    const plan = state.plan;
    const tomorrow = isTomorrowView();
    const dayWord = tomorrow ? '明日' : '今日';
    const relDay = tomorrow ? '明天' : '今天';
    const busyBanner = state.busy.ai
      ? `<div class="me-busy"><span class="spinner" aria-hidden="true"></span><span>AI 正在为全家设计新菜单并校验份量，稍等片刻…</span></div>`
      : '';
    app.innerHTML = `
      <section class="me-hero">
        <div class="me-hero-copy">
          <div class="eyebrow"><span class="eyebrow-dot" aria-hidden="true"></span><span data-date-label>—</span></div>
          ${daySwitchHtml('me-day-switch')}
          <h1 class="me-title">你好，<em>${esc(member.name)}</em>。</h1>
          <div class="me-tags">
            <span class="pill pill-strong">${member.training ? '训练日 · 2.0×' : '休息日 · 1.5×'}</span>
            <span class="pill">体重 ${fmtWeight(member.weight)} kg</span>
            <span class="pill">${esc(plan.template.name)}</span>
            <span class="pill">体重更新 ${esc(fmtUpdatedAt(member.weightUpdatedAt))}</span>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn btn-ghost" data-action="copy-my-link">${ICON.copy} 复制我的固定链接</button>
          </div>
        </div>
        <aside class="summary-card me-summary" aria-label="我的${dayWord}总量">
          <div class="sum-head">
            <div><div class="sum-kicker">我的${dayWord}总量</div><div class="sum-title">${esc(member.name)} 的份量</div></div>
            <span class="sum-badge">${member.training ? '训练日' : '休息日'}</span>
          </div>
          <div class="sum-energy"><span class="sum-kcal">${fmtGroup(member.targets.kcal)}</span><span class="sum-unit">kcal<small>/ ${relDay}目标</small></span></div>
          <div class="sum-sub">实际约 ${fmtGroup(member.actual.kcal)} kcal</div>
          <div class="sum-macros">
            <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot p"></i>蛋白质</span><strong>${fmtMacro(member.targets.protein)}<small>g</small></strong></div>
            <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot c"></i>碳水</span><strong>${fmtMacro(member.targets.carbs)}<small>g</small></strong></div>
            <div class="sum-macro"><span class="sum-macro-label"><i class="macro-dot f"></i>脂肪</span><strong>${fmtMacro(member.targets.fat)}<small>g</small></strong></div>
          </div>
          <div class="sum-salt">
            <span class="sum-salt-icon">盐</span>
            <div><strong>另加食盐预计 ${fmt1(member.salt)} g</strong></div>
          </div>
        </aside>
      </section>
      ${personalWeightCardHtml(member)}
      ${busyBanner}
      <section class="me-meals" aria-label="我的${dayWord}三餐份量">
        ${plan.meals.map((meal, idx) => personalMealHtml(meal, member, idx)).join('')}
      </section>
      <section class="me-cta">
        <a class="btn btn-primary" href="${esc(familyHref())}">查看全家${dayWord}份量 ${ICON.arrowRight}</a>
      </section>
      <footer class="footer footer-mini">
        <button type="button" class="info-entry" data-action="open-rules" aria-haspopup="dialog">
          <span class="info-entry-icon">${ICON.info}</span>
          <span class="info-entry-label">使用说明与计算规则</span>
          <span class="info-entry-arrow">${ICON.arrowRight}</span>
        </button>
      </footer>`;
    updateDateControls();
  }

  /* ───────────── 换桌 / AI 菜单 / 换菜 ───────────── */
  async function runRotate() {
    if (state.view !== 'family' || isPlanBusy()) return;
    state.busy.rotate = true;
    renderPlanSections();
    try {
      const res = await api('/api/plan/rotate', { method: 'POST', body: { date: state.date, direction: 1 } });
      acceptPlanResponse(res);
      state.busy.rotate = false;
      state.swapDraft = '';
      renderPlanSections();
      toast(res.message || `已经给${relDayWord()}换了一套菜单，份量重新算好了。`, 'ok');
    } catch (err) {
      state.busy.rotate = false;
      renderPlanSections();
      toast(err.message, 'error');
    }
  }

  async function runAiVariation(options = {}) {
    const auto = !!options.auto;
    if (isPlanBusy()) return;
    if (!(state.ai && state.ai.ready)) {
      if (!auto) openSettings('接入一个大模型 API 后，就能让 AI 为今天或明天重新设计一桌菜单，也能听懂更复杂的换菜要求。');
      return;
    }
    state.busy.ai = true;
    if (state.view === 'me') {
      const m = planMember(state.meId);
      if (m) renderPersonalView(m);
    } else {
      renderPlanSections();
    }
    try {
      const res = await api('/api/plan/ai-variation', { method: 'POST', body: { date: state.date } });
      acceptPlanResponse(res);
      state.busy.ai = false;
      state.swapDraft = '';
      if (res.aiFallback) state.warning = res.message || state.warning || 'AI 这次没成功，原有菜单没有改动。';
      refreshPlanUI();
      if (res.aiFallback) toast(res.message || 'AI 这次没成功，原有菜单没有改动。', 'warn');
      else toast(res.message || `AI 已为${relDayWord()}重新设计菜单，每个人的份量都校验好了。`, 'ok');
    } catch (err) {
      state.busy.ai = false;
      refreshPlanUI();
      toast(err.message, 'error');
    }
  }

  async function submitSwapText(text) {
    const value = String(text == null ? '' : text).trim();
    if (!value) { toast('先告诉我想换哪样食材，比如「鲈鱼买不到，换成虾仁」。', 'info'); return; }
    if (isPlanBusy()) return;
    state.swapDraft = value;
    state.busy.swap = true;
    renderPlanSections();
    try {
      const res = await api('/api/plan/substitute', { method: 'POST', body: { date: state.date, text: value } });
      acceptPlanResponse(res);
      state.busy.swap = false;
      state.swapDraft = '';
      renderPlanSections();
      toast(res.message || res.reply || '已经换好，份量重新算过了。', 'ok');
    } catch (err) {
      state.busy.swap = false;
      renderPlanSections();
      toast(err.message, 'error');
    }
  }

  /* ───────────── AI 自动设计 ───────────── */
  function autoAiKey(date) { return `yizhuo.autoai.${date}`; }
  async function maybeAutoAi() {
    if (state.autoAiInFlight || !state.plan || isPlanBusy()) return;
    if (!(state.ai && state.ai.ready && state.ai.autoDaily)) return;
    if (state.date !== state.tomorrow) return;
    if (state.plan.template && state.plan.template.source === 'ai') return;
    if (state.plan.overrideSource && state.plan.overrideSource !== 'default') return;
    let seen = false;
    try { seen = sessionStorage.getItem(autoAiKey(state.date)) === '1'; } catch (_) { seen = false; }
    if (seen) return;
    try { sessionStorage.setItem(autoAiKey(state.date), '1'); } catch (_) { /* noop */ }
    state.autoAiInFlight = true;
    try {
      await runAiVariation({ auto: true });
    } finally {
      state.autoAiInFlight = false;
    }
  }

  /* ───────────── 采购清单操作 ───────────── */
  function resetShopping() {
    saveShopChecked(state.date, {});
    renderPlanSections();
    toast(`已清空${relDayWord()}的采购勾选。`, 'info');
  }

  async function copyShoppingList() {
    const plan = state.plan;
    if (!plan) return;
    const g = prepGrouped(plan);
    const notes = prepNotesForView(plan);
    const relDay = relDayWord();
    const lines = [`【一桌净食】${relDay} ${dateMain(state.date)} ${weekdayOf(state.date)} · ${plan.template.name}`, `采购清单（全家 ${plan.members.length} 人份）`];
    for (const grp of g.groups) {
      lines.push('', `〔${grp.cat}〕`);
      for (const item of grp.items) {
        const sub = shopSub(item);
        lines.push(`□ ${item.name} ${prepItemQty(item)}${sub ? `（${sub}）` : ''}`);
      }
    }
    lines.push('', '〔调味品〕');
    for (const c of g.condiments) {
      const qty = c.unit === 'g' ? `${c.qty} g` : c.qty;
      lines.push(`${c.foodId ? '□' : '·'} ${c.name} ${qty}${c.optional ? '（可选，厨房常备）' : ''}${c.foodId ? `（${c.note}）` : ''}`);
    }
    lines.push('', '〔可以提前做的准备〕');
    notes.forEach((note, index) => lines.push(`${index + 1}. ${note}`));
    lines.push('', '备注：克数为全家一天总量；肉、蔬菜按可食部生重，米面燕麦为干重。酱油、味噌等调味料的盐不计入 4.5 g 食盐预算。勾选只在当前设备的浏览器里保存。');
    const ok = await copyText(lines.join('\n'));
    toast(ok ? '采购清单和提前准备已复制，可以直接发到家庭群。' : '复制失败，请手动选择文本复制。', ok ? 'ok' : 'error');
  }

  async function copyMyLink() {
    if (!state.meId) { toast('没有找到你的成员信息。', 'error'); return; }
    const url = memberLink(state.meId);
    const ok = await copyText(url);
    toast(ok ? '已复制你的固定链接，发到手机上打开就能收藏。' : '复制失败，请手动复制地址栏链接。', ok ? 'ok' : 'error');
  }

  async function handleCopyButton(el) {
    const ok = await copyText(el.dataset.copy || '');
    toast(ok ? (el.dataset.toast || '已复制到剪贴板。') : '复制失败，请长按或手动选择文本复制。', ok ? 'ok' : 'error');
  }

  /* ───────────── 弹窗：渲染与基础控制 ───────────── */
  function openModal(modal) {
    state.lastFocused = document.activeElement;
    state.modal = modal;
    renderModal();
  }
  function openSettings(hint) {
    if (state.modal) return;
    openModal({ type: 'settings', hint: hint || '' });
  }
  function openMembers() {
    if (state.modal) return;
    if (isPlanBusy()) { toast('等当前操作完成后再打开成员设置。', 'info'); return; }
    openModal({ type: 'members' });
  }
  function setModalBackgroundInert(inert) {
    for (const id of ['topbar-inner', 'app']) {
      const el = document.getElementById(id);
      if (el) el.inert = inert;
    }
  }
  function trapModalFocus(e) {
    const modal = document.querySelector('#modal-root .modal');
    if (!modal) return;
    const timerRoot = document.getElementById('timer-root');
    const roots = timerRoot ? [modal, timerRoot] : [modal];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = roots
      .flatMap((root) => $$(selector, root))
      .filter((el) => !el.hidden && el.getClientRects().length > 0);
    if (!focusable.length) { e.preventDefault(); return; }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!roots.some((root) => root.contains(active))) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }
  function renderModal() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    if (!state.modal) {
      root.innerHTML = '';
      document.body.classList.remove('modal-open');
      setModalBackgroundInert(false);
      return;
    }
    let html = '';
    if (state.modal.type === 'settings') html = settingsModalHtml();
    else if (state.modal.type === 'share') html = shareModalHtml();
    else if (state.modal.type === 'swap') html = swapModalHtml();
    else if (state.modal.type === 'rules') html = rulesModalHtml();
    else if (state.modal.type === 'members') html = membersModalHtml();
    else if (state.modal.type === 'nutrition') html = nutritionModalHtml();
    else if (state.modal.type === 'cook') html = renderCookModal();
    root.innerHTML = `<div class="modal-layer">${html}</div>`;
    document.body.classList.add('modal-open');
    setModalBackgroundInert(true);
    if (state.modal.type === 'members') renderMembers();
    const focusSel = state.modal.type === 'settings' ? '#ai-base' : state.modal.type === 'cook' ? '.cook-primary' : '.modal-close';
    setTimeout(() => {
      const current = state.modal;
      if (!current) return;
      const el = root.querySelector(focusSel) || root.querySelector('.modal-close');
      if (el && !el.disabled) { try { el.focus({ preventScroll: true }); } catch (_) { el.focus(); } }
    }, 30);
  }
  function closeModal(force) {
    if (!state.modal) return;
    if (!force && (state.busy.setting || state.busy.testing || (state.modal.type === 'swap' && state.busy.swap))) return;
    releaseCookWakeLock();
    state.modal = null;
    setModalBackgroundInert(false);
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
    document.body.classList.remove('modal-open');
    const last = state.lastFocused;
    state.lastFocused = null;
    if (last && typeof last.focus === 'function' && document.contains(last)) {
      try { last.focus({ preventScroll: true }); } catch (_) { /* noop */ }
    }
  }

  function cookMealForModal() {
    if (!state.plan || !state.modal || state.modal.type !== 'cook') return null;
    return state.plan.meals.find((meal) => meal.key === state.modal.data.mealKey) || null;
  }
  function openCook(mealKey) {
    if (state.modal || isPlanBusy() || !state.plan) return;
    const meal = state.plan.meals.find((item) => item.key === mealKey);
    if (!meal || !flattenCookSteps(meal).length) return;
    openModal({ type: 'cook', data: { mealKey, index: 0 } });
    acquireCookWakeLock();
  }
  function moveCook(delta) {
    if (!state.modal || state.modal.type !== 'cook') return;
    const meal = cookMealForModal();
    if (!meal) return;
    const total = flattenCookSteps(meal).length;
    state.modal.data.index = Math.max(0, Math.min(total, state.modal.data.index + delta));
    renderModal();
  }
  const TIMER_STORAGE_KEY = 'yizhuo.timer.v1';
  function timerSecondsLeft() {
    if (!state.timer) return 0;
    const ms = state.timer.running ? state.timer.endAt - Date.now() : state.timer.remainingMs;
    return Math.max(0, Math.ceil(ms / 1000));
  }
  function saveFloatingTimer() {
    try {
      if (!state.timer) localStorage.removeItem(TIMER_STORAGE_KEY);
      else localStorage.setItem(TIMER_STORAGE_KEY, JSON.stringify({ ...state.timer, open: state.timerOpen }));
    } catch (_) { /* noop */ }
  }
  function assignTimerInterval() {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = state.timer && state.timer.running ? setInterval(tickFloatingTimer, 1000) : null;
  }
  function vibrateTimer() {
    try { if (typeof navigator.vibrate === 'function') navigator.vibrate([200, 100, 200]); } catch (_) { /* ignore */ }
  }
  function startFloatingTimer(seconds, label) {
    const total = Math.max(1, Math.round(Number(seconds) || 0));
    const now = Date.now();
    state.timer = { running: true, endAt: now + total * 1000, remainingMs: total * 1000, label: String(label || '自定义计时'), totalSeconds: total };
    state.timerOpen = true;
    assignTimerInterval();
    saveFloatingTimer();
    renderFloatingTimer();
  }
  function pauseOrResumeFloatingTimer() {
    if (!state.timer) return;
    if (state.timer.running) {
      state.timer.remainingMs = Math.max(0, state.timer.endAt - Date.now());
      state.timer.running = false;
      state.timer.endAt = null;
    } else {
      state.timer.running = true;
      state.timer.endAt = Date.now() + state.timer.remainingMs;
    }
    state.timerOpen = true;
    assignTimerInterval();
    saveFloatingTimer();
    renderFloatingTimer();
  }
  function addMinuteFloatingTimer() {
    if (!state.timer) return;
    if (state.timer.running) state.timer.endAt += 60000;
    else state.timer.remainingMs += 60000;
    state.timer.totalSeconds += 60;
    saveFloatingTimer();
    if (state.timer.running) tickFloatingTimer();
    else renderFloatingTimer();
  }
  function clearFloatingTimer(open) {
    if (state.timerInterval) clearInterval(state.timerInterval);
    state.timerInterval = null;
    state.timer = null;
    if (open === false) state.timerOpen = false;
    saveFloatingTimer();
    renderFloatingTimer();
  }
  function tickFloatingTimer() {
    if (!state.timer || !state.timer.running) return;
    if (timerSecondsLeft() <= 0) {
      const label = state.timer.label;
      state.timer = null;
      if (state.timerInterval) clearInterval(state.timerInterval);
      state.timerInterval = null;
      saveFloatingTimer();
      renderFloatingTimer();
      toast(`计时结束：${label}`, 'ok');
      vibrateTimer();
      return;
    }
    const seconds = timerSecondsLeft();
    const remaining = document.getElementById('timer-remaining');
    if (remaining) remaining.textContent = formatCookClock(seconds);
    const fabTime = document.querySelector('.timer-fab-time');
    if (fabTime) fabTime.textContent = formatCookClock(seconds);
  }
  function toggleFloatingTimer() {
    state.timerOpen = !state.timerOpen;
    if (state.timer) saveFloatingTimer();
    renderFloatingTimer();
    if (state.timerOpen && !state.timer) {
      setTimeout(() => {
        const input = document.getElementById('timer-minutes');
        if (input) { try { input.focus(); input.select(); } catch (_) { /* noop */ } }
      }, 30);
    }
  }
  function startCustomFloatingTimer() {
    const input = document.getElementById('timer-minutes');
    const minutes = Number(input && input.value);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) { toast('计时请输入 1–180 分钟。', 'warn'); return; }
    state.timerMinutes = String(minutes);
    startFloatingTimer(Math.round(minutes * 60), '自定义计时');
  }
  function restoreFloatingTimer() {
    try {
      const raw = JSON.parse(localStorage.getItem(TIMER_STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return;
      const label = String(raw.label || '计时');
      if (raw.running && Number.isFinite(Number(raw.endAt))) {
        const remainingMs = Number(raw.endAt) - Date.now();
        if (remainingMs <= 0) {
          localStorage.removeItem(TIMER_STORAGE_KEY);
          toast(`计时结束：${label}`, 'ok');
          vibrateTimer();
          return;
        }
        state.timer = { running: true, endAt: Number(raw.endAt), remainingMs, label, totalSeconds: Number(raw.totalSeconds) || Math.ceil(remainingMs / 1000) };
      } else if (Number(raw.remainingMs) > 0) {
        state.timer = { running: false, endAt: null, remainingMs: Number(raw.remainingMs), label, totalSeconds: Number(raw.totalSeconds) || Math.ceil(Number(raw.remainingMs) / 1000) };
      } else return;
      state.timerOpen = !!raw.open;
      assignTimerInterval();
    } catch (_) { /* ignore corrupt or unavailable storage */ }
  }
  function renderFloatingTimer() {
    const root = document.getElementById('timer-root');
    if (!root) return;
    const timer = state.timer;
    const left = timerSecondsLeft();
    const fab = timer
      ? `<span class="timer-fab-time">${formatCookClock(left)}</span><span class="timer-fab-label">${esc(timer.label)}</span>`
      : '<span class="timer-fab-icon" aria-hidden="true">◷</span><span>计时</span>';
    const presets = [1, 3, 5, 10, 15, 30].map((minutes) => `<button type="button" class="timer-preset" data-action="timer-preset" data-minutes="${minutes}">${minutes} 分钟</button>`).join('');
    const idle = `<div class="timer-idle">
      <label for="timer-minutes">需要多少分钟？</label>
      <div class="timer-input-row"><input id="timer-minutes" type="number" min="1" max="180" step="0.5" inputmode="decimal" value="${esc(state.timerMinutes || '5')}"><span>分钟</span><button type="button" class="btn btn-primary btn-sm" data-action="timer-start">开始计时</button></div>
      <div class="timer-presets">${presets}</div>
    </div>`;
    const running = timer ? `<div class="timer-running">
      <strong id="timer-remaining" aria-live="polite">${formatCookClock(left)}</strong>
      <span class="timer-running-label">${esc(timer.label)}</span>
      <div class="timer-controls">
        <button type="button" class="btn btn-primary btn-sm" data-action="timer-pause">${timer.running ? '暂停' : '继续'}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="timer-plus">+1 分钟</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="timer-reset">重置</button>
      </div>
    </div>` : '';
    root.innerHTML = `<button type="button" class="timer-fab" data-action="timer-toggle" aria-expanded="${state.timerOpen ? 'true' : 'false'}" aria-controls="timer-panel">${fab}</button>
      ${state.timerOpen ? `<section id="timer-panel" class="timer-panel" role="region" aria-label="悬浮计时器">
        <div class="timer-panel-head"><strong>${timer ? '计时中' : '悬浮计时器'}</strong><button type="button" class="timer-panel-close" data-action="timer-toggle" aria-label="收起计时器">×</button></div>
        ${timer ? running : idle}
      </section>` : ''}`;
  }
  async function acquireCookWakeLock() {
    if (!navigator.wakeLock || state.wakeLock) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!state.modal || state.modal.type !== 'cook') {
        try { await lock.release(); } catch (_) { /* ignore */ }
        return;
      }
      state.wakeLock = lock;
      lock.addEventListener('release', () => { if (state.wakeLock === lock) state.wakeLock = null; });
    } catch (_) { /* 不支持或被拒绝时安静降级 */ }
  }
  function releaseCookWakeLock() {
    if (!state.wakeLock) return;
    const lock = state.wakeLock;
    state.wakeLock = null;
    try { lock.release(); } catch (_) { /* ignore */ }
  }
  function renderCookModal() {
    const meal = cookMealForModal();
    if (!meal) return '';
    const steps = flattenCookSteps(meal);
    const total = steps.length;
    const index = Math.min(total, Math.max(0, Number(state.modal.data.index) || 0));
    const done = index >= total;
    let content;
    if (done) {
      content = `<section class="cook-finish">
        <div class="cook-finish-head">
          <span class="modal-kicker">最后一步</span>
          <h3 id="cook-step-heading">按分餐表盛出</h3>
          <p>本锅已经做好。按每位家人的克数盛出，盐也按各自份额分。</p>
        </div>
        <div class="meal-table-wrap cook-table">${allocationTableHtml(meal)}</div>
      </section>`;
    } else {
      const step = steps[index];
      const dish = step.dish;
      const amountHtml = dish.items.map((item) => `<span class="cook-amt"><b>${esc(item.short)}</b> ${fmtG(item.familyGrams != null ? item.familyGrams : item.grams)} g</span>`).join('');
      const saltHtml = (!meal.aiRecipe && dish.saltBearing) ? `<span class="cook-amt cook-amt-salt"><b>食盐</b> ${fmt1(dish.saltTotal)} g</span>` : '';
      content = `<section class="cook-step">
        <div class="cook-progress-row">
          <div class="cook-progress" role="progressbar" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${index + 1}" aria-label="下厨进度"><span style="width:${Math.round(((index + 1) / total) * 100)}%"></span></div>
          <span class="cook-count">第 ${index + 1} / ${total} 步</span>
        </div>
        <div class="cook-dish-name">${esc(step.dishName)}</div>
        <h3 id="cook-step-heading" class="cook-step-text">${esc(step.text)}</h3>
        ${(step.heat || step.doneCue) ? `<div class="cook-step-meta">${step.heat ? `<span class="heat-tag">${esc(step.heat)}</span>` : ''}${step.doneCue ? `<span class="done-cue">${esc(step.doneCue)}</span>` : ''}</div>` : ''}
        <div class="cook-ingredients" aria-label="本锅用量">
          <span class="cook-ingredients-label">本锅用量</span>
          ${amountHtml}${saltHtml}
        </div>
        ${step.timerSeconds ? `<div class="cook-timer-prompt"><span>需要计时 ${esc(formatCookClock(step.timerSeconds))}</span><button type="button" class="btn btn-ghost btn-sm cook-timer-btn" data-action="start-floating-timer" data-seconds="${step.timerSeconds}" data-label="${esc(step.dishName)}">开始计时</button></div>` : ''}
      </section>`;
    }
    const nextBtn = done
      ? '<button type="button" class="btn btn-primary btn-lg cook-primary" data-action="close-modal">完成</button>'
      : `<button type="button" class="btn btn-primary btn-lg cook-primary" data-action="cook-next">${index === total - 1 ? '查看分餐' : '下一步'}</button>`;
    return `<div class="modal-backdrop"></div>
      <div class="modal modal-lg cook-modal" role="dialog" aria-modal="true" aria-labelledby="cook-title">
        <div class="modal-head">
          <div class="modal-head-text">
            <div class="modal-kicker">下厨模式 · ${esc(meal.name)}${meal.aiRecipe ? ' · AI 做法' : ''}</div>
            <h2 class="modal-title" id="cook-title">${esc(state.plan.template.name)}</h2>
          </div>
          <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭下厨模式">${ICON.close}</button>
        </div>
        <div class="modal-body cook-body">
          ${content}
        </div>
        <div class="modal-foot cook-actions">
          <button type="button" class="btn btn-ghost btn-lg" data-action="cook-prev" ${index <= 0 ? 'disabled' : ''}>上一步</button>
          <span class="cook-foot-count">${done ? '分餐' : `第 ${index + 1} / ${total} 步`}</span>
          ${nextBtn}
        </div>
      </div>`;
  }

  /* ───────────── 弹窗：成员设置 ───────────── */
  function membersModalHtml() {
    const latest = latestWeightUpdatedAt();
    return `<div class="modal-backdrop"></div>
    <div class="modal modal-lg members-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">家庭成员 · 单独设置</div>
          <h2 class="modal-title" id="modal-title">成员设置</h2>
          <p class="modal-desc">管理全家的称呼、体重和今天是否训练（最多 12 人）。修改会自动保存，并立刻重算今天和明天的菜谱、分餐克数和采购清单；每位家人也可以在自己的专属链接里改自己的体重。</p>
        </div>
        <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body">
        <div class="members-tip">${ICON.info}<span>体重按每天早晨称量的数据填写；最近一次体重更新：<strong>${esc(fmtUpdatedAt(latest))}</strong>。全家首页不展示这里的成员卡片。</span></div>
        <div id="members-grid" class="members-grid"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">完成</button></div>
    </div>`;
  }

  /* ───────────── 弹窗：USDA 食材热量数据 ───────────── */
  function nutritionKeyHint(n) {
    const batches = Math.max(1, Math.ceil((Number(n.mappedCount) || 70) / 20));
    if (n.keySource === 'saved') return '当前使用页面保存的 USDA API Key（只保存在这台电脑上，不会显示出来）。';
    if (n.keySource === 'env') return '当前使用这台电脑启动时设置的环境变量 USDA_API_KEY。';
    return `当前使用 USDA 公共测试 Key（DEMO_KEY，每小时限 10 次；本应用每次同步只发 ${batches} 次请求）。`;
  }

  async function openNutrition() {
    if (state.modal) return;
    state.nutritionMsg = null;
    state.nutritionDataError = null;
    if (!state.nutritionData) {
      // 打开时保留上次的食材表，避免闪烁；真正的数据以接口为准
      state.nutritionData = null;
    }
    openModal({ type: 'nutrition' });
    try {
      const res = await api('/api/nutrition');
      state.nutritionData = res.nutrition;
      const { items, ...summary } = res.nutrition;
      state.nutrition = summary;
      state.nutritionDataError = null;
    } catch (err) {
      state.nutritionDataError = err.message || '没有取到食材热量数据';
    }
    if (state.modal && state.modal.type === 'nutrition') renderModal();
  }

  function nutritionModalHtml() {
    const data = state.nutritionData;
    const summary = data || state.nutrition || {};
    const busy = !!state.busy.nutrition;
    const sourceBadge = summary.source === 'usda_fdc'
      ? `<span class="badge badge-local">USDA FoodData Central</span>`
      : `<span class="badge badge-soft">内置参考值</span>`;
    const keyPlaceholder = summary.hasSavedKey ? '已保存 USDA API Key；留空沿用现有 Key' : '可选：粘贴你自己的 USDA API Key';
    const msg = state.nutritionMsg;
    let listHtml;
    if (!data) {
      listHtml = state.nutritionDataError
        ? `<div class="nutrition-empty error">${esc(state.nutritionDataError)}</div>`
        : `<div class="nutrition-empty"><span class="spinner"></span><span>正在读取食材热量表…</span></div>`;
    } else {
      const catOrder = ['肉蛋奶', '主食', '坚果油脂', '蔬菜', '调味', '其他'];
      const items = (data.items || []).slice().sort((a, b) => {
        const ia = catOrder.indexOf(a.category); const ib = catOrder.indexOf(b.category);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a.name).localeCompare(String(b.name), 'zh');
      });
      listHtml = `<div class="nutrition-table-wrap">
        <table class="nutrition-table" aria-label="每 100 克食材热量与宏量营养">
          <thead><tr><th>食材（每 100 g）</th><th>热量<small>kcal</small></th><th>蛋白<small>g</small></th><th>碳水<small>g</small></th><th>脂肪<small>g</small></th></tr></thead>
          <tbody>
            ${items.map((it) => {
              const isUsda = it.source === 'usda_fdc';
              const sub = isUsda ? (it.note || it.description || 'USDA FoodData Central 条目') : '内置参考值';
              return `<tr>
                <td>
                  <div class="nt-food"><strong>${esc(it.name)}</strong><span class="nt-tag ${isUsda ? 'usda' : ''}">${isUsda ? 'USDA' : '内置'}</span></div>
                  <small class="nt-note">${esc(sub)}</small>
                </td>
                <td class="num">${Math.round(Number(it.kcal) || 0)}</td>
                <td class="num">${fmtMacro(it.p)}</td>
                <td class="num">${fmtMacro(it.c)}</td>
                <td class="num">${fmtMacro(it.f)}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>`;
    }
    return `<div class="modal-backdrop"></div>
    <div class="modal modal-lg nutrition-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">食材热量数据 · 准确称量</div>
          <h2 class="modal-title" id="modal-title">每 100 g 的热量、蛋白、碳水和脂肪</h2>
          <p class="modal-desc">菜谱里的克数直接按这里的营养值求解。可一键从 USDA FoodData Central（美国农业部食物成分数据库）同步；未同步或离线时继续使用内置参考值。</p>
        </div>
        <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body">
        <div class="nutrition-summary">
          <div class="nutrition-stat"><span>当前数据来源</span><strong>${sourceBadge}</strong><small>已同步 ${Number(summary.appliedCount) || 0} / ${Number(summary.totalCount) || 0} 种 · 可映射 ${Number(summary.mappedCount) || 0} 种（食盐不映射）</small></div>
          <div class="nutrition-stat"><span>最近同步时间</span><strong>${esc(fmtDateTime(summary.fetchedAt))}</strong><small>${esc(nutritionKeyHint(summary))}</small></div>
        </div>

        <div class="nutrition-sync">
          <div class="field">
            <label for="nutrition-key">USDA API Key（可选）</label>
            <div class="key-wrap">
              <input id="nutrition-key" type="password" autocomplete="new-password" spellcheck="false" placeholder="${esc(keyPlaceholder)}" value="${esc(state.nutritionKeyDraft || '')}" ${busy ? 'disabled' : ''}>
              <button type="button" class="key-toggle" data-action="toggle-nutrition-key" aria-label="显示或隐藏 USDA API Key" ${busy ? 'disabled' : ''}>${ICON.eye}</button>
            </div>
            <p class="field-hint">留空则继续使用当前生效的 Key；填写后会立即保存并同步。每次同步只发 ${Math.max(1, Math.ceil((Number(summary.mappedCount) || 70) / 20))} 次批量请求（每批最多 20 个食材），只取热量（208）、蛋白（203）、脂肪（204）、碳水（205）四项；Key 只保存在这台电脑的 data/nutrition-settings.json 里。免费申请地址：<a class="field-link" href="https://fdc.nal.usda.gov/api-key-signup.html" target="_blank" rel="noopener noreferrer">fdc.nal.usda.gov/api-key-signup.html</a>。</p>
          </div>
          <div class="nutrition-actions">
            <button type="button" class="btn btn-primary" data-action="sync-nutrition" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>正在向 USDA 同步…' : '立即从 USDA 同步热量数据'}</button>
            ${summary.hasSavedKey ? `<button type="button" class="btn btn-ghost btn-sm" data-action="clear-nutrition-key" ${busy ? 'disabled' : ''}>清除已保存 Key</button>` : ''}
          </div>
          <p class="nutrition-credit">数据来源：USDA FoodData Central（SR Legacy，每 100 g 可食部）。同步后会立刻重算今天和明天的菜谱与每个人的克数。</p>
        </div>

        ${msg ? `<div class="ai-status ${esc(msg.type || '')}" role="status">${esc(msg.text || '')}</div>` : ''}
        ${listHtml}
        <p class="field-hint nutrition-note">数值为每 100 g 可食部（米面、燕麦为干重）的近似值；品牌、产地、部位与烹调含水量会带来差异。食盐不映射 USDA 条目、热量按 0 kcal 计，只用于控制钠摄入。</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-action="close-modal">关闭</button></div>
    </div>`;
  }

  function toggleNutritionKeyVisibility() {
    const input = $('#nutrition-key');
    const btn = $('[data-action="toggle-nutrition-key"]');
    if (!input || !btn) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = show ? ICON.eyeOff : ICON.eye;
    btn.setAttribute('aria-label', show ? '隐藏 USDA API Key' : '显示 USDA API Key');
  }

  async function syncNutrition(clearKey) {
    if (state.busy.nutrition) return;
    const input = $('#nutrition-key');
    const typedKey = String(input ? input.value : (state.nutritionKeyDraft || '')).trim();
    state.nutritionKeyDraft = typedKey;
    state.busy.nutrition = true;
    const synced = Number(state.nutrition && state.nutrition.mappedCount) || 70;
    const batches = Math.ceil(synced / 20);
    state.nutritionMsg = {
      type: 'info',
      text: clearKey
        ? '正在清除页面保存的 Key，并用默认 Key 同步 USDA 数据…'
        : (typedKey ? `正在保存 Key 并向 USDA FoodData Central 同步 ${synced} 种食材（${batches} 次批量请求）…` : `正在向 USDA FoodData Central 同步 ${synced} 种食材（${batches} 次批量请求）…`),
    };
    if (state.modal && state.modal.type === 'nutrition') renderModal();
    let res;
    try {
      const body = clearKey ? { clearKey: true } : (typedKey ? { apiKey: typedKey } : {});
      res = await api('/api/nutrition/refresh', { method: 'POST', body });
      state.nutritionMsg = { type: 'ok', text: res.message || '已从 USDA 同步热量数据。' };
      if (res.summary) state.nutrition = res.summary;
      state.nutritionKeyDraft = '';
    } catch (err) {
      state.busy.nutrition = false;
      try {
        const full = await api('/api/nutrition');
        state.nutritionData = full.nutrition;
        const { items, ...summary } = full.nutrition;
        state.nutrition = summary;
        state.nutritionDataError = null;
      } catch (_) { /* 保留上一次的列表 */ }
      state.nutritionMsg = { type: 'err', text: err.message || '同步失败，请稍后再试。' };
      if (state.modal && state.modal.type === 'nutrition') renderModal();
      toast(err.message, 'error');
      return;
    }
    state.busy.nutrition = false;
    try {
      const full = await api('/api/nutrition');
      state.nutritionData = full.nutrition;
      const { items, ...summary } = full.nutrition;
      state.nutrition = summary;
      state.nutritionDataError = null;
    } catch (_) { /* 保留上一次的列表，摘要已在上面更新 */ }
    try {
      const pres = await api(`/api/plan?date=${encodeURIComponent(state.date)}`);
      acceptPlanResponse(pres);
      syncMembersFromPlan();
    } catch (_) { /* 下一次轮询或刷新会再取计划 */ }
    if (state.modal && state.modal.type === 'nutrition') renderModal();
    refreshPlanUI();
    toast(res.message || '已同步 USDA 热量数据，今天和明天的份量已经重新计算。', 'ok');
  }

  /* ───────────── 弹窗：AI 设置 ───────────── */
  function settingsModalHtml() {
    const ai = state.ai || {};
    const activePreset = AI_PRESETS.find((p) => p.baseUrl && p.baseUrl === ai.baseUrl);
    const presetHint = activePreset
      ? activePreset.hint
      : '选一个服务商可自动填入 Base URL 与常用模型；也可以直接手动填写，以你的 API 文档为准。';
    const keyPlaceholder = ai.hasKey
      ? (ai.keySource === 'env' ? '当前 Key 来自环境变量；页面保存时请重填' : '已保存密钥；留空保持不变')
      : 'sk-…（本地 Ollama / oMLX 可留空，开启鉴权时请填）';
    const keyHint = ai.hasKey
      ? (ai.keySource === 'env'
        ? '当前密钥来自启动时的环境变量（LLM_API_KEY）。不保存设置会继续使用它；如果在页面保存设置，需要重新填写 Key。'
        : '密钥只保存在运行本站的这台电脑上，不会显示在页面里，也不会发到家人设备。留空表示继续使用已保存的密钥。')
      : '密钥只保存在运行本站的这台电脑的 data/ai-settings.json 里，不会发送到别处。';
    const hintHtml = state.modal && state.modal.hint
      ? `<div class="share-warning" style="margin-top:0;margin-bottom:16px">${ICON.info}<span>${esc(state.modal.hint)}</span></div>`
      : '';
    return `<div class="modal-backdrop"></div>
    <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">AI 设置 · 可选</div>
          <h2 class="modal-title" id="modal-title">让 AI 帮你换着花样配菜</h2>
          <p class="modal-desc">AI 负责「选菜」「听懂换菜」和「按需把一餐写成多道菜做法」，所有克数、脂肪和盐仍由本地营养引擎计算与校验。不填也能用，本地菜单和本地做法照常可用。设计菜单时会把成员称呼、体重和训练状态发往上面配置的模型地址；写做法只发送本餐食材和克数，不发送成员信息。</p>
        </div>
        <button type="button" class="modal-close" id="modal-close-btn" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body">
        ${hintHtml}
        <div class="field">
          <span class="field-label">服务商预设</span>
          <div class="preset-row">${AI_PRESETS.map((p) => `<button type="button" class="preset-chip ${activePreset && activePreset.id === p.id ? 'active' : ''}" data-action="apply-preset" data-preset="${p.id}">${esc(p.name)}</button>`).join('')}</div>
          <p class="ai-preset-hint" id="ai-preset-hint">${esc(presetHint)}</p>
        </div>
        <div class="field"><label for="ai-base">Base URL</label><input id="ai-base" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://api.deepseek.com/v1" value="${esc(ai.baseUrl || '')}"></div>
        <div class="field"><label for="ai-model">Model</label><input id="ai-model" type="text" autocomplete="off" spellcheck="false" placeholder="deepseek-chat" value="${esc(ai.model || '')}"></div>
        <div class="field">
          <label for="ai-key">API Key</label>
          <div class="key-wrap"><input id="ai-key" type="password" autocomplete="new-password" placeholder="${esc(keyPlaceholder)}"><button type="button" class="key-toggle" data-action="toggle-key" aria-label="显示或隐藏 API Key">${ICON.eye}</button></div>
          <p class="field-hint">${keyHint}</p>
        </div>
        <label class="switch-row"><input type="checkbox" id="ai-enabled" ${ai.enabled ? 'checked' : ''}><span class="switch" aria-hidden="true"></span><div><strong>启用大模型功能</strong><small>用于「AI 再设计一桌」和自然语言换菜</small></div></label>
        <label class="switch-row"><input type="checkbox" id="ai-auto" ${ai.autoDaily ? 'checked' : ''} ${ai.enabled ? '' : 'disabled'}><span class="switch" aria-hidden="true"></span><div><strong>打开「明日食谱」时自动让 AI 为明天设计一桌</strong><small>只在明天还是默认/未定制菜单时自动尝试一次；失败会自动回退到本地轮换菜单，不阻塞使用</small></div></label>
        <div class="ai-status" id="ai-status" role="status"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" id="ai-test-btn" data-action="test-ai">测试连接</button><button type="button" class="btn btn-primary" id="ai-save-btn" data-action="save-ai">保存设置</button></div>
    </div>`;
  }

  function setAiStatus(type, message) {
    const el = $('#ai-status');
    if (!el) return;
    el.className = type ? `ai-status ${type}` : 'ai-status';
    el.textContent = message || '';
  }

  function updateSettingsButtons() {
    const busy = !!(state.busy.testing || state.busy.setting);
    const testBtn = $('#ai-test-btn');
    const saveBtn = $('#ai-save-btn');
    const closeBtn = $('#modal-close-btn');
    if (testBtn) {
      testBtn.disabled = busy;
      testBtn.innerHTML = state.busy.testing ? '<span class="spinner"></span>正在连接…' : '测试连接';
    }
    if (saveBtn) {
      saveBtn.disabled = busy;
      saveBtn.innerHTML = state.busy.setting ? '<span class="spinner"></span>正在保存…' : '保存设置';
    }
    if (closeBtn) closeBtn.disabled = busy;
    const enabled = $('#ai-enabled');
    $$('#modal-root .preset-chip, #ai-base, #ai-model, #ai-key, .key-toggle').forEach((el) => { el.disabled = busy; });
    const auto = $('#ai-auto');
    if (auto) {
      auto.disabled = busy || !(enabled && enabled.checked);
    }
  }

  function readAiForm() {
    const baseUrl = ($('#ai-base') || {}).value ? $('#ai-base').value.trim() : '';
    const model = ($('#ai-model') || {}).value ? $('#ai-model').value.trim() : '';
    const apiKey = ($('#ai-key') || {}).value ? $('#ai-key').value.trim() : '';
    const enabled = !!($('#ai-enabled') && $('#ai-enabled').checked);
    const autoDaily = !!($('#ai-auto') && $('#ai-auto').checked);
    return { baseUrl, model, apiKey, enabled, autoDaily };
  }

  function applyPreset(presetId) {
    const p = AI_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    const base = $('#ai-base');
    const model = $('#ai-model');
    const previousBase = base ? base.value.trim() : '';
    const keyInput = $('#ai-key');
    if (keyInput && previousBase !== String(p.baseUrl || '').trim()) keyInput.value = '';
    if (base) base.value = p.baseUrl || '';
    if (model) model.value = p.model || '';
    const hint = $('#ai-preset-hint');
    if (hint) hint.textContent = p.hint;
    $$('#modal-root .preset-chip').forEach((b) => b.classList.toggle('active', b.dataset.preset === presetId));
    if (p.id !== 'custom') {
      const enabled = $('#ai-enabled');
      if (enabled && !enabled.checked) enabled.checked = true;
      const auto = $('#ai-auto');
      if (auto) auto.disabled = false;
    }
    setAiStatus('', '');
  }

  function toggleKeyVisibility() {
    const input = $('#ai-key');
    const btn = $('[data-action="toggle-key"]');
    if (!input || !btn) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = show ? ICON.eyeOff : ICON.eye;
    btn.setAttribute('aria-label', show ? '隐藏 API Key' : '显示 API Key');
  }

  async function testAiConnection() {
    if (state.busy.testing || state.busy.setting) return;
    const f = readAiForm();
    if (!f.baseUrl || !f.model) {
      setAiStatus('err', '先填 Base URL 和 Model，再测试连接。');
      return;
    }
    state.busy.testing = true;
    updateSettingsButtons();
    setAiStatus('info', '正在向模型发一条测试消息…');
    try {
      const body = { baseUrl: f.baseUrl, model: f.model };
      if (f.apiKey) body.apiKey = f.apiKey;
      const res = await api('/api/ai/test', { method: 'POST', body });
      const reply = res.reply ? ` · 模型回复：${res.reply}` : '';
      setAiStatus('ok', `连接成功 · 耗时 ${res.latencyMs == null ? '—' : res.latencyMs} ms${reply}`);
    } catch (err) {
      setAiStatus('err', err.message);
    } finally {
      state.busy.testing = false;
      updateSettingsButtons();
    }
  }

  async function saveAiSettings() {
    if (state.busy.testing || state.busy.setting) return;
    const f = readAiForm();
    if (f.enabled && !f.baseUrl) { setAiStatus('err', '启用 AI 前需要填 Base URL。'); return; }
    if (f.enabled && !f.model) { setAiStatus('err', '启用 AI 前需要填 Model。'); return; }
    const payload = { enabled: f.enabled, baseUrl: f.baseUrl, model: f.model, autoDaily: !!(f.enabled && f.autoDaily) };
    if (f.apiKey) payload.apiKey = f.apiKey;
    state.busy.setting = true;
    updateSettingsButtons();
    setAiStatus('info', '正在保存设置…');
    try {
      const res = await api('/api/ai', { method: 'PUT', body: payload });
      state.ai = res.ai;
      state.busy.setting = false;
      closeModal(true);
      try {
        [state.date, state.today, state.tomorrow].forEach((d) => { if (d) sessionStorage.removeItem(autoAiKey(d)); });
      } catch (_) { /* noop */ }
      renderHeader();
      refreshPlanUI();
      const ai = res.ai || {};
      if (ai.enabled && ai.ready) toast('AI 设置已保存，可以让 AI 为今天或明天配菜了。', 'ok');
      else if (ai.enabled) toast('AI 已保存，但还差一点：请检查 Base URL、Model 或 API Key。', 'warn');
      else toast('AI 功能已停用，本地菜单照常轮换。', 'info');
      maybeAutoAi();
    } catch (err) {
      state.busy.setting = false;
      updateSettingsButtons();
      setAiStatus('err', err.message);
    }
  }

  /* ───────────── 弹窗：分享 ───────────── */
  function shareModalHtml() {
    const urls = (state.server && Array.isArray(state.server.urls)) ? state.server.urls : [];
    const members = (state.plan && state.plan.members) ? state.plan.members : state.members;
    const base = preferredBase();
    const firstLabel = urls.length ? urls[0].label : '';
    return `<div class="modal-backdrop"></div>
    <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">同一 WiFi · 免登录</div>
          <h2 class="modal-title" id="modal-title">让家人也看到自己的份量</h2>
          <p class="modal-desc">家人连上同一个 WiFi，用手机浏览器打开下面任一地址。每个人打开自己的专属入口，就只看到自己今天和明天该吃多少，还能在页面里自己改体重。</p>
        </div>
        <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body">
        <div class="modal-section">
          <div class="section-label">① 全家入口（看今天 / 明天全家吃什么、买什么）</div>
          ${urls.map((u) => `<div class="link-row">
            <div class="link-label"><strong>${esc(u.label)}</strong><span class="link-url">${esc(u.url)}</span></div>
            <button type="button" class="btn btn-ghost btn-sm" data-action="copy-text" data-copy="${esc(u.url)}" data-toast="入口地址已复制。">${ICON.copy}复制</button>
          </div>`).join('')}
          <p class="field-hint">${firstLabel ? `推荐先用「${esc(firstLabel)}」；如果某台手机打不开，再改用局域网 IP。数字 IP 可能会随路由器变化。` : '用手机和电脑连接同一个 WiFi 后访问这些地址。'}</p>
        </div>
        <div class="modal-section">
          <div class="section-label">② 每人专属入口（固定链接 · 可改自己的体重）</div>
          ${members.map((m) => {
            const link = `${base}/?me=${encodeURIComponent(m.id)}`;
            const color = MEMBER_COLORS.includes(m.color) ? m.color : 'jade';
            return `<div class="member-link-row">
              <span class="mini-avatar m-${esc(color)}" aria-hidden="true">${esc(nameInitial(m.name))}</span>
              <div class="link-label"><strong>${esc(m.name)}</strong><span class="link-url">${esc(link)}</span></div>
              <button type="button" class="btn btn-soft btn-sm" data-action="copy-text" data-copy="${esc(link)}" data-toast="已复制 ${esc(m.name)} 的专属链接。">${ICON.copy}复制</button>
            </div>`;
          }).join('')}
          <p class="field-hint">在手机浏览器打开专属链接后，点浏览器的「分享 → 添加到主屏幕」，以后点图标就直接看到自己的份量。每个人在自己的页面里就能更新体重和训练状态，保存后全家今天和明天的菜谱和采购清单立刻重算；页面每 20 秒也会自动同步最新份量。</p>
        </div>
        <div class="share-warning">${ICON.info}<span>这是家庭局域网页面，没有登录保护：同一 WiFi 下的人都能打开并修改成员信息。请不要把地址发到公开群或暴露到公网。</span></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-action="print-page">${ICON.print}打印 / 存为 PDF</button>
        <button type="button" class="btn btn-primary" data-action="close-modal">知道了</button>
      </div>
    </div>`;
  }

  /* ───────────── 弹窗：替换食材 ───────────── */
  function openSwapModal(slot) {
    if (!slot || isPlanBusy()) return;
    let ctx = null;
    for (const meal of state.plan.meals) {
      for (const dish of meal.dishes) {
        const item = dish.items.find((it) => it.slot === slot);
        if (item) { ctx = { meal, dish, item }; break; }
      }
      if (ctx) break;
    }
    if (!ctx || !Array.isArray(ctx.item.swapOptions) || !ctx.item.swapOptions.length) {
      toast('这个食材暂时没有可替换的选项。', 'info');
      return;
    }
    openModal({ type: 'swap', data: { meal: { key: ctx.meal.key, name: ctx.meal.name }, dish: { name: ctx.dish.name }, item: ctx.item, selectedId: null } });
  }

  function swapModalHtml() {
    const d = state.modal.data;
    const item = d.item;
    const tag = rawTag(item);
    return `<div class="modal-backdrop"></div>
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">替换食材 · ${esc(d.meal.name)}${d.dish.name ? ` · ${esc(d.dish.name)}` : ''}</div>
          <h2 class="modal-title" id="modal-title">把「${esc(item.short)}」换成</h2>
          <p class="modal-desc">换完会重新计算全家每个人的克数，并校验脂肪与盐的上限。蔬菜每餐两样、不能重复；油量由营养方程决定。</p>
        </div>
        <button type="button" class="modal-close" id="modal-close-btn" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body">
        <div class="current-food-box"><span>现在用：<strong>${esc(item.name)}</strong></span>${tag ? `<small>${esc(tag)}</small>` : ''}<span>${esc(item.note || '')}</span></div>
        <div class="candidate-grid" role="radiogroup" aria-label="可选替换食材">
          ${(item.swapOptions || []).map((opt) => `<button type="button" class="candidate" role="radio" aria-checked="false" data-action="select-swap-candidate" data-id="${esc(opt.id)}"><strong>${esc(opt.name)}</strong><small>${esc(opt.note || '')}</small></button>`).join('')}
        </div>
        <div class="modal-error" id="swap-error" role="alert"></div>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn btn-ghost" data-action="swap-ai-focus" ${state.busy.swap ? 'disabled' : ''}>用一句话告诉 AI</button>
        <button type="button" class="btn btn-primary" id="swap-confirm" data-action="confirm-swap" disabled>确认替换</button>
      </div>
    </div>`;
  }

  function setSwapModalBusy(busy) {
    const modal = $('#modal-root .modal');
    if (!modal) return;
    $$('.candidate, #modal-close-btn, [data-action="swap-ai-focus"]', modal).forEach((b) => { b.disabled = busy; });
    const confirm = $('#swap-confirm');
    if (confirm) {
      confirm.disabled = busy || !(state.modal && state.modal.data && state.modal.data.selectedId);
      confirm.innerHTML = busy ? '<span class="spinner"></span>正在重算…' : '确认替换';
    }
  }

  function selectSwapCandidate(id) {
    const d = state.modal && state.modal.data;
    if (!d || state.busy.swap) return;
    d.selectedId = id;
    $$('#modal-root .candidate').forEach((b) => {
      const on = b.dataset.id === id;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    const confirm = $('#swap-confirm');
    if (confirm) confirm.disabled = !id || state.busy.swap;
    const err = $('#swap-error');
    if (err) { err.classList.remove('show'); err.textContent = ''; }
  }

  async function applyDirectSwap(slot, replacementId) {
    if (!slot || !replacementId || state.busy.swap) return;
    state.busy.swap = true;
    setSwapModalBusy(true);
    const err = $('#swap-error');
    if (err) { err.classList.remove('show'); err.textContent = ''; }
    try {
      const res = await api('/api/plan/substitute', { method: 'POST', body: { date: state.date, slot, replacementId } });
      acceptPlanResponse(res);
      state.busy.swap = false;
      closeModal(true);
      renderPlanSections();
      toast(res.message || '已经换好，份量重新算过了。', 'ok');
    } catch (error) {
      state.busy.swap = false;
      setSwapModalBusy(false);
      if (err) { err.textContent = error.message; err.classList.add('show'); }
      toast(error.message, 'error');
    }
  }

  function focusAiSwap() {
    const d = state.modal && state.modal.data;
    const short = d && d.item ? d.item.short : '';
    state.swapDraft = short ? `把${short}换成 ` : '';
    closeModal(true);
    renderPlanSections();
    requestAnimationFrame(() => {
      const bar = document.querySelector('.swap-bar');
      if (bar && bar.scrollIntoView) { try { bar.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (_) { bar.scrollIntoView(); } }
      const input = document.getElementById('swap-input');
      if (input) {
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch (_) { /* noop */ }
      }
    });
  }

  /* ───────────── 弹窗：使用说明与计算规则 ───────────── */
  function rulesModalHtml() {
    const plan = state.plan;
    const t = plan && plan.template;
    const latest = latestWeightUpdatedAt();
    const menuNote = t
      ? `<div class="rules-current"><strong>本页菜谱：${esc(t.name)}</strong>${t.tagline ? `<span>${esc(t.tagline)}${t.note ? ` · ${esc(t.note)}` : ''}</span>` : ''}</div>`
      : '';
    return `<div class="modal-backdrop"></div>
    <div class="modal modal-lg" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <div class="modal-head-text">
          <div class="modal-kicker">使用说明 · 计算规则</div>
          <h2 class="modal-title" id="modal-title">怎么吃、怎么算、数据从哪来</h2>
          <p class="modal-desc">页面只保留每天要用的份量和清单，下面这些说明都收在这里，需要时再打开看。</p>
        </div>
        <button type="button" class="modal-close" data-action="close-modal" aria-label="关闭">${ICON.close}</button>
      </div>
      <div class="modal-body rules-body">
        ${menuNote}
        <div class="formula-bar rules-formula" aria-label="配餐公式">
          <div class="formula-item"><span class="formula-tag rest">休息日</span><p>蛋白 <strong>1.5 × 体重</strong> · 碳水 <strong>1.5 × 体重</strong> · 脂肪 <strong>40 g</strong></p></div>
          <div class="formula-item"><span class="formula-tag train">训练日</span><p>蛋白 <strong>2.0 × 体重</strong> · 碳水 <strong>2.0 × 体重</strong> · 脂肪 <strong>50 g</strong></p></div>
          <div class="formula-item"><span class="formula-tag salt">食盐</span><p>另加食盐按 <strong>4.5 g</strong> 配餐；酱油、味噌等调味料的盐另计</p></div>
        </div>

        <h4>1. 页面怎么用</h4>
        <ul>
          <li>首页默认显示<strong>今日食谱</strong>，可随时切到<strong>明日食谱</strong>；两天分别保存自己的菜单和替换。页面按每个人最新记录的体重和「今天是否训练」计算${latest ? `（体重最近更新：${esc(fmtUpdatedAt(latest))}）` : ''}，体重和训练状态可在右上角「成员设置」或各自的专属链接里改。</li>
          <li>一家人吃同一桌：午餐、晚餐一锅做，盛出时按分餐表称到每个人碗里；早餐也按各自克数分。菜谱里的克数都是可食部生重，米面燕麦为干重。</li>
          <li>买不到某样食材：在菜谱上方直接说，例如「鲈鱼买不到，换成虾仁」「荞麦面换成小米」；不接 AI 也能换指定食材，接入 AI 后还能听懂「海鲜都买不到，你看着换」这类复杂要求。换完会按营养目标重新算每个人的克数。</li>
          <li>采购清单是全家一天总量，勾选状态按日期保存在当前浏览器。食盐和橄榄油按全家总量买，按各餐做法里的「本锅用量」称取；酱油、蚝油等隐形盐不计入。</li>
        </ul>

        <h4>2. 每个人的全天目标</h4>
        <table class="rules-table">
          <thead><tr><th>当天状态</th><th>蛋白质</th><th>碳水</th><th>脂肪</th></tr></thead>
          <tbody>
            <tr><td>休息日</td><td>体重 kg × 1.5</td><td>体重 kg × 1.5</td><td>固定 40 g</td></tr>
            <tr><td>训练日</td><td>体重 kg × 2.0</td><td>体重 kg × 2.0</td><td>固定 50 g</td></tr>
          </tbody>
        </table>
        <p>每日目标热量按 <strong>4 × 蛋白质 + 4 × 碳水 + 9 × 脂肪</strong> 估算（kcal）。体重有效范围 30–150 kg，每人单独计算，再相加得到全家的总量。</p>
        <p>菜谱可以看<strong>今天和明天</strong>：首页默认打开今日食谱，点「今日食谱 / 明日食谱」随时切换。两天的菜谱都按最新记录的体重和「今天是否训练」计算。每个人可以在自己的固定链接里早晨称重后保存，也可以由家庭管理员在「成员设置」里修改，今天和明天的全家份量和采购清单都会立刻重算。</p>

        <h4>3. 三餐怎么分</h4>
        <table class="rules-table">
          <thead><tr><th>餐次</th><th>蛋白质占全天</th><th>碳水占全天</th><th>脂肪占全天</th></tr></thead>
          <tbody>
            <tr><td>早餐</td><td>24%</td><td>30%</td><td>22%</td></tr>
            <tr><td>午餐</td><td>40%</td><td>38%</td><td>40%</td></tr>
            <tr><td>晚餐</td><td>36%</td><td>32%</td><td>38%</td></tr>
          </tbody>
        </table>
        <p>比例只影响每餐怎么分，不会改变每个人全天的总量。</p>

        <h4>4. 每餐克数怎么求解</h4>
        <p>每餐先固定两样蔬菜（克数随体重缩放）；日式菜单还会固定豆腐、毛豆和调味料。把固定食材的蛋白、碳水、脂肪从本餐目标里扣掉；剩下三个未知量——蛋白食材、主食、烹调油（早餐是酸奶、主食、坚果）——正好对应蛋白、碳水、脂肪三个方程，解出克数后再取整数克。整数取整会让实际营养与目标有一点点偏差，通常在蛋白、碳水 1 g 内，脂肪 1–2 g 内；极端高体重训练日偏差可能略大，页面会如实显示实际值。</p>
        <ul>
          <li><strong>早餐</strong>：一碗搞定，不额外加盐；酸奶、燕麦或全麦吐司、坚果都按可食部/干重称。</li>
          <li><strong>午餐 / 晚餐</strong>：一锅主菜 + 一份主食。主菜里的盐和油按全家总量下锅。</li>
          <li><strong>食材选择</strong>：早餐蛋白、主食、坚果，午餐和晚餐的蛋白、主食与蔬菜，共 70 种食材 + 食盐；可以点食材旁的换菜按钮，或直接输入想换成的食材。</li>
        </ul>

        <h4>5. 食盐怎么控制</h4>
        <p>标准按<strong>每人每天烹调用盐 ≤ 5 g</strong>（中国居民膳食指南 / WHO 建议）；菜单按每人<strong>另加食盐 4.5 g</strong> 配餐。早餐和主食不额外加盐，盐只放在午餐和晚餐的主菜里。</p>
        <p>因为全家一锅做，盐按每个人午餐 + 晚餐主菜的克数占全家主菜总克数的比例分配：先保证主菜吃得最多的那个人不超过 4.5 g，其他人按比例更少。这就是分餐表里「食盐」那一行的来历。日式菜单里的酱油、味噌、米醋热量已计入，但<strong>调味料的盐/钠不计入这 4.5 g 预算</strong>；如果自行加酱油、蚝油或鸡精，要相应减少本锅食盐。</p>

        <h4>6. AI 做什么、不做什么</h4>
        <p>AI 负责<strong>选菜、换菜、听懂自然语言要求，以及按需把某一餐已经分好的食材写成 1–4 道菜的做法</strong>。它从固定的干净食材库里组合三餐，不能发明新食材，也不能决定克数。AI 给出的菜单和替换结果都会回到本地引擎，按每个人的体重与训练状态重新求解克数、校验脂肪和盐的上限；校验不通过会让 AI 重试，仍不通过就保留原菜单并提示。</p>
        <p>做法的流程相反：本地引擎先把每餐的食材和克数固定，AI 只能在这些食材之间搭配并写步骤、火候、熟度和计时；肉、主食、蔬菜必须整份只进一道菜，油、盐、调味可按菜分配但合计必须等于原克数，不能增删食材。AI 做法会核对食材和克数，步骤里的食材占位只允许引用本道菜的食材；不合法会重试，仍不合法就不保存并继续用本地做法。AI 做法的计时和熟度只是提醒，最终要看肉是否熟透、食材实际状态和炉具。设计菜单时会把成员称呼、体重和训练状态发往配置的模型地址；写做法只发送本餐食材、克数和菜名，不发送成员信息；只用本地菜单和本地做法时不会发送。</p>

        <h4>7. 食材热量数据、误差和提醒</h4>
        <p>食材营养可一键从 <strong>USDA FoodData Central</strong>（美国农业部食物成分数据库，SR Legacy，每 100 g 可食部）同步；同步后的热量、蛋白质、碳水、脂肪会直接替换内置参考值，用来求解克数和计算每餐实际热量。在页面底部点「热量数据」可以查看每种食材的数值、同步状态，并填入自己的 USDA API Key。未同步或接口不可用时，继续使用内置参考值。</p>
        <p>当前营养数据：<strong><span data-nutrition-label>${esc(nutritionSummaryText())}</span></strong>。每 100 g 可食部典型值，实际会因品种、品牌和烹调含水量上下浮动约 ±10%；所有克数按可食部生重称量，米面熟重换算只作参考，不参与营养计算。</p>
        <p class="rules-note">本工具用于家庭日常饮食规划，不替代医生或注册营养师的个体化建议；孕哺期、儿童、慢性肾病或代谢疾病人群请先咨询专业人士。AI 只负责选菜、换菜和写做法，克数与盐由本地引擎重算校验；AI 时间只是提醒，请以实际熟度和食品安全为准。</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn btn-primary" data-action="close-modal">明白了</button></div>
    </div>`;
  }

  /* ───────────── 轮询同步 ───────────── */
  function planSignature(plan) {
    if (!plan) return '';
    return JSON.stringify({
      date: plan.date,
      template: plan.template,
      members: plan.members,
      meals: plan.meals,
      family: plan.family,
      shopping: plan.shopping,
    });
  }
  function startPolling() {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(pollPlan, 20000);
  }
  async function pollPlan() {
    if (!state.booted || document.hidden || state.modal || isPlanBusy()) return;
    if (!state.plan) return;
    const targetDate = state.date;
    try {
      const res = await api(`/api/plan?date=${encodeURIComponent(targetDate)}`);
      if (state.date !== targetDate || state.modal || isPlanBusy()) return;
      const samePlan = planSignature(res.plan) === planSignature(state.plan);
      if (!acceptPlanResponse(res)) return;
      if (samePlan) return;
      syncMembersFromPlan();
      refreshPlanUI();
      if (state.view === 'me') toast('家里的菜单或体重有更新，已经为你刷新。', 'info');
    } catch (_) { /* 网络抖动时下次再试 */ }
  }

  /* ───────────── 事件委托 ───────────── */
  document.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) {
      if (e.target && e.target.classList && e.target.classList.contains('modal-backdrop')) closeModal();
      return;
    }
    if (actionEl.disabled) return;
    const action = actionEl.dataset.action;
    switch (action) {
      case 'set-day': switchDayByKey(actionEl.dataset.day); break;
      case 'start-cook': startCooking(actionEl.dataset.meal); break;
      case 'ai-recipe': generateAiRecipe(actionEl.dataset.meal); break;
      case 'cook-next': moveCook(1); break;
      case 'cook-prev': moveCook(-1); break;
      case 'start-floating-timer': startFloatingTimer(Number(actionEl.dataset.seconds), actionEl.dataset.label || '计时'); break;
      case 'timer-toggle': toggleFloatingTimer(); break;
      case 'timer-start': startCustomFloatingTimer(); break;
      case 'timer-preset': startFloatingTimer(Number(actionEl.dataset.minutes) * 60, '厨房计时'); break;
      case 'timer-pause': pauseOrResumeFloatingTimer(); break;
      case 'timer-plus': addMinuteFloatingTimer(); break;
      case 'timer-reset': clearFloatingTimer(); break;
      case 'open-share': if (!state.modal) openModal({ type: 'share' }); break;
      case 'open-members': openMembers(); break;
      case 'open-nutrition': openNutrition(); break;
      case 'sync-nutrition': syncNutrition(false); break;
      case 'clear-nutrition-key': syncNutrition(true); break;
      case 'toggle-nutrition-key': toggleNutritionKeyVisibility(); break;
      case 'open-settings': openSettings(); break;
      case 'open-rules': if (!state.modal) openModal({ type: 'rules' }); break;
      case 'close-modal': closeModal(); break;
      case 'print-page': closeModal(true); setTimeout(() => window.print(), 80); break;
      case 'reload-page': location.reload(); break;
      case 'add-member': addMember(); break;
      case 'remove-member': removeMember(actionEl.dataset.id); break;
      case 'weight-step': stepWeight(actionEl.dataset.id, Number(actionEl.dataset.step)); break;
      case 'set-training': setTraining(actionEl.dataset.id, actionEl.dataset.training === '1'); break;
      case 'view-member':
        if (state.modal) closeModal(true);
        switchToMember(actionEl.dataset.id);
        break;
      case 'me-weight-step': stepMeWeight(Number(actionEl.dataset.step)); break;
      case 'me-set-training': setMeTraining(actionEl.dataset.training === '1'); break;
      case 'rotate-menu': runRotate(); break;
      case 'ai-variation': runAiVariation(); break;
      case 'open-swap': openSwapModal(actionEl.dataset.slot); break;
      case 'select-swap-candidate': selectSwapCandidate(actionEl.dataset.id); break;
      case 'confirm-swap': {
        const d = state.modal && state.modal.data;
        if (d && d.selectedId && d.item) applyDirectSwap(d.item.slot, d.selectedId);
        break;
      }
      case 'swap-ai-focus': focusAiSwap(); break;
      case 'copy-text': handleCopyButton(actionEl); break;
      case 'copy-my-link': copyMyLink(); break;
      case 'copy-shopping': copyShoppingList(); break;
      case 'reset-shopping': resetShopping(); break;
      case 'apply-preset': applyPreset(actionEl.dataset.preset); break;
      case 'toggle-key': toggleKeyVisibility(); break;
      case 'test-ai': testAiConnection(); break;
      case 'save-ai': saveAiSettings(); break;
      default: break;
    }
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-member-field]')) {
      handleMemberInput(t);
      return;
    }
    if (t.id === 'swap-input') {
      state.swapDraft = t.value;
      return;
    }
    if (t.id === 'me-weight-input') {
      updateMeDraft({ weight: t.value });
      return;
    }
    if (t.id === 'nutrition-key') {
      state.nutritionKeyDraft = t.value;
    }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.matches) return;
    if (t.matches('[data-member-field]')) {
      handleMemberChange(t);
      return;
    }
    if (t.matches('[data-shop-check]')) {
      const foodId = t.dataset.shopCheck;
      const checked = loadShopChecked(state.date);
      const item = state.plan && state.plan.shopping.find((x) => x.foodId === foodId);
      if (t.checked && item) checked[foodId] = item.grams; else delete checked[foodId];
      saveShopChecked(state.date, checked);
      const label = t.closest('.shop-item');
      if (label) label.classList.toggle('checked', t.checked);
      updateShopCheckedCount();
      return;
    }
    if (t.id === 'ai-enabled') {
      const auto = $('#ai-auto');
      if (auto) {
        if (!t.checked) auto.checked = false;
        auto.disabled = !t.checked || state.busy.testing || state.busy.setting;
      }
      return;
    }
    if (t.id === 'ai-base' || t.id === 'ai-model') {
      // 手动改动地址/模型后，去掉预设选中态，避免误解。
      $$('#modal-root .preset-chip').forEach((b) => b.classList.remove('active'));
      const hint = $('#ai-preset-hint');
      if (hint) hint.textContent = '也可以直接手动填写，以你的 API 文档为准。';
    }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest ? e.target.closest('form[data-form]') : null;
    if (!form) return;
    if (form.dataset.form === 'me-weight') {
      e.preventDefault();
      saveMyWeight();
      return;
    }
    if (form.dataset.form !== 'swap-text') return;
    e.preventDefault();
    const input = form.querySelector('input[name="text"]');
    const value = input ? input.value : (state.swapDraft || '');
    submitSwapText(value);
  });

  document.addEventListener('keydown', (e) => {
    if (state.modal && e.key === 'Tab') {
      trapModalFocus(e);
      return;
    }
    if (e.key === 'Escape' && state.modal) {
      e.preventDefault();
      closeModal();
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.modal && state.modal.type === 'cook') acquireCookWakeLock();
  });

  window.addEventListener('popstate', async () => {
    if (state.modal) closeModal(true);
    const params = new URLSearchParams(location.search);
    const me = params.get('me');
    const wantDate = params.get('day') === 'tomorrow' ? state.tomorrow : state.today;
    const validMe = me && state.members.some((m) => m.id === me);
    if (wantDate && wantDate !== state.date) {
      if (isPlanBusy()) return;
      const token = ++state.planSeq;
      try {
        let res = await api(`/api/plan?date=${encodeURIComponent(wantDate)}`);
        if (token !== state.planSeq) return;
        if (Number.isFinite(res.plan.revision) && res.plan.revision < state.revision) {
          res = await api(`/api/plan?date=${encodeURIComponent(wantDate)}`);
          if (token !== state.planSeq) return;
        }
        if (!acceptPlanResponse(res)) return;
        state.date = wantDate;
        state.swapDraft = '';
        syncMembersFromPlan();
      } catch (_) { return; }
    }
    if (validMe && state.plan && planMember(me)) {
      const sameMember = state.view === 'me' && state.meId === me;
      state.view = 'me';
      state.meId = me;
      if (!sameMember) state.meDraft = null;
      renderHeader();
      renderPersonalView(planMember(me));
      return;
    }
    if (me) {
      try { history.replaceState(null, '', familyHref()); } catch (_) { /* noop */ }
    }
    state.view = 'family';
    state.meId = null;
    state.meDraft = null;
    if (state.plan) syncMembersFromPlan();
    renderHeader();
    if (state.plan) renderFamilyShell();
  });

  let printOpenedDetails = [];
  window.addEventListener('beforeprint', () => {
    printOpenedDetails = $$('.recipe-details:not([open])');
    printOpenedDetails.forEach((el) => { el.open = true; });
  });
  window.addEventListener('afterprint', () => {
    printOpenedDetails.forEach((el) => { el.open = false; });
    printOpenedDetails = [];
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { if (!state.booted) boot(); });
  } else {
    boot();
  }
})();
