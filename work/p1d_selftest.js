/**
 * P1-D 家庭配置真正共享 · 纯逻辑自检（不依赖微信开发者工具，node 直接跑）
 * 覆盖：
 *   1) 疫苗方案（含追加自定义疫苗）多端按 updatedAt 仲裁共享
 *   2) 喂奶间隔按家庭隔离 + 双向同步；主题配色保持各设备独立
 *   3) 补剂/护理删除项不再在另一台手机「复活」（墓碑随 checks 整包上云）
 *   4) 旧数据兼容（没有 updatedAt / 没有 __tomb 字段）
 * 用法：node work/p1d_selftest.js
 *
 * 隔离：家庭码用随机 TEST 码（走 bbg_test_family，永不落到真实家庭），
 * 不出网（babysync.enabled 桩成 false，云端是一份内存假服务）。
 */
var path = require('path');
var ROOT = path.resolve(__dirname, '..');

var pass = 0, fail = 0;
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; console.log('  [FAIL] ' + n + ' -> ' + e); }
function eq(name, actual, expect) {
  if (String(actual) === String(expect)) ok(name + ' = ' + actual);
  else no(name, '实际 ' + actual + '，期望 ' + expect);
}
function yes(name, cond) { if (cond) ok(name); else no(name, '断言不成立'); }

/* ==================================================================
 * 假 wx：storage 可整体换（换 CUR 就等于换一台手机）
 * ================================================================== */
var CUR = {};
global.wx = {
  getStorageSync: function (k) { return Object.prototype.hasOwnProperty.call(CUR, k) ? CUR[k] : ''; },
  setStorageSync: function (k, v) { CUR[k] = v; },
  removeStorageSync: function (k) { delete CUR[k]; },
  getAppBaseInfo: function () { return { theme: 'light' }; },
  getSystemInfoSync: function () { return { theme: 'light' }; }
};

/* ==================================================================
 * 假云端：与 cloudfunctions/sync 的 KEY_MODEL 同构（kv = 整包覆盖）
 * ================================================================== */
var CLOUD = {};
var KV_KEYS = { baby: 1, vaccinePlan: 1, checks: 1, settings: 1 };
function srvApply(ops) {
  (ops || []).forEach(function (op) {
    if (!op || !op.key) return;
    var d = (op.data === undefined) ? null : JSON.parse(JSON.stringify(op.data));
    if (KV_KEYS[op.key]) {
      if (String(op.op).toLowerCase() === 'delete') delete CLOUD[op.key];
      else CLOUD[op.key] = d;
      return;
    }
    if (!Array.isArray(CLOUD[op.key])) CLOUD[op.key] = [];
    var arr = CLOUD[op.key];
    if (String(op.op).toLowerCase() === 'delete') {
      CLOUD[op.key] = arr.filter(function (x) { return !x || x.id !== op.id; });
      return;
    }
    var i = -1;
    arr.forEach(function (x, j) { if (x && x.id === op.id) i = j; });
    if (i >= 0) arr[i] = d; else arr.push(d);
  });
}
function srvSnapshot() { return { ver: 1, data: JSON.parse(JSON.stringify(CLOUD)) }; }

/* ==================================================================
 * 设备 / 模块加载
 * ================================================================== */
var STAMP = Date.now().toString(36).toUpperCase().slice(-5);
var FAM1 = 'TD1' + STAMP;   // 测试家庭 A
var FAM2 = 'TD2' + STAMP;   // 测试家庭 B（验证隔离）

function newDevice(fam) { return { kv: { 'bbg_test_family': fam } }; }
function use(d) { CUR = d.kv; }
function outbox() { return CUR['bbg_outbox'] || []; }
function pushToCloud() { srvApply(outbox()); }
function opsOf(key) { return outbox().filter(function (o) { return o && o.key === key; }); }

// 重新加载 utils 下所有模块 = 一台全新手机（模块内缓存也一起清掉）
function loadStore() {
  Object.keys(require.cache).forEach(function (k) {
    if (k.indexOf(ROOT) === 0 && k.indexOf('node_modules') < 0) delete require.cache[k];
  });
  var bs = require(path.join(ROOT, 'utils/babysync.js'));
  bs.enabled = function () { return false; };                 // 不出网：只落 outbox，不发请求
  bs.pushOps = function () { return Promise.resolve({ ok: true, ver: 1 }); };
  var store = require(path.join(ROOT, 'utils/store.js'));
  require(path.join(ROOT, 'utils/sync.js'));
  return store;
}

