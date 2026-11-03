/**
 * P1-B 四项体验优化 · 纯逻辑自检（不依赖微信开发者工具，node 直接跑）
 * 覆盖：
 *   1) 首页信息降噪：折叠状态读写 / 折叠区渲染条件（静态）
 *   2) 两套录入面板统一：utils/record-save.js 的防重复提交、成功、失败、日期时间
 *   3) 花园页加载失败提示：loadData / _recordsForReview / retryLoad 的失败与恢复
 *   4) 曲线配色与文案修正（静态检查）
 * 用法：node work/p1b_selftest.js
 */
var fs = require('fs');
var path = require('path');

var pass = 0, fail = 0;
function ok(n) { pass++; console.log('  [PASS] ' + n); }
function no(n, e) { fail++; console.log('  [FAIL] ' + n + ' -> ' + e); }
function eq(name, actual, expect) {
  if (String(actual) === String(expect)) ok(name + ' = ' + actual);
  else no(name, '实际 ' + actual + '，期望 ' + expect);
}
function yes(name, cond) { if (cond) ok(name); else no(name, '断言不成立'); }

/* ==================================================================
 * 极简 wx / Page 桩：让页面 JS 能在 node 里被 require 并跑纯逻辑
 * ================================================================== */
var KV = {};
global.wx = {
  getStorageSync: function (k) { return KV[k]; },
  setStorageSync: function (k, v) { KV[k] = v; },
  removeStorageSync: function (k) { delete KV[k]; },
  getWindowInfo: function () { return { statusBarHeight: 20, pixelRatio: 2 }; },
  getSystemInfoSync: function () { return { statusBarHeight: 20, pixelRatio: 2 }; },
  setBackgroundColor: function () {}, setTabBarStyle: function () {}, setTabBarItem: function () {},
  vibrateShort: function () {}, showToast: function () {}, switchTab: function () {},
  showModal: function () {}, makePhoneCall: function () {}, stopPullDownRefresh: function () {}
};
var captured = {};
global.Page = function (obj) { captured.last = obj; };
global.getApp = function () { return {}; };

var ROOT = path.join(__dirname, '..');
function read(rel) { return fs.readFileSync(path.join(ROOT, rel), 'utf8'); }

// 用页面对象造一个可跑的假页面（data 深拷贝 + setData/toast 桩）
function makePage(obj) {
  var p = Object.create(obj);
  p.data = JSON.parse(JSON.stringify(obj.data));
  p._toasts = [];
  p.setData = function (o) {
    var k;
    for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) p.data[k] = o[k];
  };
  p.toast = function (m) { p._toasts.push(m); };
  return p;
}

var rs = require('../utils/record-save.js');
var util = require('../utils/util.js');

console.log('=== 2. 录入面板统一：日期时间口径 ===');
var ts = rs.resolveTs('2026-03-05', '08:30');
var d = new Date(ts);
eq('resolveTs 落在指定日期', util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate()), '03-05');
eq('resolveTs 小时', d.getHours(), 8);
eq('resolveTs 分钟', d.getMinutes(), 30);
yes('resolveTs 秒归零', d.getSeconds() === 0 && d.getMilliseconds() === 0);
eq('dateOf 回推日期', rs.dateOf(ts), '2026-03-05');
yes('nowHM 形如 HH:MM', /^\d{2}:\d{2}$/.test(rs.nowHM()));
// 补录「前天」不能被猜成今天
var dayBefore = util.addDays(util.todayStr(), -2);
eq('补录前天不会被算成今天', rs.dateOf(rs.resolveTs(dayBefore, '23:10')), dayBefore);
// 时间为空时回落到此刻
var nowTs = rs.resolveTs(util.todayStr(), '');
yes('时间为空时回落到此刻', Math.abs(nowTs - Date.now()) < 120000);

console.log('=== 2. 录入面板统一：防重复提交 / 成功 / 失败 ===');
// 闸门
var g1 = { data: { saveState: 'idle' } };
var g2 = { data: { saveState: 'loading' } };
var g3 = { data: { saveState: 'success' } };
eq('idle 可保存', rs.busy(g1), false);
eq('loading 拦下', rs.busy(g2), true);
eq('success 拦下', rs.busy(g3), true);

// 连点两次只存一条
var persistCount = 0;
var pDouble = {
  data: { saveState: 'idle', sheetType: 'feed' },
  setData: function (o) { for (var k in o) this.data[k] = o[k]; },
  toast: function () {}
};
rs.submit(pDouble, {
  validate: function () { return { type: 'feed' }; },
  persist: function () { persistCount++; return new Promise(function (r) { setTimeout(r, 120); }); },
  ok: function () { return '已记录'; }
});
rs.submit(pDouble, {
  validate: function () { return { type: 'feed' }; },
  persist: function () { persistCount++; return Promise.resolve({}); },
  ok: function () { return '已记录'; }
});
eq('连点两次只真正写入一次', persistCount, 1);

