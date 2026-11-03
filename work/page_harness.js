// 花园页运行时冒烟测试：wx / Page 桩件下跑 onLoad + 急救切换 + 知识库检索 + 妙招 + 各 sheet + 空态
const path = require('path');
const store = {};   // 模拟本地缓存
const calls = { phone: [], toast: [] };

global.wx = {
  getStorageSync: k => (k in store ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => {
    if (global.__emptyMode) {
      setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 2, data: { feeds: [], foodRecs: [] } } }), 0);
      return;
    }
    const feeds = [
      { id: 'r1', ts: Date.now() - 3600e3, date: today(0), type: 'breast', durL: 8, durR: 7, dur: 15 },
      { id: 'r2', ts: Date.now() - 7200e3, date: today(0), type: 'diaper', pee: 1, poop: 0 },
      { id: 'r3', ts: Date.now() - 6 * 3600e3, date: today(-1), type: 'sleep', dur: 120 },
      { id: 'r4', ts: Date.now() - 26 * 3600e3, date: today(-2), type: 'bottle', amount: 90 }
    ];
    const foodRecs = [{ id: 'f1', date: today(-1), name: '米糊' }];
    setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: { feeds, foodRecs } } }), 0);
  },
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => { if (o && o.success) o.success({ confirm: true }); },
  makePhoneCall: o => { calls.phone.push(o.phoneNumber); },
  previewImage: () => {}, chooseMedia: () => {}, switchTab: () => {},
  stopPullDownRefresh: () => {}, setNavigationBarColor: () => {}, setTabBarStyle: () => {}
};

// 测试桩：走云端快照分支（生产默认本地模式）
var _cfg = require(path.join(__dirname, '..', 'utils/config.js'));
_cfg.SYNC_MODE = 'http';
_cfg.CLOUD_SYNC = true;

function today(offset) {
  const d = new Date(Date.now() + offset * 86400000);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

let pageCfg = null;
global.Page = cfg => { pageCfg = cfg; };
store.bbg_family = 'TESTFAM1';
store['bbg_baby@TESTFAM1'] = { name: '小满', birth: '2026-08-14', gender: '女', birthW: '3.2', birthH: '51' };

const root = path.join(__dirname, '..');
require(path.join(root, 'pages/garden/garden.js'));

const page = Object.assign({}, pageCfg);
page.data = JSON.parse(JSON.stringify(pageCfg.data));
page.setData = function (patch, cb) {
  Object.keys(patch).forEach(k => { page.data[k] = patch[k]; });
  if (cb) cb();
};

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}

(async () => {
  page.onLoad({});
  await wait(120);

  const d = page.data;
  ok('宝宝资料已读取', !!require('../utils/store.js').getBaby());
  ok('回顾入口图标已生成', !!d.historyIcon && !!d.summaryIcon && !!d.reportIcon);
  page.openHistory();
  await wait(30);
  ok('花园能打开历史记录', page.data.sheetType === 'history' && page.data.historyGroups.length > 0, page.data.sheetType);
  ok('历史记录带总数', page.data.historyTotal === page.data.historyGroups.reduce((n, g) => n + g.items.length, 0), page.data.historyTotal);
  ok('历史记录按天分组', page.data.historyGroups.length >= 1 && page.data.historyGroups[0].items.length > 0);
  ok('历史记录不显示相对时间', page.data.historyGroups[0].items[0].ago === undefined);
  ok('历史卡片有总数', page.data.totalRecords > 0, page.data.totalRecords);

  // 每日小结：默认昨天、今天不出结论
  function dstr(off) { const d = new Date(Date.now() + off * 86400000); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  await page.openSummary();
  await wait(30);
  ok('每日小结默认昨天', page.data.sumDate === dstr(-1), page.data.sumDate);
  ok('默认不是今天', page.data.sumIsToday === false);
  page.onSummaryDateChange({ detail: { value: dstr(0) } });
  await wait(30);
  ok('选今天标记为今天', page.data.sumIsToday === true);
  ok('今天不生成解读', page.data.sumInterp === null);
  ok('今天有提示文案', /还没过完/.test(page.data.sumTip), page.data.sumTip);
  page.closeSheet();
  page.closeSheet();
  ok('本周节奏已移除', d.weekBars === undefined && d.weekLabel === undefined);

  // 急救
  ok('默认婴儿 4 步', d.faSteps.length === 4, d.faSteps.length);
  ok('急救图是 svg', d.faSteps.every(s => s.icon.indexOf('data:image/svg+xml') === 0));
  ok('婴儿警告含禁止腹部冲击', d.faWarning.indexOf('腹部冲击') >= 0, d.faWarning);
  const infantStep3 = page.data.faSteps[2].title;
  page.switchFa({ currentTarget: { dataset: { k: 'child' } } });
  ok('切到儿童', page.data.faTab === 'child' && page.data.faSteps.length === 4);
  ok('儿童标题不同', page.data.faSteps[2].title !== infantStep3, [infantStep3, page.data.faSteps[2].title]);
  ok('切到儿童后图注变化', /肚脐/.test(page.data.faCaption), page.data.faCaption);

  page.switchFa({ currentTarget: { dataset: { k: 'infant' } } });
  ok('切回婴儿', page.data.faTab === 'infant');

  page.call120();
  ok('拨打 120 已调用', calls.phone[0] === '120', calls.phone);

  // 知识库
  ok('知识库条目 >= 50', d.kbCount >= 50, d.kbCount);
  ok('热门问题 6 条', d.kbHot.length === 6);
  page.tapHot({ currentTarget: { dataset: { q: '湿疹保湿' } } });
  ok('热门检索命中', page.data.kbResults.length > 0 && page.data.kbResults[0].id === 'health-06', page.data.kbResults.map(r => r.id));

  page.onKbInput({ detail: { value: '发烧怎么处理' } });
  page.doKbSearch();
  const kb1 = page.data.kbResults;
  ok('检索有结果', kb1.length > 0 && kb1.length <= 3, kb1.length);
  ok('结果带出处与提示', kb1.every(r => r.src && Array.isArray(r.tips) && r.topic));
  ok('结果不含内部字段', kb1.every(r => !('_hay' in r)));

  page.onKbInput({ detail: { value: 'asdfghjkl' } });
  page.doKbSearch();
  ok('无关词空态', page.data.kbResults.length === 0 && page.data.kbSearched === true);

  page.onKbInput({ detail: { value: '' } });
  ok('清空输入复位', page.data.kbResults.length === 0 && page.data.kbSearched === false);

  // 大图（从花园页移到首页的只有妙招，急救图仍在花园）
  ok('急救动作大图已生成', (page.data.faArt || '').indexOf('/assets/firstaid/') === 0, page.data.faArt);
  ok('急救图注有姿势说明', /前臂/.test(page.data.faCaption), page.data.faCaption);

  // 回顾现在在花园页顶部
  ok('花园页有回顾入口', typeof page.openReport === 'function' && typeof page.openHistory === 'function');

  // 分享
  const share = page.onShareAppMessage();
  ok('分享标题', /小满的花园/.test(share.title), share.title);

  // 空态
  global.__emptyMode = true;
  delete store['bbg_baby@TESTFAM1'];
  store['bbg_records'] = [];
  await page.loadData();
  ok('空态：无宝宝', !require('../utils/store.js').getBaby());
  ok('空态：回顾仍可用', typeof page.openReport === 'function');
  ok('空态：急救图仍在', (page.data.faArt || '').indexOf('/assets/firstaid/') === 0);
  ok('空态：急救仍在', page.data.faSteps.length === 4);

  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && (e.stack || e.message)); process.exit(1); });
