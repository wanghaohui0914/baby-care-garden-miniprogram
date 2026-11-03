// 独立分包配置模板（本文件入库；真值不入库）。
// 用法：复制本文件为同目录 env.local.js 并填真值（BASE_URL 与 utils/env.local.js 一致），
// 否则分包内 HTTP 同步不可用（SYNC_MODE='cloud' 时不走 HTTP，仅影响兜底通道）。
module.exports = {
  BASE_URL: 'https://your-domain.example'
};