// 成功流程
var afterRan = 0;
var pOk = {
  data: { saveState: 'idle', sheetType: 'feed', editing: true },
  _editId: 'r1',
  setData: function (o) { for (var k in o) this.data[k] = o[k]; },
  toast: function (m) { this._msg = m; }
};
(async function () {
  var ret = await rs.submit(pOk, {
    validate: function () { return { type: 'feed' }; },
    persist: function () { return Promise.resolve({ title: '母乳亲喂' }); },
    ok: function (saved, editing) { return (editing ? '已更新 ' : '已记录 ') + '母乳亲喂'; },
    after: function () { afterRan++; }
  });
  eq('成功返回 true', ret, true);
  eq('成功态：按钮走 success', pOk.data.saveState, 'success');
  await new Promise(function (r) { setTimeout(r, 800); });
  eq('成功后关闭面板', pOk.data.sheetType, '');
  eq('成功后状态复位', pOk.data.saveState, 'idle');
  eq('成功后退出编辑态', pOk.data.editing, false);
  eq('成功后清掉 _editId', String(pOk._editId), '');
  eq('成功后刷新回调执行', afterRan, 1);
  eq('成功 toast', pOk._msg, '已更新 母乳亲喂');

  // 失败流程：面板不关、可原地重试
  var pErr = {
    data: { saveState: 'idle', sheetType: 'diaper' },
    setData: function (o) { for (var k in o) this.data[k] = o[k]; },
    toast: function (m) { this._msg = m; }
  };
  var ret2 = await rs.submit(pErr, {
    validate: function () { return { type: 'diaper' }; },
    persist: function () { return Promise.reject(new Error('网络断了')); }
  });
  eq('失败返回 false', ret2, false);
  eq('失败态：按钮走 error', pErr.data.saveState, 'error');
  eq('失败不关面板（可原地重试）', pErr.data.sheetType, 'diaper');
  eq('失败有提示', pErr._msg, '保存失败，请重试');
  await new Promise(function (r) { setTimeout(r, 1000); });
  eq('失败后状态复位可再点', pErr.data.saveState, 'idle');

  // 校验不通过：不写库、不关面板
  var wrote = 0;
  var pBad = {
    data: { saveState: 'idle', sheetType: 'feed' },
    setData: function (o) { for (var k in o) this.data[k] = o[k]; },
    toast: function (m) { this._msg = m; }
  };
  var ret3 = await rs.submit(pBad, {
    validate: function () { this.toast('请输入奶量'); return null; },
    persist: function () { wrote++; return Promise.resolve({}); }
  });
  eq('校验不通过返回 false', ret3, false);
  eq('校验不通过不写库', wrote, 0);
  eq('校验不通过有提示', pBad._msg, '请输入奶量');
  eq('校验不通过不关面板', pBad.data.sheetType, 'feed');

  await runHomeTests();
  await runGardenTests();
  runStaticChecks();
  report();
})();

/* ==================================================================
 * 首页：折叠状态 + 保存走公共流程
 * ================================================================== */
