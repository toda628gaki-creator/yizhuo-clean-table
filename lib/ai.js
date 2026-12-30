'use strict';

const { FOODS, OPTIONS } = require('./foods');

class AiError extends Error {
  constructor(message, code = 'AI_ERROR', status = 502) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
  }
}

function isLocalBaseUrl(baseUrl) {
  try {
    const u = new URL(baseUrl);
    const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === 'localhost' || h.endsWith('.local')) return true;
    const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (ipv4) {
      const [a, b, c, d] = ipv4.slice(1).map(Number);
      if ([a, b, c, d].some((part) => part > 255)) return false;
      return a === 10 || a === 127
        || (a === 172 && b >= 16 && b <= 31)
        || (a === 192 && b === 168)
        || (a === 169 && b === 254)
        || (a === 100 && b >= 64 && b <= 127);
    }
    if (h === '::1' || h === '0:0:0:0:0:0:0:1') return true;
    if (/^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h)) return true;
    const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(h);
    if (mapped) return isLocalBaseUrl(`http://${mapped[1]}:1/`);
    return false;
  } catch (_) {
    return false;
  }
}

function normalizeBaseUrl(baseUrl) {
  const raw = String(baseUrl || '').trim();
  if (!raw) throw new AiError('请填写 API Base URL', 'AI_BAD_URL', 400);
  let u;
  try {
    u = new URL(raw);
  } catch (_) {
    throw new AiError('API Base URL 格式不正确，需要以 http:// 或 https:// 开头', 'AI_BAD_URL', 400);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new AiError('API Base URL 只支持 http 或 https', 'AI_BAD_URL', 400);
  }
  return raw.replace(/\/+$/, '');
}

function endpointFor(baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

function resolveAiConfig(saved) {
  const s = saved || {};
  const savedConfigured = Boolean(s.updatedAt)
    || Boolean(String(s.baseUrl || '').trim())
    || Boolean(String(s.model || '').trim())
    || Boolean(String(s.apiKey || '').trim());
  if (savedConfigured) {
    const apiKey = String(s.apiKey || '').trim();
    return {
      enabled: Boolean(s.enabled),
      baseUrl: String(s.baseUrl || '').trim(),
      model: String(s.model || '').trim(),
      apiKey,
      autoDaily: Boolean(s.autoDaily),
      keySource: apiKey ? 'saved' : 'none',
    };
  }
  const envBase = process.env.LLM_BASE_URL || '';
  const envModel = process.env.LLM_MODEL || '';
  const envKey = process.env.LLM_API_KEY || '';
  const baseUrl = String(envBase || '').trim();
  const model = String(envModel || '').trim();
  const apiKey = String(envKey || '').trim();
  const enabled = process.env.LLM_ENABLED === 'true'
    && Boolean(baseUrl && model)
    && (Boolean(apiKey) || isLocalBaseUrl(baseUrl));
  return {
    enabled,
    baseUrl,
    model,
    apiKey,
    autoDaily: false,
    keySource: apiKey ? 'env' : 'none',
  };
}

function isAiReady(config) {
  if (!config || !config.enabled || !config.baseUrl || !config.model) return false;
  return Boolean(config.apiKey || isLocalBaseUrl(config.baseUrl));
}

function publicAiConfig(config) {
  return {
    enabled: Boolean(config.enabled),
    baseUrl: config.baseUrl || '',
    model: config.model || '',
    hasKey: Boolean(config.apiKey),
    keySource: config.keySource || 'none',
    autoDaily: Boolean(config.autoDaily),
    ready: isAiReady(config),
    localBase: Boolean(config.baseUrl) && isLocalBaseUrl(config.baseUrl),
  };
}

function sanitizeMessage(text, apiKey) {
  let s = String(text || '');
  if (apiKey) s = s.split(apiKey).join('***');
  s = s.replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***').replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer ***');
  s = s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, 240);
}

function friendlyHttpError(status, providerMsg, apiKey) {
  const raw = String(providerMsg || '');
  if (/prefill memory guard|prefill would require/i.test(raw)) {
    return '本机大模型内存保护拦截了这次请求：提示词过长或可用内存不足。请把要求说得更简短，或在 oMLX 管理页调高 Memory Guard 上限后重试。';
  }
  const detail = sanitizeMessage(providerMsg, apiKey);
  if (status === 401 || status === 403) return `API Key 无效或没有模型权限（HTTP ${status}）${detail ? '：' + detail : ''}`;
  if (status === 404) return `接口地址或模型名不存在（HTTP 404）${detail ? '：' + detail : ''}`;
  if (status === 429) return `大模型接口提示请求过于频繁或额度不足（HTTP 429）${detail ? '：' + detail : ''}`;
  if (status >= 500) return `大模型服务暂时不可用（HTTP ${status}）${detail ? '：' + detail : ''}`;
  return `大模型接口返回错误（HTTP ${status}）${detail ? '：' + detail : ''}`;
}