/* ==================================================================
 * 1. 疫苗方案：A 改方案 + 追加疫苗 → B 拉到
 * ================================================================== */
console.log('=== 1. 疫苗方案下行共享（按 updatedAt 仲裁） ===');
CLOUD = {};
var A = newDevice(FAM1); use(A);
var sA = loadStore();
sA.setVaccinePlan({ scheme: 'max', custom: ['rv1'], dates: { 'hepb-1': '2026-09-01' }, chosen: true });
var vop = opsOf('vaccinePlan').pop();
yes('A 改动后推送了 vaccinePlan', !!vop);
yes('推送对象带 updatedAt', !!(vop && vop.data && vop.data.updatedAt));
pushToCloud();

var B = newDevice(FAM1); use(B);
var sB = loadStore();
sB.applyServer(srvSnapshot().data, 1);
var pB = sB.getVaccinePlan() || {};
eq('① B 拉到云端方案 scheme', pB.scheme, 'max');
eq('① B 拉到追加疫苗 custom', (pB.custom || []).join(','), 'rv1');
eq('① B 拉到计划日期 dates', pB.dates && pB.dates['hepb-1'], '2026-09-01');

// ② B 本地是「没选过」的默认值（内存默认值被落盘）→ 采用云端
var B2 = newDevice(FAM1); use(B2);
B2.kv['bbg_vaccine_plan@' + FAM1] = { scheme: 'free', custom: [], dates: {} };
var sB2 = loadStore();
sB2.applyServer(srvSnapshot().data, 1);
eq('② B 从没选过 → 采用云端方案', sB2.getVaccinePlan().scheme, 'max');

// ③ B 本地方案更新时间更晚 → 不被云端旧方案覆盖
var B3 = newDevice(FAM1); use(B3);
B3.kv['bbg_vaccine_plan@' + FAM1] = {
  scheme: 'few', custom: [], dates: {}, chosen: true, updatedAt: Date.now() + 600000
};
var sB3 = loadStore();
sB3.applyServer(srvSnapshot().data, 1);
eq('③ B 本地更新 → 保留本机方案', sB3.getVaccinePlan().scheme, 'few');

/* ==================================================================
 * 2. 喂奶间隔：家庭隔离 + 双向同步；主题不共享
 * ================================================================== */
console.log('=== 2. 喂奶间隔按家庭隔离 / 双向同步 / 主题各设备独立 ===');
CLOUD = {};
var D = newDevice(FAM1); use(D);
var sD = loadStore();
eq('④ 无旧数据时默认 3 小时', sD.getFeedInterval(), 3);
eq('④ 首启不推 settings（不会拿默认值覆盖云端）', sD.buildAllOps().filter(function (o) { return o.key === 'settings'; }).length, 0);

// 老设备：全局 key 上的旧值一次性迁移到当前家庭
var Dm = newDevice(FAM1); use(Dm);
Dm.kv['bbg_feedInterval'] = '2.5';
var sDm = loadStore();
eq('④ 旧全局值迁移到家庭维度', sDm.getFeedInterval(), 2.5);
eq('④ 旧全局 key 保留（老版本回滚仍可读）', Dm.kv['bbg_feedInterval'], '2.5');
eq('④ 迁移不算本机修改 → 仍不推 settings', sDm.buildAllOps().filter(function (o) { return o.key === 'settings'; }).length, 0);

// 改间隔 → 推（回到 D 的存储上：store 的读写永远走当前 CUR）
use(D);
sD.setFeedInterval(4);
eq('④ 改后本机读到 4', sD.getFeedInterval(), 4);
var sop = opsOf('settings').pop();
eq('④ 推出去的 feedInterval', sop && sop.data.feedInterval, 4);
yes('④ 推送带 updatedAt', !!(sop && sop.data.updatedAt));
yes('④ 推送不含 theme', !!(sop && !('theme' in sop.data)));
yes('④ 推送不含 themeMode', !!(sop && !('themeMode' in sop.data)));

// 家庭隔离
D.kv['bbg_test_family'] = FAM2;
eq('④ 切到另一个家庭 → 默认 3（不串）', sD.getFeedInterval(), 3);
D.kv['bbg_test_family'] = FAM1;
eq('④ 切回原家庭 → 仍是 4', sD.getFeedInterval(), 4);

