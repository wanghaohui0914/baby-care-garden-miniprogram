// 云函数部署配置模板（本文件入库；真值不入库）。
// 用法：复制本文件为同目录 env.local.js 并填真值后，再上传部署云函数。
module.exports = {
  // 旧阿里云服务器历史数据拉取地址（含 ?code= 前缀；历史迁移用，可留空）
  LEGACY_BASE: 'http://<server-ip>:18080/api/sync/pull?code=',
  // 历史数据迁移的目标家庭码（一次性迁移用；迁移已完成可留空）
  MIGRATE_FAMILY: ''
};