async function callChat(config, messages, opts = {}) {
  if (!config || !config.baseUrl || !config.model) {
    throw new AiError('AI 尚未配置完整（需要 Base URL 和模型名）', 'AI_NOT_CONFIGURED', 400);
  }
  if (!config.apiKey && !isLocalBaseUrl(config.baseUrl)) {
    throw new AiError('请先填写 API Key', 'AI_NO_KEY', 400);
  }
  const endpoint = endpointFor(config.baseUrl);
  const timeoutMs = opts.timeoutMs || 45000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const payload = {
    model: config.model,
    messages,
    temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.7,
    max_tokens: opts.maxTokens || 900,
    stream: false,
  };

  let res;
  let rawText;
  try {
    res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload), signal: controller.signal });
    rawText = await res.text();
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new AiError(`请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请检查网络或稍后再试`, 'AI_TIMEOUT', 504);
    }
    throw new AiError('无法连接大模型接口，请检查 Base URL、网络或本地服务是否已启动', 'AI_NETWORK', 502);
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try { data = JSON.parse(rawText); } catch (_) { data = null; }
  if (!res.ok) {
    const providerMsg = data && data.error
      ? (typeof data.error === 'string' ? data.error : (data.error.message || data.error.code || ''))
      : '';
    throw new AiError(friendlyHttpError(res.status, providerMsg, config.apiKey), 'AI_HTTP', 502);
  }
  if (!data) {
    throw new AiError('大模型接口返回的不是 JSON，请检查 Base URL 是否为 OpenAI 兼容接口', 'AI_BAD_RESPONSE', 502);
  }

  let content = data.choices && data.choices[0]
    ? (data.choices[0].message ? data.choices[0].message.content : data.choices[0].text)
    : undefined;
  if (Array.isArray(content)) {
    content = content.map((part) => (typeof part === 'string' ? part : (part.text || part.content || ''))).join('');
  }
  if (typeof content !== 'string' || !content.trim()) {
    throw new AiError('大模型返回内容为空，请检查模型名是否正确', 'AI_EMPTY', 502);
  }
  return { content: content.trim(), usage: data.usage || null, latencyMs: Date.now() - started };
}

function extractJson(content) {
  let s = String(content || '').replace(/^\uFEFF/, '').trim();
  // 去掉 ```json ... ``` 代码围栏
  s = s.replace(/^```(?:json|JSON)?\s*/i, '').replace(/```\s*$/i, '').trim();

  const tryParse = (text) => {
    try { return JSON.parse(text); } catch (_) { return undefined; }
  };
  let parsed = tryParse(s);
  if (parsed !== undefined) return parsed;

  // 从每个 { 开始做括号配对（忽略字符串内的括号），取第一个能解析的对象
  for (let start = s.indexOf('{'); start !== -1; start = s.indexOf('{', start + 1)) {
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) { end = i; break; }
      }
    }
    if (end !== -1) {
      parsed = tryParse(s.slice(start, end + 1));
      if (parsed !== undefined) return parsed;
    }
  }
  throw new AiError('大模型没有返回可解析的 JSON，请重试', 'AI_BAD_JSON', 502);
}

async function testConnection(config) {
  const result = await callChat(config, [
    { role: 'system', content: '你是一个连接测试助手，只回复用户要求的内容，不要解释。' },
    { role: 'user', content: '请只回复四个字：连接成功' },
  ], { temperature: 0, maxTokens: 64, timeoutMs: 20000 });
  return { latencyMs: result.latencyMs, reply: result.content.replace(/\s+/g, ' ').trim().slice(0, 40) };
}

function foodPairs(ids) {
  return ids.map((id) => {
    const f = FOODS[id];
    return `${id}:${(f && (f.short || f.name)) || id}`;
  }).join('、');
}

