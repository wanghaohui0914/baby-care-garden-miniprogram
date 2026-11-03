# 服务端加固建议（家庭码即凭证）

> 适用范围：`https://your-domain.example` 上的 babysync 服务（`/api/sync2/*`）。
> 本项目只包含小程序客户端，以下为服务端侧建议，需在阿里云服务器上执行。

## 现状

- 客户端 `wx.request` 直连 `/api/sync2/snapshot|changes|ops`，**没有登录态、没有签名**。
- 隔离维度是 URL/body 里的 `code`（家庭码）：知道 `code` 即可读写该房间。
- 新家庭码为 8 位、字符集 32 个（去掉 0/O/1/I），约 40 bit 熵；服务端 `validateFamily` 接受 4–16 位字母数字。

## 风险

1. 家庭码一旦泄露（截图、日志、转发），他人可读取甚至写入宝宝记录。
2. 无频率限制时，可被枚举/暴力尝试（虽然 40 bit 空间较大，4 位旧码空间很小）。
3. `code` 在 query 里，会进入 nginx access log、浏览器/代理日志。

## 建议（按优先级）

### 1. 接口限流（nginx）

```nginx
# 按家庭码限流；没有 code 时回落到 IP
map $arg_code $limit_key {
    ""      $binary_remote_addr;
    default $arg_code;
}

limit_req_zone $limit_key zone=babysync_code:10m rate=3r/s;
limit_req_zone $binary_remote_addr zone=babysync_ip:10m rate=20r/s;

location /api/sync2/ {
    limit_req zone=babysync_ip burst=40 nodelay;
    limit_req zone=babysync_code burst=8 nodelay;
    limit_req_status 429;
    proxy_pass http://127.0.0.1:8000;
}
```

`/ops` 是写接口，可单独再收紧（例如 `rate=1r/s`、`burst=3`）。

### 2. 服务端校验与审计

- 统一校验 `code` 格式：`^[A-Z0-9]{4,16}$`，不合法直接 400，不落库。
- 对同一 `code` 的 `ops` 写入做并发/版本校验（已有 `ver` 游标可复用）。
- 记录审计日志（时间、code 哈希、IP、op 类型、条数），**不要记录完整请求体**。

### 3. 日志脱敏

- nginx 关闭 query 记录，或对 `code` 打码：
  ```nginx
  log_format babysync '$remote_addr - $remote_user [$time_local] "$request_method $uri" '
                      '$status $body_bytes_sent "$http_user_agent"';
  access_log /var/log/nginx/babysync.log babysync;
  ```
- 应用日志中 `code` 只保留前 2 位 + `***`。

### 4. 更强的身份（按需）

- **短期方案**：每个家庭额外设置 4–6 位 PIN，`ops` 写操作要求 `code + pin`；读操作可只要求 `code`。
- **长期方案**：接入微信登录（`wx.login` → 服务端 `code2Session`），把 openid 与家庭码绑定，服务端签发短期 token；客户端只带 token，不再把家庭码放在 URL。
- 不建议在客户端内置 HMAC 密钥：小程序包可被解包，密钥无法保密。

### 5. 传输与证书

- 保持 HTTPS（当前 Let's Encrypt），开启 TLS 1.2+，拒绝 HTTP 明文。
- 确认 certbot 自动续期：`systemctl list-timers | grep certbot`，并配置到期告警。
- 可选加 HSTS（确认全站 HTTPS 后再开）。

### 6. 备份

- 定期备份服务端数据目录/数据库；至少保留 7 天日备 + 4 周周备。
- 备份文件加密，不放在 Web 可访问目录。

## 客户端侧已做的配合

- 新家庭码 8 位随机（`utils/config.js` 的 `FAMILY_CODE_LENGTH`），字符集去掉易混淆字符。
- 请求层不打印家庭码；「我的 → 家庭码」增加“房间钥匙/截图打码”提示。
- 自动化测试使用 `bbg_test_family` 独立房间，避免污染真实家庭。
