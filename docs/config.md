# 服务器配置与换域名

## 唯一真源

`utils/config.js` 是小程序里服务器地址、接口前缀、请求超时的**唯一配置入口**：

```js
var ENV = 'prod';
var ENVS = {
  prod: { BASE_URL: 'https://your-domain.example', API_PREFIX: '/api/sync2' }
};
```

`utils/babysync.js`（主包）与 `skills/_shared/request.js`（AI 技能独立分包）都从配置读取，不再硬编码域名。

## 为什么还有一份副本

小程序**独立分包不能 require 主包文件**，所以 `skills/_shared/config.js` 是自动生成的副本：

```
utils/config.js  ──(node scripts/sync-config.js)──▶  skills/_shared/config.js
```

副本首行有 `AUTO-GENERATED` 标记，**不要手改**。

## 换域名 / 加测试环境

1. 改 `utils/config.js`（新增环境就在 `ENVS` 里加一项，并切换 `ENV`）；
2. 执行同步（Node 需可用）：
   ```bash
   node scripts/sync-config.js
   ```
   本机 Node 不在 PATH 时可用绝对路径，例如：
   ```powershell
   & 'C:\Users\Admin\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe' scripts\sync-config.js
   ```
3. 校验：
   ```bash
   node scripts/sync-config.js --check
   ```
   会同时检查副本是否最新、`utils/` 与 `skills/` 里是否残留硬编码域名。
4. 微信公众平台 → 开发设置 → 服务器域名 → **request 合法域名** 添加新域名（HTTPS、无路径/端口）。

## 注意

- 开发者工具「不校验合法域名」只影响本地；真机/体验版/正式版必须配合法域名。
- 当前 `project.private.config.json` 的 `urlCheck=false`（与 `project.config.json` 一致），仅用于本地调试。
- AI 技能分包与主包共用同一份配置值，换域名后两边同时生效（副本已同步的前提下）。
