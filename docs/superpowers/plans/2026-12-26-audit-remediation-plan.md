# 一桌净食审计整修 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修掉审计确认的安全、数据、并发和配餐问题，完成现有流程的小优化，并补上零依赖回归测试。

**Architecture:** 保持单进程 Node HTTP 服务、JSON 文件和原生前端。把请求边界放进现有 HTTP 入口，把版本校验及并发恢复放进现有状态读写，把盐量和回退菜单放进现有引擎；前端只跟着接口新增的版本号和保存结果调整。测试用 `node:test`、临时目录、临时端口和本地假上游。

**Tech Stack:** Node.js 18+ 原生 HTTP、`node:test`、原生浏览器 JS；零 npm 依赖。

**Spec:** [审计整修设计](../specs/2026-12-26-audit-remediation-design.md)

## Global Constraints

- 不改 `data/state.json` 的结构，不引入账号、数据库、前端框架或 npm 包。
- 所有写接口需要 `application/json` 和同源来源；现有零依赖和“仅限家庭信任网络”的边界不变。
- 只测试临时数据目录和临时端口；确认后再重启当前 8787 服务。
- 行为改动先写失败测试，再写最小实现；新增脚本也要有最小测试。

## Review Focus

- 本地地址被误判时，正常 Ollama/oMLX 会突然不能保存或测试。
- 旧页面或脚本没带版本号、来源头时，合法用户的写法不能被无故拒绝。
- 并发冲突时的重取不能把用户刚填的体重或名字化成“已保存”。
- 降低盐量后，四舍五入和成员增减不能让锅盐、个人份额、采购量再分开。
- 回退菜单、换菜和换一桌必须使用页面展示的真实模板，不能退回旧覆盖。

---

### Task 1: 测试底座和状态文件耐久

**Files:**
- Create: `tests/helpers.js`
- Create: `tests/store.test.js`
- Modify: `lib/store.js`, `lib/nutrition.js`, `package.json`

**Interfaces:**
- `store.writeJsonAtomic(file, data, mode = 0o600)` is exported; `nutrition.js` reuses it.
- `store.loadState()` throws an Error with `status = 500`, `code = 'STATE_UNREADABLE'` when `state.json` exists but cannot be parsed or validated. Missing file still creates defaults.
- `tests/helpers.js` exports `startServer(t, opts)` and `startMockServer(handler)`.

- [ ] Write `tests/store.test.js`: missing state creates defaults; corrupt JSON throws `STATE_UNREADABLE` and leaves file bytes unchanged; invalid member throws and does not overwrite.
- [ ] Run `node --test tests/store.test.js` and see the corrupt/invalid cases fail (currently reset to defaults).
- [ ] Remove the fallback-to-default members path; distinguish missing from unreadable; make startup log and exit on unreadable state; add `fsyncSync` for file and directory in the shared atomic writer.
- [ ] Add `"test": "node --test tests/*.test.js"` and make `check` remain syntax-only.
- [ ] Run store tests and `npm test` green.

### Task 2: HTTP 来源边界和模型 Key 绑定

**Files:**
- Create: `tests/security.test.js`
- Modify: `server.js`, `lib/ai.js`, `tests/helpers.js`

**Interfaces:**
- All non-GET/HEAD `/api` writes must have a JSON Content-Type; mismatch is 415.
- Cross-origin/missing-safe-fetch and non-local Host are rejected 403. Missing `Origin` (curl/tests) is accepted.
- `/api/ai/test` reuses a saved/environment Key only when its normalized Base URL equals the configured Base URL. `PUT /api/ai` changing Base URL without a new Key must not keep the old Key.

- [ ] Write tests for: JSON required, malicious Origin rejected, cross-site Sec-Fetch-Site rejected, evil Host rejected, same-origin JSON still works; changed test URL receives no saved Key while explicit Key still works; saving a changed provider clears `hasKey`.
- [ ] Run these tests and see red because the server currently accepts `text/plain` and forwards the saved Key.
- [ ] Add request guard helpers in `server.js`; allow localhost, loopback, machine host, `.local` name, and current LAN interface addresses in `Host`.
- [ ] Add normalized Base URL equality and Key reuse rules in `server.js`; update the settings hint if needed.
- [ ] Run security tests green and the full suite.

### Task 3: 版本校验、AI 等待和失败回退

**Files:**
- Create: `tests/concurrency.test.js`
- Modify: `server.js`, `tests/helpers.js`

**Interfaces:**
- `PUT /api/members` and `PATCH /api/members/:id` require numeric `revision`; stale revision returns 409 and leaves state unchanged.
- `computePlanForDate(state, date, opts = {})` returns `{plan, warning, info, bp}` (extra fields may be ignored by existing callers).
- `handleAiVariation` recomputes from fresh state after `await`; failed AI never calls `saveOverride`. AI substitution after `await` reloads state and returns 409 if the displayed menu changed.