function mealPlanMessages({ members, date, weekday, recentNames = [] }) {
  const allowed = [
    `早 protein：${foodPairs(OPTIONS.breakfastProtein)}`,
    `早 carb：${foodPairs(OPTIONS.breakfastCarb)}`,
    `早 fat：${foodPairs(OPTIONS.breakfastFat)}`,
    `午/晚 protein（两餐不同）：${foodPairs(OPTIONS.mainProtein)}`,
    `午/晚 carb（两餐不同）：${foodPairs(OPTIONS.mainCarb)}`,
    `午/晚 veg（每餐选 2 个不同，分别填 veg1、veg2）：${foodPairs(OPTIONS.veg)}`,
    '午/晚餐烹调油固定 olive_oil，不用填。',
  ].join('\n');
  const familyLines = members.map((m) => {
    const mult = m.training ? 2.0 : 1.5;
    const p = Math.round(mult * m.weight * 10) / 10;
    const f = m.training ? 50 : 40;
    return `- ${m.name}：${m.weight} kg，${m.training ? '训练日' : '休息日'}，蛋白 ${p} g / 碳水 ${p} g / 脂肪 ${f} g`;
  }).join('\n');

  const system = `你是「一桌净食」家庭清洁饮食配餐系统的菜单设计师。你只挑选食材组合，不计算克数，系统会精确求解并校验；只输出一个 JSON，不要 Markdown 或解释。
规则：只能用下方食材 id，不发明 id；早餐 protein/carb/fat 各 1 个；午晚餐各选 protein、carb、veg1、veg2，同餐 veg1≠veg2，午晚 protein 不同、carb 不同；中式家常、清洁少油少盐，不要油炸、加工肉、含糖饮料或甜点；尽量避开最近菜单；不输出克数、热量、做法。
JSON 结构必须为：
{"name":"4到8字菜单名","tagline":"≤24字，用·分隔主要菜品","note":"≤40字推荐理由","breakfast":{"protein":"id","carb":"id","fat":"id"},"lunch":{"protein":"id","carb":"id","veg1":"id","veg2":"id"},"dinner":{"protein":"id","carb":"id","veg1":"id","veg2":"id"}}

可选食材（id:中文）：
${allowed}`;

  const user = `日期：${date}（${weekday}）
成员：
${familyLines}
${recentNames.length ? '最近菜单：' + recentNames.join('、') + '\n' : ''}请设计新菜单，只输出 JSON。`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function swapMessages({ text, slots, date }) {
  const mealCN = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
  const byMeal = new Map();
  for (const s of slots) {
    const [meal, key] = s.slot.split('.');
    if (!byMeal.has(meal)) byMeal.set(meal, []);
    byMeal.get(meal).push({ ...s, key });
  }
  const mealLines = [];
  const candLabel = (c) => `${c.id}(${c.short || c.name})`;
  for (const [meal, list] of byMeal) {
    const parts = [];
    const vegCur = [];
    const vegCands = new Map();
    for (const s of list) {
      if (s.key === 'veg1' || s.key === 'veg2') {
        vegCur.push(`${s.slot}=${s.current.name}(${s.current.id})`);
        for (const c of s.candidates) if (!vegCands.has(c.id)) vegCands.set(c.id, c.short || c.name);
      } else {
        const cands = s.candidates.map(candLabel).join(',') || '无';
        parts.push(`${s.slot}=${s.current.name}(${s.current.id})→${cands}`);
      }
    }
    if (vegCur.length) {
      const vegList = Array.from(vegCands, ([id, name]) => `${id}(${name})`).join(',');
      parts.push(`${vegCur.join('、')}→蔬菜:${vegList}（每格≠当前，两格≠）`);
    }
    mealLines.push(`${mealCN[meal] || meal}：${parts.join('；')}`);
  }

  const system = `你是「一桌净食」家庭配餐系统的换菜解析器。只输出一个 JSON：{"changes":[{"slot":"lunch.carb","to":"rice"}],"reply":"不超过40字"}。
规则：只能替换下面列出的 slot 和候选 id，不能编造；没指定换成什么时，从该 slot 候选里选最接近、最适合中式家常的；指定食材不在候选时 changes 留空并在 reply 说明可选范围；最多 4 项；同一餐两个蔬菜不能相同。`;

  const user = `日期：${date}
当前菜单（slot=当前中文(id)→可选id）：
${mealLines.join('\n')}
用户说：${text}`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

async function requestStructured(config, messages, validateFn, opts = {}) {
  const maxAttempts = opts.maxAttempts || 2;
  const convo = messages.slice();
  let lastError = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await callChat(config, convo, {
      temperature: opts.temperature,
      maxTokens: opts.maxTokens || 900,
      timeoutMs: opts.timeoutMs || 45000,
    });
    try {
      const parsed = extractJson(res.content);
      const value = await validateFn(parsed, attempt);
      return { parsed, value, attempts: attempt, usage: res.usage, content: res.content };
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts) break;
      convo.push({ role: 'assistant', content: res.content });
      convo.push({
        role: 'user',
        content: `上一次输出没有通过校验：${err.message}。请修正后重新只输出符合结构的 JSON，不要解释。`,
      });
    }
  }
  if (lastError instanceof AiError) throw lastError;
  throw new AiError(`AI 输出未通过校验：${lastError ? lastError.message : '未知原因'}`, 'AI_INVALID', 502);
}

module.exports = {
  AiError,
  isLocalBaseUrl,
  normalizeBaseUrl,
  endpointFor,
  resolveAiConfig,
  isAiReady,
  publicAiConfig,
  callChat,
  extractJson,
  testConnection,
  mealPlanMessages,
  swapMessages,
  requestStructured,
};
