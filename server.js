'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');
const { URL } = require('url');

const E = require('./lib/engine');
const { FOODS } = require('./lib/foods');
const store = require('./lib/store');
const ai = require('./lib/ai');
const recipes = require('./lib/recipes');
const nutrition = require('./lib/nutrition');

const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '0.0.0.0';
const APP_VERSION = '1.7.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 512 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

// ---------------------------------------------------------------------------
// 网络地址与响应工具
// ---------------------------------------------------------------------------

function lanIPv4List() {
  const ifaces = os.networkInterfaces();
  const out = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    if (/^(lo|utun|awdl|llw|bridge|ap|vbox|vmnet|docker|veth|tun|tap)/i.test(name)) continue;
    for (const addr of addrs || []) {
      const family = typeof addr.family === 'string' ? addr.family : (addr.family === 4 ? 'IPv4' : '');
      if (family !== 'IPv4') continue;
      if (addr.internal) continue;
      if (!addr.address || addr.address.startsWith('169.254.')) continue;
      out.push({ name, address: addr.address });
    }
  }
  out.sort((a, b) => {
    const ae = a.name.startsWith('en') ? 0 : 1;
    const be = b.name.startsWith('en') ? 0 : 1;
    return ae - be || a.name.localeCompare(b.name);
  });
  const seen = new Set();
  return out.filter((x) => (seen.has(x.address) ? false : (seen.add(x.address), true)));
}

function serverAddresses() {
  const urls = [];
  if (process.platform === 'darwin') {
    const host = os.hostname();
    const local = host.endsWith('.local') ? host : `${host.split('.')[0]}.local`;
    urls.push({ label: '推荐 · 同一 WiFi', url: `http://${local}:${PORT}`, kind: 'mdns' });
  }
  for (const { address } of lanIPv4List()) {
    urls.push({ label: '局域网 IP', url: `http://${address}:${PORT}`, kind: 'lan' });
  }
  if (!urls.length) urls.push({ label: '本机地址', url: `http://localhost:${PORT}`, kind: 'localhost' });
  return urls;
}

function isAllowedHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string' || !hostHeader) return false;
  let hostname;
  try {
    hostname = new URL(`http://${hostHeader}`).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch (_) {
    return false;
  }
  const hostnameLower = os.hostname().toLowerCase();
  const bareHost = hostnameLower.split('.')[0];
  if (hostname === 'localhost' || hostname === '::1' || hostname === '0:0:0:0:0:0:0:1') return true;
  if (net.isIPv4(hostname) && hostname.startsWith('127.')) return true;
  if (hostname === hostnameLower || hostname === bareHost || hostname === `${bareHost}.local`) return true;
  return lanIPv4List().some((entry) => entry.address === hostname);
}

function isSameOriginRequest(req, url) {
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== url.protocol || parsed.host !== url.host) return false;
    } catch (_) {
      return false;
    }
  }
  return true;
}

function hasJsonContentType(req) {
  return String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() === 'application/json';
}

function baseHeaders(extra = {}) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  }));
  res.end(body);
}

