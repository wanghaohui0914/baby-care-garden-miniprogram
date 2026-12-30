// 数据层：偏好（全局）+ 宝宝资料/生长/打卡（按家庭码隔离）+ 记录（babysync 云端 + 本地兜底）
//
// 为什么按家庭码隔离：家庭码是数据房间号，不同家庭的宝宝资料/生长/疫苗/打卡不能互相串。
// 历史版本把这些存在全局 key（bbg_baby 等），新家庭会“继承”上一个家庭的宝宝资料；
// 现在统一存到 `bbg_baby@<家庭码>`，并做一次性迁移（迁移到升级时的当前家庭）。
var uid = require('./util').uid;
var util = require('./util');
var babysync = require('./babysync');
var mapper = require('./mapper');
var datamap = require('./datamap');
var sync = require('./sync');

var _cloudOk = false;           // 最近一次云端请求是否成功
var _scopeMigrated = false;     // 本次运行是否已执行归属迁移

function _fam() { return babysync.getFamily(); }
function _k(base) { return base + '@' + _fam(); }
function _read(key) {
  var v = wx.getStorageSync(key);
  return (v === '' || v === null || v === undefined) ? null : v;
}
function _write(key, val) { wx.setStorageSync(key, val); }

// 一次性迁移：把旧的全局资料归到「升级时的当前家庭」，之后新家庭不会再继承
function _migrateScopeOnce() {
  if (_scopeMigrated) return;
  _scopeMigrated = true;
  try {
    if (wx.getStorageSync('bbg_profile_scope_v1')) return;
    var fam = _fam();
    ['bbg_baby', 'bbg_growth', 'bbg_checks', 'bbg_vaccine', 'bbg_motor'].forEach(function (base) {
      var v = _read(base);
      if (v === null) return;
      var key = base + '@' + fam;
      if (_read(key) === null) _write(key, v);
    });
    var last = _read('bbg_lastFeedAt');
    if (last !== null && _read('bbg_lastFeedAt@' + fam) === null) {
      _write('bbg_lastFeedAt@' + fam, last);
    }
    wx.setStorageSync('bbg_profile_scope_v1', '1');
  } catch (e) {
    console.warn('[store] profile scope migrate failed', e);
  }
}

function init() {
  // 惰性：首次数据操作时才真正发起网络请求
  _migrateScopeOnce();
  _migrateFeedIntervalOnce();
  _migrateVaccineKeys();
  // 先补推上次没推完的队列，再按需拉一次云端（首启/换设备恢复）
  try { sync.startup(); } catch (e) { console.warn('[store] sync startup failed', e); }
  // 老用户第一次升级：把本机已有数据整体补推一次，保证云端不缺
  try { sync.ensureUploaded(buildAllOps); } catch (e) { console.warn('[store] initial upload failed', e); }
}

// 把 H5 时代的疫苗 key（v1..v18）折成小程序语义 key（hepb-1…），只补写不删除：
// 旧 key 还要留给 H5 版读，服务端 kb 也会做同样的折算与去重。
var _vacMigrated = false;
function _migrateVaccineKeys() {
  if (_vacMigrated) return;
  _vacMigrated = true;
  try {
    var raw = _read(_k('bbg_vaccine'));
    if (!raw || typeof raw !== 'object') return;
    var LEGACY = require('./vaccine').LEGACY || {};
    var out = {}, changed = false;
    Object.keys(raw).forEach(function (k) {
      var nk = LEGACY[k] || k;
      var v = raw[k];
      if (nk !== k) changed = true;
      if (!out[nk]) { out[nk] = v; return; }
      // 同一剂次新旧两条都有：留更早的日期（更接近真实接种日）
      if (v && out[nk] && v < out[nk]) out[nk] = v;
    });
    if (!changed) return;
    _write(_k('bbg_vaccine'), out);
    try { sync.queue(datamap.vaccineToOps({}, out)); } catch (e) {}
  } catch (e) {
    console.warn('[store] vaccine key migrate failed', e);
  }
}

function cloudReady() { return _cloudOk; }
function cloudError() { return babysync.lastError(); }

/* ============ 设备外观偏好（本机独立，不随家庭、不上云） ============
   主题跟着账号/家庭走会让一台手机换配色、另一台手机也跟着变，属于困扰而非便利，
   所以 theme / themeMode 从同步载荷里剔除（上行不再带，下行一律忽略）。 */
function getTheme() { return wx.getStorageSync('bbg_theme') || 'spring'; }
function setTheme(k) { wx.setStorageSync('bbg_theme', k); }
// 明暗模式：auto（跟随系统）/ light / dark。手动档优先，auto 时实时读系统主题。
function getThemeMode() {
  var m = wx.getStorageSync('bbg_themeMode');
  return (m === 'light' || m === 'dark') ? m : 'auto';
}
function setThemeMode(m) {
  wx.setStorageSync('bbg_themeMode', (m === 'light' || m === 'dark') ? m : 'auto');
}
// 系统当前是否深色。
// 注意：app.json 已关掉 darkmode（原生自动换肤会按 theme.json 把窗口背景写成深色，
// 手动选浅色时切页就会闪一下深色），所以这里不依赖 darkmode 开关，直接读系统字段；
// 个别客户端关掉 darkmode 后可能不回 theme 字段，用上次记录的值兜底，避免"跟随系统"忽然变浅色。
function systemDark() {
  try {
    var info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    if (info && typeof info.theme === 'string' && info.theme) {
      var d = info.theme === 'dark';
      var flag = d ? '1' : '0';
      try {
        if (wx.getStorageSync('bbg_sys_dark') !== flag) wx.setStorageSync('bbg_sys_dark', flag);
      } catch (e) {}
      return d;
    }
  } catch (e) {}
  try { return wx.getStorageSync('bbg_sys_dark') === '1'; } catch (e) { return false; }
}
// 当前实际是否为暗色（手动档直接生效，auto 跟随系统）
function getDark() {
  var mode = getThemeMode();
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return systemDark();
}
// 兼容旧调用：true/false 直接切到手动深色/浅色
function setDark(on) { setThemeMode(on ? 'dark' : 'light'); }

