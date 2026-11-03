# 数据存储与「知识库」改造说明

> 目标：把小程序里用户存下来的**所有**数据完整落到服务器，并整理成大模型可直接使用的上下文（知识库），
> 以后用户问「我家宝宝这两天吃奶够不够」时，模型能拿到准确事实而不是猜。
>
> 范围：服务器 `<server-ip>`（`your-domain.example`）上的 babysync 服务 + 小程序 `utils/` 数据层。

---

## 一、结论先说

| 结论 | 说明 |
| --- | --- |
| 改造前只有 **2 类**数据上云 | 只有喂养/睡眠/尿布（`feeds`）和辅食（`foodRecs`）；宝宝资料、生长曲线、疫苗、运动里程碑、护理/补剂打卡**只在本机 storage**，换手机或清缓存就没了 |
| 现在 **9 类**数据全部上云 | 新增 `baby`、`growth`、`vaccineStatus`、`vaccinePlan`、`motorCheck`、`checks`、`settings`、`suppLogs`，并加了**变更历史**与**每日聚合** |
| 新增「大模型上下文」接口 | `GET /api/sync2/kb/context` 一次返回：宝宝概况 + 关键事实 + 每日聚合 + 生长百分位 + 疫苗待种 + 运动发育 + 最近明细 + 一段可直接塞进 prompt 的中文 |
| 线上现状 | `your-domain.example` 目前没有 A 记录（小程序还在**备案**中），所以真机上的同步暂时走不通；服务端与客户端已就绪，备案通过后加一条 A 记录即可（第五节） |
| 断网不再丢数据 | 客户端改成「本地先写 + 持久化 outbox 队列」，网络恢复或下次启动自动补传 |

---

## 二、改造前：数据都放在哪

### 2.1 小程序本地 storage（`utils/store.js`）

除特别说明外，key 都带家庭码后缀 `@<家庭码>`，例如 `bbg_baby@YOURFAMILY`。

| 本地 key | 内容 | 改造前是否上云 |
| --- | --- | --- |
| `bbg_records` | 记录缓存（渲染用） | 派生数据 |
| `bbg_baby` | 宝宝资料 `{name,birth,gender,birthW,birthH}` | ❌ |
| `bbg_growth` | 生长点集 `{weight:{label,unit,pts:[[出生后第几天, 值]]}, height, head}` | ❌ |
| `bbg_checks` | 打卡 `{care:[{id,name,done}], supp:[{id,name,freq,lastDone}]}` | ❌ |
| `bbg_vaccine` | 疫苗完成 `{剂次key: 'YYYY-MM-DD'}` | ❌ |
| `bbg_vaccine_plan` | 疫苗方案 `{scheme:'free'\|'few'\|'max'\|'custom', custom:[], dates:{}, chosen, updatedAt}` | ❌ |
| `bbg_motor` | 运动里程碑 `{m1:'YYYY-MM-DD', ...}` | ❌ |
| `bbg_feedInterval@<家庭码>` | 喂奶间隔（家庭维度共享）：旧的全局 `bbg_feedInterval` **一次性迁移**到家庭 key 后**保留不删**（老版本回滚仍可读） | ❌ |
| `bbg_theme` / `bbg_themeMode` | 主题配色 / 明暗模式：**设备本地偏好**，不带家庭码后缀、不上云、不参与家庭共享 | ❌ |
| `bbg_lastFeedAt`、`bbg_sleepState`、`bbg_feedTimer` | 运行时状态 | 不需要 |
| `bbg_family` | 家庭码（房间号） | 本地凭证 |
| `bbg_sync_ver` / `bbg_outbox` | 同步游标 / 待推队列（新增） | 本地 |

记录类（喂养/睡眠/尿布/辅食）走 `utils/babysync.js` → `POST /api/sync2/ops`，是唯一真正上云的数据。

### 2.2 服务端（改造前）

