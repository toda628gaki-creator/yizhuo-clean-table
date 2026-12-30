# AI 多菜做法与悬浮计时器实施计划

> **For agentic workers:** 用 executing-plans 在本会话逐任务实施；每个行为先写失败测试。

**Goal:** 本地引擎保留食材与克数，AI 按需把一餐做成多道菜并给出结构化步骤、火候和计时；计时改成全局悬浮工具栏。

**Architecture:** 新 `lib/recipes.js` 负责提示词、结构校验、占位符替换、缓存与签名；`server.js` 新增 `POST /api/plan/ai-recipe`，并把缓存做法附在计划响应上。前端在无 AI 做法时继续显示本地做法，有 AI 做法时替换做法区；全局计时器独立于下厨弹窗，存 localStorage。

**Tech Stack:** 原生 Node HTTP + 原生浏览器 JS，无依赖；现有 DeepSeek 配置和测试基础设施。

**Spec:** `docs/superpowers/specs/2026-12-27-ai-recipes-floating-timer-design.md`

## Global Constraints

- 不改 `state.json` 结构、成员/菜单/盐/采购计算，不把缓存写进 `state.json`。
- AI 不改克数、不能增删食材；肉/主食/蔬菜整份只进一道菜，油/盐/调味可按菜分摊但合计必须一致。
- 只按需生成，不改 DeepSeek 配置/Key，不新增依赖。
- 旧本地做法仍是失败/无 Key 时可用的备用。
- 版本升到 1.7.0；测试用临时 DATA_DIR、临时端口、假 AI 上游。

## Review Focus

- AI 返回不完整/重复/跨菜占位符/改克数时，不能保存或覆盖原做法。
- 缓存必须随盐量、食材、份量变化失效；不能把旧做法的克数显示在新菜单上。
- 悬浮计时器在关闭下厨弹窗、切日期、刷新后都不能丢；到点只提醒一次。
- 全局计时器在弹窗之上仍可访问，同时不能破坏原有背景 inert 和 Tab 循环。
- 旧菜单/旧测试不能因为新增 AI 字段或删除弹窗内计时条而回归。

---

### Task 1: 做法生成、校验与缓存（服务端）

**Files:** 新建 `lib/recipes.js`；修改 `server.js`、`lib/store.js`（仅导出缓存路径或直接在 recipes.js 里用 `store.DATA_DIR`）；新建 `tests/recipes.test.js`。

**Interfaces:** `recipes.recipeMessages({ mealKey, mealName, items })` 返回 chat messages；`recipes.recipeSignature(mealKey, items)` 返回字符串；`recipes.validateRecipe(raw, mealKey, items)` 返回 `{ recipe }` 或抛错；`recipes.loadCached(date, mealKey, meal)` / `saveCached(date, mealKey, meal, recipe)`；`recipes.attachCached(plan, date)`。`items` 是 `[{foodId,name,short,grams}]`，含合成 `salt`。

- [ ] 写失败测试：合法三菜 JSON 通过；漏食材、重复食材、未知食材、改克数、未知占位符、跨菜占位符、非白名单火候、越界秒数、空菜/空步骤全部失败。
- [ ] 测试占位符替换成“短名 + 克数”，重复调用不重复替换；本地安全提示存在。
- [ ] 测试缓存：同签名命中不调 AI；盐量/克数/食材变化失效；坏响应不入缓存；缓存文件权限 600。
- [ ] 写失败测试：`POST /api/plan/ai-recipe` 无 Key 400；mock AI 成功返回多菜做法；再次请求命中缓存；AI 改克数被拒；计划响应附带缓存做法。
- [ ] 实现 `lib/recipes.js` 与路由，沿用 `ai.requestStructured`、同源 JSON 守卫、`store.httpError`、`store.writeJsonAtomic`。
- [ ] 跑 `node --test tests/recipes.test.js` 然后 `npm test`。

**Cache:** `data/ai-recipes.json` `{version:1, entries:{[signature]:{signature,date,meal,createdAt,recipe}}}`；最多 120 条、清 30 天前；只保存校验后的最终做法（text 已替换占位符）。

### Task 2: 前端显示多菜 AI 做法 + 按需生成

**Files:** 修改 `public/app.js`、`public/styles.css`、`tests/frontend.test.js`。

**Interfaces:** `aiRecipeHtml(meal)` 渲染 `meal.aiRecipe`；`mealRecipeHtml(meal)` 有 AI 做法用它、否则本地 `dishBlockHtml`；`generateAiRecipe(mealKey)` 调新接口并更新 `state.plan.meals`；`state.busy.aiRecipe = mealKey|null`。

- [ ] 写失败浏览器测试：fixture + 假 AI，点「AI 写做法」出现多道菜名、火候/熟度/计时按钮；生成前显示本地做法；失败保留本地并提示。
- [ ] 测试点「开始做这餐」时按需生成；无 AI 时直接打开本地下厨模式。
- [ ] 测试刷新后从计划响应拿到缓存做法；分餐表仍显示每人克数且平铺不显示本地菜名。
- [ ] 实现 `aiRecipeHtml`、按钮、加载态、错误回退；个人页同样在有多菜做法时显示 AI 做法（保留每人食材行）。
- [ ] 跑浏览器测试与 `npm test`。

### Task 3: 全局悬浮计时工具栏 + 下厨模式接入

**Files:** 修改 `public/app.js`、`public/styles.css`、`tests/frontend.test.js`。

**Interfaces:** `startFloatingTimer(seconds,label)`、`pauseFloatingTimer()`、`clearFloatingTimer()`、`setFloatingTimerOpen(bool)`、`renderFloatingTimer()`；state `timer`/`timerOpen`/`timerInterval`；localStorage key `yizhuo.timer`。`flattenCookSteps(meal)` 优先 AI 步骤并带 `heat/timerSeconds/doneCue`。

- [ ] 写失败单元/浏览器测试：默认有悬浮「计时」入口；手动设 2 分钟开始；暂停/继续、+1 分钟、重置；刷新恢复；到点 toast 一次；计时在关闭下厨弹窗后仍继续。
- [ ] 写失败测试：AI 步骤计时按钮把准确秒数送入悬浮栏，标签正确；本地备用步骤仍能按正文时间计时。
- [ ] 实现悬浮工具栏和 localStorage；移除弹窗内计时条和旧 `cookTimer` 生命周期；保留唤醒锁只在 cook 弹窗内。
- [ ] 调整旧 tests 的“关闭取消计时”为新行为；补弹窗打开时计时栏可点击/焦点的回归。
- [ ] 跑浏览器测试与 `npm test`。

### Task 4: 文档、版本、上线验证

**Files:** `package.json`、`server.js`、`public/index.html`、`README.md`；不改设计/旧计划文档。

- [ ] README 说明 AI 多菜做法按需生成、缓存、失败回退本地；规则/说明弹窗同步；版本 1.7.0。
- [ ] `npm test`、`npm run check`、shell 语法检查全部通过；临时数据截图/布局检查。
- [ ] 备份 `data`，停旧服务并 `./start-bg.sh`；核对 health 版本、state/AI 设置校验和不变、DeepSeek 配置未改；用 mock 上游验证新接口正常。
- [ ] 记录未做/风险（真实模型生成质量、USDA 缓存仍 64/71、单计时器）。
