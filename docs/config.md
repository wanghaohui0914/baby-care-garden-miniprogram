# 服务器配置与换域名

## 唯一真源

`utils/config.js` 是小程序里服务器地址、接口前缀、请求超时的**唯一配置入口**：

```js
var ENV = 'prod';
var ENVS = {
  prod: { BASE_URL: 'https://your-domain.example', API_PREFIX: '/api/sync2' }
};
```

`utils/babysync.js`、`utils/sync.js` 等请求层都从配置读取，不再硬编码域名。

## 换域名 / 加测试环境

1. 改 `utils/config.js`（新增环境就在 `ENVS` 里加一项，并切换 `ENV`）；部署真值（`BASE_URL`、`CLOUD_ENV` 等）放在不入库的 `utils/env.local.js`（模板见 `utils/env.example.js`）。
2. 校验（Node 需可用）：
   ```bash
   node scripts/sync-config.js --check
   ```
   会检查 `utils/` 里是否残留硬编码域名。AI skills 分包已移除，`skills/_shared/config.js` 副本机制不再使用，脚本在副本目录不存在时自动跳过同步、只做硬编码检查。
3. 微信公众平台 → 开发设置 → 服务器域名 → **request 合法域名** 添加新域名（HTTPS、无路径/端口）。

## 注意

- 开发者工具「不校验合法域名」只影响本地；真机/体验版/正式版必须配合法域名。
- 当前 `project.private.config.json` 的 `urlCheck=false`（与 `project.config.json` 一致），仅用于本地调试。
- 不要再手工创建 `skills/_shared/config.js`；后续若重新引入独立分包，再恢复 `node scripts/sync-config.js` 的副本同步即可。