- 进程：`/opt/babysync/server.py`（Python 3.6 标准库 HTTP，监听 `127.0.0.1:18081`），systemd 单元 `babysync.service`
- 数据库：SQLite `/opt/babysync/data/sync.db`
- 路由（nginx `conf.d/baby.conf`）：`/api/sync2/*` → 18081；`/api/sync/push` → 18081；其余 `/api/*` → 旧 Java 服务 18080（H5 与家庭管理）
- 表结构：

```sql
records(family, kkey, rid, data, del, ver, upd, PRIMARY KEY(family,kkey,rid))
meta   (family, ver, imported, upd, PRIMARY KEY(family))
```

- 数据模型 `KEY_MODEL`（三类）：

| 模式 | 含义 | 代表 key |
| --- | --- | --- |
| `rec` | 数组，一条记录一行，按 `id`（疫苗按 `key`）去重 | `feeds`、`growth`、`careLogs`、`vaccineStatus` |
| `map` | 字段级同步，两台设备勾不同项不互相覆盖 | `motorCheck` |
| `kv` | 整体对象，最后写入生效 | `baby` |

- 接口（改造前）：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/sync2/health` | 健康检查 + 该家庭各 key 计数 |
| GET | `/api/sync2/snapshot?code=` | 全量快照 `{ok,ver,full,data}` |
| GET | `/api/sync2/changes?code=&since=&limit=` | 增量变更（版本游标） |
| GET | `/api/sync2/stats?code=` | 各 key 存活/墓碑数 |
| POST | `/api/sync2/ops` | 提交 `{code,ops:[{key,id,op,data}]}` |
| POST | `/api/sync2/import` | 一次性导入旧 jar 数据（幂等） |
| POST | `/api/sync/push` | 旧 H5 整体推送，只做并集补入 |

### 2.3 缺口

| 缺口 | 后果 |
| --- | --- |
| 宝宝资料/生长/疫苗/运动/打卡不上云 | 换手机、卸载重装、清缓存 → 数据永久丢失；多设备看到的是各自的本地数据 |
| 记录类写入失败只打日志、不重试 | 网络差时录的记录留在本地，下次启动被云端快照覆盖 → 真的丢 |
| 没有变更历史 | 误改/误删无法追溯；大模型也拿不到「这条记录改过」的信息 |
| 没有聚合层 | 每个问题都要让模型自己数 643 条记录（既慢又容易算错） |
| 域名 A 记录缺失 | 小程序端**所有**请求失败，等于完全没同步（见第五节） |

---

## 三、改造后：数据模型

### 3.1 新增的云端 key

| key | 模式 | 内容 | 来源 |
| --- | --- | --- | --- |
| `baby` | kv | 宝宝资料 | 原有，之前客户端没推 |
| `growth` | rec | **一次测量一条**：`{id:'g<出生后天数>', date, ts, weight?, height?, head?}` | 原有，现在会推 |
| `vaccineStatus` | rec | **一剂一条**：`{key:'hepb-1', done:true, date}` | 原有，现在会推 |
| `vaccinePlan` | kv | 疫苗方案 `{scheme, custom:[], dates:{}, chosen, updatedAt}` | **新增** |
| `motorCheck` | map | `{m1:'2026-09-20'}` | 原有 |
| `checks` | kv | 护理/补剂清单整体状态（名称、间隔、lastDone、勾选）+ 删除墓碑 `__tomb` | **新增** |
| `suppLogs` | rec | **一次服用一条**：`{id:'s1@2026-10-26', suppId, date, ts}` | 原有 key，现在由小程序写入 |
| `careLogs` | rec | **一天一项一条**：`{id:'c1@2026-10-26', careId, date, ts, name}` | 原有 key，现在由小程序写入 |
| `notes` | rec | 随手记：`{id, ts, date, type:'temp|poop|mood|observe|other', text, value}` | **新增，记录页已接 UI** |
| `settings` | kv | `{feedInterval, updatedAt}`；**不再包含** `theme` / `themeMode`（主题是设备本地偏好，不参与家庭共享） | **新增** |

> 为什么护理/补剂清单放 `checks` 而不写 `careItems/suppItems`：
> 那两个 key 是 H5 版的命名空间，H5 里 `c1=洗脸`，小程序里 `c1=抚触`，混写会把对方项目名改掉。
> `checks` 完整保留小程序侧的清单，服务端聚合时再合并展示。

> **删除墓碑 `checks.__tomb`**：`{care:{id:deletedAt}, supp:{id:deletedAt}}` 精简表，**随 `checks` 整包同步**；
> 服务端 `checks` 本来就是 kv 整包存储，所以**不新增云端 key、服务端无需改动**。
> 本机删掉某项就记一笔，拉取合并时按墓碑过滤，别的设备的旧快照不会把已删项「复活」；
> 同 id 项被重新添加时清掉墓碑；**90 天 TTL**，过期项不进上云载荷（不膨胀）。
> 老版本推的包没有 `__tomb` 字段时按「无信息」处理，不倒推清除本机墓碑。

> **疫苗方案按 `updatedAt` 仲裁**：改动方案（含追加 `custom` 疫苗）时写入 `updatedAt`；
> 拉取时云端 `updatedAt` 更新 → 采用云端；本机「从没选过」（无 `chosen`）→ 无条件采用云端；
> 双方都没有 `updatedAt` 的老数据 → 保留本机方案。

### 3.2 变更历史 `events`（只增不改）

```sql
events(eid INTEGER PRIMARY KEY AUTOINCREMENT,
       family, kkey, rid, op,          -- op: upsert|set|delete
       data,                            -- 写入后的值（JSON）
       prev,                            -- 写入前的值（JSON）
       ver, ts, src)                    -- src: ops|import|legacy