function sendError(res, err) {
  if (res.writableEnded) return;
  if (err && (err instanceof E.PlanError || err instanceof ai.AiError || err.status)) {
    const payload = { ok: false, error: { code: err.code || 'ERROR', message: err.message } };
    if (err.revision !== undefined) payload.revision = err.revision;
    sendJson(res, err.status || 400, payload);
    return;
  }
  console.error('[server] 未处理错误:', err);
  sendJson(res, 500, { ok: false, error: { code: 'INTERNAL', message: '服务内部出现错误，请查看运行日志' } });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(store.httpError('请求数据过大', 413, 'BODY_TOO_LARGE'));
        return;
      }
      if (!chunks.length) { resolve({}); return; }
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        const data = JSON.parse(text);
        resolve(data && typeof data === 'object' ? data : {});
      } catch (_) {
        reject(store.httpError('请求数据不是有效的 JSON', 400, 'BAD_JSON'));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function parseDateOrThrow(dateStr) {
  const date = dateStr || store.todayString();
  E.parseDate(date); // throws PlanError BAD_DATE
  const today = store.todayString();
  if (date !== today && date !== shiftDate(today, 1)) {
    throw new E.PlanError('目前只支持今天和明天的菜单。', 'BAD_DATE');
  }
  return date;
}

function shiftDate(dateStr, deltaDays) {
  const { y, m, d } = E.parseDate(dateStr);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// 计划解析 / 保存
// ---------------------------------------------------------------------------

function resolveBase(state, date) {
  const ov = state.overrides && state.overrides[date];
  if (ov) {
    if (ov.templateId === 'ai' && ov.aiTemplate) {
      try {
        const bp = E.normalizeAiBlueprint(ov.aiTemplate);
        return { base: bp, templateId: 'ai', aiTemplate: bp, swaps: { ...(ov.swaps || {}) }, hasOverride: true, override: ov };
      } catch (_) { /* 损坏的 AI 模板按默认处理 */ }
    }
    if (typeof ov.templateId === 'string') {
      const t = E.getTemplate(ov.templateId);
      if (t) return { base: t, templateId: t.id, aiTemplate: null, swaps: { ...(ov.swaps || {}) }, hasOverride: true, override: ov };
    }
  }
  const base = E.defaultBlueprintForDate(date);
  return { base, templateId: base.id, aiTemplate: null, swaps: {}, hasOverride: false, override: null };
}

function effectiveBlueprintOrFallback(info) {
  try {
    return { bp: E.applySwaps(info.base, info.swaps), swaps: info.swaps, error: null };
  } catch (err) {
    return { bp: info.base, swaps: {}, error: err };
  }
}

function computePlanForDate(state, date, opts = {}) {
  const info = resolveBase(state, date);
  const eff = effectiveBlueprintOrFallback(info);
  const effectiveInfo = { ...info, swaps: { ...eff.swaps } };
  const make = (bp, swaps, source, templateSource) => E.computePlan({
    members: state.members,
    date,
    blueprint: { ...bp, source: templateSource || bp.source || 'local' },
    meta: {
      swaps,
      isCustom: info.templateId === 'ai',
      overrideSource: source,
    },
    revision: state.revision,
  });

  try {
    const bp = E.applySwaps(effectiveInfo.base, effectiveInfo.swaps);
    const plan = make(bp, effectiveInfo.swaps, effectiveInfo.hasOverride ? (effectiveInfo.override.source || (effectiveInfo.templateId === 'ai' ? 'ai' : 'local')) : 'default', effectiveInfo.templateId === 'ai' ? 'ai' : 'local');
    if (eff.error) plan.warning = '之前保存的替换在当前菜单里不适用，已忽略那部分替换。';
    return { plan, warning: plan.warning || null, info: effectiveInfo, bp, swaps: effectiveInfo.swaps };
  } catch (err) {
    if (!(err instanceof E.PlanError) || opts.fallback === false) throw err;
    // 定制菜单在当前体重组合下无法配平：临时换到一套可用的本地菜单
    const n = E.TEMPLATES.length;
    const defId = E.defaultTemplateId(date);
    const baseIdx = Math.max(0, E.TEMPLATES.findIndex((t) => t.id === (info.templateId === 'ai' ? defId : info.templateId)));
    for (let k = 1; k <= n; k++) {
      const tpl = E.TEMPLATES[(baseIdx + k) % n];
      try {
        const plan = E.computePlan({
          members: state.members,
          date,
          blueprint: tpl,
          meta: { swaps: {}, isCustom: false, overrideSource: 'fallback' },
          revision: state.revision,
        });
        plan.template.baseId = tpl.id;
        plan.warning = `原来的菜单在当前体重组合下无法配平，已临时切换到「${tpl.name}」；可在菜单区重新换一桌。`;
        const fallbackInfo = { base: tpl, templateId: tpl.id, aiTemplate: null, swaps: {}, hasOverride: false, override: null, fallback: true };
        return { plan, warning: plan.warning, info: fallbackInfo, bp: tpl, swaps: {} };
      } catch (_) { /* try next */ }
    }
    throw err;
  }
}

function saveOverride(state, date, { templateId, aiTemplate = null, swaps = {}, source = 'local', note = '' }) {
  const now = new Date().toISOString();
  const prev = state.overrides[date];
  state.overrides[date] = {
    templateId,
    aiTemplate: aiTemplate || null,
    swaps: swaps || {},
    source,
    note: note || '',
    createdAt: (prev && prev.createdAt) || now,
    updatedAt: now,
  };
  state.revision = (Number(state.revision) || 0) + 1;
  state.updatedAt = now;
  store.pruneOverrides(state.overrides, store.todayString());
  store.saveState(state);
}

function requireCurrentRevision(state, body) {
  if (body.revision === undefined || body.revision === null || body.revision === '') {
    throw store.httpError('保存前缺少数据版本号，请刷新页面后再试。', 400, 'REVISION_REQUIRED');
  }
  const revision = Number(body.revision);
  if (!Number.isFinite(revision) || revision !== state.revision) {
    const err = store.httpError('家庭数据刚刚被其他设备更新了，请重新加载后再试。', 409, 'REVISION_CONFLICT');
    err.revision = state.revision;
    throw err;
  }
}

function menuSignature(context) {
  return JSON.stringify([context.info.templateId, context.info.aiTemplate, context.info.swaps, context.bp]);
}

function planBundle(state, date, extra = {}) {
  const { plan, warning } = computePlanForDate(state, date);
  recipes.attachCached(plan);
  return { ok: true, plan, warning: warning || null, ...extra };
}

function nextLocalTemplate(state, date, direction = 1, currentId = null) {
  const info = resolveBase(state, date);
  const n = E.TEMPLATES.length;
  let idx = E.TEMPLATES.findIndex((t) => t.id === (currentId || info.templateId));
  if (idx < 0) idx = Math.max(0, E.TEMPLATES.findIndex((t) => t.id === E.defaultTemplateId(date)));
  const step = direction === -1 ? -1 : 1;
  return E.TEMPLATES[((idx + step) % n + n) % n];
}

// ---------------------------------------------------------------------------
// 替换：本地解析 + AI 解析
// ---------------------------------------------------------------------------

function foodMention(text, foodId) {
  const f = FOODS[foodId];
  if (!f) return null;
  const aliases = [...new Set([f.name, f.short, ...(f.aliases || [])].filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  let best = null;
  for (const alias of aliases) {
    const index = text.indexOf(alias);
    if (index >= 0 && (!best || alias.length > best.alias.length || (alias.length === best.alias.length && index < best.index))) {
      best = { alias, index };
    }
  }
  return best;
}

function parseLocalSwapText(rawText, effBp) {
  const text = String(rawText || '').replace(/[“”"']/g, '').trim();
  if (!text) return null;
  const clauses = text.split(/[；;。\n]+/).map((s) => s.trim()).filter(Boolean);
  const changes = [];
  const connectorRe = /(替换成|替换为|换成|换为|改成|改为|换掉|换|代替|替代)/;
  // 用户明确说“换成别的 / 换一个 / 随便换”等但没有点名替换食材时，按候选顺序本地挑一个可用替代。
  const unspecifiedRe = /^(?:[个种])?(?:别的|其他|其它|另一个|另外一个|别样|换一种|换一个|不一样的|新鲜点的|随便|任意|都可以|都行|你看着办|你看着选|你决定|一个|一种)(?:的)?(?:吧|呢|呀|啊|就行|也可以|都可以|蔬菜|主食|蛋白|坚果|肉|菜)?$/;
  const mealHintOf = (s) => {
    if (/(早餐|早上|早饭)/.test(s)) return 'breakfast';
    if (/(午餐|午饭|中午|中饭)/.test(s)) return 'lunch';
    if (/(晚餐|晚饭|晚上|今晚)/.test(s)) return 'dinner';
    return null;
  };

  for (let clause of clauses) {
    // 把「用 B 代替 A」改写成「A 换成 B」
    const useInstead = clause.match(/用(.+?)(?:代替|替代)(.+)/);
    if (useInstead) clause = `${useInstead[2]}换成${useInstead[1]}`;

    const connector = clause.match(connectorRe);
    if (!connector) continue; // 没有「换成 / 改成 / 换」等明确替换词时，本地不猜
    const cut = connector.index;
    const targetPart = clause.slice(0, cut);
    const replacementPart = clause.slice(cut + connector[0].length);
    if (!targetPart.trim() || !replacementPart.trim()) continue;

    const mealHint = mealHintOf(clause);

    // 目标食材：只从连接词之前的部分找，而且必须是当前菜单里已有的食材。
    const targets = [];
    for (const slot of E.SWAPPABLE_SLOTS) {
      if (mealHint && !slot.startsWith(mealHint + '.')) continue;
      const curId = E.getSlotValue(effBp, slot);
      const mention = foodMention(targetPart, curId);
      if (mention) targets.push({ slot, curId, ...mention });
    }
    if (!targets.length) continue;
    // 同一食材同时出现在两餐、用户又没说是哪一餐时不猜；一次只处理一个明确目标。
    if (targets.length !== 1) continue;
    const target = targets[0];

    // 替换食材：只从连接词之后的部分找，并且必须是该位置允许的候选。
    let replacement = null;
    for (const cand of E.getSlotCandidates(effBp, target.slot)) {
      const mention = foodMention(replacementPart, cand.id);
      if (!mention) continue;
      if (!replacement || mention.index < replacement.index) replacement = { id: cand.id, ...mention };
    }
    if (!replacement) {
      const repClean = replacementPart.replace(/[？?。!！，,\s]/g, '');
      if (unspecifiedRe.test(repClean)) {
        const cands = E.getSlotCandidates(effBp, target.slot);
        if (cands.length) replacement = { id: cands[0].id };
      }
    }
    if (!replacement) continue;
    if (!changes.some((c) => c.slot === target.slot)) {
      changes.push({ slot: target.slot, to: replacement.id });
    }
  }
  return changes.length ? changes.slice(0, 1) : null;
}

function applySwapChanges(state, date, info, changes, revisionOverride = null) {
  const merged = { ...info.swaps };
  for (const ch of changes) {
    if (!ch || typeof ch.slot !== 'string' || typeof ch.to !== 'string') {
      throw new E.PlanError('替换内容格式不正确', 'BAD_SWAP');
    }
    if (!E.SWAPPABLE_SLOTS.includes(ch.slot)) {
      throw new E.PlanError('这个位置不能替换食材', 'BAD_SLOT', { slot: ch.slot });
    }
    merged[ch.slot] = ch.to;
  }
  const bp = E.applySwaps(info.base, merged);
  const plan = E.computePlan({
    members: state.members,
    date,
    blueprint: { ...bp, source: info.templateId === 'ai' ? 'ai' : 'local' },
    meta: { swaps: merged, isCustom: info.templateId === 'ai', overrideSource: info.templateId === 'ai' ? 'ai' : 'local' },
    revision: revisionOverride == null ? state.revision : revisionOverride,
  });
  return { merged, bp, plan };
}

function describeChanges(effBp, changes) {
  return changes.map((ch) => {
    const fromId = E.getSlotValue(effBp, ch.slot);
    const from = FOODS[fromId] ? FOODS[fromId].short : fromId;
    const to = FOODS[ch.to] ? FOODS[ch.to].short : ch.to;
    return { slot: ch.slot, fromId, toId: ch.to, text: `把「${from}」换成「${to}」` };
  });
}

function buildSwapSlots(effBp) {
  return E.SWAPPABLE_SLOTS.map((slot) => {
    const [meal, key] = slot.split('.');
    const mealName = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' }[meal];
    const keyName = { protein: '蛋白', carb: '主食', fat: '脂肪', veg1: '配菜 1', veg2: '配菜 2' }[key];
    const curId = E.getSlotValue(effBp, slot);
    return {
      slot,
      label: `${mealName}${keyName}`,
      current: { id: curId, name: FOODS[curId].name },
      candidates: E.getSlotCandidates(effBp, slot).map((c) => ({ id: c.id, name: c.name, short: c.short, note: c.note })),
    };
  });
}

function finishSwapResponse(res, state, date, info, effBp, changes, reply, source) {
  const described = describeChanges(effBp, changes);
  const final = applySwapChanges(state, date, info, changes);
  const prevSource = info.templateId === 'ai' ? 'ai' : 'local';
  saveOverride(state, date, {
    templateId: info.templateId,
    aiTemplate: info.templateId === 'ai' ? info.aiTemplate : null,
    swaps: final.merged,
    source: prevSource,
    note: '',
  });
  final.plan.revision = state.revision;
  final.plan.overrideSource = source === 'ai' ? 'ai' : prevSource;
  recipes.attachCached(final.plan);
  const defaultReply = described.length
    ? described.map((d) => d.text).join('，') + '，全家的份量已经重新算好。'
    : '已经按你的要求调整好了。';
  sendJson(res, 200, {
    ok: true,
    plan: final.plan,
    warning: null,
    message: reply || defaultReply,
    reply: reply || defaultReply,
    applied: described,
    source,
  });
}

async function handleSubstitute(req, res, body) {
  const date = parseDateOrThrow(body.date);
  let state = store.loadState();
  let context = computePlanForDate(state, date);
  let info = context.info;
  const effBp = context.bp;

  if (body.slot || body.replacementId) {
    const slot = String(body.slot || '');
    const replacementId = String(body.replacementId || '');
    if (!slot || !replacementId) throw store.httpError('缺少要替换的食材', 400, 'BAD_SWAP');
    const changes = [{ slot, to: replacementId }];
    finishSwapResponse(res, state, date, info, effBp, changes, null, 'local');
    return;
  }

  const text = String(body.text || '').trim().slice(0, 300);
  if (!text) throw store.httpError('请告诉我想把哪样食材换成什么', 400, 'BAD_SWAP');

  // 1) 先尝试本地明确指令（如「鲈鱼买不到，换成虾仁」），不消耗模型额度。
  let localError = null;
  const localChanges = parseLocalSwapText(text, effBp);
  if (localChanges) {
    try {
      // dry-run，确认可配平后再保存
      applySwapChanges(state, date, info, localChanges);
      finishSwapResponse(res, state, date, info, effBp, localChanges, null, 'local');
      return;
    } catch (err) {
      localError = err instanceof E.PlanError ? err : null;
      if (!localError) throw err;
    }
  }

  const cfg = ai.resolveAiConfig(store.loadAiSaved());
  if (!ai.isAiReady(cfg)) {
    const msg = localError
      ? `「${localError.message}」，换一种食材试试；也可以点食材旁的「换」手动选择。`
      : '本地规则没有识别出明确的「A 换成 B」。可以直接点食材旁的「换」选择，或在「AI 设置」里接入大模型后用自然语言换菜。';
    throw store.httpError(msg, 422, 'SWAP_NOT_UNDERSTOOD');
  }

  // 2) 交给大模型解析，并由引擎校验后才保存。
  const slots = buildSwapSlots(effBp);
  const messages = ai.swapMessages({ text, slots, date });
  const result = await ai.requestStructured(cfg, messages, (parsed) => {
    const rawChanges = parsed && Array.isArray(parsed.changes) ? parsed.changes.slice(0, 4) : [];
    const reply = parsed && typeof parsed.reply === 'string' ? parsed.reply.trim().slice(0, 80) : '';
    const changes = rawChanges.map((c) => ({
      slot: String(c && c.slot || ''),
      to: String(c && (c.to || c.replacementId || c.foodId) || ''),
    })).filter((c) => c.slot || c.to);
    if (!changes.length) {
      throw new E.PlanError(reply || '没有找到合适的替换，换个说法或手动选择食材试试', 'NO_CHANGE');
    }
    const checked = applySwapChanges(state, date, info, changes);
    return { changes, reply, checked };
  }, { temperature: 0.3, maxTokens: 700, timeoutMs: 35000, maxAttempts: 2 });

  const value = result.value;
  const fresh = store.loadState();
  const freshContext = computePlanForDate(fresh, date);
  if (menuSignature(context) !== menuSignature(freshContext)) {
    throw store.httpError('菜单或家庭成员刚刚有更新，请刷新后再换一次。', 409, 'PLAN_CHANGED');
  }
  finishSwapResponse(res, fresh, date, freshContext.info, freshContext.bp, value.changes, value.reply || null, 'ai');
}

// ---------------------------------------------------------------------------
// AI 定制菜单
// ---------------------------------------------------------------------------

async function handleAiRecipe(req, res, body) {
  const date = parseDateOrThrow(body.date);
  const mealKey = String(body.meal || '');
  if (!['breakfast', 'lunch', 'dinner'].includes(mealKey)) {
    throw store.httpError('餐次不正确，请重新选择。', 400, 'BAD_MEAL');
  }
  const state = store.loadState();
  const initialContext = computePlanForDate(state, date);
  const meal = initialContext.plan.meals.find((item) => item.key === mealKey);
  if (!meal) throw store.httpError('没有找到这一餐。', 400, 'BAD_MEAL');
  const items = recipes.itemsFromMeal(meal);
  const cached = recipes.loadCached(mealKey, items);
  if (cached) {
    recipes.attachCached(initialContext.plan);
    sendJson(res, 200, { ok: true, recipe: cached, cached: true, plan: initialContext.plan, warning: initialContext.warning || null });
    return;
  }
  const cfg = ai.resolveAiConfig(store.loadAiSaved());
  if (!ai.isAiReady(cfg)) {
    throw store.httpError('还没有启用大模型：请先在右上角「AI 设置」里配置并启用，再让 AI 写做法。', 400, 'AI_NOT_CONFIGURED');
  }
  const messages = recipes.recipeMessages({ mealKey, mealName: meal.name, items });
  const result = await ai.requestStructured(cfg, messages, (parsed) => recipes.validateRecipe(parsed, mealKey, items), {
    temperature: 0.65, maxTokens: 2400, timeoutMs: 60000, maxAttempts: 2,
  });
  const fresh = store.loadState();
  const freshContext = computePlanForDate(fresh, date);
  const freshMeal = freshContext.plan.meals.find((item) => item.key === mealKey);
  const freshItems = recipes.itemsFromMeal(freshMeal);
  if (menuSignature(initialContext) !== menuSignature(freshContext)
      || recipes.recipeSignature(mealKey, freshItems) !== recipes.recipeSignature(mealKey, items)) {
    throw store.httpError('菜单刚刚被其他设备更新了，请刷新后再让 AI 写这餐做法。', 409, 'PLAN_CHANGED');
  }
  recipes.saveCached(mealKey, freshItems, result.value.recipe);
  recipes.attachCached(freshContext.plan);
  sendJson(res, 200, {
    ok: true, recipe: result.value.recipe, cached: false,
    plan: freshContext.plan, warning: freshContext.warning || null,
  });
}

async function handleAiVariation(req, res, body) {
  const date = parseDateOrThrow(body.date);
  let state = store.loadState();
  const saved = store.loadAiSaved();
  const cfg = ai.resolveAiConfig(saved);
  if (!ai.isAiReady(cfg)) {
    throw store.httpError('还没有启用大模型：请先在右上角「AI 设置」里填写 Base URL、模型和 API Key。', 400, 'AI_NOT_CONFIGURED');
  }

  const recentNames = [];
  // 收集最近 3 天（含当天）已用菜单名，帮助 AI 避开重复。
  for (let offset = 0; offset <= 3; offset++) {
    const ds = shiftDate(date, -offset);
    try {
      const inf = resolveBase(state, ds);
      const nm = inf.templateId === 'ai' && inf.aiTemplate ? inf.aiTemplate.name : (E.getTemplate(inf.templateId) || {}).name;
      if (nm && !recentNames.includes(nm)) recentNames.push(nm);
    } catch (_) { /* ignore */ }
  }

  const messages = ai.mealPlanMessages({
    members: state.members,
    date,
    weekday: E.weekdayOf(date),
    recentNames,
  });

  try {
    const initialContext = computePlanForDate(state, date);
    const result = await ai.requestStructured(cfg, messages, (parsed) => {
      const bp = E.normalizeAiBlueprint(parsed);
      const plan = E.computePlan({
        members: state.members,
        date,
        blueprint: { ...bp, source: 'ai' },
        meta: { swaps: {}, isCustom: true, overrideSource: 'ai' },
        revision: state.revision + 1,
      });
      return { bp, plan };
    }, { temperature: 0.85, maxTokens: 900, timeoutMs: 40000, maxAttempts: 2 });

    const bp = result.value.bp;
    const fresh = store.loadState();
    const freshContext = computePlanForDate(fresh, date);
    if (menuSignature(initialContext) !== menuSignature(freshContext)) {
      throw store.httpError('菜单刚刚被其他设备更新，请刷新后再重新设计。', 409, 'PLAN_CHANGED');
    }
    E.computePlan({
      members: fresh.members,
      date,
      blueprint: { ...bp, source: 'ai' },
      meta: { swaps: {}, isCustom: true, overrideSource: 'ai' },
      revision: fresh.revision + 1,
    });
    saveOverride(fresh, date, {
      templateId: 'ai',
      aiTemplate: bp,
      swaps: {},
      source: 'ai',
      note: bp.note || '',
    });
    const bundle = planBundle(fresh, date, {
      message: `AI 已设计「${bp.name}」，每个人的份量都重新校验过了。`,
      source: 'ai',
      aiFallback: false,
    });
    sendJson(res, 200, bundle);
  } catch (err) {
    if (!(err instanceof ai.AiError) && !(err instanceof E.PlanError)) throw err;
    // 失败时保留原菜单；只提示原因，不写覆盖记录。
    const freshState = store.loadState();
    const bundle = planBundle(freshState, date, {
      message: `AI 这次没成功（${err.message}），原有菜单没有改动。`,
      source: 'unchanged',
      aiFallback: true,
      aiError: err.message,
    });
    sendJson(res, 200, bundle);
  }
}

// ---------------------------------------------------------------------------
// API 路由
// ---------------------------------------------------------------------------

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || 'GET';

  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, {
      ok: true, app: '一桌净食', version: APP_VERSION, port: PORT, hostname: os.hostname(),
      urls: serverAddresses(), today: store.todayString(), tomorrow: shiftDate(store.todayString(), 1),
      nutrition: nutrition.publicSummary(),
    });
    return;
  }

  if (method === 'GET' && pathname === '/api/bootstrap') {
    const state = store.loadState();
    const cfg = ai.resolveAiConfig(store.loadAiSaved());
    const today = store.todayString();
    sendJson(res, 200, {
      ok: true,
      today,
      tomorrow: shiftDate(today, 1),
      now: new Date().toISOString(),
      members: state.members,
      revision: state.revision,
      familyName: state.familyName,
      ai: ai.publicAiConfig(cfg),
      nutrition: nutrition.publicSummary(),
      server: {
        port: PORT,
        urls: serverAddresses(),
        hostname: os.hostname(),
        version: APP_VERSION,
      },
    });
    return;
  }

  if (method === 'GET' && pathname === '/api/plan') {
    const date = parseDateOrThrow(url.searchParams.get('date'));
    const state = store.loadState();
    sendJson(res, 200, planBundle(state, date));
    return;
  }

  if (method === 'PUT' && pathname === '/api/members') {
    const body = await readJsonBody(req);
    const date = body.date ? parseDateOrThrow(body.date) : store.todayString();
    const state = store.loadState();
    requireCurrentRevision(state, body);
    state.members = store.normalizeMembers(body.members, { previous: state.members });
    state.revision = (Number(state.revision) || 0) + 1;
    state.updatedAt = new Date().toISOString();
    store.pruneOverrides(state.overrides, store.todayString());
    store.saveState(state);
    const bundle = planBundle(state, date, { members: state.members, revision: state.revision });
    sendJson(res, 200, bundle);
    return;
  }

  const memberPatch = method === 'PATCH' && pathname.match(/^\/api\/members\/([^/]+)$/);
  if (memberPatch) {
    let memberId;
    try { memberId = decodeURIComponent(memberPatch[1]); } catch (_) { memberId = memberPatch[1]; }
    const body = await readJsonBody(req);
    const date = body.date ? parseDateOrThrow(body.date) : store.todayString();
    const state = store.loadState();
    requireCurrentRevision(state, body);
    const idx = state.members.findIndex((m) => m.id === memberId);
    if (idx < 0) throw store.httpError('没有找到这位家庭成员', 404, 'MEMBER_NOT_FOUND');
    const current = state.members[idx];
    const next = { ...current };
    let changed = false;
    if (body.weight !== undefined) {
      const w = Number(body.weight);
      if (!Number.isFinite(w) || w < 30 || w > 150) {
        throw store.httpError('体重请填写 30–150 kg 之间的数字', 400, 'BAD_WEIGHT');
      }
      const rounded = Math.round(w * 10) / 10;
      if (rounded !== current.weight) { next.weight = rounded; changed = true; }
    }
    if (body.training !== undefined) {
      if (typeof body.training !== 'boolean') throw store.httpError('训练状态不正确', 400, 'BAD_TRAINING');
      if (body.training !== current.training) { next.training = body.training; changed = true; }
    }
    if (body.weight === undefined && body.training === undefined) {
      throw store.httpError('请填写要更新的体重或训练状态', 400, 'NOTHING_TO_UPDATE');
    }
    if (changed) {
      const nextMembers = state.members.map((m, i) => (i === idx ? next : m));
      state.members = store.normalizeMembers(nextMembers, { previous: state.members, now: new Date().toISOString() });
      state.revision = (Number(state.revision) || 0) + 1;
      state.updatedAt = new Date().toISOString();
      store.pruneOverrides(state.overrides, store.todayString());
      store.saveState(state);
    }
    const member = state.members[idx];
    const bundle = planBundle(state, date, {
      members: state.members,
      revision: state.revision,
      member,
      changed,
      message: changed ? '已保存，份量已经按新数据重新算好。' : '没有变化，仍按原数据计算。',
    });
    sendJson(res, 200, bundle);
    return;
  }

  if (method === 'POST' && pathname === '/api/plan/rotate') {
    const body = await readJsonBody(req);
    const date = parseDateOrThrow(body.date);
    const state = store.loadState();
    const current = computePlanForDate(state, date);
    const nextTpl = nextLocalTemplate(state, date, body.direction === -1 ? -1 : 1, current.plan.template.id);
    saveOverride(state, date, { templateId: nextTpl.id, aiTemplate: null, swaps: {}, source: 'local', note: '' });
    const fresh = store.loadState();
    sendJson(res, 200, planBundle(fresh, date, { message: `已换成「${nextTpl.name}」。`, source: 'local' }));
    return;
  }

  if (method === 'POST' && pathname === '/api/plan/reset') {
    const body = await readJsonBody(req);
    const date = parseDateOrThrow(body.date);
    const state = store.loadState();
    let changed = false;
    if (state.overrides[date]) {
      delete state.overrides[date];
      changed = true;
    }
    const overrideCount = Object.keys(state.overrides).length;
    store.pruneOverrides(state.overrides, store.todayString());
    if (Object.keys(state.overrides).length !== overrideCount) changed = true;
    if (changed) {
      state.revision = (Number(state.revision) || 0) + 1;
      state.updatedAt = new Date().toISOString();
      store.saveState(state);
    }
    sendJson(res, 200, planBundle(state, date, { message: '已恢复为当天的默认菜单。', source: 'reset' }));
    return;
  }

  if (method === 'POST' && pathname === '/api/plan/substitute') {
    const body = await readJsonBody(req);
    await handleSubstitute(req, res, body);
    return;
  }

  if (method === 'POST' && pathname === '/api/plan/ai-variation') {
    const body = await readJsonBody(req);
    await handleAiVariation(req, res, body);
    return;
  }

  if (method === 'POST' && pathname === '/api/plan/ai-recipe') {
    const body = await readJsonBody(req);
    await handleAiRecipe(req, res, body);
    return;
  }

  if (method === 'GET' && pathname === '/api/nutrition') {
    sendJson(res, 200, { ok: true, nutrition: nutrition.publicNutrition() });
    return;
  }

  if (method === 'POST' && pathname === '/api/nutrition/refresh') {
    const body = await readJsonBody(req);
    let newKey = null;
    if (body.clearKey === true) {
      nutrition.clearApiKey();
    } else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      newKey = nutrition.validateApiKey(body.apiKey);
    }
    const result = await nutrition.syncFromUsda(newKey ? { apiKey: newKey } : undefined);
    if (newKey) nutrition.saveApiKey(newKey);
    sendJson(res, 200, { ...result, summary: nutrition.publicSummary() });
    return;
  }

  if (method === 'GET' && pathname === '/api/ai') {
    const cfg = ai.resolveAiConfig(store.loadAiSaved());
    sendJson(res, 200, { ok: true, ai: ai.publicAiConfig(cfg) });
    return;
  }

  if (method === 'PUT' && pathname === '/api/ai') {
    const body = await readJsonBody(req);
    const saved = store.loadAiSaved();
    const enabled = Boolean(body.enabled);
    const baseUrlRaw = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : saved.baseUrl;
    const model = typeof body.model === 'string' ? body.model.trim().slice(0, 160) : saved.model;
    const baseUrl = baseUrlRaw ? ai.normalizeBaseUrl(baseUrlRaw) : '';
    let savedBaseUrl = '';
    try { savedBaseUrl = saved.baseUrl ? ai.normalizeBaseUrl(saved.baseUrl) : ''; } catch (_) { /* corrupted old setting */ }
    let apiKey = saved.apiKey;
    if (body.clearKey === true) {
      apiKey = '';
    } else if (typeof body.apiKey === 'string' && body.apiKey.trim()) {
      apiKey = body.apiKey.trim().slice(0, 500);
    } else if (baseUrl !== savedBaseUrl) {
      apiKey = '';
    }
    if (enabled) {
      if (!baseUrl) throw store.httpError('启用大模型前请填写 API Base URL', 400, 'AI_BAD_URL');
      if (!model) throw store.httpError('启用大模型前请填写模型名', 400, 'AI_BAD_MODEL');
      const previousConfig = ai.resolveAiConfig(saved);
      let previousBase = '';
      try { previousBase = previousConfig.baseUrl ? ai.normalizeBaseUrl(previousConfig.baseUrl) : ''; } catch (_) { /* ignore */ }
      if (!apiKey && previousConfig.keySource === 'env' && previousBase === baseUrl) {
        throw store.httpError('当前 API Key 来自环境变量。在页面保存设置需要重新填写 Key；不保存则继续使用环境变量。', 400, 'AI_ENV_KEY_REQUIRED');
      }
      if (!apiKey && !ai.isLocalBaseUrl(baseUrl)) {
        throw store.httpError('启用大模型前请填写 API Key（本地 Ollama 可留空）', 400, 'AI_NO_KEY');
      }
    }
    const next = {
      enabled,
      baseUrl,
      model,
      apiKey,
      autoDaily: enabled ? Boolean(body.autoDaily) : false,
      updatedAt: new Date().toISOString(),
    };
    store.saveAiSaved(next);
    const cfg = ai.resolveAiConfig(next);
    sendJson(res, 200, { ok: true, ai: ai.publicAiConfig(cfg) });
    return;
  }

  if (method === 'POST' && pathname === '/api/ai/test') {
    const body = await readJsonBody(req);
    const saved = store.loadAiSaved();
    const cfgSaved = ai.resolveAiConfig(saved);
    const baseUrlRaw = (typeof body.baseUrl === 'string' && body.baseUrl.trim()) ? body.baseUrl.trim() : cfgSaved.baseUrl;
    const model = (typeof body.model === 'string' && body.model.trim()) ? body.model.trim() : cfgSaved.model;
    const explicitKey = (typeof body.apiKey === 'string' && body.apiKey.trim()) ? body.apiKey.trim() : '';
    if (!baseUrlRaw) throw store.httpError('请先填写 API Base URL', 400, 'AI_BAD_URL');
    if (!model) throw store.httpError('请先填写模型名', 400, 'AI_BAD_MODEL');
    const baseUrl = ai.normalizeBaseUrl(baseUrlRaw);
    let configuredBaseUrl = '';
    try { configuredBaseUrl = cfgSaved.baseUrl ? ai.normalizeBaseUrl(cfgSaved.baseUrl) : ''; } catch (_) { /* corrupted setting */ }
    const apiKey = explicitKey || (baseUrl === configuredBaseUrl ? cfgSaved.apiKey : '');
    if (!apiKey && !ai.isLocalBaseUrl(baseUrl)) throw store.httpError('请先填写 API Key', 400, 'AI_NO_KEY');
    const testCfg = { enabled: true, baseUrl, model, apiKey };
    const result = await ai.testConnection(testCfg);
    sendJson(res, 200, { ok: true, ...result });
    return;
  }

  // 未匹配到的 API 路由
  sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: '接口不存在' } });
}

