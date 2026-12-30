'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, after } = require('node:test');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yizhuo-store-test-'));
process.env.DATA_DIR = dataDir;
const store = require('../lib/store');
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

test('missing state file creates the default family', () => {
  fs.rmSync(store.STATE_FILE, { force: true });
  const state = store.loadState();
  assert.equal(state.members.length, 3);
  assert.equal(state.members[0].name, '我');
  assert.ok(fs.existsSync(store.STATE_FILE));
});

test('corrupt state is not replaced by defaults', () => {
  const broken = '{"members":[{"name":"保留我"';
  fs.writeFileSync(store.STATE_FILE, broken);
  assert.throws(
    () => store.loadState(),
    (err) => err.code === 'STATE_UNREADABLE' && err.status === 500,
  );
  assert.equal(fs.readFileSync(store.STATE_FILE, 'utf8'), broken);
});

test('an invalid member does not reset the whole family', () => {
  fs.rmSync(store.STATE_FILE, { force: true });
  const state = store.loadState();
  state.members[0].weight = 5;
  const broken = JSON.stringify(state, null, 2);
  fs.writeFileSync(store.STATE_FILE, broken);
  assert.throws(
    () => store.loadState(),
    (err) => err.code === 'STATE_UNREADABLE' && err.status === 500,
  );
  assert.equal(fs.readFileSync(store.STATE_FILE, 'utf8'), broken);
});

test('a missing or duplicate member id is unreadable state, not a new random id each read', () => {
  fs.rmSync(store.STATE_FILE, { force: true });
  const state = store.loadState();
  delete state.members[0].id;
  const missing = JSON.stringify(state, null, 2);
  fs.writeFileSync(store.STATE_FILE, missing);
  assert.throws(
    () => store.loadState(),
    (err) => err.code === 'STATE_UNREADABLE' && err.status === 500,
  );
  assert.equal(fs.readFileSync(store.STATE_FILE, 'utf8'), missing);

  const valid = JSON.parse(missing);
  valid.members[0].id = 'm_self';
  valid.members[1].id = 'm_self';
  const duplicated = JSON.stringify(valid, null, 2);
  fs.writeFileSync(store.STATE_FILE, duplicated);
  assert.throws(
    () => store.loadState(),
    (err) => err.code === 'STATE_UNREADABLE' && err.status === 500,
  );
  assert.equal(fs.readFileSync(store.STATE_FILE, 'utf8'), duplicated);
});

test('atomic writer is shared and leaves no temp file', () => {
  assert.equal(typeof store.writeJsonAtomic, 'function');
  const file = path.join(dataDir, 'atomic.json');
  store.writeJsonAtomic(file, { ok: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { ok: true });
  assert.deepEqual(fs.readdirSync(dataDir).filter((name) => name.endsWith('.tmp')), []);
});
