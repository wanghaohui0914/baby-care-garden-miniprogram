// node --test scripts/navigation.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

test('冷启动和回前台不会抢走用户所在的标签页', () => {
  let app, now = 0;
  const timers = new Map();
  const routes = [];
  const scope = {
    App: config => { app = config; }, console,
    wx: { switchTab({ url, success }) { routes.push(url); if (success) success(); } },
    require: () => ({ init() {}, hasBaby: () => true, getBaby: () => null, poke() {} }),
    setTimeout(fn, delay) { timers.set(fn, now + delay); return fn; },
    clearTimeout(fn) { timers.delete(fn); }
  };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'app.js'), 'utf8'), scope);
  for (let i = 0; i < 2; i++) {
    app.onShow();
    while (timers.size) {
      const [fn, at] = [...timers].sort((a, b) => a[1] - b[1])[0];
      now = at;
      timers.delete(fn);
      fn();
    }
  }
  assert.deepEqual(routes, []);
});

test('首次加载只渲染一次，跨页编辑、返回与切换家庭仍刷新', async t => {
  const prev = { wx: global.wx, Component: global.Component, getCurrentPages: global.getCurrentPages };
  const mem = { bbg_test_family: 'UITEST01', bbg_themeMode: 'light', bbg_records: [
    { id: 'note1', type: 'note', title: '随手记', sub: '测试', t: Date.now() },
    { id: 'milk1', type: 'feed', kind: 'bottle', amount: 120, t: Date.now() }
  ] };
  const calls = [], pages = {};
  const noop = () => {};
  global.wx = {
    getStorageSync: k => mem[k] ?? '',
    setStorageSync(k, v) { mem[k] = v; },
    removeStorageSync(k) { delete mem[k]; },
    getWindowInfo: () => ({ statusBarHeight: 42, pixelRatio: 2 }),
    setBackgroundColor: noop, setNavigationBarColor: noop,
    nextTick: queueMicrotask
  };
  t.after(() => {
    for (const p of Object.values(pages)) p.onUnload?.();
    Object.assign(global, prev);
  });
  global.getCurrentPages = () => [{ showTab: key => calls.push(key) }];
  const cfg = require('../utils/config.js');
  const sync = require('../utils/babysync.js');
  const store = require('../utils/store.js');
  t.mock.method(sync, 'announcement', async () => null);
  const orig = cfg.SYNC_MODE;
  cfg.SYNC_MODE = 'off';
  t.after(() => { cfg.SYNC_MODE = orig; });
  const methods = { home: ['loadRecent', 'loadTodo', 'loadDailyTip', '_renderRecords'],
    log: ['loadRecent'], grow: ['renderGrowth', 'refreshPlan'], garden: ['loadData'], me: ['_applyTheme'] };
  for (const [name, once] of Object.entries(methods)) {
    global.Component = p => { pages[name] = { data: p.data, ...p.methods }; };
    require('../components/' + name + '/' + name + '.js');
    const p = pages[name];
    assert.equal(p.data.sbH, 42);
    p.setData = (patch, cb) => { Object.assign(p.data, patch); cb?.(); };
    p.createSelectorQuery = () => ({ select() { return this; }, fields() { return this; }, exec: noop });
    const spies = once.map(m => t.mock.method(p, m));
    p.onLoad({});
    p.onShow();
    await new Promise(resolve => setImmediate(resolve));
    spies.forEach((fn, i) => assert.equal(fn.mock.callCount(), 1, name + '.' + once[i]));
    if (name === 'home') {
      assert.equal(p.data.latest.feed.detail, '母乳瓶喂 120 ml');
      assert.equal(p.data.latest.diaper.elapsed, '暂无记录');
      assert.deepEqual(p.data.quickStats.map(item => item.n), ['120', '1', '—', '0']);
      p.editRecord({ currentTarget: { dataset: { id: 'note1' } } });
    }
    if (name === 'log') {
      assert.equal(p._editId, 'note1');
      assert.equal(p.data.sheetType, 'note');
      assert.equal(p.data.totalRecords, mem.bbg_records.length);
      assert.equal(mem.bbg_edit_record, undefined);
    }
    p.onHide?.();
  }
  assert.deepEqual(calls, ['log']);
  for (const [dark, theme] of [[true,'autumn'], [false,'summer'], [true,'spring']]) {
    store.setTheme(theme);
    store.setDark(dark);
    for (const p of Object.values(pages)) {
      p.onShow();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(p.data.dark, dark);
      assert.equal(p.data.theme, theme);
      assert.equal(p.data.sbH, 42);
      p.onHide?.();
    }
    assert.equal(pages.log.data.flowers[0].stat, '今天 1 次');
  }
  // 更改同一条记录的奶量，ID、条数和首条记录都不变。
  mem.bbg_records[1].amount = 150;
  const home = pages.home;
  home.onShow();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(home.data.latest.feed.detail, '母乳瓶喂 150 ml');
  assert.equal(home.data.quickStats[0].n, '150');
  home.sleepStart();
  assert.equal(home.data.sleeping, true);
  assert.equal(home.data.latest.sleep.elapsed, '刚入睡');
  assert.equal(home.data.latest.sleep.detail, '计时中');
  assert.ok(home._overviewTimer);
  home.onHide();
  assert.equal(home._overviewTimer, null);
  mem.bbg_test_family = 'UITEST02';
  const familyRecords = [];
  t.mock.method(store, 'listRecordsLocal', () => familyRecords);
  t.mock.method(store, 'listRecords', async () => familyRecords);
  for (const p of [pages.home, pages.log, pages.garden]) {
    p.onShow();
    await new Promise(resolve => setImmediate(resolve));
    p.onHide?.();
  }
  assert.equal(pages.home.data.recent.length, 0);
  assert.equal(pages.home.data.latest.feed.elapsed, '暂无记录');
  assert.equal(pages.home.data.sleeping, false);
  assert.equal(pages.home.data.latest.sleep.elapsed, '暂无记录');
  assert.equal(pages.log.data.totalRecords, 0);
  assert.equal(pages.garden.data.totalRecords, 0);
  assert.equal(pages.log.data.flowers[0].stat, '亲喂 · 瓶喂');

  await t.test('整分钟只刷新概览，跨零点重算当天数据，离开首页停止更新', async ctx => {
    const start = +new Date(2026, 7, 20, 23, 58, 50);
    ctx.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
    familyRecords.push({ id: 'night', type: 'feed', kind: 'bottle', amount: 90, t: start });
    home.onShow();
    await new Promise(resolve => setImmediate(resolve));
    const loads = home.loadRecent.mock.callCount();
    assert.equal(home.data.asOf, '23:58');
    assert.equal(home.data.latest.feed.elapsed, '刚刚');
    ctx.mock.timers.tick(10000);
    assert.equal(home.data.asOf, '23:59');
    assert.equal(home.data.latest.feed.elapsed, '1分钟前');
    assert.equal(home.loadRecent.mock.callCount(), loads);
    assert.equal(home.data.quickStats[0].n, '90');
    ctx.mock.timers.tick(60000);
    assert.equal(home.data.asOf, '00:00');
    assert.equal(home.data.latest.feed.time, '昨天 23:58');
    assert.equal(home.data.latest.feed.elapsed, '2分钟前');
    assert.equal(home.loadRecent.mock.callCount(), loads + 1);
    assert.equal(home.data.quickStats[0].n, '—');
    home.onHide();
    ctx.mock.timers.tick(60000);
    assert.equal(home.data.asOf, '00:00');
  });
});

test('五套主题保留原配色，冷启动窗口和底栏与运行期一致', () => {
  const theme = require('../utils/theme');
  const app = require('../app.json');
  const native = require('../theme.json');
  const accents = {
    spring: '#7BA05B', summer: '#4E8FBF', autumn: '#C98A4B',
    sakura: '#E29AA8', lavender: '#9B8FD0'
  };
  assert.deepEqual(theme.THEME_DOTS, accents);
  for (const dark of [false, true]) {
    const mode = dark ? native.dark : native.light;
    for (const [key, color] of Object.entries(accents)) {
      assert.equal(theme.canvasColors(key, dark).leaf, color);
    }
    const spring = theme.canvasColors('spring', dark);
    assert.equal(mode.bgColor, theme.winBg(dark));
    assert.equal(mode.tabColor, spring.ink3);
    assert.equal(mode.tabSelectedColor, spring.leafD);
  }
  assert.equal(app.window.backgroundColor, native.light.bgColor);
  assert.equal(app.tabBar, undefined);
});