// 主题：本机改主题不再推 settings
sD.setTheme('leaf');
sD.setThemeMode('dark');
eq('④ 改主题不再推 settings', opsOf('settings').length, 1);
eq('④ 主题本机生效', sD.getTheme(), 'leaf');
eq('④ 明暗模式本机生效', sD.getThemeMode(), 'dark');

pushToCloud();
eq('④ 云端 settings 间隔', CLOUD.settings.feedInterval, 4);
yes('④ 云端 settings 不含 theme', !('theme' in CLOUD.settings));

// 新成员：首启不覆盖云端，拉一次就拿到家庭值
var E = newDevice(FAM1); use(E);
var sE = loadStore();
eq('④ 新设备首启默认 3', sE.getFeedInterval(), 3);
eq('④ 新设备首启不推 settings', sE.buildAllOps().filter(function (o) { return o.key === 'settings'; }).length, 0);
sE.applyServer(srvSnapshot().data, 1);
eq('④ 新设备拉到家庭间隔 4', sE.getFeedInterval(), 4);
eq('④ 拉取不算修改 → 仍不推 settings', sE.buildAllOps().filter(function (o) { return o.key === 'settings'; }).length, 0);

// 云端带 theme 也不能盖掉本机
E.kv['bbg_theme'] = 'ocean';
var snapE = srvSnapshot().data;
snapE.settings.theme = 'spring';
snapE.settings.themeMode = 'light';
sE.applyServer(snapE, 1);
eq('④ 云端 theme 不覆盖本机', sE.getTheme(), 'ocean');
eq('④ 云端 themeMode 不覆盖本机', sE.getThemeMode(), 'auto');

// 双向：A 再改 → B 拉到；B 改得更晚 → 云端旧值不回灌
use(D); sD.setFeedInterval(2); pushToCloud();
use(E); sE.applyServer(srvSnapshot().data, 1);
eq('④ 另一成员改间隔 → 本机拉到 2', sE.getFeedInterval(), 2);
sE.setFeedInterval(5);
sE.applyServer(srvSnapshot().data, 1);
eq('④ 本机更晚 → 不被云端旧值覆盖', sE.getFeedInterval(), 5);

/* ==================================================================
 * 3. 补剂 / 护理删除不再「复活」
 * ================================================================== */
console.log('=== 3. 删除项不复活（墓碑随 checks 整包上云） ===');
CLOUD = {};
var P = newDevice(FAM1); use(P);
var sP = loadStore();
sP.setChecks('supp', [
  { id: 's1', name: '维生素AD', freq: 1, lastDone: '' },
  { id: 's2', name: '铁剂', freq: 1, lastDone: '' }
]);
pushToCloud();
// A 删掉 s2
sP.setChecks('supp', [{ id: 's1', name: '维生素AD', freq: 1, lastDone: '' }]);
pushToCloud();
yes('⑤ 云端 checks 包内带上墓碑 __tomb', !!(CLOUD.checks && CLOUD.checks.__tomb &&
  CLOUD.checks.__tomb.supp && CLOUD.checks.__tomb.supp.s2));
eq('⑤ 云端补剂只剩 1 条', (CLOUD.checks.supp || []).length, 1);

// B 全新设备
var Q = newDevice(FAM1); use(Q);
var sQ = loadStore();
sQ.applyServer(srvSnapshot().data, 1);
var q = sQ.getChecks('supp') || [];
eq('⑤ B 拉到的补剂条数', q.length, 1);
yes('⑤ B 看不到 A 已删除的 s2', !q.some(function (x) { return x.id === 's2'; }));

// B 本地还留着旧快照（含 s2）→ 墓碑要能挡住
var Q2 = newDevice(FAM1); use(Q2);
Q2.kv['bbg_checks@' + FAM1] = {
  care: [], supp: [{ id: 's1', name: '维生素AD' }, { id: 's2', name: '铁剂' }]
};
var sQ2 = loadStore();
sQ2.applyServer(srvSnapshot().data, 1);
eq('⑤ B 本地旧快照里的 s2 被墓碑挡掉', (sQ2.getChecks('supp') || []).length, 1);