/* ---- 喂奶间隔：按家庭隔离 + 双向同步 ----
   原来是全局 key（bbg_feedInterval），换家庭会串；现在存 bbg_feedInterval@<家庭码>，
   updatedAt 单独存 bbg_feedIntervalAt@<家庭码>，为 0 表示「本机从没改过」。 */
var FEED_SCOPE_FLAG = 'bbg_feed_scope_v1';
var _feedMigrated = false;
// 一次性迁移：把旧的全局值搬到「升级时的当前家庭」，旧值保留（老版本回滚仍可读）
function _migrateFeedIntervalOnce() {
  if (_feedMigrated) return;
  _feedMigrated = true;
  try {
    if (wx.getStorageSync(FEED_SCOPE_FLAG)) return;
    var old = _read('bbg_feedInterval');
    if (old !== null && _read(_k('bbg_feedInterval')) === null) _write(_k('bbg_feedInterval'), old);
    wx.setStorageSync(FEED_SCOPE_FLAG, '1');
  } catch (e) { console.warn('[store] feedInterval scope migrate failed', e); }
}

function getFeedInterval() {
  _migrateFeedIntervalOnce();
  var v = parseFloat(_read(_k('bbg_feedInterval')));
  return (isFinite(v) && v > 0) ? v : 3;
}
// 本机上次改间隔的时间；0 = 本机从未改过（迁移来的旧值也算没改过）
function _feedIntervalAt() {
  var t = parseInt(_read(_k('bbg_feedIntervalAt')), 10);
  return (isFinite(t) && t > 0) ? t : 0;
}
function setFeedInterval(v) {
  _write(_k('bbg_feedInterval'), String(v));
  _write(_k('bbg_feedIntervalAt'), String(Date.now()));
  _pushSettings();
}

// settings 载荷：只带喂奶间隔（theme / themeMode 是本机外观，不参与同步）
function _settingsOp() {
  var at = _feedIntervalAt();
  // 本机从未改过就不推：否则新设备首启会用默认值 3h 把云端真值覆盖掉
  if (!at) return null;
  return datamap.kvOp('settings', { feedInterval: getFeedInterval(), updatedAt: at });
}

// 间隔改了才上推（换设备后跟着走）
function _pushSettings() {
  var op = _settingsOp();
  if (!op) return;
  try { sync.queue([op]); } catch (e) { console.warn('[store] settings sync failed', e); }
}

// 下行：云端间隔按 updatedAt 仲裁；本机没改过才被云端覆盖，改过则只有云端更新才采纳。
// 采纳不写 updatedAt：拉取不算「本机改过」，否则会被当成已修改再推回去。
function _adoptFeedInterval(s) {
  var v = parseFloat(s && s.feedInterval);
  if (!(isFinite(v) && v > 0)) return;
  var lt = _feedIntervalAt();
  var st = parseInt(s && s.updatedAt, 10);
  st = (isFinite(st) && st > 0) ? st : 0;
  if (lt && st <= lt) return;
  _write(_k('bbg_feedInterval'), String(v));
}

// 上次喂养时间：按家庭隔离；没有记录时返回 0（不再伪造“2h18m 前”）
function getLastFeedAt() {
  var v = parseInt(_read(_k('bbg_lastFeedAt')), 10);
  return (isFinite(v) && v > 0) ? v : 0;
}
function setLastFeedAt(ts) { _write(_k('bbg_lastFeedAt'), String(ts)); }

/* ============ 宝宝资料（按家庭隔离；没有则返回 null，由页面提示录入） ============ */
function getBaby() {
  var v = _read(_k('bbg_baby'));
  return (v && typeof v === 'object') ? v : null;
}
function hasBaby() { return !!getBaby(); }
function setBaby(b) {
  _write(_k('bbg_baby'), b);
  try { sync.queue([datamap.kvOp('baby', b)]); } catch (e) {}
}

/* ============ 生长数据（按家庭隔离；没有则返回空点集，不内置假数据） ============ */
function _emptyGrowth() {
  return {
    weight: { label: '体重', unit: 'kg', pts: [] },
    height: { label: '身高', unit: 'cm', pts: [] },
    head: { label: '头围', unit: 'cm', pts: [] },
    bmi: { label: 'BMI', unit: 'kg/m²', pts: [] }
  };
}
function getGrowth() {
  var v = _read(_k('bbg_growth'));
  var base = _emptyGrowth();
  if (!v || typeof v !== 'object') return base;
  ['weight', 'height', 'head'].forEach(function (k) {
    if (v[k] && Array.isArray(v[k].pts)) {
      base[k] = {
        label: v[k].label || base[k].label,
        unit: v[k].unit || base[k].unit,
        pts: v[k].pts
      };
    }
  });
  // BMI 不落库：体重和身长同一天都有记录时才折算出来，供页面/解读/同步共用
  base.bmi = _bmiMeta(base);
  return base;
}

