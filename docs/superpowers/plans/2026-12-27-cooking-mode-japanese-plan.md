# 下厨模式与日式菜单 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给每一餐加上可计时、可逐步照做的下厨模式，并新增两套计入热量、但不计调味盐的日式家庭菜单。

**Architecture:** 日式食材放进现有食物库，固定加料以模板 `extras` 进入现有每餐求解，不新建求解器、不碰 AI 蓝图。下厨模式放在现有弹窗壳里，客户端只用现有 `plan.meals[].dishes[].items/steps`，不新增接口或持久化数据。

**Tech Stack:** 原生 Node HTTP 服务、原生浏览器 JS/CSS、`node:test` + headless Chrome、零 npm 依赖。

**Spec:** [下厨模式与日式菜单设计](../specs/2026-12-27-cooking-mode-japanese-design.md)

## Global Constraints

- 版本升到 1.6.0，静态资源版本号同步。
- 不增加 npm 依赖、数据库、路由或数据文件结构。
- 调味料只计热量和宏量，**不把低钠酱油、米醋、味噌的盐计入 4.5 g 预算**；页面要写明“另加食盐”。
- 30–150 kg、休息/训练日和内置/USDA 缓存两套数据都要能配平。
- 行为改动先写失败测试、再写最小实现；浏览器测试用临时实例，不碰真实 `data/`。

## Review Focus

- 固定 extras 在 30 kg 会抬高碳水底线、在 150 kg 会抬高脂肪，可能让新模板配不平。
- 固定 extras 加入主菜后，`mainDishSteps` 的用料与分餐表必须显示它们，但替换/换桌不能丢掉它们。
- 下厨模式的计时在切换步骤时不断、关闭后必须取消；重复计时不能留下旧 interval。
- 时间范围（如 8–10 分钟）取下限提醒，不能把未写时间的步骤误认出计时器。
- 现有采购勾选、计数和复制在新增调味品后不能漏项、重复或勾选错位。

---

### Task 1: 日式食材、固定 extras 和两套模板

**Files:**
- Create: `tests/japanese.test.js`
- Modify: `lib/foods.js`, `lib/nutrition.js`, `lib/engine.js`, `tests/engine.test.js`

**Interfaces:**
- `FOODS` adds `salmon`, `firm_tofu`, `edamame`, `low_sodium_soy_sauce`, `rice_vinegar`, `miso`; `OPTIONS.mainProtein` adds `salmon` only.
- Template field `extras: { lunch?: [{ foodId, grams }], dinner?: [...] }` is **per person** and fixed. `solveMemberRaw` adds extras to the meal's fixed items/residual, dish items, meal actual macros and shopping; extras are not in `SWAPPABLE_SLOTS`.
- `computePlan` accepts `extras` and preserves it through `applySwaps`; `normalizeAiBlueprint` outputs no extras. `validateBlueprint` rejects invalid extras.
- `TEMPLATES` length 12; add `washoku_salmon`「和风鲑鱼日」 and `washoku_tofu`「和风豆腐日」 with the composition in the spec, starting with per-person extras: tofu 40 g, edamame 30 g, low-sodium soy sauce 5 g, rice vinegar 4 g, miso 5 g.

- [ ] Write failing tests in `tests/japanese.test.js`: new food values and counts, salmon in protein candidates only, new templates count/names, extras present in dishes/shopping/byMember and not swappable, extras macro totals match, AI blueprint has no extras, malformed extras rejected.
- [ ] Run those tests; expected failures: new foods/templates absent, extras ignored.
- [ ] Add the six foods and FDC mappings (rice vinegar note: SR Legacy has no rice-vinegar row; use distilled vinegar), engine extras support, two templates and their taglines.
- [ ] Run `tests/engine.test.js` and `tests/engine-usda.test.js` full weight matrix; if extras break 30 kg carbs or 150 kg fat, reduce only those extra grams (never bypass the matrix) until both matrices pass.
- [ ] Run full suite.

### Task 2: 日式做法、采购与提醒

**Files:**
- Modify: `lib/engine.js`, `public/app.js`, `README.md`
- Test: `tests/japanese.test.js`, `tests/frontend.test.js`

**Interfaces:**
- `mainDishSteps` keeps existing behavior, adds a salmon branch, then appends steps for `extras`: tofu/edamame preparation and a sauce step naming the seasoning family totals.
- `prepGrouped(plan)` puts all `category === '调味'` items into the existing 调味品 card (salt, olive oil and the new seasonings) and excludes them from general food groups; `condCount` counts them; foodCount excludes them.
- `prepNotes` recognizes salmon, tofu and edamame and adds sensible prep notes.
- UI rules/summary wording becomes “另加食盐 ≤4.5 g（不含酱油、味噌等调味料）” and README explains it.

- [ ] Add failing tests for salmon/extras recipe text; use a headless Chrome fixture with a Japanese override to verify seasonings show once in 调味品 and are clickable; verify counts.
- [ ] Implement recipe steps, prep notes, condiment grouping/counts/copy, wording.
- [ ] Run tests green and full suite.

### Task 3: 下厨模式与计时

**Files:**
- Modify: `public/app.js`, `public/styles.css`
- Test: `tests/frontend.test.js`

**Interfaces:**
- Pure exported helpers in `public/app.js`: `extractStepDuration(text)` → `{ minutes, label } | null`; `flattenCookSteps(meal)` → `{ text, dishName, dish }[]`; `formatCookClock(seconds)` → `MM:SS` or `H:MM:SS`.
- Entry buttons: `data-action="start-cook" data-meal="breakfast|lunch|dinner"` on family and personal meal cards.
- Cook modal: `state.modal = { type:'cook', data:{ mealKey, index } }`; index equals step count is the allocation page. Actions `cook-next`, `cook-prev`, `start-cook-timer`, `cancel-cook-timer`.
- `state.cookTimer = { endAt, label, intervalId } | null`; `state.wakeLock` for Screen Wake Lock. Close modal clears timer + wake lock.

- [ ] Add failing unit tests for duration extraction (range, hours, no time), flattened step order and clock formatting; browser tests for entering from family/personal, step navigation, final allocation table, and an entry button.
- [ ] Implement helpers, modal, buttons, big-type CSS and focus handling.
- [ ] Add timer tests: start shows countdown, switching steps keeps it, expiry clears it and shows toast, closing cancels it; add wake-lock best-effort behavior with no failure when unsupported.
- [ ] Run frontend tests green and full suite.

### Task 4: 文档、版本、整体验证和上线

**Files:**
- Modify: `README.md`, `public/index.html`, `package.json`, `server.js`
- Maybe update `tests/engine.test.js` counts

- [ ] Update food/template counts (70 种食材 + 食盐 / 71 total, mapped 70, templates 12) and explain Japanese menus, fixed extras, salt exclusion, cooking mode/timers/wake lock.
- [ ] Bump to 1.6.0 in package/server/index query strings and add a top changelog paragraph.
- [ ] Run `npm test`, `npm run check`, `bash -n start-bg.sh stop-bg.sh start.command`.
- [ ] Verify current data copy starts with new version and shows both Japanese templates through “换一桌”; back up data, stop/start live service, confirm old state and saved DeepSeek settings remain.
- [ ] Final read-through against the spec; report what was skipped or risks.