CREATE INDEX idx_ev_family_ts  ON events(family, ts);
CREATE INDEX idx_ev_family_key ON events(family, kkey, rid);
```

所有写入都经过 `put_row()`，所以「谁在什么时候把 120ml 改成了 130ml」都能查回来。
查询：`GET /api/sync2/history?code=&key=&id=&limit=`。

> 历史从本次上线（2026-10-26）之后开始累积；之前的老数据只有当前值，没有 `prev`。

### 3.3 聚合口径

`kb.py` 在读取时聚合（不落表，永远和明细一致）：

- 奶量 `milkMl` = 瓶喂 + 配方奶 + 吸奶；亲喂单独按分钟 `breastMin`
- 睡眠按 `feeds.type='sleep'` 的 `dur`
- 尿布按 `type='diaper'`，一条可同时有尿和便（所以「尿+便」合计可能大于片数）
- 月龄按 **30.4375 天/月**（与小程序 `who.js` 一致）
- 生长百分位用 **WHO 男女童 0–60 月龄（0–5 岁）** LMS 表，性别取 `baby.gender`；
  0–23 月用身长（卧位）、24–60 月用身高（立位），与 WHO 测量口径一致
- **BMI-for-age**、**体重-身长/身高**（<24 月按身长 45–110cm，≥24 月按身高 65–120cm）
- **早产儿按矫正月龄**：`baby.gestWeeks` < 37 时按 (40−孕周) 补足，2 岁后不再校正
- **疫苗剂次编码统一**：H5 的 `v1..v18` 在服务端折成 `hepb-1` 这类语义 key（`kb.LEGACY_VACCINE`），
  同一剂次新旧两条都记录时取「打过且日期最早」的那条，不再出现「其实打过却显示逾期」

### 3.3.1 WHO 表数据来源与生成

官方 xlsx（WHO Child Growth Standards 2006）→ `D:\dsWorkSpace\feed\who_data\gen_who.py` → 生成
`utils/who.js`（同时同步 `skills/_shared/who.js`）与后端 `who.py`，两端同一份数据、同一套插值算法。

| 指标 | 官方文件 |
| --- | --- |
| 体重 | `wfa_{girls,boys}_0-to-5-years_zscores.xlsx` |
| 身长/身高 | `lhfa_*_0-to-2-years_zscores.xlsx` + `lhfa_*_2-to-5-years_zscores.xlsx` |
| 头围 | `hcfa-{girls,boys}-0-5-zscores.xlsx` |
| BMI | `bmi_*_0-to-2-years` + `bmi_*_2-to-5-years` |
| 体重-身长/身高 | `wfl_*_0-to-2-years`（45–110cm）+ `wfh_*_2-to-5-years`（65–120cm） |

官方页面（AnySearch 检索 → WHO 官网 → Excel 表）：

- [Weight-for-age](https://www.who.int/tools/child-growth-standards/standards/weight-for-age)
- [Length/height-for-age](https://www.who.int/tools/child-growth-standards/standards/length-height-for-age)
- [Head circumference for age](https://www.who.int/tools/child-growth-standards/standards/head-circumference-for-age)

校验（`work/who_test.js` + `who_data/parity.py`）：

- 0–23 月女童与原表 **逐点一致**（216 个点，最大偏差 0）
- 男童 12 月龄中位体重 9.6479 kg → P50；36 月龄中位身高 → P50；60 月龄可算，>60 月返回 null
- BMI：12 月女童 16.9 → P64；30 月男童中位 BMI → P50
- 体重-身长：68cm/7.8kg → P53；30 月自动切换 wfh；超出表范围返回 null
- 早产：36 周 6 月龄矫正到 5.08 月；32 周在 30 月龄不再校正
- JS / Python 两端：488 个 LMS 点完全一致，1464 个百分位点 + 1452 个体重-身长点最大偏差 0.05

### 3.4 护理打卡按天

`checks.care` 的条目从 `{done:true}` 改成 `{lastDone:'YYYY-MM-DD'}`：
勾选 = 记今天，取消 = 清空，同时向 `careLogs` 写/删一条 `careId@日期` 记录。
对外仍返回 `done` 布尔（页面零改动），历史因此能沉淀成「哪天做过什么」。

### 3.5 问答历史 `qa`

```sql
qa(id INTEGER PRIMARY KEY AUTOINCREMENT, family, question, answer,
   model, ver, ts, meta)