function _bmiMeta(g) {
  var hMap = {};
  ((g.height && g.height.pts) || []).forEach(function (p) {
    if (p && p.length >= 2 && p[1] > 0) hMap[p[0]] = p[1];
  });
  var pts = [];
  ((g.weight && g.weight.pts) || []).forEach(function (p) {
    if (!p || p.length < 2) return;
    var h = hMap[p[0]];
    if (!h || !(p[1] > 0)) return;
    var v = Math.round((p[1] / Math.pow(h / 100, 2)) * 10) / 10;
    if (isFinite(v) && v > 0) pts.push([p[0], v]);
  });
  return { label: 'BMI', unit: 'kg/m²', pts: pts };
}

function setGrowth(g) {
  var prev = getGrowth();
  // 只存三个测量指标；BMI 是派生值，下次读取时现算
  _write(_k('bbg_growth'), {
    weight: g.weight || prev.weight,
    height: g.height || prev.height,
    head: g.head || prev.head
  });
  try {
    var birth = (getBaby() || {}).birth || '';
    sync.queue(datamap.growthToOps(prev, g, birth));
  } catch (e) { console.warn('[store] growth sync failed', e); }
}

/* ============ 护理/补剂打卡（按家庭隔离） ============ */
// 护理打卡按「天」存：条目上是 lastDone 日期而不是 done 布尔，
// 这样「哪天做过」能落成 careLogs 历史，给大模型用；对外仍返回 done 兼容页面。

/* ---- 删除墓碑：本机删掉的打卡项记一笔（deletedAt），合并时过滤，防止
   另一台设备的旧快照把已删除项「复活」。重新添加同 id 项会清掉墓碑。
   墓碑跟着 checks 整包上云（见 _checksPayload），不新增云端 key；90 天过期自动清理。 ---- */
var TOMB_KEY = 'bbg_tombstones';
var TOMB_TTL = 90 * 24 * 3600 * 1000;
// 墓碑塞在 checks kv 包内部的字段名（服务端 kv 是整包覆盖，逐条删除语义靠它一起走）
var TOMB_FIELD = '__tomb';

function _tombRead() {
  var v = _read(_k(TOMB_KEY));
  return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {};
}
function _tombWrite(t) { _write(_k(TOMB_KEY), t); }
function _tombMap(kind) {
  var m = _tombRead()[kind];
  return (m && typeof m === 'object') ? m : {};
}
// 清掉超过 TTL 的旧墓碑（防无限增长）；返回是否有改动
function _tombPrune(t, now) {
  var changed = false;
  Object.keys(t).forEach(function (k) {
    var m = t[k];
    if (!m || typeof m !== 'object') { delete t[k]; changed = true; return; }
    Object.keys(m).forEach(function (id) {
      if (!m[id] || now - m[id] > TOMB_TTL) { delete m[id]; changed = true; }
    });
    if (!Object.keys(m).length) { delete t[k]; changed = true; }
  });
  return changed;
}
// 记墓碑；顺带清理超过 TTL 的旧墓碑（防无限增长）
function _markDeleted(kind, removedIds) {
  if (!removedIds.length) return;
  var t = _tombRead();
  var now = Date.now();
  _tombPrune(t, now);
  var map = t[kind] || (t[kind] = {});
  removedIds.forEach(function (id) { map[id] = now; });
  _tombWrite(t);
}
// 把云端墓碑并进本机墓碑表：同一 id 取较晚的删除时间，过期项不入表
function _tombMerge(srvTomb) {
  if (!srvTomb || typeof srvTomb !== 'object') return;
  var t = _tombRead();
  var now = Date.now();
  var changed = _tombPrune(t, now);
  Object.keys(srvTomb).forEach(function (kind) {
    var sm = srvTomb[kind];
    if (!sm || typeof sm !== 'object') return;
    var m = t[kind] || (t[kind] = {});
    Object.keys(sm).forEach(function (id) {
      var at = Number(sm[id]);
      if (!at || now - at > TOMB_TTL) return;
      if (!m[id] || at > Number(m[id])) { m[id] = at; changed = true; }
    });
  });
  if (changed) _tombWrite(t);
}
// 上云用的精简墓碑表（只留未过期的 {id: deletedAt}）
function _tombCompact() {
  var t = _tombRead();
  var now = Date.now();
  var out = {};
  Object.keys(t).forEach(function (kind) {
    var m = t[kind];
    if (!m || typeof m !== 'object') return;
    var keep = {};
    Object.keys(m).forEach(function (id) {
      var at = Number(m[id]);
      if (at && now - at <= TOMB_TTL) keep[id] = at;
    });
    if (Object.keys(keep).length) out[kind] = keep;
  });
  return out;
}
// 云端包里仍列着的项 = 最后一次推送方认为它是活的（可能是另一台设备重新添加），
// 清掉本机墓碑，否则本机永远看不到它。
// 只在云端包带墓碑字段时才这么判：老版本推的包没有该字段，按「无信息」处理，
// 避免升级后第一次拉取把本机已删的项又放回来。
function _tombAlive(srvChecks) {
  var srvTomb = srvChecks && srvChecks[TOMB_FIELD];
  if (!srvTomb || typeof srvTomb !== 'object') return;
  ['care', 'supp'].forEach(function (kind) {
    var list = srvChecks[kind];
    if (!Array.isArray(list) || !list.length) return;
    var tm = srvTomb[kind] || {};
    var alive = [];
    list.forEach(function (x) { if (x && x.id && !tm[x.id]) alive.push(x.id); });
    if (alive.length) _clearTomb(kind, alive);
  });
}
// checks 上云载荷：整包 + 墓碑精简表（服务端 checks 是 kv 整包存储）。
// 墓碑表总是带上（哪怕为空）：空表也是明确语义「最后推送方认为没有删除项」，
// 另一台设备据此判断「同 id 项被重新添加」。
function _checksPayload(all) {
  var out = {};
  Object.keys(all || {}).forEach(function (k) { if (k !== TOMB_FIELD) out[k] = all[k]; });
  out[TOMB_FIELD] = _tombCompact();
  return out;
}
function _clearTomb(kind, ids) {
  var t = _tombRead();
  var m = t[kind];
  if (!m) return;
  var changed = false;
  ids.forEach(function (id) { if (m[id]) { delete m[id]; changed = true; } });
  if (changed) _tombWrite(t);
}

