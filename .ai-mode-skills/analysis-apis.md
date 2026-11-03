# analysis-apis — 生长花园 · 宝宝喂养台

> 对应 `.ai-mode-skills/analysis-auth.md`（鉴权事实）。
> 数据源两类：① babysync 云端记录（喂养/睡眠/尿布/辅食）② 本机 storage（宝宝资料、生长曲线）。
> `sampleSource: static-source → execute-real`（2026-10-25 已用 `cli agent tool` 在开发者工具真机运行时逐接口验证，返回结构与本节一致）。

## 能力→接口总览

| 原子接口 | 技能 | 真实入口 | 请求 | 鉴权 |
|---------|------|---------|------|------|
| `getTodaySummary` | records-skill | `pages/home/home.js:277-290` `loadRecent()` + `pages/garden/garden.js:67-84` `openSummary()` | `GET https://your-domain.example/api/sync2/snapshot?code=<family>` | 无登录，`code` 必带 |
| `listRecentRecords` | records-skill | `pages/log/log.js:228-234` `loadRecent()`、`pages/garden/garden.js:59-65` `openHistory()` | 同上 | 同上 |
| `getDailySummary` | records-skill | `pages/garden/garden.js:67-84` `openSummary()` + `utils/daily_interpret.js:22-91` | 同上 + 本机 `bbg_baby` | 同上 |
| `getGrowthOverview` | growth-skill | `pages/grow/grow.js:72-110` `renderGrowth/_calcStats` | 本机 storage `bbg_baby` / `bbg_growth` | 无网络 |
| `interpretGrowth` | growth-skill | `pages/grow/grow.js:108` + `utils/growth_interpret.js:84-109` | 本机 storage（同上）+ WHO LMS 计算 | 无网络 |

---

## 1. records-skill / getTodaySummary

- **能力**：今日喂养/睡眠/尿布汇总（对应首页节奏环 + 「每日小结」三格数字）。
- **真实入口**：`home.js:283` 用 `r.t >= 今日 0 点` 过滤；分类计数口径来自 `home.js:225-252`（`renderHomeFeed` 取最新 `feed`）与 `garden.js:73-80`。
- **请求构造**：`_shared/request.js` → `snapshot()`；`code` 取 `_loadFamily()`（见 analysis-auth §2.7）。
- **入参**：无。
- **鉴权**：`code` query，必须保留；无 token。
- **响应**：`{ok, ver, data:{feeds:[...], foodRecs:[...]}}`；`feeds` 记录字段 `id/ts/date/type/dur/durL/durR/amount/pee/poop/note`，`type ∈ breast|bottle|formula|pump|out|sleep|diaper`（`utils/mapper.js:10-17`）。
- **消费点字段**（`utils/mapper.js:20-44`）：`type`、`kind`（breast/bottle/formula/pump/out）、`dur`、`durL`、`durR`、`amount`、`pee`、`poop`、`note`。
- **structuredContent**（扁平，供记录卡渲染）：
  `date, feedCount, milkMl, breastMin, pumpMin, sleepCount, sleepMin, diaperCount, peeCount, poopCount, lastFeedAt, lastFeedTitle, lastFeedAgo`
- **下一跳/handoff**：`pagePath=/pages/home/home`，`query='sheet=feed'`（进小程序后打开「喂养记录」sheet 补记）。

## 2. records-skill / listRecentRecords

- **能力**：最近记录明细（喂养/睡眠/尿布/辅食统一列表）。
- **真实入口**：`log.js:228-234` 把 `store.listRecords()` 映射为 `{id,type,title,sub,t,g}`；`garden.js:59-65` 同构。
- **请求构造**：同 `snapshot()`。
- **入参**：`limit`（number，1–20，默认 5；对应主包列表全量展示，这里只截断不改变排序）。
- **鉴权**：`code` query。
- **响应**：`data.feeds` + `data.foodRecs`；经 `mapper.fromSync` 归一化后每条含 `id/t/date/type/kind/title/sub`。
- **structuredContent**：
  `items`（`[{id,ts,time,date,title,sub,note}]`）、`total`
- **handoff**：`pagePath=/pages/log/log`，`query='sheet=feed'`。

