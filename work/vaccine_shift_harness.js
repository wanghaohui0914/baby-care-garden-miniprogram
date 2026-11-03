// 疫苗改期后，后续针次是否顺延（页面级验证）
const ROOT = 'D:/workbuddy/Claw/baby-care-garden-miniprogram/';
const mem = {};
global.wx = {
  getStorageSync: k => (k in mem ? mem[k] : ''),
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: k => { delete mem[k]; },
  getSystemInfoSync: () => ({ platform: 'ios', SDKVersion: '3.17.5', windowWidth: 390, windowHeight: 844, statusBarHeight: 47, theme: 'light' }),
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, statusBarHeight: 47 }),
  getAppBaseInfo: () => ({ theme: 'light' }),
  getNetworkType: o => o.success && o.success({ networkType: 'wifi' }),
  onThemeChange: () => {}, onAgentHandoff: () => {},
  showToast: () => {}, showLoading: () => {}, hideLoading: () => {}, showModal: o => o.success && o.success({ confirm: false }),
  setNavigationBarColor: () => {}, setTabBarStyle: () => {}, switchTab: () => {},
  request: o => o.fail && o.fail({ errMsg: 'off' }),
  cloud: { init: () => {}, callFunction: o => o.fail && o.fail({ errMsg: 'off' }) },
  createSelectorQuery: () => ({ in() { return this; }, select() { return this; }, selectAll() { return this; }, fields() { return this; }, boundingClientRect() { return this; }, node() { return this; }, exec(cb) { cb && cb([null]); } }),
  createCanvasContext: () => ({ draw() {}, setFillStyle() {}, fillRect() {}, fillText() {}, setFontSize() {}, clearRect() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, closePath() {}, setStrokeStyle() {}, setLineWidth() {}, setLineCap() {}, moveTo() {}, lineTo() {}, save() {}, restore() {}, translate() {}, rotate() {}, scale() {} }),
  vibrateShort: () => {},
  getAccountInfoSync: () => ({ miniProgram: { appId: 'x', envVersion: 'develop' } })
};
global.getCurrentPages = () => [];
global.getApp = () => ({ globalData: {} });

const cfg = require(ROOT + 'utils/config.js');
cfg.SYNC_MODE = 'off';
const store = require(ROOT + 'utils/store.js');
mem.bbg_family = 'FAMAAA';
mem['bbg_baby@FAMAAA'] = { name: '小满', birth: '2026-08-14', gender: '女' };

let captured = null;
global.Page = c => { captured = c; };
require(ROOT + 'pages/grow/grow.js');
const page = Object.assign({}, captured);
page.data = JSON.parse(JSON.stringify(captured.data || {}));
page.setData = function (p, cb) { Object.assign(page.data, p); cb && cb(); };
page.createSelectorQuery = () => wx.createSelectorQuery();
page.route = 'pages/grow/grow';

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok   ' + n); else { fail++; console.log('FAIL ' + n, e === undefined ? '' : JSON.stringify(e)); } };

(async () => {
  page.onLoad({});
  await wait(60);
  page.openVaccine();
  const before = {};
  page.data.vacItems.forEach(x => { if (x.productId === 'dtap') before[x.key] = x.dueDate; });
  console.log('before', before);

  // 把第 1 剂计划日改到很晚
  page.onVacDate({ currentTarget: { dataset: { k: 'dtap-1' } }, detail: { value: '2027-06-01' } });
  await wait(30);
  const after = {};
  page.data.vacItems.forEach(x => { if (x.productId === 'dtap') after[x.key] = x.dueDate; });
  console.log('after ', after);

  ok('第1剂改为 2027-06-01', after['dtap-1'] === '2027-06-01', after['dtap-1']);
  ok('第2剂至少满 28 天', after['dtap-2'] === '2027-06-29', after['dtap-2']);
  ok('第3剂按间隔推', after['dtap-3'] === '2027-07-27', after['dtap-3']);
  ok('第4剂仍按 18 月龄', after['dtap-4'] === '2028-02-14', after['dtap-4']);

  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && (e.stack || e.message)); process.exit(1); });
