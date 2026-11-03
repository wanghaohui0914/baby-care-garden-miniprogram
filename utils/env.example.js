// 部署配置模板（本文件入库；真值不入库）。
// 用法：复制本文件为同目录 env.local.js 并填入真值，否则云同步不可用。
// env.local.js 已被 .gitignore 忽略，代码备份到 GitHub 不会泄露部署信息。
module.exports = {
  // 自建服务器域名（HTTPS、需备案；与公众平台 request 合法域名一致）
  BASE_URL: 'https://your-domain.example',
  // 旧阿里云服务器历史数据拉取地址（含 ?code= 前缀；历史迁移用，可留空）
  LEGACY_BASE: 'http://<server-ip>:18080/api/sync/pull?code=',
  // 微信云开发环境 ID（微信开发者工具 → 云开发）
  CLOUD_ENV: '<cloud-env-id>'
};
