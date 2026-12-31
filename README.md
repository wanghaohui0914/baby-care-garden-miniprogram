# 生长花园 · 宝宝喂养台小程序

面向新手爸妈的宝宝喂养记录微信小程序：把每天的喂养、睡眠、尿布、辅食等记录记下来，
自动汇总今日情况、生成 WHO 生长曲线、疫苗计划与育儿知识速查，家人用同一个「家庭码」共享记录。

- AppID：`wxdd4c7c1fdfdd418e`
- 形态：原生微信小程序（JavaScript + WXML/WXSS），无需构建
- 当前仓库内容：本机当前开发版本（含「意见反馈」页与记录分析能力，**不含 AI skills**）

> 本仓库为代码同步快照，不是微信线上版本的发布包。所有育儿知识、生长解读与急救图解均为科普参考，不构成医疗建议。

## 功能

| 页面 | 作用 |
|---|---|
| 今天（`pages/home`） | 今日喂养/睡眠/尿布/辅食等汇总、今日待办、喂奶与吸奶计时、快捷记录入口 |
| 记录（`pages/log`） | 记一笔：亲喂左右侧计时、瓶喂/配方奶、吸奶、睡眠、外出、尿布、辅食、补剂、随手记；历史记录按日期分组，可编辑/删除 |
| 生长（`pages/grow`） | 身高/体重/头围录入与 WHO 生长曲线、疫苗计划与接种记录、大运动发育里程碑 |
| 花园（`pages/garden`） | 育儿知识库检索、结合近 7 天记录的分析（本地规则，不接模型）、常见意外急救图解、今日小结/月报 |
| 我的（`pages/me`） | 宝宝资料、家庭码同步、数据备份/导入、主题配色与深色模式 |
| 意见反馈（`pages/feedback`） | 从首页公告进入，提交问题描述、联系方式与截图（需要配置自建服务器） |

## 目录结构

```
app.js / app.json / app.wxss    小程序入口与全局样式
pages/                          5 个兼容旧链接的页面入口和独立的意见反馈页
components/                     所有标签的页面内容、样式和业务逻辑
components/save-feedback/       保存反馈动画组件
utils/                          配置、本地存储、同步、生长/疫苗/知识库等模块
images/                         亮色/暗色 tab 图标
assets/                         急救与运动训练示意图
cloudfunctions/sync/            微信云开发同步云函数（可选部署）
scripts/                        配置检查脚本、云测（MiniTest）客户端
docs/                           功能、数据模型、配置等说明
```

> `skills/`、`.ai-mode-skills/`、`AGENTS.md`、`DELIVERY.md` 属于已移除的 AI skills 内容，本仓库**不包含**。

## 快速开始

1. 用 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html) 导入本目录。
2. `project.config.json` 里带了作者 AppID；用自己的小程序开发请改成自己的 AppID。
3. 部署配置不提交到仓库，先复制模板再填真值：

   ```bash
   # 客户端（必需）
   cp utils/env.example.js utils/env.local.js
   # 云函数（只有使用微信云开发同步时才需要）
   cp cloudfunctions/sync/env.example.js cloudfunctions/sync/env.local.js
   ```

   `utils/env.local.js` 填 `BASE_URL`（自建同步服务 HTTPS 域名），
   `LEGACY_BASE`（历史数据迁移用，可留空）、`CLOUD_ENV`（云开发环境 ID，可留空）。

4. 同步模式在 `utils/config.js` 的 `SYNC_MODE` 中选择：

   | 值 | 含义 |
   |---|---|
   | `http` | 自建服务器 `BASE_URL + /api/sync2`（当前默认） |
   | `cloud` | 微信云开发（部署 `cloudfunctions/sync` 后使用） |
   | `off` | 纯本地，不发起任何网络请求 |

   只想本地看界面时把 `SYNC_MODE` 设为 `off` 即可，不会报网络错误。
   没有配置 `utils/env.local.js` 时 `BASE_URL` 会回退到占位域名，同步不可用但本地记录可正常使用。

5. 运行前检查是否残留硬编码域名（Node.js 可选）：

   ```bash
   npm run check:config
   ```

## 配置与数据说明

- `utils/config.js` 是服务器地址、接口前缀、同步模式、请求超时的唯一配置入口；
  `utils/babysync.js` 与 `utils/sync.js` 等都从这里读取。
- 家庭码（8 位随机码，字母数字，去掉易混淆字符）保存在本机 storage，首次启动自动生成；
  换机/重装后手动输入原家庭码即可恢复同一家庭的数据。
- 记录默认存在本机 storage，使用同步时按家庭码隔离存储在与该家庭码对应的服务端数据中。
  家庭码是数据分区的唯一凭据，没有账号/登录体系；请不要把家庭码当作密码或公开它。
- 云端同步协议：`GET /api/sync2/snapshot`、`GET /api/sync2/changes`、`POST /api/sync2/ops`；
  云函数 `cloudfunctions/sync` 提供同构的 `snapshot/changes/push/migrate` 动作。
- 不收集微信昵称、头像、手机号、位置；意见反馈中填写的联系方式仅在用户主动提交时随表单发送。

### 不纳入仓库的内容（已写入 `.gitignore`）

- `utils/env.local.js`、`cloudfunctions/sync/env.local.js`：域名/IP/云环境等部署真值
- `cloudfunctions/sync/data/`、`cloudfunctions/sync/wanghh-data.js`、`cloudfunctions/sync/wanghh-data.json`：
  真实家庭数据与历史迁移载荷（含宝宝姓名、出生日期等，**严禁提交或公开**）
- `work/`、`cli-agent-run/`：本地测试脚本、截图、预览二维码、AI 校验产物等
- `minitest.config.json`、`work/minitest/`、`node_modules/`：本地凭据与依赖

> 云函数的 `migrate` 动作只用于历史一次性迁移；需要迁移时把私有迁移数据文件放回本地并配置
> `MIGRATE_FAMILY` 后再部署。日常同步不依赖这些文件。若历史版本曾提交过这些数据，请删除历史记录中的对应对象。

## 开发与校验

底栏五个标签共用 `utils/tab-page.js` 和 `utils/tab-page.wxml`。首次进入时挂载对应的组件，等本地数据渲染完成后再切换，返回时保留滚动和表单状态。业务内跳转调用 `utils/navigation.js` 的 `go(key)`。分享路径仍使用原有页面入口。

运行 `node --test scripts/navigation.test.js scripts/tab-page.test.js scripts/home-overview.test.js` 检查切页、画布复用和今日概览。

- 配置检查：`npm run check:config`（`scripts/sync-config.js --check`，检查请求层是否存在硬编码域名；
  AI skills 分包已停用，脚本会自动跳过副本同步）。
- 云测接口单测：`npm run minitest:test`；云测使用说明见 [scripts/minitest/README.md](scripts/minitest/README.md)。
- 知识库、生长曲线、疫苗计划等规则的说明见 `docs/` 下对应文档。
- 本机 `work/` 中保留了开发自检脚本与预览产物，它们不随仓库分发；新增/修改记录字段、同步逻辑前，
  建议先阅读 [docs/data-model.md](docs/data-model.md) 并保持 `utils/mapper.js` 与本机自检脚本同步更新。

## 免责声明

- 生长曲线按 WHO 标准展示与解读，疫苗计划按公开免疫程序整理，仅供参考；实际接种请以接种门诊安排为准。
- 育儿知识库、急救图解用于科普参考，不替代医生诊断或现场急救培训。