async function runHomeTests() {
  console.log('=== 1. 首页信息降噪：折叠状态 ===');
  require('../pages/home/home.js');
  var home = captured.last;
  var p = makePage(home);
  p._editId = '';
  eq('默认两个折叠区都是收起', JSON.stringify(p.data.fold), '{"tip":true,"todo":true}');

  p.toggleFold({ currentTarget: { dataset: { k: 'tip' } } });
  eq('点标题展开小妙招', p.data.fold.tip, false);
  eq('展开小妙招不影响待办', p.data.fold.todo, true);
  eq('展开状态被记住', JSON.parse(JSON.stringify(KV['bbg_home_fold'])).tip, false);

  p.toggleFold({ currentTarget: { dataset: { k: 'todo' } } });
  eq('再展开待办', p.data.fold.todo, false);

  p.toggleFold({ currentTarget: { dataset: { k: 'tip' } } });
  eq('再点收起', p.data.fold.tip, true);
  eq('收起状态也被记住', KV['bbg_home_fold'].tip, true);

  // 换一个页面实例：应读回上次的折叠状态
  var p2 = makePage(home);
  p2.data.fold = p2._loadFold();
  eq('重进页面读回上次选择', JSON.stringify(p2.data.fold), '{"tip":true,"todo":false}');
  p2.toggleFold({ currentTarget: { dataset: {} } });
  eq('非法 key 不改状态', JSON.stringify(p2.data.fold), '{"tip":true,"todo":false}');

  console.log('=== 2. 首页录入面板与记录页同行为 ===');
  var store = require('../utils/store.js');
  store.listRecords = function () { return Promise.resolve([]); };
  store.listRecordsLocal = function () { return []; };
  store.addRecord = function (rec) { return Promise.resolve(Object.assign({ id: 'x1', title: '母乳亲喂' }, rec)); };
  store.updateRecord = function (id, rec) { return Promise.resolve(Object.assign({ id: id, title: '母乳亲喂' }, rec)); };
  store.setLastFeedAt = function () {};
  p.renderHomeFeed = function () {};
  p.loadRecent = function () {};

  // 亲喂没填时长：不保存
  var p3 = makePage(home);
  p3.data.feedKind = 'breast'; p3.data.feedDurL = ''; p3.data.feedDurR = '';
  p3.renderHomeFeed = function () {}; p3.loadRecent = function () {};
  var r = await p3.saveFeed();
  eq('亲喂无时长不保存', r, false);
  eq('亲喂无时长有提示', p3._toasts[p3._toasts.length - 1], '请输入左侧或右侧时长');

  // 瓶喂填了奶量：走成功流程
  var p4 = makePage(home);
  p4.data.feedKind = 'bottle'; p4.data.feedAmount = '120';
  p4.data.feedDate = util.todayStr(); p4.data.feedTime = '10:00';
  p4.renderHomeFeed = function () {}; p4.loadRecent = function () {};
  var r2 = await p4.saveFeed();
  eq('瓶喂保存成功', r2, true);
  eq('保存中按钮是 success 态', p4.data.saveState, 'success');
  await new Promise(function (res) { setTimeout(res, 800); });
  eq('保存后面板关闭', p4.data.sheetType, '');
  eq('保存后 toast', p4._toasts[p4._toasts.length - 1], '已记录 母乳亲喂');
  eq('保存后编辑态复位', p4.data.editing, false);
}

/* ==================================================================
 * 花园页：加载失败 ≠ 0 条
 * ================================================================== */
async function runGardenTests() {
  console.log('=== 3. 花园页：失败提示 / 重试 / 空态 ===');
  require('../pages/garden/garden.js');
  var garden = captured.last;
  var store = require('../utils/store.js');
  var p = makePage(garden);

  // 第一次：拉不到记录
  store.listRecords = function () { return Promise.reject(new Error('timeout')); };
  await p.loadData();
  eq('拉不到记录时置失败标记', p.data.loadError, true);
  eq('失败时不假装 0 条（总数保持上次值）', p.data.totalRecords, 0);

  // 重试：这次拉到了
  store.listRecords = function () { return Promise.resolve([{ id: 'a', type: 'feed' }]); };
  await p.retryLoad();
  eq('重试成功后清掉失败标记', p.data.loadError, false);
  eq('重试后拿到条数', p.data.totalRecords, 1);
  eq('重试成功有提示', p._toasts[p._toasts.length - 1], '已重新加载');

  // 重试仍失败：如实再置失败标记
  store.listRecords = function () { return Promise.reject(new Error('timeout')); };
  await p.retryLoad();
  eq('重试仍失败仍置失败标记', p.data.loadError, true);
  eq('重试仍失败有提示', p._toasts[p._toasts.length - 1], '还是没拿到，稍后再试一次');

  // 打开历史：拉不到时不该开面板
  var p2 = makePage(garden);
  p2._records = null;
  await p2.openHistory();
  eq('拉不到记录时不打开历史面板', p2.data.sheetType, '');
  yes('拉不到记录时给出人话提示', p2._toasts.join('|').indexOf('没拿到记录') >= 0);

  // 打开历史：拉到 0 条时正常开面板（真空态）
  store.listRecords = function () { return Promise.resolve([]); };
  var p3 = makePage(garden);
  p3._records = null;
  await p3.openHistory();
  eq('拉到 0 条时正常打开（走空态）', p3.data.sheetType, 'history');
  eq('真空不是失败', p3.data.loadError, false);
}

/* ==================================================================
 * 静态检查：改动的 wxml / js / wxss 是否真的落地
 * ================================================================== */