function _careDone(it, today) {
  if (!it) return false;
  if (it.lastDone) return it.lastDone === today;
  // 老数据只有 done:true，没有日期：当作今天做过（保持用户看到的勾选状态）
  return it.done === true;
}

function getChecks(kind) {
  var all = _read(_k('bbg_checks')) || {};
  var list = all[kind] || null;
  if (kind !== 'care' && kind !== 'supp') return list;
  // 墓碑过滤：本地已删除的项即使被旧快照写回 storage，也不对页面露出
  var tomb = _tombMap(kind);
  var hasTomb = Object.keys(tomb).length > 0;
  if (kind !== 'care' || !Array.isArray(list)) {
    return hasTomb && Array.isArray(list)
      ? list.filter(function (it) { return it && it.id && !tomb[it.id]; })
      : list;
  }
  var today = util.todayStr();
  return list
    .filter(function (it) { return it && it.id && !tomb[it.id]; })
    .map(function (it) {
      var o = {};
      for (var k in it) if (Object.prototype.hasOwnProperty.call(it, k)) o[k] = it[k];
      o.done = _careDone(it, today);
      return o;
    });
}

// 墓碑记账：本机删掉的项记一笔，重新出现的项清掉墓碑（care/supp 两个分支共用）
function _tombSync(kind, prevItems, nextItems) {
  var nextIds = {};
  (nextItems || []).forEach(function (it) { if (it && it.id) nextIds[it.id] = 1; });
  var removed = (prevItems || []).filter(function (it) {
    return it && it.id && !nextIds[it.id];
  }).map(function (it) { return it.id; });
  _markDeleted(kind, removed);
  _clearTomb(kind, Object.keys(nextIds));
}

function setChecks(kind, items) {
  var all = _read(_k('bbg_checks')) || {};
  var prevItems = all[kind] || null;
  var today = util.todayStr();
  var logOps = [];

  if (kind === 'care') {
    // done（页面语义）→ lastDone（存储语义，带日期）
    var prevMap = {};
    (prevItems || []).forEach(function (it) { if (it && it.id) prevMap[it.id] = it; });
    var nextItems = (items || []).map(function (it) {
      var o = {};
      for (var k in it) if (Object.prototype.hasOwnProperty.call(it, k) && k !== 'done') o[k] = it[k];
      var done = it.done === true;
      var wasDone = _careDone(prevMap[it.id], today);
      if (done) {
        o.lastDone = today;
        if (!wasDone) {
          logOps.push({ key: 'careLogs', id: it.id + '@' + today, op: 'upsert',
                        data: { id: it.id + '@' + today, careId: it.id, date: today,
                                ts: Date.now(), name: it.name || '' } });
        }
      } else {
        o.lastDone = '';
        if (wasDone) {
          logOps.push({ key: 'careLogs', id: it.id + '@' + today, op: 'delete', data: null });
        }
      }
      return o;
    });
    all[kind] = nextItems;
    _tombSync(kind, prevItems, nextItems);
    _write(_k('bbg_checks'), all);
    try {
      // 清单项（名称/间隔）放在 checks 整体里同步，不写 careItems/suppItems：
      // 那两个 key 是 H5 版的命名空间，同名 id 可能是另一种项目（如 H5 的 c1=洗脸），
      // 混写会把 H5 的项目名改掉。补充记录（哪天吃了什么/哪天做过护理）另走 suppLogs / careLogs。
      sync.queue([datamap.kvOp('checks', _checksPayload(all))].concat(logOps));
    } catch (e) { console.warn('[store] checks sync failed', e); }
    return;
  }

  all[kind] = items;
  _tombSync(kind, prevItems, items);
  _write(_k('bbg_checks'), all);
  try {
    var ops = [datamap.kvOp('checks', _checksPayload(all))];
    if (kind === 'supp') ops = ops.concat(datamap.suppLogOps(prevItems, items));
    sync.queue(ops);
  } catch (e) { console.warn('[store] checks sync failed', e); }
}

/* ============ 疫苗 / 运动发育（按家庭隔离） ============ */
function getVaccine() { return _read(_k('bbg_vaccine')) || {}; }
function setVaccine(map) {
  var prev = getVaccine();
  _write(_k('bbg_vaccine'), map);
  try { sync.queue(datamap.vaccineToOps(prev, map)); } catch (e) {}
}
function getMotor() { return _read(_k('bbg_motor')) || {}; }
function setMotor(map) {
  var prev = getMotor();
  _write(_k('bbg_motor'), map);
  try { sync.queue(datamap.motorToOps(prev, map)); } catch (e) {}
}

/* ============ 疫苗方案（按家庭隔离） ============
   { scheme: 'free'|'few'|'max'|'custom', custom: [疫苗 id], dates: { 剂次key: 'YYYY-MM-DD' } } */
function getVaccinePlan() {
  var v = _read(_k('bbg_vaccine_plan'));
  return (v && typeof v === 'object') ? v : null;
}
function setVaccinePlan(plan) {
  var val = plan || {};
  // 落盘即打时间戳：多端合并时按它取新（旧数据没有这个字段按 0 处理）
  val.updatedAt = Date.now();
  _write(_k('bbg_vaccine_plan'), val);
  try { sync.queue([datamap.kvOp('vaccinePlan', val)]); } catch (e) {}
}

