// 同步层：离线队列（outbox）+ 启动时拉取 + 手动全量推送
//
// 设计取舍
// --------
// * 先写本地、再排队上云：录记录/改资料绝不因为网络失败而卡住或丢失。
// * 队列持久化在 storage（bbg_outbox），断网/杀进程后下次启动继续推。
// * ops 是「记录级」的，重复发送幂等（upsert/delete 都是覆盖写），所以失败重试安全。
// * 拉取分两条路：maybePull（首启/版本落后/隔了 10 分钟才全量，避免每次进 app 都拉）
//   与 poke（进页面/切 tab/切回前台时先轻量问一句有没有变更，有才全量，5 秒最小间隔）。
var config = require('./config.js');
var babysync = require('./babysync.js');

var OUTBOX_KEY = 'bbg_outbox';
var LAST_PULL_KEY = 'bbg_lastPullAt';
// 准实时探测的节流键：与 10 分钟的 bbg_lastPullAt 分开，两条路互不污染
var LAST_POKE_KEY = 'bbg_lastPokeAt';
var SYNCED_ONCE_KEY = 'bbg_syncedOnce';
// 上次运行的同步模式（'cloud' | 'http'），用于检测 config.SYNC_MODE 切换
var MODE_KEY = 'bbg_sync_mode';
var MAX_OUTBOX = 800;      // 队列上限：超了改为分批补推，不再直接丢最旧的
var MIN_OUTBOX = 200;      // 写盘失败后降规模重试的底线
var BATCH = 200;
var PULL_EVERY = 10 * 60 * 1000;
// 准实时探测的最小间隔：进页面/切 tab/切回前台都只打一个 changes 小请求，
// 但两次之间至少要隔这么久，避免切 tab 很勤时打出一片请求。
var POKE_MIN = 5 * 1000;

var _flushing = false;
var _timer = null;
var _booted = false;
var _lastError = '';
var _seq = 1;
var _writeFailed = false;  // 最近一次队列落盘是否失败（storage 满/不可写）

// 失败退避：推送失败后按 1s→2s→4s…递增重试（上限 60s），成功一次即重置。
// 目的：持续断网时不让每次操作都触发一轮注定失败的推送。
var _backoff = 0;
var _retryTimer = null;
var BACKOFF_BASE = 1000;
var BACKOFF_MAX = 60000;

function _readOutbox() {
  var v = wx.getStorageSync(OUTBOX_KEY);
  return Array.isArray(v) ? v : [];
}

// 同一 (key,id) 只保留最后一次操作：既能把队列压短，又不会丢最终状态
// （先删后加、连改三次都只会剩一条最终结果）
function _compact(list) {
  var last = {};
  var i, k;
  for (i = 0; i < list.length; i++) {
    if (!list[i]) continue;
    k = list[i].key + '\u0001' + (list[i].id || '');
    last[k] = i;
  }
  var out = [];
  for (i = 0; i < list.length; i++) {
    if (!list[i]) continue;
    k = list[i].key + '\u0001' + (list[i].id || '');
    if (last[k] === i) out.push(list[i]);
  }
  return out;
}

// 落盘一次；写不进去必须被感知（队列持久化不了 = 下次启动/杀进程就丢改动）
function _persist(list) {
  try {
    wx.setStorageSync(OUTBOX_KEY, list);
    _writeFailed = false;
    return true;
  } catch (e) {
    _writeFailed = true;
    _lastError = '离线队列写入失败：' + ((e && e.errMsg) || (e && e.message) || e);
    console.error('[sync] ' + _lastError + '（' + list.length + ' 条待同步操作可能丢失）');
    return false;
  }
}

// 写队列。
// 旧实现超 800 条直接 slice 掉最旧的 —— flush 是按队首（最旧）优先推送的，丢队首等于丢数据。
// 现在：先整队落盘 + 立刻分批补推（flush 每批 BATCH 条，成功即出队，队列自然缩短）；
// 只有真写不下（配额）时才从队尾裁剪，永远保住队首。
function _writeOutbox(list) {
  var c = _compact(list);
  var overflow = c.length > MAX_OUTBOX;
  if (_persist(c)) {
    if (overflow) {
      _lastError = '离线队列 ' + c.length + ' 条（上限 ' + MAX_OUTBOX + '），已转为分批补推';
      console.warn('[sync] ' + _lastError);
      schedule(0);
    }
    return true;
  }
  if (c.length > MAX_OUTBOX && _persist(c.slice(0, MAX_OUTBOX))) { schedule(0); return true; }
  if (_persist(c.slice(0, MIN_OUTBOX))) return true;
  return false;
}

