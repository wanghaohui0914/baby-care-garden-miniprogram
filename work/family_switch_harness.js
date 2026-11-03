// 切换家庭：页面数据必须清空并重新渲染
const path = require('path');
const ROOT = 'D:/workbuddy/Claw/baby-care-garden-miniprogram/';
const mem = {};

global.wx = {
  getStorageSync: k => (k in mem ? mem[k] : ''),
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: k => { delete mem[k]; },
  getSystemInfoSync: () => ({ platform: 'ios', system: 'iOS', SDKVersion: '3.17.5', windowWidth: 390, windowHeight: 844, statusBarHeight: 47, pixelRatio: 3, theme: 'light' }),
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, statusBarHeight: 47, pixelRatio: 3 }),
  getAppBaseInfo: () => ({ theme: 'light', SDKVersion: '3.17.5' }),
  getNetworkType: o => o.success && o.success({ networkType: 'wifi' }),
  onThemeChange: () => {}, onAgentHandoff: () => {},
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {}, showModal: o => o.success && o.success({ confirm: false }),
  setNavigationBarColor: () => {}, setTabBarStyle: () => {}, switchTab: () => {}, navigateTo: () => {}, redirectTo: () => {},
  setClipboardData: o => o.success && o.success(),
  stopPullDownRefresh: () => {},
  request: o => o.fail && o.fail({ errMsg: 'off' }),
  cloud: { init: () => {}, callFunction: o => o.fail && o.fail({ errMsg: 'off' }) },
  createSelectorQuery: () => ({ in: function () { return this; }, select: function () { return this; }, selectAll: function () { return this; }, fields: function () { return this; }, boundingClientRect: function () { return this; }, node: function () { return this; }, exec: cb => cb && cb([null]) }),
  createCanvasContext: () => ({ draw: () => {}, setFillStyle: () => {}, fillRect: () => {}, fillText: () => {}, setFontSize: () => {}, clearRect: () => {}, beginPath: () => {}, arc: () => {}, fill: () => {}, stroke: () => {}, closePath: () => {}, setStrokeStyle: () => {}, setLineWidth: () => {}, setLineCap: () => {}, moveTo: () => {}, lineTo: () => {}, save: () => {}, restore: () => {}, translate: () => {}, rotate: () => {}, scale: () => {} }),
  vibrateShort: () => {},
  getAccountInfoSync: () => ({ miniProgram: { appId: 'wxdd4c7c1fdfdd418e', envVersion: 'develop' } })
};
global.getCurrentPages = () => [];
global.getApp = () => ({ globalData: {} });

const cfg = require(ROOT + 'utils/config.js');
cfg.SYNC_MODE = 'off'; // 用本地记录，结果确定
const store = require(ROOT + 'utils/store.js');
const babysync = require(ROOT + 'utils/babysync.js');

function stubPage(rel) {
  let captured = null;
  global.Page = c => { captured = c; };
  delete require.cache[require.resolve(ROOT + rel)];
  require(ROOT + rel);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function (patch, cb) { Object.assign(page.data, patch); cb && cb(); };
  page.selectComponent = () => null;
  page.createSelectorQuery = () => wx.createSelectorQuery();
  page.createCanvasContext = () => wx.createCanvasContext();
  page.route = rel;
  return page;
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok   ' + n); else { fail++; console.log('FAIL ' + n, e === undefined ? '' : JSON.stringify(e)); } };

(async () => {
  const now = Date.now();
  mem.bbg_family = 'FAMAAA';
  mem['bbg_baby@FAMAAA'] = { name: '小满', birth: '2026-08-14', gender: '女' };
  mem.bbg_records = [
    { id: 'a1', type: 'feed', kind: 'breast', dur: 10, t: now - 3600e3, date: '2026-10-28', title: '母乳亲喂', sub: '10 分钟' },
    { id: 'a2', type: 'diaper', pee: 1, t: now - 7200e3, date: '2026-10-28', title: '尿片', sub: '小便' }
  ];

  // 首页：A 家庭有数据
  const home = stubPage('pages/home/home.js');
  await home.onLoad({});
  await wait(80);
  ok('A 家庭首页有记录', home.data.recent.length === 2, home.data.recent.length);
  ok('A 家庭有宝宝', home.data.needBaby === false);

  // 切到 B 家庭（模拟「我的」里的切换）
  babysync.setFamily('FAMBBB');
  store.resetFamilyRuntime();
  await home.onShow();
  await wait(80);
  ok('B 家庭首页记录清空', home.data.recent.length === 0, home.data.recent.length);
  ok('B 家庭花朵清空', home.data.flowers.length === 0, home.data.flowers.length);
  ok('B 家庭提示录宝宝', home.data.needBaby === true);
  ok('B 家庭无上一顿喂养', !home.data.lastFeedText, home.data.lastFeedText);

  // 记录页：同样要清
  const log = stubPage('pages/log/log.js');
  mem.bbg_family = 'FAMAAA';
  mem.bbg_records = [
    { id: 'a1', type: 'feed', kind: 'breast', dur: 10, t: now - 3600e3, date: '2026-10-28', title: '母乳亲喂', sub: '10 分钟' }
  ];
  await log.onLoad({});
  await wait(80);
  ok('A 家庭记录页有时间轴', log.data.timeline.length > 0, log.data.timeline.length);

  babysync.setFamily('FAMBBB');
  store.resetFamilyRuntime();
  await log.onShow();
  await wait(80);
  ok('B 家庭记录页时间轴清空', log.data.timeline.length === 0, log.data.timeline.length);
  ok('B 家庭当日汇总清空', log.data.summary.rows.length === 0);

  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && (e.stack || e.message)); process.exit(1); });