// ---------------------------------------------------------------------------
// 静态文件与总入口
// ---------------------------------------------------------------------------

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Method Not Allowed');
    return;
  }
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch (_) {
    res.writeHead(400, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Bad Request');
    return;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.includes('\0')) {
    res.writeHead(400, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Bad Request');
    return;
  }
  const filePath = path.resolve(PUBLIC_DIR, '.' + rel);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
      res.end('404 Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const headers = baseHeaders({
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    });
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { try { res.destroy(); } catch (_) { /* ignore */ } });
    stream.pipe(res);
  });
}

async function handleRequest(req, res) {
  const host = req.headers.host || `localhost:${PORT}`;
  if (!isAllowedHostHeader(host)) {
    sendJson(res, 403, { ok: false, error: { code: 'BAD_HOST', message: '这个地址不能访问本机服务，请使用局域网地址或 localhost。' } });
    return;
  }
  let url;
  try {
    url = new URL(req.url, `http://${host}`);
  } catch (_) {
    sendJson(res, 400, { ok: false, error: { code: 'BAD_URL', message: '请求地址不正确' } });
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      if (!isSameOriginRequest(req, url)) {
        sendJson(res, 403, { ok: false, error: { code: 'BAD_ORIGIN', message: '不接受来自其他网站的写请求。' } });
        return;
      }
      if (!hasJsonContentType(req)) {
        sendJson(res, 415, { ok: false, error: { code: 'JSON_REQUIRED', message: '写接口只接受 application/json 请求。' } });
        return;
      }
    }
    try {
      await handleApi(req, res, url);
    } catch (err) {
      sendError(res, err);
    }
    return;
  }
  serveStatic(req, res, url.pathname);
}