function pendingCount() { return _readOutbox().length; }

// 还在队列里、尚未确认写到云端的 ops（渲染/合并时用来保护「刚录还没推上去」的数据）
function pendingOps() { return _readOutbox(); }

// 入队 + 防抖推送（一次操作只发一次请求）
function queue(ops) {
  if (!ops || !ops.length) return;
  var box = _readOutbox();
  var now = Date.now();
  for (var i = 0; i < ops.length; i++) {
    var op = ops[i];
    if (!op) continue;
    // 队列内唯一标记：推送成功后按它精确出队，避免「推送期间又有新改动」被误删
    op._q = (_seq++) + ':' + now;
    box.push(op);
  }
  _writeOutbox(box);
  // 退避等待期不再立即推送（避免断网时每次操作都打一轮失败请求）；
  // 新入队的 ops 会在退避重试触发 flush 时被一起带上（flush 每次读整个队列）
  if (_retryTimer) return;
  schedule(600);
}

// 云同步关闭时：不排队、不推送、不拉取，全部留在本机
function schedule(delay) {
  if (!babysync.enabled()) return;
  if (_timer) return;
  _timer = setTimeout(function () {
    _timer = null;
    flush();
  }, delay || 600);
}

// 推送失败后的退避重试：间隔指数递增，成功后由 flush 重置
function _scheduleRetry() {
  _backoff = _backoff ? Math.min(_backoff * 2, BACKOFF_MAX) : BACKOFF_BASE;
  if (_retryTimer) clearTimeout(_retryTimer);
  _retryTimer = setTimeout(function () {
    _retryTimer = null;
    flush();
  }, _backoff);
}

function _resetBackoff() {
  _backoff = 0;
  if (_retryTimer) { clearTimeout(_retryTimer); _retryTimer = null; }
}

// 把队列推上去；成功才出队，失败留在本地等下次
function flush() {
  if (!babysync.enabled()) return Promise.resolve(true);
  var box = _readOutbox();
  if (!box.length) return Promise.resolve(true);
  if (_flushing) { schedule(1500); return Promise.resolve(false); }
  _flushing = true;
  var batch = box.slice(0, BATCH);
  var tags = {};
  var payload = batch.map(function (op) {
    tags[op._q] = 1;
    return { key: op.key, id: op.id, op: op.op, data: op.data };
  });
  return babysync.pushOps(payload).then(function () {
    var rest = _readOutbox().filter(function (op) {
      // 老队列里没有 _q 的，按顺序丢弃已发送的那几条
      if (op && op._q !== undefined) return !tags[op._q];
      return false;
    });
    _writeOutbox(rest);
    _flushing = false;
    _lastError = '';
    _resetBackoff();
    if (_readOutbox().length) schedule(1200);
    return true;
  }).catch(function (e) {
    _flushing = false;
    _lastError = (e && e.message) || '同步失败';
    console.warn('[sync] 推送失败，已留在本地队列：' + _lastError);
    _scheduleRetry();
    return false;
  });
}

// 模式切换检测（cloud ↔ http）：两套体系的版本游标（bbg_sync_ver）互不相通，
// 切换后旧游标会被当作 changes?since= 的起点 —— 两边计数独立，旧游标很可能大于
// 新云端 ver，导致增量永远返回空、客户端误判「云端无变更」、从不拉取。
// 因此切换时必须：① 游标归零（ver=0 → 下次拉取走全量 snapshot 合并，安全）；
// ② 清除 bbg_syncedOnce，让本机数据对新云端全量补推一次（pushOps 覆盖写幂等，安全）。
// 模式记录在 bbg_sync_mode：相同模式再次启动零开销；'off' 不记录不重置
// （避免 off ↔ 其它模式来回切换造成多余重置）。
// 返回：true = 本次启动发生了模式切换并已重置。
function applyModeSwitch() {
  var mode = config.SYNC_MODE;
  if (!mode || mode === 'off') return false;
  if (wx.getStorageSync(MODE_KEY) === mode) return false;
  babysync.setVer(0);
  try { wx.removeStorageSync(SYNCED_ONCE_KEY); } catch (e) {}
  wx.setStorageSync(MODE_KEY, mode);
  console.log('[sync] 同步模式切换 → ' + mode + '：已重置版本游标并标记全量补推');
  return true;
}

