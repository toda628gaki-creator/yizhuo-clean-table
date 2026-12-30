'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const { tempDataDir, freePort, ROOT } = require('./helpers');

const run = promisify(execFile);

async function script(name, env) {
  try {
    const result = await run('bash', [path.join(ROOT, name)], {
      cwd: ROOT, env: { ...process.env, ...env }, timeout: 15000,
    });
    return { code: 0, stdout: result.stdout, stderr: result.stderr };
  } catch (err) {
    return { code: err.code || 1, stdout: err.stdout || '', stderr: err.stderr || '' };
  }
}

function lanIPv4() {
  return Object.values(os.networkInterfaces()).flat()
    .find((addr) => addr && addr.family === 'IPv4' && !addr.internal)?.address || null;
}

test('start-bg checks the configured LAN HOST instead of localhost', { skip: !lanIPv4() }, async (t) => {
  const dataDir = tempDataDir(t);
  const port = await freePort();
  const host = lanIPv4();
  const env = { PORT: String(port), HOST: host, DATA_DIR: dataDir };
  let pid = null;
  t.after(async () => {
    await script('stop-bg.sh', { DATA_DIR: dataDir });
    if (pid) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* already stopped */ } }
  });
  const started = await script('start-bg.sh', env);
  assert.equal(started.code, 0, started.stderr || started.stdout);
  pid = Number(fs.readFileSync(path.join(dataDir, 'server.pid'), 'utf8'));
  const health = await fetch(`http://${host}:${port}/api/health`);
  assert.equal(health.status, 200);
  assert.match(started.stdout, /DATA_DIR=.*stop-bg\.sh/);
});

test('a new port with an existing DATA_DIR is not reported as running', async (t) => {
  const dataDir = tempDataDir(t);
  const firstPort = await freePort();
  const secondPort = await freePort();
  const first = await script('start-bg.sh', {
    PORT: String(firstPort), HOST: '127.0.0.1', DATA_DIR: dataDir,
  });
  assert.equal(first.code, 0, first.stderr || first.stdout);
  const pid = Number(fs.readFileSync(path.join(dataDir, 'server.pid'), 'utf8'));
  t.after(async () => {
    await script('stop-bg.sh', { DATA_DIR: dataDir });
    try { process.kill(pid, 'SIGKILL'); } catch (_) { /* already stopped */ }
  });

  const second = await script('start-bg.sh', {
    PORT: String(secondPort), HOST: '127.0.0.1', DATA_DIR: dataDir,
  });
  assert.notEqual(second.code, 0);
  assert.doesNotMatch(second.stdout, new RegExp(`本机访问：http://localhost:${secondPort}`));
});
