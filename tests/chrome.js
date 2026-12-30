'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

async function launchChrome(t) {
  const executable = findChrome();
  if (!executable) return null;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yizhuo-chrome-'));
  const child = spawn(executable, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-extensions', '--disable-sync',
    '--remote-debugging-port=0', '--remote-allow-origins=*', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  let resolveWs;
  let rejectWs;
  const wsPromise = new Promise((resolve, reject) => { resolveWs = resolve; rejectWs = reject; });
  child.stderr.on('data', (chunk) => {
    stderr += chunk;
    const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (match) resolveWs(match[1]);
  });
  child.once('error', rejectWs);
  child.once('exit', (code) => {
    if (!/DevTools listening on/.test(stderr)) rejectWs(new Error(`Chrome exited ${code}\n${stderr}`));
  });
  t.after(async () => {
    try { child.kill('SIGKILL'); } catch (_) { /* ignore */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
    fs.rmSync(profile, { recursive: true, force: true });
  });
  const browserWsUrl = await Promise.race([
    wsPromise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Chrome did not start\n${stderr}`)), 10000)),
  ]);
  const port = new URL(browserWsUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((entry) => entry.type === 'page');
  if (!target) throw new Error('Chrome has no page target');
  return await connectPage(target.webSocketDebuggerUrl, t);
}

async function connectPage(webSocketDebuggerUrl, t) {
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let nextId = 1;
  const pending = new Map();
  const eventWaiters = new Map();
  ws.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      clearTimeout(waiter.timer);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return;
    }
    const waiters = eventWaiters.get(message.method) || [];
    for (const waiter of [...waiters]) {
      waiters.splice(waiters.indexOf(waiter), 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message.params);
    }
  });
  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  function waitEvent(method, timeout = 8000) {
    return new Promise((resolve, reject) => {
      const waiters = eventWaiters.get(method) || [];
      const waiter = {
        resolve,
        timer: setTimeout(() => {
          waiters.splice(waiters.indexOf(waiter), 1);
          reject(new Error(`CDP event timeout: ${method}`));
        }, timeout),
      };
      waiters.push(waiter);
      eventWaiters.set(method, waiters);
    });
  }
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  }
  async function waitFor(expression, timeout = 6000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        if (await evaluate(`Boolean(${expression})`)) return;
      } catch (_) { /* navigation may still be replacing the document */ }
      await sleep(50);
    }
    throw new Error(`Page condition timed out: ${expression}`);
  }
  const page = {
    evaluate,
    waitFor,
    sleep,
    send,
    async goto(url) {
      const loaded = waitEvent('Page.loadEventFired');
      await send('Page.navigate', { url });
      await loaded;
    },
    async reload() {
      const loaded = waitEvent('Page.loadEventFired');
      await send('Page.reload', {});
      await loaded;
    },
    async addInitScript(source) {
      await send('Page.addScriptToEvaluateOnNewDocument', { source });
    },
    async pressTab() {
      const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    },
  };
  t.after(async () => {
    try { ws.close(); } catch (_) { /* ignore */ }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  return page;
}

module.exports = { findChrome, launchChrome };