- [ ] Write tests: stale member PUT/PATCH 409 with no mutation; AI variation delayed while PATCH succeeds — weight remains after AI returns; AI substitute delayed while weight changes — new weight remains; AI HTTP failure leaves an existing override and its template unchanged.
- [ ] Run and see the current code leak back the old weight/template.
- [ ] Add the revision guard; reload/recompute after AI waits; no fallback persistence; use 409 if the date's displayed menu changed during AI substitution.
- [ ] Run concurrency tests green and the full suite.

### Task 4: 盐量、低体重模板和回退菜单一致

**Files:**
- Create: `tests/engine.test.js`, `tests/lowweight.test.js`
- Modify: `lib/engine.js`, `server.js`

**Interfaces:**
- Salt shares are floored to 0.1 g; `dish.saltTotal` is the sum of `dish.saltByMember`; member, family, and shopping totals all come from the same shares, and member daily salt is ≤ 4.5 g.
- `meatveg.breakfast.fat = 'walnut'`, `legume.dinner.veg1 = 'carrot'` (update tagline), so all 10 templates solve at 30–150 kg, 0.5 kg steps, both training states under built-in and current USDA data.
- Plan context returned by `server.js` carries the actual fallback blueprint; substitution/rotation use it.

- [ ] Write salt-invariant tests over several template/member combos including the known 100 kg legume and mixed 30 kg cases; assert no overage and all three totals match.
- [ ] Write the full template/weight matrix test and a low-weight HTTP test: displayed fallback's offered swap option is accepted; rotate reports the template that is actually returned.
- [ ] Run and see the known low-weight and salt cases fail.
- [ ] Change the two template slots and tagline; replace independent rounding with shared 0.1 g shares; thread the actual context through plan/substitute/rotate.
- [ ] Run engine and low-weight tests green and the full suite.

### Task 5: 日期范围、请求体上限、模型本地配置和 USDA Key

**Files:**
- Create: `tests/limits.test.js`
- Modify: `server.js`, `lib/ai.js`, `lib/nutrition.js`, `lib/store.js`

**Interfaces:**
- Plan dates are only today/tomorrow; future overrides beyond tomorrow are pruned.
- Body >512 KB returns a 413 JSON response.
- `isLocalBaseUrl` recognizes private IPv4 plus IPv6 local addresses. Environment AI config applies only when no saved config exists; env-only local AI enables without a Key.
- New USDA Key is persisted only after a successful sync; failure leaves the old Key. UI refreshes current nutrition summary on failure.

- [ ] Write tests for date bounds/pruning, >512 KB 413, local IP and env-only AI, and failed USDA key save (mock 401) leaving old key intact.
- [ ] Run and see red.
- [ ] Implement date restriction + prune; body-size reject without destroying the request; AI config precedence/local ranges; validate then persist USDA key.
- [ ] Run limits tests green and the full suite.

### Task 6: 前端保存、采购、草稿、焦点和打印

**Files:**
- Modify: `public/app.js`
- Create: `tests/frontend.test.js` (pure helpers / static contract checks; browser checks where available)

**Interfaces:**
- Client carries `state.revision` on member `PUT`/`PATCH`; 409 or network failure restores server state and shows a clear message.
- `busy.me` blocks date switch; plan responses are applied only if they match the request date; date switch keeps `meDraft`.
- Shop checks store the item's current grams; only matching grams count as checked.
- Modal open sets background `inert`, Tab cycles inside; printing opens all recipe `<details>` and restores after.

- [ ] Add tests for the pure shop-check predicate and static checks for revision/inert/print hooks; run them and see red.
- [ ] Implement revision propagation, busy/date guards, rollback on failed member save, gram-based shop checks, draft preservation across date change, focus trap, print expansion.
- [ ] Run all tests; where possible exercise the page against a temporary server in headless Chrome.

### Task 7: 启动脚本、文档和版本

**Files:**
- Modify: `start-bg.sh`, `stop-bg.sh`, `public/index.html`, `package.json`, `server.js`, `README.md`

**Interfaces:**
- `start-bg.sh` checks the actual `HOST`; existing PID with wrong target port reports clearly; start uses absolute `server.js` path.
- `stop-bg.sh` verifies the absolute script path (and handles existing relative-path PIDs safely where possible).
- Version is 1.5.1 in package/server/index query strings; README states JSON/revision/date rules and AI data disclosure.

- [ ] Add shell smoke tests where practical: custom HOST start succeeds; second start on another port with same DATA_DIR does not claim it is running; stop cleans up.
- [ ] Implement scripts and catch the real failures in red run.
- [ ] Update README and version; run `npm test`, `npm run check`, startup smoke.

### Task 8: 完整验证和上线

- [ ] Read final diff and confirm no unintended data/schema change.
- [ ] Run full `npm test`, `npm run check`, health check, start/stop smoke.
- [ ] Copy current `data/` to a safe temp location, restart the 8787 service via the scripts, verify existing members/overrides/settings are unchanged.
- [ ] Report tests, files changed, unresolved risks, and one or two optional follow-up ideas.
