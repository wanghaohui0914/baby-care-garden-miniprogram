# 小程序 AI SKILL 交付文档

> 生成时间：2026-10-25T11:40:00Z
> 验证工具：wxa-skills-validate（validate.mjs + cli agent tool + cli agent render 真机闭环）

## 一、生成结果概览

✅ 生成成功

## 二、生成的 SKILLs

### skills/records-skill（3 个原子接口）

| 原子接口 | 标题 | 关联组件 | 入参 | 返回结构 |
|---------|------|---------|------|---------|
| `getTodaySummary` | 今日喂养/睡眠/尿布汇总 | `components/summary-card/index` | 无 | 当日计数、奶量、亲喂/吸奶时长、上次喂养时间与文案 |
| `listRecentRecords` | 最近照护记录明细 | `components/records-card/index` | `limit`（1-20，默认 5，可选） | `items[]`（id/ts/time/date/title/sub/note）、`total` |
| `getDailySummary` | 每日小结 + 文献解读 | `components/daily-card/index` | `date`（YYYY-MM-DD，可选） | 当日计数、睡眠文案、解读摘要、逐条解读、建议、参考文献、免责声明 |

### skills/growth-skill（2 个原子接口）

| 原子接口 | 标题 | 关联组件 | 入参 | 返回结构 |
|---------|------|---------|------|---------|
| `getGrowthOverview` | WHO 生长概览 | `components/growth-card/index` | 无 | 月龄、最近测量日、三指标（值/单位/百分位/档位）、banner 摘要 |
| `interpretGrowth` | 生长曲线解读 | `components/growth-advice-card/index` | 无 | 综合摘要、逐指标解读与趋势、建议、参考文献、免责声明 |

## 三、覆盖的用户需求

- ✅ 今天喂了几次 / 喝了多少奶 / 睡得怎么样 / 换了几片尿布（由 `getTodaySummary` 实现）
- ✅ 上一顿什么时候吃的 / 最近记录（由 `listRecentRecords` 实现）
- ✅ 今天/某天带得怎么样、喂养睡眠够不够（由 `getDailySummary` 实现）
- ✅ 宝宝多重/多高/头围、在百分之几、生长曲线怎么样（由 `getGrowthOverview` 实现）
- ✅ 生长情况好不好、要不要加强喂养、趋势解读（由 `interpretGrowth` 实现）

## 四、未能覆盖的需求

- ⚠️ 新增/修改/删除记录（原因：写操作有数据副作用，按规范不暴露给 AI，引导用户到小程序「记录」页操作）
- ⚠️ 疫苗接种计划、运动发育里程碑（原因：本次接入范围未包含，相关能力仍在小程序「生长」页）

## 五、校验结果

### 5.1 静态校验（`validate.mjs`）

- 通过状态：✅ 通过（284/284，0 error / 0 warning）
- 编译校验：✅ PASS（stage=upload，编译通过）
- 报告路径：`./cli-agent-run/validate-report.json`

### 5.2 真机验证（`cli agent tool` + `cli agent render`）

| 原子接口 | execute | render 5 项核对 | 截图 | 组件树 |
|---------|---------|----------------|------|-------|
| `getTodaySummary` | ✅ `isError: false` | ✅✅✅✅✅ | `./cli-agent-run/render-result.getTodaySummary.snapshot.png` | `./cli-agent-run/render-result.getTodaySummary.json` |
| `listRecentRecords` | ✅ `isError: false` | ✅✅✅✅✅ | `./cli-agent-run/render-result.listRecentRecords.snapshot.png` | `./cli-agent-run/render-result.listRecentRecords.json` |
| `getDailySummary` | ✅ `isError: false` | ✅✅✅✅✅ | `./cli-agent-run/render-result.getDailySummary.snapshot.png` | `./cli-agent-run/render-result.getDailySummary.json` |
| `getGrowthOverview` | ✅ `isError: false` | ✅✅✅✅✅ | `./cli-agent-run/render-result.getGrowthOverview.snapshot.png` | `./cli-agent-run/render-result.getGrowthOverview.json` |
| `interpretGrowth` | ✅ `isError: false` | ✅✅✅✅✅ | `./cli-agent-run/render-result.interpretGrowth.snapshot.png` | `./cli-agent-run/render-result.interpretGrowth.json` |

> 第 3 项（未裁剪）在本机开发者工具 Stable 版本下以“卡片截图 + elementTree + 容器高度”核对：5 张卡片内容与按钮均完整可见，容器高度 < 1200px 上限，见第八节说明。

## 六、产物路径

| 类别 | 路径 |
|------|------|
| SKILL 代码 | `skills/`（`records-skill` + `growth-skill` + `_shared`） |
| 静态校验报告 | `./cli-agent-run/validate-report.json` |
| 执行结果 | `./cli-agent-run/execute-result.*.json` |
| 回溯记录 | `./cli-agent-run/execute-trace.json` |
| 渲染组件树 | `./cli-agent-run/render-result.*.json` |
| 渲染截图 | `./cli-agent-run/render-result.*.snapshot.png` |
| 执行报告 | `./cli-agent-run/report.md` |
| 服务器配置 | `utils/config.js`（唯一真源）、`skills/_shared/config.js`（生成副本）、`scripts/sync-config.js`（同步/校验） |
| 服务端加固建议 | `docs/server-hardening.md` |
| 配置说明 | `docs/config.md` |
| 配置变更 | `app.json`（`agent.skills` + `subPackages`）、`project.config.json`（`packOptions.include`）、`app.js`（`wx.onAgentHandoff`）、4 个接力页 `onLoad(query)` |

## 七、建议的后续动作

1. 在微信开发者工具中打开项目，切到「小程序 AI 编译」，人工对话验证 5 条典型问法
2. 用真机预览（iOS 微信 8.0.74+ / 安卓 8.0.78+）体验卡片与接力页
3. 新增原子能力时，重跑 `validate → execute → render`，确保增量不破坏既有接口
4. 需要复核组件渲染时，重新执行 `node <skill-dir>/scripts/render.mjs --project <path> --from-execute <path>`
5. 换服务器/域名：改 `utils/config.js` → 执行 `node scripts/sync-config.js` → 用 `node scripts/sync-config.js --check` 校验 → 更新公众平台 request 合法域名

## 八、已知限制 / 注意事项

- **日志证据限制**：开发者工具 Stable 2.02.2608080 的 `cli agent render` 只回传 agent 侧日志，组件内的 `[ai-mode] ... overflow monitor=on` 未进入 `consoleMessages.snapshotCard`；本轮已用卡片截图、`elementTree` 与容器高度完成等价核对，建议改用 Nightly 版本复跑以补齐基线日志。
- 卡片固定展示 4 条最近记录 + “还有 N 条未展示”，完整明细进入小程序「记录」页。
- 记录按家庭码隔离；云端不可达时读取本机缓存，可能不是最新。
- 生长解读依据 WHO 标准自动生成，仅供参考，不构成医疗建议。
- 本次未暴露任何写操作；云端测试房间的种子数据已清理，验证仅读取真实家庭数据。
- 家庭码即读写凭证（无登录/无签名）；客户端已控制为 8 位随机码并加提示，服务端限流/鉴权建议见 `docs/server-hardening.md`（需在阿里云侧实施）。