// B 重新添加同 id 项 → 本机正常显示，A 也能拉回来
sQ2.setChecks('supp', [
  { id: 's1', name: '维生素AD', freq: 1, lastDone: '' },
  { id: 's2', name: '铁剂', freq: 1, lastDone: '' }
]);
eq('⑤ B 重新添加后本机显示 2 条', (sQ2.getChecks('supp') || []).length, 2);
pushToCloud();
yes('⑤ 重新添加后云端墓碑里不再有 s2', !(CLOUD.checks.__tomb && CLOUD.checks.__tomb.supp &&
  CLOUD.checks.__tomb.supp.s2));
use(P);
sP.applyServer(srvSnapshot().data, 1);
eq('⑤ A 拉取后也看到重新添加的 s2', (sP.getChecks('supp') || []).length, 2);

// 护理项同理
CLOUD = {};
var H = newDevice(FAM1); use(H);
var sH = loadStore();
sH.setChecks('care', [{ id: 'c1', name: '抚触', done: false }, { id: 'c2', name: '洗澡', done: false }]);
pushToCloud();
sH.setChecks('care', [{ id: 'c1', name: '抚触', done: false }]);
pushToCloud();
var I = newDevice(FAM1); use(I);
var sI = loadStore();
sI.applyServer(srvSnapshot().data, 1);
eq('⑤ 护理删除项同样不复活', (sI.getChecks('care') || []).length, 1);

// 墓碑 90 天 TTL：过期项不进上云载荷，不膨胀
var R = newDevice(FAM1); use(R);
R.kv['bbg_tombstones@' + FAM1] = { supp: { sx: Date.now() - 91 * 24 * 3600 * 1000, sy: Date.now() } };
R.kv['bbg_checks@' + FAM1] = { supp: [{ id: 's1', name: 'AD' }] };
var sR = loadStore();
sR.setChecks('supp', [{ id: 's1', name: 'AD', freq: 1, lastDone: '' }]);
var rt = (opsOf('checks').pop().data.__tomb || {}).supp || {};
yes('⑤ 过期墓碑不上云', !('sx' in rt));
yes('⑤ 未过期墓碑仍上云', !!rt.sy);

/* ==================================================================
 * 4. 旧数据兼容：没有 updatedAt / 没有 __tomb 字段
 * ================================================================== */
console.log('=== 4. 旧数据兼容（老云端包） ===');
CLOUD = {
  vaccinePlan: { scheme: 'few', custom: [], dates: {} },                      // 无 updatedAt / chosen
  checks: { care: [{ id: 'c1', name: '抚触' }], supp: [{ id: 's1', name: 'AD' }] },  // 无 __tomb
  settings: { feedInterval: 3, theme: 'leaf', themeMode: 'dark' }             // 无 updatedAt
};
var O = newDevice(FAM1); use(O);
var sO = loadStore();
var threw = false;
try { sO.applyServer(srvSnapshot().data, 1); } catch (e) { threw = true; no('⑥ 老云端包抛错', e && e.message); }
eq('⑥ 老云端包不报错', threw, false);
eq('⑥ 本机无方案 → 采用老包方案', (sO.getVaccinePlan() || {}).scheme, 'few');
eq('⑥ 老包间隔被采用', sO.getFeedInterval(), 3);
eq('⑥ 老包 theme 不被采用', sO.getTheme(), 'spring');
yes('⑥ 本机 bbg_theme 未被写入', !O.kv['bbg_theme']);

var O2 = newDevice(FAM1); use(O2);
O2.kv['bbg_vaccine_plan@' + FAM1] = { scheme: 'max', chosen: true };   // 本机已选，但无 updatedAt
var sO2 = loadStore();
sO2.applyServer(srvSnapshot().data, 1);
eq('⑥ 双方都没有 updatedAt → 保留本机方案', sO2.getVaccinePlan().scheme, 'max');

var O3 = newDevice(FAM1); use(O3);
O3.kv['bbg_tombstones@' + FAM1] = { care: { c1: Date.now() } };
var sO3 = loadStore();
sO3.applyServer(srvSnapshot().data, 1);
eq('⑥ 老 checks 包无墓碑字段时，本机墓碑仍生效', (sO3.getChecks('care') || []).length, 0);

console.log('\n==============================================');
console.log('P1-D 自检（家庭配置共享）: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
console.log('测试家庭码: ' + FAM1 + ' / ' + FAM2 + '（随机，未触碰真实家庭）');
console.log('==============================================');
process.exit(fail ? 1 : 0);