function runStaticChecks() {
  console.log('=== 静态检查（改动是否落地） ===');
  var home = read('pages/home/home.wxml');
  var gardenW = read('pages/garden/garden.wxml');
  var gardenJ = read('pages/garden/garden.js');
  var grow = read('pages/grow/grow.js');
  var me = read('pages/me/me.wxml');
  var homeWxss = read('pages/home/home.wxss');
  var gardenWxss = read('pages/garden/garden.wxss');
  var rsSrc = read('utils/record-save.js');
  var homeJ = read('pages/home/home.js');
  var logJ = read('pages/log/log.js');

  // 1) 首页降噪
  yes('首屏不再铺开小妙招卡片（tip-card 已不在顶部）', home.indexOf('class="card tip-card"') < 0);
  yes('小妙招排在节奏环之后', home.indexOf('节奏环卡片') < home.indexOf('今日小妙招'));
  yes('小妙招已移入折叠区', /fold-head[\s\S]{0,400}toggleFold[\s\S]{0,200}今日小妙招|今日小妙招[\s\S]{0,300}toggleFold/.test(home));
  yes('待办已移入折叠区', /今日待办[\s\S]{0,400}toggleFold|toggleFold[\s\S]{0,400}今日待办/.test(home));
  yes('折叠区标题带展开/收起提示（一眼能看懂）', home.indexOf("fold.tip ? '展开' : '收起'") > 0);
  yes('折叠区有箭头指示', home.indexOf('fold-arrow') > 0);
  yes('待办进度没丢（收起时也显示）', home.indexOf('fold-badge') > 0 && home.indexOf('{{todoDone}}/{{todoTotal}}') > 0);
  yes('折叠样式已加', homeWxss.indexOf('.fold-card') > 0 && homeWxss.indexOf('.fold-arrow') > 0);
  yes('喂奶计时/快捷记录/今日记录排在折叠区之前',
    home.indexOf('喂奶计时') < home.indexOf('今日小妙招') &&
    home.indexOf('快捷记录') < home.indexOf('今日小妙招') &&
    home.indexOf('今日记录') < home.indexOf('今日小妙招'));

  // 2) 两套面板统一
  yes('utils/record-save.js 已抽出公共保存逻辑', rsSrc.indexOf('function busy') > 0 && rsSrc.indexOf('function submit') > 0);
  yes('首页引入公共保存逻辑', homeJ.indexOf("require('../../utils/record-save.js')") > 0);
  yes('记录页引入公共保存逻辑', logJ.indexOf("require('../../utils/record-save.js')") > 0);
  // 只测「规则」不测死值：面板数量会随功能增加，这里只要求每个面板的保存按钮都用公共组件、且都接了动作
  var fbAll = (home.match(/<save-feedback/g) || []).length;
  var fbBound = (home.match(/<save-feedback[^>]*bind:action/g) || []).length;
  yes('首页每个面板的保存按钮都用公共组件且都接了动作', fbAll >= 3 && fbAll === fbBound);
  yes('首页三个保存动作都接了组件', /bind:action="saveFeed"/.test(home) && /bind:action="saveSleepManual"/.test(home) && /bind:action="saveDiaper"/.test(home));
  yes('首页保存有防重复提交闸门', homeJ.indexOf('rs.submit(this') >= 0 && rsSrc.indexOf('if (busy(page)) return false') > 0);
  yes('记录页闸门也走同一处', (logJ.match(/rs\.busy\(this\)/g) || []).length >= 6);
  yes('两页日期时间都委托给同一实现', homeJ.indexOf('_resolveTs(dateStr, hm) { return rs.resolveTs') > 0 && logJ.indexOf('_resolveTs(dateStr, hm) { return rs.resolveTs') > 0);
  yes('两页失败提示同一处', homeJ.indexOf('_saveError(err) { rs.fail(this, err); }') > 0 && logJ.indexOf('_saveError(err) { rs.fail(this, err); }') > 0);

  // 3) 花园页
  yes('花园页有 loadError 标记', gardenJ.indexOf('loadError') > 0);
  yes('花园页有 retryLoad', gardenJ.indexOf('retryLoad()') > 0);
  yes('页面上有失败条 + 重试按钮', gardenW.indexOf('没拿到记录') > 0 && gardenW.indexOf('bindtap="retryLoad"') > 0);
  yes('历史面板失败态有重试按钮', /loadError[\s\S]{0,400}retryLoad/.test(gardenW));
  yes('历史空态有图标', /class="empty"[\s\S]{0,200}e-ico[\s\S]{0,200}sproutIcon/.test(gardenW));
  yes('历史空态有引导语', gardenW.indexOf('去首页记一笔，这里就会长出记录') > 0);
  yes('空态/失败样式已加', gardenWxss.indexOf('.e-btn') > 0 && gardenWxss.indexOf('.load-err') > 0);

  // 4) 配色与文案
  eq('grow.js 不再写死 #AAB39F 填色', (grow.match(/fillStyle = '#AAB39F'/g) || []).length, 0);
  yes('grow.js 曲线文字改用主题变量 c.ink3', (grow.match(/c\.ink3 \|\| '#AAB39F'/g) || []).length >= 3);
  yes('me.wxml 不再有字面量 \\n', me.indexOf('\\n') < 0);
  yes('me.wxml 关于文案改成两行', /about-desc[\s\S]{0,80}用浇灌记录每一次照顾[\s\S]{0,40}陪宝宝慢慢长大/.test(me));
  yes('花园页小结说明改成一眼能懂', gardenW.indexOf('默认看昨天 · 可改日期') > 0);
}

function report() {
  console.log('\n==============================================');
  console.log('P1-B 自检: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
}
