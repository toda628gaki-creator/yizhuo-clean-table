'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { MEMBER_COLORS } = require('./foods');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');
const AI_FILE = path.join(DATA_DIR, 'ai-settings.json');
const APP_TZ = process.env.APP_TZ || 'Asia/Shanghai';

function httpError(message, status = 400, code = 'BAD_REQUEST') {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(DATA_DIR, 0o700); } catch (_) { /* ignore */ }
}

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback;
    const text = fs.readFileSync(file, 'utf8');
    return JSON.parse(text);
  } catch (err) {
    console.warn('[store] 读取失败，使用默认值：', path.basename(file), err.message);
    return fallback;
  }
}

function writeJsonAtomic(file, data, mode = 0o600) {
  ensureDataDir();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(tmp, 'w', mode);
    fs.writeFileSync(fd, JSON.stringify(data, null, 2) + '\n', { encoding: 'utf8' });
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, mode); } catch (_) { /* ignore */ }
    try {
      const dirFd = fs.openSync(path.dirname(file), 'r');
      try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
    } catch (_) { /* directory fsync is unavailable on some systems */ }
  } catch (err) {
    if (fd !== null) { try { fs.closeSync(fd); } catch (_) { /* ignore */ } }
    try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
    throw err;
  }
}

function round1(n) {
  return Math.round((Number(n) + Number.EPSILON) * 10) / 10;
}

function defaultMembers() {
  const now = new Date().toISOString();
  return [
    { id: 'm_self', name: '我', weight: 80, training: false, color: 'jade', weightUpdatedAt: now },
    { id: 'm_family1', name: '家人 A', weight: 65, training: false, color: 'persimmon', weightUpdatedAt: now },
    { id: 'm_family2', name: '家人 B', weight: 55, training: true, color: 'indigo', weightUpdatedAt: now },
  ];
}

function defaultState() {
  return {
    version: 1,
    familyName: '我们家',
    revision: 1,
    updatedAt: new Date().toISOString(),
    members: defaultMembers(),
    overrides: {},
  };
}

function pickColor(used) {
  for (const c of MEMBER_COLORS) {
    if (!used.has(c)) return c;
  }
  return MEMBER_COLORS[used.size % MEMBER_COLORS.length];
}

function cleanName(input, fallback) {
  let name = String(input == null ? '' : input)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) name = fallback;
  return Array.from(name).slice(0, 12).join('');
}

function normalizeMembers(input, opts = {}) {
  if (!Array.isArray(input)) throw httpError('成员数据格式不正确', 400, 'BAD_MEMBERS');
  if (input.length < 1) throw httpError('至少保留一位家庭成员', 400, 'BAD_MEMBERS');
  if (input.length > 12) throw httpError('最多支持 12 位家庭成员', 400, 'BAD_MEMBERS');

  const prevList = Array.isArray(opts.previous) ? opts.previous : null;
  const now = opts.now || new Date().toISOString();
  const validIso = (v) => typeof v === 'string' && v && !Number.isNaN(Date.parse(v));
  const fallbackAt = validIso(opts.fallbackAt) ? opts.fallbackAt : now;
  const usedIds = new Set();
  const usedColors = new Set();
  const out = [];

  input.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') throw httpError('成员数据格式不正确', 400, 'BAD_MEMBERS');
    const name = cleanName(raw.name, `家人 ${idx + 1}`);
    const weight = round1(Number(raw.weight));
    if (!Number.isFinite(weight) || weight < 30 || weight > 150) {
      throw httpError('体重请输入 30–150 kg 之间的数字', 400, 'BAD_WEIGHT');
    }
    const training = raw.training === true || raw.training === 1 || raw.training === 'true' || raw.training === '1';

    let id = null;
    if (opts.requireIds) {
      if (typeof raw.id !== 'string' || !/^m_[A-Za-z0-9_]{1,28}$/.test(raw.id) || usedIds.has(raw.id)) {
        throw httpError('成员缺少有效的固定 ID', 400, 'BAD_MEMBER_ID');
      }
      id = raw.id;
    } else {
      if (typeof raw.id === 'string' && /^m_[A-Za-z0-9_]{1,28}$/.test(raw.id) && !usedIds.has(raw.id)) {
        id = raw.id;
      }
      if (!id) {
        do {
          id = 'm_' + crypto.randomBytes(4).toString('hex');
        } while (usedIds.has(id));
      }
    }
    usedIds.add(id);

    let color = null;
    if (typeof raw.color === 'string' && MEMBER_COLORS.includes(raw.color) && !usedColors.has(raw.color)) {
      color = raw.color;
    } else {
      color = pickColor(usedColors);
    }
    usedColors.add(color);

    let weightUpdatedAt;
    if (prevList) {
      const prev = prevList.find((p) => p.id === id) || null;
      if (prev && Math.abs(Number(prev.weight) - weight) < 1e-9) {
        weightUpdatedAt = validIso(prev.weightUpdatedAt) ? prev.weightUpdatedAt : fallbackAt;
      } else {
        weightUpdatedAt = now;
      }
    } else {
      weightUpdatedAt = validIso(raw.weightUpdatedAt) ? raw.weightUpdatedAt : fallbackAt;
    }

    out.push({ id, name, weight, training, color, weightUpdatedAt });
  });

  return out;
}