// 方案仲裁：云端是否应该覆盖本机。
// 1) 本机没方案 → 采纳云端；
// 2) 本机方案不是用户选的（chosen 不为 true，只是内存默认值被落盘）→ 采纳云端，
//    否则会把「从没选过」当成「选了免费基础」推给全家；
// 3) 两边都是真方案 → updatedAt 大的胜（旧数据没有 updatedAt 视为 0）。
function _planAt(p) {
  var t = p && parseInt(p.updatedAt, 10);
  return (isFinite(t) && t > 0) ? t : 0;
}
function _srvPlanWins(srv, loc) {
  if (!srv || typeof srv !== 'object') return false;
  if (!loc || typeof loc !== 'object') return true;
  if (loc.chosen !== true) return true;
  return _planAt(srv) > _planAt(loc);
}

// 当天是否已经弹过接种提醒（存日期，避免同一天重复弹）
function getVaccineRemind() { return _read(_k('bbg_vaccine_remind')) || ''; }
function setVaccineRemind(dateStr) { _write(_k('bbg_vaccine_remind'), dateStr || ''); }

// 入园查验的长期提醒：记已弹过的节点 {g180:'2026-05-01', ...}，每个节点一辈子只弹一次
function getVaccineGate() {
  var v = _read(_k('bbg_vaccine_gate'));
  return (v && typeof v === 'object') ? v : {};
}
function setVaccineGate(map) { _write(_k('bbg_vaccine_gate'), map || {}); }

/* ============ 记录（babysync 云端 + 本地双轨） ============ */
// 记录列表在内存里缓存 1s：避免一次页面渲染里多次 getStorageSync 大数组；
// 其它运行环境（如本地脚本）直接写 bbg_records 时，最多 1s 后自动失效。
var _recCache = null;
var _recCacheAt = 0;
function _localRecords() {
  if (_recCache && Date.now() - _recCacheAt < 1000) return _recCache;
  _recCache = wx.getStorageSync('bbg_records') || [];
  _recCacheAt = Date.now();
  _refreshDerivedText(_recCache);
  return _recCache;
}

// 标题/副标题是派生字段：展示文案改版后，老记录里存着的旧文案要跟着重算，
// 否则「母乳 · 双侧」还在用旧版只写总时长的副标题（云端下发的记录本来就重算，本地存量补一次）
function _refreshDerivedText(list) {
  (list || []).forEach(function (r) {
    if (!r || r.type !== 'feed' || r.kind !== 'breast') return;
    if (!((r.durL || 0) > 0 && (r.durR || 0) > 0)) return;
    var bs = mapper.buildTitleSub(r);
    r.title = bs.title; r.sub = bs.sub;
  });
}
function _saveLocalRecords(list) {
  _recCache = list;
  _recCacheAt = Date.now();
  wx.setStorageSync('bbg_records', list);
}
function listRecordsLocal() { return _localRecords(); }
function clearRecords() { _saveLocalRecords([]); }

// 切换家庭时清理“运行时数据”（记录缓存、进行中的计时），资料按家庭命名空间保留，切回可恢复
function resetFamilyRuntime() {
  _saveLocalRecords([]);
  try { wx.removeStorageSync('bbg_sleepState'); } catch (e) {}
  try { wx.removeStorageSync('bbg_feedTimer'); } catch (e) {}
}

// 把 babysync 全量数据转成小程序记录列表（按时间倒序）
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
  (data.careLogs || []).forEach(function (r) {
    var m = mapper.fromSync('careLogs', r);
    if (m) out.push(m);
  });
  var suppNames = {};
  try {
    (getChecks('supp') || []).forEach(function (it) { if (it && it.id) suppNames[it.id] = it.name || ''; });
  } catch (e) {}
  (data.suppLogs || []).forEach(function (r) {
    var row = Object.assign({}, r);
    if (!row.name && row.suppId && suppNames[row.suppId]) row.name = suppNames[row.suppId];
    var m = mapper.fromSync('suppLogs', row);
    if (m) out.push(m);
  });
  (data.notes || []).forEach(function (r) {
    var m = mapper.fromSync('notes', r);
    if (m) out.push(m);
  });
  out.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  return out;
}

// 把云端快照里的记录合并进本地（保护还没推上去的本地记录）
function mergeRecordsFromServer(data) {
  var synced = _recordsFromCloud(data || {});
  if (!synced.length) return false;
  // 还在本地队列里、没确认上云的记录不能被快照覆盖掉
  var pendingIds = {};
  sync.pendingOps().forEach(function (op) {
    if (op && op.id && op.op !== 'delete') pendingIds[op.id] = 1;
  });
  var have = {};
  synced.forEach(function (r) { have[r.id] = 1; });
  _localRecords().forEach(function (r) {
    if (pendingIds[r.id] && !have[r.id]) { synced.push(r); have[r.id] = 1; }
  });
  synced.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  _saveLocalRecords(synced);
  return true;
}

// 记录读取：本地优先。
// 本地有数据且 10 分钟内拉过一次 → 直接返回，不碰网络（首屏不再等请求）；
// 否则最多拉一次快照，合并后再返回。
var PULL_TTL = 10 * 60 * 1000;
async function listRecords() {
  // 本地模式：不碰网络，直接用本机记录（避免每次进页面都打一条失败日志）
  if (babysync.enabled && !babysync.enabled()) {
    _cloudOk = false;
    return _localRecords();
  }
  var local = _localRecords();
  var last = parseInt(wx.getStorageSync('bbg_lastPullAt'), 10) || 0;
  if (local.length && (Date.now() - last) < PULL_TTL) {
    _cloudOk = true;
    return local;
  }
  try {
    await sync.maybePull();
    _cloudOk = true;
  } catch (e) {
    console.warn('[babysync] 拉取失败，回退本地：' + (e && e.message ? e.message : e), e);
    _cloudOk = false;
  }
  return _localRecords();
}