function start() {
  // 启动时先把已缓存的外部热量数据写回食材表，再加载家庭状态
  nutrition.init();
  try {
    store.loadState();
  } catch (err) {
    console.error('[一桌净食] ' + err.message);
    process.exit(1);
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => sendError(res, err));
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 30000;

  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`[一桌净食] 端口 ${PORT} 已被占用。请先关闭占用该端口的程序，或用 PORT=其他端口 启动。`);
    } else {
      console.error('[一桌净食] 服务启动失败：', err);
    }
    process.exit(1);
  });

  server.listen(PORT, HOST, () => {
    const urls = serverAddresses();
    console.log('');
    console.log('  一桌净食 · 本地家庭配餐站');
    console.log('  ────────────────────────────────────────');
    console.log(`  本机打开：http://localhost:${PORT}`);
    for (const u of urls) console.log(`  家人访问（${u.label}）：${u.url}`);
    console.log(`  数据目录：${store.DATA_DIR}`);
    const nut = nutrition.publicSummary();
    console.log(`  热量数据：${nut.sourceLabel}（${nut.appliedCount}/${nut.totalCount} 种食材已同步，Key：${nut.keySource}）`);
    console.log('  按 Ctrl+C 停止服务');
    console.log('');
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  start();
}

module.exports = { start, parseLocalSwapText };