function normalizeLoadedState(raw) {
  const fallback = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw httpError('家庭成员数据缺失或格式不正确', 500, 'STATE_UNREADABLE');
  }
  const members = normalizeMembers(raw.members, {
    fallbackAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : fallback.updatedAt,
    requireIds: true,
  });
  const overrides = {};
  if (raw.overrides && typeof raw.overrides === 'object') {
    for (const [date, ov] of Object.entries(raw.overrides)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (!ov || typeof ov !== 'object') continue;
      overrides[date] = ov;
    }
  }
  return {
    version: 1,
    familyName: cleanName(raw.familyName || '我们家', '我们家').slice(0, 20),
    revision: Number.isFinite(Number(raw.revision)) ? Number(raw.revision) : 1,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    members,
    overrides,
  };
}

function loadState() {
  if (!fs.existsSync(STATE_FILE)) {
    const state = defaultState();
    saveState(state);
    return state;
  }
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch (err) {
    console.error('[store] state.json 无法解析，已保留原文件：', err.message);
    throw httpError('家庭数据文件无法读取，原文件已保留。请恢复备份或修复 data/state.json 后再启动。', 500, 'STATE_UNREADABLE');
  }
  try {
    return normalizeLoadedState(raw);
  } catch (err) {
    console.error('[store] state.json 内容不合法，已保留原文件：', err.message);
    throw httpError('家庭数据文件内容不合法，原文件已保留。请恢复备份或修复 data/state.json 后再启动。', 500, 'STATE_UNREADABLE');
  }
}

function saveState(state) {
  writeJsonAtomic(STATE_FILE, state, 0o600);
}

function defaultAiSaved() {
  return { enabled: false, baseUrl: '', model: '', apiKey: '', autoDaily: false, updatedAt: null };
}

function loadAiSaved() {
  const raw = readJson(AI_FILE, null);
  const base = defaultAiSaved();
  if (!raw || typeof raw !== 'object') return base;
  return {
    enabled: Boolean(raw.enabled),
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl.trim().slice(0, 400) : '',
    model: typeof raw.model === 'string' ? raw.model.trim().slice(0, 160) : '',
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey.trim().slice(0, 500) : '',
    autoDaily: Boolean(raw.autoDaily),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
}

function saveAiSaved(settings) {
  writeJsonAtomic(AI_FILE, settings, 0o600);
}

function todayString() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
  } catch (_) {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
}

// 清理无效日期范围外的菜单覆盖记录，避免 state 文件无限增长。
function pruneOverrides(overrides, today) {
  const cutoff = new Date(today + 'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate() - 60);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const tomorrow = new Date(today + 'T00:00:00Z');
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);
  for (const date of Object.keys(overrides)) {
    if (date < cutoffStr || date > tomorrowStr) delete overrides[date];
  }
}

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  STATE_FILE,
  AI_FILE,
  APP_TZ,
  httpError,
  loadState,
  saveState,
  writeJsonAtomic,
  normalizeMembers,
  defaultMembers,
  loadAiSaved,
  saveAiSaved,
  defaultAiSaved,
  todayString,
  pruneOverrides,
};