function _dateOf(ts) {
  var d = new Date(ts || Date.now());
  return d.getFullYear() + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

// keepOrder=true：按时间归位（撤销删除/导入备份时用，避免旧记录插到列表最前面）
async function addRecord(rec, keepOrder) {
  rec.id = rec.id || uid();
  rec.t = rec.t || Date.now();
  rec.date = rec.date || _dateOf(rec.t);
  if (!rec.title || !rec.sub) {
    var bs = mapper.buildTitleSub(rec);
    rec.title = bs.title; rec.sub = bs.sub;
  }
  var local = _localRecords();
  if (keepOrder) {
    local.push(rec);
    local.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  } else {
    local.unshift(rec);
  }
  _saveLocalRecords(local);
  try {
    var m = mapper.toSync(rec);
    // 走离线队列：断网也不丢，下次启动继续推
    sync.queue([{ key: m.key, id: rec.id, op: 'upsert', data: m.rec }]);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 写入失败', e);
    _cloudOk = false;
  }
  return rec;
}

async function removeRecord(id) {
  var removed = null;
  var local = _localRecords();
  var idx = -1;
  local.forEach(function (r, i) { if (r.id === id) idx = i; });
  if (idx >= 0) {
    removed = local.splice(idx, 1)[0];
    _saveLocalRecords(local);
  }
  try {
    var m = removed ? mapper.toSync(removed) : { key: 'feeds', rec: null };
    sync.queue([{ key: m.key, id: id, op: 'delete', data: null }]);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 删除失败', e);
    _cloudOk = false;
  }
  return removed;
}

// 修改一条记录：patch 覆盖到原记录上，时间改了就重算 date，标题/副标题跟着重算
// （否则列表里还显示旧数字）。换记录域（如喂奶 → 辅食）时先删旧键再写新键，避免云端两边都有。
async function updateRecord(id, patch) {
  var local = _localRecords();
  var idx = -1;
  local.forEach(function (r, i) { if (r.id === id) idx = i; });
  if (idx < 0) return null;
  var prev = local[idx];
  var rec = {};
  var k;
  for (k in prev) if (Object.prototype.hasOwnProperty.call(prev, k)) rec[k] = prev[k];
  for (k in (patch || {})) if (Object.prototype.hasOwnProperty.call(patch, k)) rec[k] = patch[k];
  rec.id = id;
  rec.t = rec.t || prev.t || Date.now();
  rec.date = _dateOf(rec.t);
  var bs = mapper.buildTitleSub(rec);
  rec.title = bs.title; rec.sub = bs.sub;
  local[idx] = rec;
  local.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  _saveLocalRecords(local);
  try {
    var m = mapper.toSync(rec);
    var pm = mapper.toSync(prev);
    var ops = [];
    if (pm.key !== m.key) ops.push({ key: pm.key, id: id, op: 'delete', data: null });
    ops.push({ key: m.key, id: id, op: 'upsert', data: m.rec });
    sync.queue(ops);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 更新失败', e);
    _cloudOk = false;
  }
  return rec;
}

// 撤销删除：把记录按原时间放回列表（addRecord 会补回 title/sub 并重新入同步队列）
async function restoreRecord(rec) {
  if (!rec || !rec.id) return null;
  return await addRecord(rec, true);
}

// 导入备份（换手机 / 清缓存后恢复用）
// mode = 'merge'  ：保留本机，只补进本机没有的记录，资料缺的才填
// mode = 'replace'：清掉本机记录，整体换成备份里的
// 两条路都走 addRecord / sync.queue，所以云端也会跟着收到，不会「本机有、云端没」
async function importBackup(data, mode) {
  if (!data || typeof data !== 'object') throw new Error('备份格式不正确');
  var incoming = (Array.isArray(data.records) ? data.records : []).filter(function (r) {
    return r && r.id && isFinite(Number(r.t));
  });
  if (!incoming.length) throw new Error('备份里没有可导入的记录');

  var replace = mode === 'replace';
  var local = _localRecords();
  var have = {};
  local.forEach(function (r) { have[r.id] = 1; });

  if (replace) {
    // 本机有、备份里没有的：入队删除，避免云端还留着旧数据
    var inIds = {};
    incoming.forEach(function (r) { inIds[r.id] = 1; });
    var delOps = [];
    local.forEach(function (r) {
      if (!inIds[r.id]) {
        var m = mapper.toSync(r);
        delOps.push({ key: m.key, id: r.id, op: 'delete', data: null });
      }
    });
    if (delOps.length) sync.queue(delOps);
    _saveLocalRecords([]);
    have = {};
  }

  var added = 0;
  for (var i = 0; i < incoming.length; i++) {
    if (have[incoming[i].id]) continue;
    await addRecord(incoming[i], true);   // keepOrder：按时间归位，不插到列表最前
    added++;
  }

  // 宝宝资料 / 生长 / 疫苗 / 打卡：覆盖模式直接写，合并模式只补空缺
  function has(v) {
    if (!v) return false;
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === 'object') return Object.keys(v).length > 0;
    return true;
  }
  function apply(key, val, setter) {
    if (!has(val)) return;
    if (!replace && has(getters[key]())) return;
    try { setter(val); } catch (e) { console.warn('[store] 导入 ' + key + ' 失败', e); }
  }
  var getters = {
    baby: getBaby, growth: getGrowth, vaccine: getVaccine,
    motor: getMotor, plan: getVaccinePlan
  };
  apply('baby', data.baby, setBaby);
  apply('growth', data.growth, setGrowth);
  apply('vaccine', data.vaccine, setVaccine);
  apply('motor', data.motor, setMotor);
  apply('plan', data.vaccinePlan, setVaccinePlan);
  if (data.checks && typeof data.checks === 'object') {
    ['care', 'supp'].forEach(function (kind) {
      if (!data.checks[kind]) return;
      if (!replace && getChecks(kind)) return;
      try { setChecks(kind, data.checks[kind]); } catch (e) { console.warn('[store] 导入打卡失败', e); }
    });
  }
  return added;
}