## 3. records-skill / getDailySummary

- **能力**：某天的小结 + 文献参考解读（对应花园页「每日小结」）。
- **真实入口**：`garden.js:67-84`；解读引擎 `utils/daily_interpret.js:22-91`（输入 `{ageDays, feedCount, sleepMinutes, diaperCount}`，输出 `{summary, items, advice, refs, disclaimer}`）。
- **请求构造**：`snapshot()` + `bbg_baby`（年龄天数）。
- **入参**：`date`（string，`YYYY-MM-DD`，默认今天）。
- **鉴权**：`code` query。
- **structuredContent**：
  `date, ageDays, feedCount, sleepMinutes, sleepText, diaperCount, summary, checks, advice, refs, disclaimer`
  - `checks` = 每日解读的 `items` 数组（字符串）
  - `advice` / `refs` = 字符串数组；`disclaimer` = 免责声明文本
- **handoff**：`pagePath=/pages/garden/garden`，`query='sheet=summary'`。

## 4. growth-skill / getGrowthOverview

- **能力**：三指标（体重/身高/头围）最新值与 WHO 百分位档位（对应生长页统计卡 + banner）。
- **真实入口**：`grow.js:89-110` `_calcStats()`：取 `growth[k].pts` 末点，按 `util.addDays(baby.birth, day)` 换算测量日期，调 `who.growthPct`，输出 `{label,value,unit,band,cls}`。
- **数据源**：`bbg_baby`、`bbg_growth`（本机 storage，与主包 `store.getBaby/getGrowth` 同名同结构，含默认值）。
- **入参**：无。
- **鉴权**：无网络请求。
- **structuredContent**：`ageDays, lastDate, stats, summary`
  - `stats` = `[{key,label,value,unit,band,pctText,cls}]`（`cls ∈ good|low|warn`，口径同 `grow.js:97-98`）
  - `summary` = banner 文案（`who.pctLabel(p) + ' · ' + band`，口径同 `grow.js:106`）
- **handoff**：`pagePath=/pages/grow/grow`，`query='sheet=growth'`。

## 5. growth-skill / interpretGrowth

- **能力**：WHO 生长标准解读（逐指标文字 + 趋势 + 建议 + 参考文献）。
- **真实入口**：`grow.js:108` 调 `utils/growth_interpret.js:84-109` `interpret(baby, growth)`；内部依赖 `utils/who.js` 的 `lmsAt/lmsX/growthPct` 与 `utils/util.js` 的 `addDays`。
- **数据源**：同 4。
- **入参**：无。
- **鉴权**：无。
- **structuredContent**：`summary, metrics, advice, refs, disclaimer`
  - `metrics` = `[{key,label,value,unit,pct,band,text,trend}]`（`growth_interpret.js:92-97`）
- **handoff**：`pagePath=/pages/grow/grow`，`query='sheet=growth'`。

---

## 依赖图 / storage key

```
records-skill
  getTodaySummary ─┐
  listRecentRecords├─ 共用 _shared/request.js → GET /api/sync2/snapshot?code=<family>
  getDailySummary ─┘         └─ 失败回退 wx.getStorageSync('bbg_records')

growth-skill
  getGrowthOverview ─┐
  interpretGrowth   ─┴─ 共用 _shared/prefs.js → bbg_baby / bbg_growth
```

- 未使用跨接口 storage 传递（无 `skills_*` key）：接口间依赖由小程序 AI 传参，数据源为只读 storage，无写入副作用。
- 写入方：主包（`utils/store.js` 的 `addRecord` 等）。分包只读，不写 `bbg_*`（唯一例外：`ensureFamily()` 在缺失时按主包逻辑回写 `bbg_family`，与主包一致）。

## 可行性校验

| 能力 | 级别 | 说明 |
|------|------|------|
| 今日汇总 / 最近记录 / 每日小结 | ✅ 高置信 | 请求构造与字段消费点均在源码中确定，无插件、无签名 |
| 生长概览 / 生长解读 | ✅ 高置信 | 纯本机计算，WHO LMS 与解读引擎可整文件迁移 |
| 敏感接口 | — | 本次未收集任何写操作（新增/删除/清空/切换家庭码），无不可逆副作用 |
