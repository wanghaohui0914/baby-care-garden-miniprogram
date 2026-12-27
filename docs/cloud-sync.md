# 云开发同步（2026-10）

## 为什么换

自建服务器 `your-domain.example` 备案未通过（阿里云返回 `403 Non-compliance ICP Filing`），且没有 A 记录，真机必然连不上。云开发不需要域名和备案，先用它把多端同步跑起来。

## 架构

```
小程序 utils/babysync.js
  ├─ SYNC_MODE='cloud' → utils/cloudsync.js → 云函数 sync
  └─ SYNC_MODE='http'  → wx.request → 自建 babysync（备案后切回）
```

- 云环境：`<cloud-env-id>`
- 云函数：`sync`（Nodejs16.13，依赖云端安装）
- 数据库集合：
  - `sync_records`：`{family, kkey, rid, data, del, ver, upd}`，主键 `_id = family|kkey|encodeURIComponent(rid)`
  - `sync_meta`：`{_id: family, ver, imported, upd}`

**与自建服务器的数据结构完全一致**：`records(family,kkey,rid,data,del,ver,upd)` + `meta(family,ver)`，`KEY_MODEL` 十四个 key（rec / map / kv）照搬 `server.py`。以后切回自建服务器，云端数据可直接用 SQLite 导入，反之亦然。

## 接口

| action | 入参 | 返回 |
|---|---|---|
| snapshot | `{family}` | `{ok, ver, full:true, data:{key: ...}}` |
| changes | `{family, since, limit}` | `{ok, ver, cursor, more, changes:[{key,id,op,data,ver}]}` |
| push | `{family, ops}` | `{ok, ver, applied}` |
| migrate | `{}` | 分批导入 `wanghh-data.js`，返回 `{done, imported, offset, total}` |

> 迁移数据文件（`data/wanghh.json`、`wanghh-data.js/json`）含真实家庭数据，**不在仓库中**；
> 需要一次性历史迁移时，把私有数据文件放回本地并配置 `MIGRATE_FAMILY` 后再部署云函数。日常同步不依赖它们。
> 客户端目前没有调用 `migrate` 的 UI 入口（仅 `utils/cloudsync.js` 保留方法），需要时手工触发云函数。

## YOURFAMILY 历史数据（2026-10-28 更新）

旧服务器域名被 ICP 拦截，但 **18080 端口仍可直接访问**：`GET http://<server-ip>:18080/api/sync/pull?code=YOURFAMILY`
返回该家庭的最新数组数据（2026-10-28 12:23 抓取），转换后共 **857 行**：feeds 669 / careLogs 132 / growth 26 / suppLogs 17 / careItems 6 / vaccineStatus 4 / suppItems 1 / baby 1 / motorCheck 1。

导入流程：先按 `family=YOURFAMILY` 清空云库旧数据，再分批写入 `wanghh-data.js`；`PAYLOAD_VERSION` 变了会自动重跑一遍。

## 原始快照

- 来源：本机私有快照库（2026-10-26，895 行，含墓碑）
- 迁移文件为私有数据，不入库、不随仓库分发
- 导入方式：`migrate` 每次处理 100 条（并发 10）；需要迁移时在部署侧手工调用云函数（客户端没有「导入历史数据」按钮，也没有自动调用 `migrate`）
- 幂等：已存在且 `ver` 更大的记录会跳过

## 切回自建服务器

1. 域名备案通过，DNS 加 A 记录、证书恢复
2. `utils/config.js` 改 `SYNC_MODE = 'http'`
3. 重新上传即可，业务代码不需要改

## 自检

当前客户端没有单独的「云同步自检」按钮；用「我的 → 数据备份 → 立即同步」会走一次 `flush + pullNow` 并更新云端状态文案。