// 清空全部记录（喂养/睡眠/尿布/辅食），保留宝宝资料/生长/打卡；返回删除条数
async function clearAllRecords() {
  var list = await listRecords();
  _saveLocalRecords([]);
  try {
    var ops = list.map(function (r) {
      var m = mapper.toSync(r);
      return { key: m.key, id: r.id, op: 'delete', data: null };
    });
    if (ops.length) sync.queue(ops);
    _cloudOk = true;
  } catch (e) {
    console.warn('babysync 清空失败', e);
    _cloudOk = false;
  }
  return list.length;
}

/* ============ 云端快照 → 本地（首启 / 换设备恢复） ============ */
// 合并策略：云端优先，本地独有的补上（本地独有的会被队列推上去，不丢）
function _unionList(local, server, idOf) {
  var out = [], seen = {};
  (server || []).forEach(function (x) {
    var id = idOf(x);
    if (!id || seen[id]) return;
    seen[id] = 1;
    out.push(x);
  });
  (local || []).forEach(function (x) {
    var id = idOf(x);
    if (!id || seen[id]) return;
    seen[id] = 1;
    out.push(x);
  });
  return out;
}

// 还在离线队列里的生长记录（没确认上云）：这些天的本地值绝不能被快照覆盖
function _pendingGrowthDays() {
  var days = {};
  try {
    sync.pendingOps().forEach(function (op) {
      if (op && op.key === 'growth' && op.op !== 'delete' &&
          op.id && op.id.indexOf('g') === 0) {
        var off = parseInt(op.id.slice(1), 10);
        if (isFinite(off)) days[off] = 1;
      }
    });
  } catch (e) {}
  return days;
}

// 同日冲突留档：合并中被覆盖掉的值记到 bbg_growthHistory（本地/云端都留线索，不直接丢）。
// 注意：云端生长记录的 ts 是「测量日期」而非写入时间，没有写入时间戳就无法做
// 「按更新时间取最新」的仲裁，所以未推送的本地修改优先、其余云端优先（与 H5 口径一致），
// 被覆盖的值全部进历史留档可查。
var GROWTH_HIST_KEY = 'bbg_growthHistory';
var GROWTH_HIST_MAX = 100;
function _saveGrowthConflicts(conflicts) {
  if (!conflicts || !conflicts.length) return;
  var list = _read(_k(GROWTH_HIST_KEY));
  if (!Array.isArray(list)) list = [];
  var birth = (getBaby() || {}).birth || '';
  conflicts.forEach(function (c) {
    list.push({ k: c.kind, off: c.off, date: datamap.dateOf(birth, c.off) || '',
                won: c.won, lost: c.lost, src: c.src, at: Date.now() });
  });
  if (list.length > GROWTH_HIST_MAX) list = list.slice(list.length - GROWTH_HIST_MAX);
  _write(_k(GROWTH_HIST_KEY), list);
}

