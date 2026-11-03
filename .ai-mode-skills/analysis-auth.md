# analysis-auth — 生长花园 · 宝宝喂养台

> 分析对象：`D:\workbuddy\Claw\baby-care-garden-miniprogram`
> 生成时间：2026-10-25
> 结论：**无登录态、无签名**，鉴权等价物是 URL query 参数 `code`（家庭码/房间号）；记录数据来自阿里云 babysync 服务，只读场景只需 GET snapshot。

## 一、鉴权事实

### 2.1 元信息

| 项 | 值 | 说明 |
|----|----|----|
| `hasCentralWrapper` | true | 主包 `utils/babysync.js` 的 `req(method, path, body)` 统一封装；业务层 `utils/store.js` 再包一层 `listRecords/addRecord/removeRecord` |
| `confidence` | high | 源码完整可读，无压缩、无插件 |

### 2.2 host 体系

| id | 完整 base（含路径）| 来源 |
|----|----|----|
| `babysync` | `https://your-domain.example` | `utils/babysync.js:10` |

host 解析规则：`req()` 内 `url: BASE + path`（`utils/babysync.js:75`），`path` 以 `/api/sync2/...` 开头；base 为硬编码 HTTPS 常量，无运行时切换。

### 2.3 通用参数

| name | channel | 值来源（kind）| 表达式/值 | 何时生效 | 注入方式 | 来源 |
|------|---------|-------------|----------|---------|---------|------|
| `code` | query | `storage` + `dynamic`（缺省随机生成后回写）| `encodeURIComponent(_loadFamily())` | 所有 `/api/sync2/*` 请求 | wrapper | `utils/babysync.js:97,102,108` |
| `code` | body | 同上 | `_loadFamily()` | POST `/api/sync2/ops` | wrapper | `utils/babysync.js:108` |
| `Content-Type` | header | `literal` | `application/json` | 所有请求 | wrapper | `utils/babysync.js:78` |

### 2.4 content-type 规则

| 方法 | content-type | 来源 |
|------|-------------|------|
| `GET` | `application/json` | `utils/babysync.js:78` |
| `POST` | `application/json` | `utils/babysync.js:78` |

### 2.5 登录 / token

| 项 | 值 | 来源 |
|----|----|----|
| kind | 无登录 | `app.js:15` 注释「无需登录，家庭码即房间号」；无 `wx.login` 调用 |
| token 来源 | 无 | — |
| token 获取 | 无 | — |

> 推论：**不要**生成 `ensureLogin()`。「无登录」不等于「无鉴权」——`code` 是必须逐字保留的通用参数。

### 2.6 签名 / 反爬

空表（源码无 sign / timestamp+nonce / 指纹逻辑）。

### 2.7 运行时动态值

| id | 取值方式 | ensureFn | 来源 |
|----|---------|----------|------|
| `familyCode` | `wx.getStorageSync('bbg_family')`；测试房间 `bbg_test_family` 优先；缺失时统一生成随机 8 位码后 `wx.setStorageSync` 回写（代码里无历史默认家庭码） | `ensureFamily()`（分包内实时计算，不依赖主包） | `utils/babysync.js:31-48` |
| `currentDate` | `new Date()` 本地时区，格式 `YYYY-MM-DD` | `todayStr()` | `utils/util.js:6-9` |

`familyCode` 是路径参数而非 token，但作用等同鉴权：**必须逐字复刻**（含测试房间覆盖、老用户判定、随机码字符集），否则会读到别人的家庭房间或读不到数据。

### 2.8 响应信封 + 鉴权错误 + storage 初始化

**响应信封**：

| 项 | 路径 | 来源 |
|----|------|------|
| successPath | `res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok` | `utils/babysync.js:81` |
| dataPath | `res.data.data`（snapshot 直接返回整包：`{ok, ver, full, data:{feeds:[], foodRecs:[]}, serverTime}`） | `utils/babysync.js:96-98`、`utils/store.js:100-102` |
| errorMessagePath | `res.data.error`，缺省 `'HTTP ' + res.statusCode`；网络失败取 `e.errMsg` | `utils/babysync.js:84-90` |