// 启动一次：先处理模式切换（如有），再把上次没推完的推完，最后按需拉全量
function startup() {
  if (_booted) return;
  _booted = true;
  if (!babysync.enabled()) return;
  applyModeSwitch();
  flush().then(function () { maybePull(); });
}

function maybePull() {
  var last = parseInt(wx.getStorageSync(LAST_PULL_KEY), 10);
  if (!isFinite(last)) last = 0;
  var ver = babysync.getVer();
  // 本地已有游标且刚拉过 → 跳过；否则拉一次全量做对齐
  if (ver > 0 && (Date.now() - last) < PULL_EVERY) return Promise.resolve(false);
  return pullNow();
}

var _pulling = null;
var _poking = null;

// 增量探测：用 changes 游标只问「本地游标之后云端有没有变更」，不应用变更内容；
// 两条通道（云函数 sync / 自建服务器 server.py）都实现了 changes；
// 但客户端还没有按记录的增量合并层，这里只把 changes 当「有没有变」的开关用，
// 避免为省流量引入按记录合并的丢数据风险。
// 返回：true=有变更 / false=无变更 / null=探测失败（未知）
function _probeChanges() {
  var ver = babysync.getVer();
  if (!ver) return Promise.resolve(true); // 无游标（新设备/刚换家庭码）：必须全量
  return babysync.changes(ver).then(function (r) {
    return ((r && r.changes) || []).length > 0;
  }).catch(function (e) {
    console.warn('[sync] 变更探测失败：' + ((e && e.message) || e));
    return null;
  });
}

// 全量拉取前的探测开关：探测失败一律当成「有变更」，保守地照旧全量拉。
function _serverHasChanges() {
  return _probeChanges().then(function (r) {
    return r === null ? true : r;
  });
}

// 准实时探测（供 app.onShow / 各 tab 页 onShow 调用）：
// 先便宜地问一句云端有没有新变化，有才走全量 snapshot 并合并到本地。
// 与 maybePull 分工：maybePull 管冷启动/首启对齐（10 分钟节流），poke 管「进页面就看一眼」。
// 返回 Promise<boolean>：true = 拉到了新数据并已合并，调用方应重新渲染当前页。
// ⚠️ 任何失败都在这里被吃掉（不 reject、不弹提示），页面照常显示本地数据。
function poke() {
  try {
    // 云同步关闭时：不碰网络
    if (!babysync.enabled()) return Promise.resolve(false);
    // 已有拉取/探测在飞 → 复用同一个 Promise，切 tab 很勤时也只打一次网络
    if (_pulling) return _pulling;
    if (_poking) return _poking;
    var last = parseInt(wx.getStorageSync(LAST_POKE_KEY), 10);
    if (!isFinite(last)) last = 0;
    if (Date.now() - last < POKE_MIN) return Promise.resolve(false);
    // 先记时间再发请求：请求失败也一样占掉这一格，断网时不会被反复重试
    wx.setStorageSync(LAST_POKE_KEY, String(Date.now()));
    _poking = _probeChanges().then(function (dirty) {
      if (dirty === null) return false; // 探测失败：静默跳过，本地数据照常显示
      if (!dirty) {
        // 已确认「云端无变化」→ 记一次拉取时间：冷启动时 maybePull 的 10 分钟节流生效，
        // 不会再就同一个问题问第二遍。只在确认无变化时写，探测失败不写
        // （否则一次失败的探测会把 10 分钟节流骗过去，导致长时间不拉全量）。
        wx.setStorageSync(LAST_PULL_KEY, String(Date.now()));
        return false;                   // 云端无新变更：不打全量快照
      }
      // 已经探测过了，直接拉全量（不再重复问一次 changes）
      return _pullGuarded(_fetchSnapshot);
    }).catch(function (e) {
      console.warn('[sync] 实时探测失败：' + ((e && e.message) || e));
      return false;
    }).then(function (r) {
      _poking = null;
      return r;
    });
    return _poking;
  } catch (e) {
    // 探测只是「锦上添花」：任何异常都不能影响页面正常显示
    console.warn('[sync] 实时探测异常：' + ((e && e.message) || e));
    return Promise.resolve(false);
  }
}