function applyServer(data, ver) {
  data = data || {};
  if (typeof ver === 'number') babysync.setVer(ver);

  // 宝宝资料：本地没有才用云端的（本地刚改过的已经在上行队列里）
  var baby = getBaby();
  var srvBaby = data.baby;
  if (srvBaby && typeof srvBaby === 'object' && srvBaby.birth) {
    if (!baby || !baby.birth) {
      _write(_k('bbg_baby'), srvBaby);
      baby = srvBaby;
    }
  }
  var birth = (baby && baby.birth) || (srvBaby && srvBaby.birth) || '';

  if (data.growth && data.growth.length) {
    var srvGrowth = datamap.growthFromRecords(data.growth, birth);
    var mg = datamap.mergeGrowthEx(getGrowth(), srvGrowth, _pendingGrowthDays());
    _write(_k('bbg_growth'), mg.merged);
    _saveGrowthConflicts(mg.conflicts);
  }

  if (data.vaccineStatus && data.vaccineStatus.length) {
    var lv = getVaccine();
    var sv = datamap.vaccineFromRecords(data.vaccineStatus);
    var vc = require('./vaccine');
    var mv = {};
    // 逐字段合并：日期以云端为准；门诊/批号/反应谁有就留谁的
    // （另一台设备离线补录的批号，不该被一条只有日期的云端记录抹掉）
    Object.keys(sv).forEach(function (k) {
      var s = vc.doseOf(sv[k]), l = vc.doseOf(lv[k]);
      mv[k] = vc.packDose({
        date: s.date || l.date,
        clinic: s.clinic || l.clinic,
        batch: s.batch || l.batch,
        note: s.note || l.note
      });
    });
    Object.keys(lv).forEach(function (k) { if (!mv[k]) mv[k] = lv[k]; });
    _write(_k('bbg_vaccine'), mv);
  }

  if (data.vaccinePlan && typeof data.vaccinePlan === 'object' &&
      Object.keys(data.vaccinePlan).length) {
    if (_srvPlanWins(data.vaccinePlan, getVaccinePlan())) {
      _write(_k('bbg_vaccine_plan'), data.vaccinePlan);
    }
  }

  if (data.motorCheck && typeof data.motorCheck === 'object') {
    var lm = getMotor(), sm = datamap.motorFromRecords(data.motorCheck), mm = {};
    Object.keys(sm).forEach(function (k) { mm[k] = sm[k]; });
    Object.keys(lm).forEach(function (k) { if (!mm[k]) mm[k] = lm[k]; });
    _write(_k('bbg_motor'), mm);
  }

  if (data.checks && typeof data.checks === 'object') {
    // 云端墓碑先并进本机墓碑表，再按墓碑过滤后做并集
    _tombMerge(data.checks[TOMB_FIELD]);
    _tombAlive(data.checks);
    var local = _read(_k('bbg_checks')) || {};
    var merged = {};
    ['care', 'supp'].forEach(function (kind) {
      // 墓碑过滤：本机（或本机曾）删除的项不并回来，防止另一台设备的旧快照把删除项复活
      var tomb = _tombMap(kind);
      function alive(x) { return x && x.id && !tomb[x.id]; }
      var srvList = (data.checks[kind] || []).filter(alive);
      var locList = (local[kind] || []).filter(alive);
      merged[kind] = _unionList(locList, srvList, function (x) { return x && x.id; });
    });
    _write(_k('bbg_checks'), merged);
  } else {
    // 老数据：云端只有 careItems/suppItems，没有 checks 整体状态
    var cur = _read(_k('bbg_checks')) || {};
    var careItems = datamap.itemsFromRecords(data.careItems);
    var suppItems = datamap.itemsFromRecords(data.suppItems);
    if (careItems.length && !(cur.care || []).length) {
      cur.care = careItems.map(function (x) {
        return { id: x.id, name: x.name, done: false };
      });
    }
    if (suppItems.length && !(cur.supp || []).length) {
      cur.supp = suppItems.map(function (x) {
        var f = parseInt(x.freq, 10);
        return { id: x.id, name: x.name, freq: isFinite(f) && f > 0 ? f : 1,
                 lastDone: x.lastDone || '' };
      });
    }
    if (Object.keys(cur).length) _write(_k('bbg_checks'), cur);
  }

  if (data.settings && typeof data.settings === 'object') {
    // 只采用喂奶间隔；theme / themeMode 是本机外观偏好，云端里的旧值一律忽略
    _adoptFeedInterval(data.settings);
  }

  // 记录也在这里合并：后台拉取（sync.pullNow）和页面主动刷新走同一条路径
  mergeRecordsFromServer(data);
}

// 把当前本机全部数据折成 ops（首次升级补推 / 手动备份用）
function localRecordOps() {
  return _localRecords().map(function (r) {
    var m = mapper.toSync(r);
    return { key: m.key, id: m.rec.id, op: 'upsert', data: m.rec };
  });
}

function buildFullOps() {
  return localRecordOps().concat(buildAllOps());
}

function buildAllOps() {
  var ops = [];
  var baby = getBaby();
  if (baby) ops.push(datamap.kvOp('baby', baby));
  var birth = (baby || {}).birth || '';
  ops = ops.concat(datamap.growthToOps(null, getGrowth(), birth));

  var checks = _read(_k('bbg_checks')) || {};
  if (checks.care || checks.supp) ops.push(datamap.kvOp('checks', _checksPayload(checks)));
  if (checks.supp && checks.supp.length) {
    ops = ops.concat(datamap.suppLogOps(null, checks.supp));
  }

  ops = ops.concat(datamap.vaccineToOps(null, getVaccine()));

  var plan = getVaccinePlan();
  if (plan) ops.push(datamap.kvOp('vaccinePlan', plan));

  ops = ops.concat(datamap.motorToOps(null, getMotor()));

  var sOp = _settingsOp();
  if (sOp) ops.push(sOp);
  return ops;
}

function familyCode() { return _fam(); }

module.exports = {
  familyCode: familyCode,
  init: init,
  cloudReady: cloudReady, cloudError: cloudError,
  getTheme: getTheme, setTheme: setTheme,
  getDark: getDark, setDark: setDark,
  getThemeMode: getThemeMode, setThemeMode: setThemeMode, systemDark: systemDark,
  getFeedInterval: getFeedInterval, setFeedInterval: setFeedInterval,
  getLastFeedAt: getLastFeedAt, setLastFeedAt: setLastFeedAt,
  getBaby: getBaby, hasBaby: hasBaby, setBaby: setBaby,
  getGrowth: getGrowth, setGrowth: setGrowth,
  getChecks: getChecks, setChecks: setChecks,
  getVaccine: getVaccine, setVaccine: setVaccine,
  getMotor: getMotor, setMotor: setMotor,
  getVaccinePlan: getVaccinePlan, setVaccinePlan: setVaccinePlan,
  getVaccineRemind: getVaccineRemind, setVaccineRemind: setVaccineRemind,
  getVaccineGate: getVaccineGate, setVaccineGate: setVaccineGate,
  listRecords: listRecords, listRecordsLocal: listRecordsLocal,
  addRecord: addRecord, removeRecord: removeRecord,
  updateRecord: updateRecord, restoreRecord: restoreRecord, importBackup: importBackup,
  clearRecords: clearRecords, clearAllRecords: clearAllRecords,
  resetFamilyRuntime: resetFamilyRuntime,
  // 云端合并 / 全量推送
  applyServer: applyServer, buildAllOps: buildAllOps,
  localRecordOps: localRecordOps, buildFullOps: buildFullOps
};