**鉴权错误生命周期**：无 token，故无 logout/clearToken 动作。家庭码错误时后端返回 `ok:false` + `error`，主包 `store.listRecords()` 捕获后回退本地 `bbg_records`（`utils/store.js:98-112`）。生成侧保留同一回退分支。

**storage 初始化**（主包启动/首次数据操作时写入，分包需自建）：

| key | 写入时机 | 生成方式 | 来源 |
|-----|---------|---------|------|
| `bbg_family` | 首次取家庭码且无缓存/测试码时 | 统一生成 8 位大写字母数字随机码（字符集 `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`），`setStorageSync` 回写 | `utils/babysync.js:23-48` |
| `bbg_sync_ver` | 拉取 snapshot 成功后 | `setVer(snap.ver || 0)`（只读场景可不写，生成侧保留以对齐主包） | `utils/babysync.js:121-124` |
| `bbg_records` | 云端拉取成功 / 新增 / 删除记录后 | 云端记录归一化后的缓存数组 | `utils/store.js:78-112` |
| `bbg_baby` | 「我的」保存宝宝资料时 | `{name, birth, gender, birthW, birthH}` | `utils/store.js:47-50` |
| `bbg_growth` | 「生长」保存生长数据时 | `{weight:{label,unit,pts:[[day,value]]}, height:{...}, head:{...}}` | `utils/store.js:52-59` |
| `bbg_theme` / `bbg_feedInterval` / `bbg_lastFeedAt` | 主包偏好 | 只读业务不依赖 | `utils/store.js:18-44` |

## 二、逐字代码片段

### #babysync-family（`utils/babysync.js:23-48`）

```js
function _randCode() {
  // 8 位大写字母数字（去掉易混淆的 0/O/1/I），碰撞空间足够家庭场景使用
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var s = '';
  for (var i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function _loadFamily() {
  // 测试隔离优先：bbg_test_family 存在时强制使用该房间（覆盖已缓存的 FAMILY）
  var test = wx.getStorageSync(TEST_FAMILY_KEY);
  if (test && typeof test === 'string' && test.trim()) {
    return test.trim().toUpperCase();
  }
  if (FAMILY) return FAMILY;
  var saved = wx.getStorageSync(FAMILY_KEY);
  if (saved && typeof saved === 'string' && saved.trim()) {
    FAMILY = saved.trim().toUpperCase();
    return FAMILY;
  }
  // 首次初始化：本机没有任何家庭码 → 统一生成独立随机码
  FAMILY = _randCode();
  wx.setStorageSync(FAMILY_KEY, FAMILY);
  return FAMILY;
}
```

### #babysync-req（`utils/babysync.js:72-93`）

```js
function req(method, path, body) {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: BASE + path,
      method: method,
      data: body || undefined,
      header: { 'Content-Type': 'application/json' },
      timeout: 15000,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok) {
          resolve(res.data);
        } else {
          var msg = (res.data && res.data.error) || ('HTTP ' + res.statusCode);
          reject(new Error(msg));
        }
      },
      fail: function (e) {
        reject(new Error(e.errMsg || '网络错误'));
      }
    });
  });
}
```

### #store-listRecords（`utils/store.js:98-112`）

```js
async function listRecords() {
  try {
    var all = await babysync.pullAll();
    var synced = _recordsFromCloud(all.data || {});
    _cloudOk = true;
    if (synced.length) {
      _saveLocalRecords(synced);
      return synced;
    }
  } catch (e) {
    console.warn('babysync 拉取失败，回退本地', e);
    _cloudOk = false;
  }
  return _localRecords();
}
```

### #store-recordsFromCloud（`utils/store.js:84-96`）

```js
function _recordsFromCloud(data) {
  var out = [];
  (data.feeds || []).forEach(function (r) {
    var m = mapper.fromSync('feeds', r);
    if (m) out.push(m);
  });
  (data.foodRecs || []).forEach(function (r) {
    var m = mapper.fromSync('foodRecs', r);
    if (m) out.push(m);
  });
  out.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  return out;
}
```
