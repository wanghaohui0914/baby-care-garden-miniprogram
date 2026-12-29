// 服务器与接口配置（唯一真源 / single source of truth）
//
// 换域名、换环境、调超时：只改这个文件。
// 校验：`node scripts/sync-config.js --check` 会检查请求层是否残留硬编码域名。
//
// ★ 部署类真值不入库：域名 / 云环境 ID 等写在 utils/env.local.js（已被 .gitignore 忽略，
//   不会提交到仓库）。复制 env.example.js 为 env.local.js 并填真值，否则云同步不可用。
//   本文件里只保留占位符，代码备份到 GitHub 也不会泄露部署信息。
//
// 注意：域名必须与「微信公众平台 → 开发设置 → 服务器域名 → request 合法域名」一致，
// 且为 HTTPS。开发者工具的「不校验合法域名」只影响本地调试，不影响真机/线上。

// 本地部署真值（不入库；缺失时用下方占位符，不抛错）
var LOCAL = (function () {
  try { return require('./env.local.js'); } catch (e) { return {}; }
})();

// 当前环境：'prod' | 'dev'（新增环境时在 ENVS 里加一项即可）
var ENV = 'prod';

// 占位符（非真值）：真值一律从 env.local.js 读取
var ENVS = {
  prod: {
    BASE_URL: 'https://your-domain.example',
    API_PREFIX: '/api/sync2'
  }
  // 预发/测试环境示例（按需打开）：
  // dev: {
  //   BASE_URL: 'https://dev.your-domain.example',
  //   API_PREFIX: '/api/sync2'
  // }
};

var current = ENVS[ENV] || ENVS.prod;

// 同步方式：
//   'http'  —— 自建服务器（BASE_URL，需备案 + 有效证书）【当前模式】
//   'cloud' —— 微信云开发（云函数 sync，免域名/备案；代码保留作回退能力）
//   'off'   —— 纯本地
// 当前为 'http'：两套体系的版本游标互不相通，老用户首次启动时由
// utils/sync.js 的 applyModeSwitch() 自动重置游标 + 清除全量补推标记，
// 对新云端做一次双向对齐；业务代码不用动，之后每次启动零开销。
var SYNC_MODE = 'http';

// 云开发环境 ID（微信开发者工具 → 云开发；真值放 env.local.js）
var CLOUD_ENV = LOCAL.CLOUD_ENV || '';

module.exports = {
  ENV: ENV,
  BASE_URL: LOCAL.BASE_URL || current.BASE_URL,
  API_PREFIX: current.API_PREFIX,
  REQUEST_TIMEOUT: 15000,
  SYNC_MODE: SYNC_MODE,
  CLOUD_ENV: CLOUD_ENV,
  // 兼容旧字段：非 off 即视为开启
  CLOUD_SYNC: SYNC_MODE !== 'off',
  // 新家庭码长度（字符集去掉易混淆的 0/O/1/I，8 位约 40 bit 熵）
  FAMILY_CODE_LENGTH: 8
};