```

接模型后每问一次存一条：`POST /api/sync2/qa`，`GET /api/sync2/qa` 回看，`/api/sync2/export` 会一并导出。
下一轮做「相似问题推荐 / 回答质量评估」时直接用这张表。

---

## 四、接口

### 4.1 兼容保留（不变）

`/api/sync2/health`、`/snapshot`、`/changes`、`/stats`、`/ops`、`/import`、`/api/sync/push` 行为完全没改，
老 H5 与线上小程序可以继续用；新 key 只是多了几个可选值。

### 4.2 新增

| 方法 | 路径 | 参数 | 返回 |
| --- | --- | --- | --- |
| GET | `/api/sync2/export` | `code`、`history=1\|0`、`limit` | `{data,stats,history,ver}` 整家族导出（备份/建库） |
| GET | `/api/sync2/history` | `code`、`key`、`id`、`limit` | `{events:[{op,data,prev,ts,src}]}` |
| GET | `/api/sync2/timeline` | `code`、`from`、`to`、`limit` | 各 key 合成的时间线（倒序） |
| GET | `/api/sync2/kb/context` | `code`、`days=14`、`q` | **大模型上下文**（见下） |
| GET | `/api/sync2/kb/daily` | `code`、`days=30` | 每日聚合 + 窗口汇总 |
| GET | `/api/sync2/kb/facts` | `code` | 关键事实（中文句子数组） |
| POST | `/api/sync2/qa` | `{code, question, answer, model, ver, meta}` | 存一条问答历史，返回 `{id}` |
| GET | `/api/sync2/qa` | `code`、`limit=50` | 问答历史（新→旧），给「回看/相似问题检索」用 |

### 4.3 `kb/context` 返回结构

```jsonc
{
  "ok": true, "ver": 1111, "generatedAt": 1793026879035, "windowDays": 14,
  "profile": { "name":"王苡茉","gender":"女","birth":"2026-08-14",
               "ageDays":73,"ageMonths":2.4,"ageText":"2 个月 13 天" },
  "counts":  { "feeds":643,"growth":25,"careLogs":132,"suppLogs":17, "...":0 },
  "totals":  { "feedCount":40,"milkMl":6830,"sleepMin":0,"diaperCount":18,"avgFeedPerDay":5.7 },
  "daily":   [ { "date":"2026-10-24","feedCount":5,"milkMl":1200,"breastMin":64,
                 "sleepMin":0,"diaperCount":0,"foodCount":0,"careCount":5,"suppCount":0 } ],
  "facts":   [ "最近体重 6.30 kg（2026-10-24，P89·偏高）", "..." ],
  "growth":  { "series":{ "weight":[{"date","value","percentile":"P89","band":"偏高"}] },
               "latest":{ "weight":{...} } },
  "vaccine": { "scheme":"free","doneCount":3,
               "upcoming":[{"product":"乙肝疫苗","label":"第 2 剂","due":"2026-09-14","overdue":true}] },
  "motor":   { "doneCount":1,"done":[{"name":"抬头稳","date":"2026-09-29"}],"pending":[...] },
  "care":    { "items":[...], "recentLogs":[...] },
  "supp":    { "items":[{"name":"维生素AD","freq":1,"lastDone":"2026-10-26"}] },
  "recent":  { "feeds":[...], "foods":[...], "notes":[...] },
  "text": "【宝宝概况】…【关键事实】…【近 14 天每日数据】…",   // ← 直接拼进 prompt
  "disclaimer": "以上为家庭自记录数据与一般性科普口径，不构成医疗诊断…"
}
```

`text` 是给模型的紧凑版本（约 300–800 token，随天数增长），`daily/facts/growth/...` 是给程序自己用的结构化数据。

---

## 五、域名（备案中，暂缓）

小程序主体还在**备案**，域名 `your-domain.example` 目前没有 A 记录，`your-domain.example` 解析不到；
`wx.request` 只能用已备案的域名（不能用 IP），所以真机上的同步要等备案通过。

服务端这边已经确认可用（用 IP 访问）：

```
<server-ip>:80/443   正常，H5 页面与 /api/sync2/* 全部 200
证书                  CN=your-domain.example，ZeroSSL，2027-01-21 到期（证书没问题）
```

**备案通过后（约 1 分钟）**：

1. 阿里云「云解析 DNS」→ `your-domain.example` → 添加记录
   - 类型 `A`，主机记录 `www`，记录值 `<server-ip>`，TTL `600`
   - 建议同时加 `@` → `<server-ip>`（H5 用得到，也方便以后换域名）
2. `nslookup your-domain.example 223.5.5.5` 应返回 `<server-ip>`
3. 微信公众平台 → 开发管理 → 开发设置 → **服务器域名 → request 合法域名** 确认含 `https://your-domain.example`
4. 真机重开小程序 → 「我的 → 数据备份 → 立即同步」，应显示「已同步 · 云端版本 vN」，
   本机历史数据会自动补传（`ensureUploaded` 只跑一次）

---

## 六、大模型怎么接

### 6.1 推荐链路

```
用户提问
  → 小程序 wx.request 到自己的服务（不直连模型厂商，避免 key 落到客户端）
  → 服务端 GET /api/sync2/kb/context?code=家庭码&days=14
  → 组 prompt：system(角色+口径) + context.text + 用户问题
  → 调大模型 → 返回答案 + 引用到的数据（可选）
```

### 6.2 system prompt 建议

```text
你是「生长花园」的育儿助手。只依据下面给出的家庭记录回答，不要编造数字。
回答顺序：先给结论数字，再补一句解读；时间用「15:30」「2 小时前」这类口语。
涉及医疗判断（生长迟缓、喂养不足、黄疸等）只给参考区间与就医建议，不做诊断，
并保留「不构成医疗建议」的口径。数据里没有的，直接说没有记录。

<家庭数据>
{{context.text}}
</家庭数据>
```

### 6.3 调用示例（Node）

```js
// 服务端（建议加在你的 API 里，模型 key 只存在服务端环境变量）
const ctx = await (await fetch(
  `https://your-domain.example/api/sync2/kb/context?code=${family}&days=14`
)).json();

const messages = [
  { role: 'system', content: SYSTEM_PROMPT.replace('{{context.text}}', ctx.text) },
  { role: 'user', content: question }
];
// 再调 OpenAI / DeepSeek / 混元 等兼容接口
```

### 6.4 后续可加的检索（RAG）

数据量上来后（几千条记录），`context.text` 会变长，可以：

1. 用 `/api/sync2/export` 定期导出，把「每日聚合 + 关键事件」写成文档
2. 用 `events` 表做增量：只对新增变更生成摘要
3. 向量库只存「摘要 + 日期 + 指标」，检索到再回查 `context` 取精确数字
4. 生长百分位、疫苗排期这类**计算结果**由服务端给，别让模型算

### 6.5 隐私

- 家庭码就是钥匙，别写进 URL 日志；nginx 已建议关闭 query 记录（见 `docs/server-hardening.md`）
- 接第三方模型前，建议把 `name` 换成「宝宝」，只发月龄与指标；`context` 里的 `profile.name` 可按需置空
- 医疗类回答必须带免责声明（`context.disclaimer` 已内置）

---

## 七、部署与回滚

服务器：`/opt/babysync/`

```bash
# 本次上传的三个文件
server.py    # 同步服务（新增 key、events、export/history/timeline/kb 接口）
kb.py        # 上下文聚合（只读）
who.py       # WHO LMS 百分位

# 已做过的操作
cp -a /opt/babysync/server.py /root/server.py.bak-20261026-230102
python3 -m py_compile server.py kb.py who.py
systemctl restart babysync
systemctl is-active babysync

# 回滚
cp -a /root/server.py.bak-20261026-230102 /opt/babysync/server.py
systemctl restart babysync
```

数据库变更全部是 `CREATE TABLE IF NOT EXISTS`，不需要迁移脚本；老数据保持原样。

小程序侧改动文件：

| 文件 | 改动 |
| --- | --- |
| `utils/sync.js` | **新增**：outbox 队列、启动补推、拉取、状态 |
| `utils/datamap.js` | **新增**：本地结构 ↔ 云端记录的双向映射与 ops 生成 |
| `utils/store.js` | 每个 setter 落本地后入队；`init()` 触发同步 + 疫苗旧 key 迁移；`applyServer()` 合并云端；`listRecords()` 保留未上云的记录；护理打卡改成按天 |
| `utils/mapper.js` | 新增 `notes` 映射与随手记标题 |
| `pages/log/log.js` `.wxml` `.wxss` | 新增「随手记」入口与面板 |
| `app.wxss` | 补 `.r-ico.note/.food` 配色 |
| `utils/vaccine.js` | 导出 `LEGACY` 映射（供 store 迁移） |
| `utils/who.js` + `skills/_shared/who.js` | LMS 扩到男女童 0–60 月 + BMI + 体重-身长；`growthPct/lmsAt` 增加 sex / gestWeeks |
| `utils/growth_interpret.js` + `skills/_shared/` | 解读按性别取表，新增 BMI 与体重-身长条目 |
| `pages/grow/grow.js` | 4 处百分位调用传 `baby.gender` / `gestWeeks`；图表横轴 24 → 60 月；新增 BMI 指标与早产提示 |
| `pages/grow/grow.wxml` `.wxss` | BMI 分段按钮、矫正月龄提示、统计卡两行两列 |
| `pages/me/me.js` `.wxml` | 宝宝资料新增「出生孕周」 |
| `utils/store.js` | `getGrowth()` 派生 BMI 点集（不落库） |
| `skills/growth-skill/apis/getGrowthOverview.js` | 传 `baby.gender` |
| `pages/me/me.js` `.wxml` | 备份面板加「立即同步」、待同步条数、导出字段补全 |
| `work/sync_selftest.js` | **新增**：Mock wx 的端到端自测（36 项） |

---

## 八、验证记录

自测脚本：`node work/sync_selftest.js [baseUrl]`（每轮自动生成独立家庭码 `TSxxxxx`，不碰真实家庭）

对**线上服务** `http://<server-ip>` 跑通 38 项：

```
PASS 入队了待推 ops / 推送成功 / 队列已清空
PASS baby / growth(3 条，含体重身高头围) / vaccineStatus(3 剂) / vaccinePlan
PASS motorCheck / checks / suppLogs(1 条) / settings / feeds / foodRecs
PASS context ok / facts / daily / 月龄 / text / 生长百分位 / 疫苗待种
PASS 新设备恢复：宝宝资料、生长点、疫苗、运动里程碑、护理清单、补剂、记录
PASS 护理勾选写入 careLogs / 取消勾选删除当天 careLog
PASS 随手记已上云 / 随手记出现在记录列表
PASS 问答已保存 / 问答可回读
PASS 旧 key(v1/v3) 迁移为语义 key / 语义 key 已上云
PASS BMI 由同日体重身高派生
```

疫苗引擎另有回归：`node work/vaccine_selftest.js` → 24 项 ALL PASS（方案剂次数 24/21/9/18、
接种后注意事项、就医红线、免责声明）。

WHO 表回归：`node work/who_test.js` → 26 项全过（0–23 月女童与旧表逐点一致、男童中位点 P50、
24–60 月可算、>60 月返回 null、24 月身长→身高平滑衔接、BMI、体重-身长、早产矫正）；
`who_data/parity.py` → JS/Python 两端一致（488 LMS / 1464 百分位 / 1452 体重-身长）。

真实家庭 `YOURFAMILY` 的只读检查（未写入）：

```
GET /api/sync2/kb/context?code=YOURFAMILY&days=7
→ 王苡茉，2 个月 13 天；近 7 天喂养 40 次 / 6830 ml；最近体重 6.30kg P89
→ 最近一次记录：2026-10-26 20:45 母乳瓶喂 20 ml
→ 待种：乙肝疫苗 第 1 剂（逾期）…（另有 3 条旧版 v1/v2/v3 接种记录，未纳入排期）
```

> 说明：`YOURFAMILY` 里的疫苗记录是 H5 版用 `v1/v2/v3` 这种自增 key 存的，和小程序目录里的 `hepb-1` 不是一套编码，
> 所以 context 里单独列成「旧版接种记录」，不会误判成「没打过」。

---

## 九、本轮已补齐 / 还没做的

本轮已做（2026-10-26 晚）：

1. ✅ **随手记**：记录页新增「随手记」入口与面板（体温/便便/情绪/观察/其它 + 快捷短语），
   写入 `notes`，带类型与数值，出现在最近记录里，也进云端与 `kb/context` 的 `recent.notes`
2. ✅ **护理打卡按天**：`checks.care` 改存 `lastDone`，勾选/取消自动写删 `careLogs`（`careId@日期`），
   数据层对外仍返回 `done`，页面无改动
3. ✅ **疫苗编码统一**：客户端 `store.init()` 一次性把 `v1..v18` 折成语义 key（只补写不删除，H5 仍可读）；
   服务端 `kb.LEGACY_VACCINE` 同样折算并对同剂次去重
4. ✅ **问答历史**：新增 `qa` 表与 `POST/GET /api/sync2/qa`，导出时一并带上
5. ✅ **WHO LMS 补全**：男童 + 2–5 岁（0–60 月），体重/身高/头围三指标，男女各一套；
   生长页图表横轴同步放开到 60 月，百分位按 `baby.gender` 取表
6. ✅ **BMI-for-age + 体重-身长/身高**：BMI 作为第 4 个指标进生长页（体重与身长同日才计算）；
   体重-身长/身高进「生长解读」与 LLM 上下文
7. ✅ **早产儿矫正月龄**：宝宝资料新增「出生孕周」，<37 周按矫正月龄算百分位，2 岁后自动停止

还没做：

1. **域名/备案**（第五节）—— 备案期间 `wx.request` 无法用域名，等备案通过后配 A 记录即可
2. 向量检索（embedding + 相似度召回）：等真正接上模型那一轮再做，`qa` 与 `export` 已铺好数据基础