// 真正的全量拉取 + 合并（调用方负责先确认「确实有变更」）
function _fetchSnapshot() {
  return babysync.snapshot().then(function (snap) {
    wx.setStorageSync(LAST_PULL_KEY, String(Date.now()));
    var data = (snap && snap.data) || {};
    try {
      require('./store.js').applyServer(data, snap && snap.ver);
    } catch (e) {
      console.warn('[sync] 合并云端数据失败', e);
    }
    return true;
  });
}

// 全量拉取统一走这里：同一时刻只跑一次（启动时的 startup() 和页面的 listRecords()
// 可能同时触发），失败只记日志不抛出。
function _pullGuarded(work) {
  if (_pulling) return _pulling;
  _pulling = work().catch(function (e) {
    _lastError = (e && e.message) || '拉取失败';
    console.warn('[sync] 拉取失败：' + _lastError);
    return false;
  }).then(function (result) {
    _pulling = null;
    return result;
  });
  return _pulling;
}

// force=true：用户主动刷新（下拉刷新 / 手动同步），跳过 changes 探针，直接拉一次全量快照。
// 为什么必须这样：changes 是「本地游标之后有没有变更」，游标已经追平时它永远返回空。
// 而本地记录可能是坏的/旧的（比如某次合并没落盘、或被旧版本写成了残缺数据），这时
// 「云端没有新变更」并不等于「本地就是对的」—— 只靠探针会出现「下拉刷新完全没反应、
// 坏数据永远修不回来」的死局（2026-12-01 线上真的踩到过）。
// 注意 mergeRecordsFromServer 是「以服务端快照重建本地记录」，所以强制拉一次本身就是修复手段。
function pullNow(force) {
  return _pullGuarded(function () {
    if (force) return _fetchSnapshot();
    return _serverHasChanges().then(function (dirty) {
      if (!dirty) {
        // 云端无新变更：跳过全量快照，只刷新拉取时间
        wx.setStorageSync(LAST_PULL_KEY, String(Date.now()));
        return false;
      }
      return _fetchSnapshot();
    });
  });
}

// 首次把本机全部数据推上云（老用户升级后用一次，保证云端不缺东西）
function ensureUploaded(buildOps) {
  if (wx.getStorageSync(SYNCED_ONCE_KEY)) return Promise.resolve(false);
  var ops = [];
  try { ops = buildOps() || []; } catch (e) { ops = []; }
  if (!ops.length) {
    wx.setStorageSync(SYNCED_ONCE_KEY, '1');
    return Promise.resolve(false);
  }
  return babysync.pushOps(ops).then(function () {
    wx.setStorageSync(SYNCED_ONCE_KEY, '1');
    return true;
  }).catch(function () { return false; });
}

function status() {
  return {
    pending: pendingCount(),
    lastPullAt: parseInt(wx.getStorageSync(LAST_PULL_KEY), 10) || 0,
    syncedOnce: !!wx.getStorageSync(SYNCED_ONCE_KEY),
    lastError: _lastError || babysync.lastError(),
    outboxBroken: _writeFailed,
    ver: babysync.getVer(),
    family: babysync.getFamily()
  };
}

// 全量上传本机数据（资料 + 生长 + 疫苗 + 打卡 + 记录）到云端
async function pushAll() {
  if (!babysync.enabled()) throw new Error('当前为本地模式');
  var store = require('./store.js');
  var ops = store.buildFullOps();
  var pushed = 0;
  for (var i = 0; i < ops.length; i += 20) {
    var chunk = ops.slice(i, i + 20);
    await babysync.pushOps(chunk);
    pushed += chunk.length;
  }
  return { total: ops.length, pushed: pushed };
}

module.exports = {
  pushAll: pushAll,
  queue: queue,
  flush: flush,
  startup: startup,
  applyModeSwitch: applyModeSwitch,
  MODE_KEY: MODE_KEY,
  maybePull: maybePull,
  pullNow: pullNow,
  poke: poke,
  POKE_MIN: POKE_MIN,
  ensureUploaded: ensureUploaded,
  pendingCount: pendingCount,
  pendingOps: pendingOps,
  status: status
};
