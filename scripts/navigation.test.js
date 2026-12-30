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

test('每个页面首次应用窗口色，同一明暗与配色不重复设置导航', () => {
  const theme = require('../utils/theme');
  const calls = { window: 0, nav: 0, tab: 0, icons: 0 };
  const prev = global.wx;
  global.wx = {
    setBackgroundColor() { calls.window++; },
    setNavigationBarColor() { calls.nav++; },
    setTabBarStyle() { calls.tab++; },
    setTabBarItem() { calls.icons++; }
  };
  try {
    const tabs = Array.from({length: 5}, () => ({}));
    for (let round = 0; round < 3; round++) {
      for (const tab of tabs) theme.applyChrome(true, 'summer', tab);
    }
    assert.deepEqual(calls, { window: 5, nav: 5, tab: 1, icons: 5 });
    theme.applyChrome(true, 'lavender', tabs[4]);
    assert.deepEqual(calls, { window: 5, nav: 5, tab: 2, icons: 10 });
    for (const tab of tabs) theme.applyChrome(false, 'lavender', tab);
    assert.deepEqual(calls, { window: 10, nav: 10, tab: 3, icons: 15 });
  } finally {
    global.wx = prev;
  }
});

test('首次加载只渲染一次，跨页编辑、返回与切换家庭仍刷新', async t => {
  const prev = { wx: global.wx, Page: global.Page };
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
    setTabBarStyle: noop, setTabBarItem: noop, nextTick: queueMicrotask,
    switchTab({ url }) { calls.push(url); }
  };
  t.after(() => {
    for (const p of Object.values(pages)) p.onUnload?.();
    Object.assign(global, prev);
  });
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
    global.Page = p => { pages[name] = p; };
    require('../pages/' + name + '/' + name + '.js');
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
      assert.equal(p.data.latest.diaper.detail, '暂无记录');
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
  assert.deepEqual(calls, ['/pages/log/log']);
  for (const [dark, theme] of [[true,'autumn'], [false,'summer'], [true,'spring']]) {
    store.setTheme(theme);
    store.setDark(dark);
    for (const p of Object.values(pages)) {
      p.onShow();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(p.data.pageBg, dark ? '#171D14' : '#F3EFE4');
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
  home.onHide();
  assert.equal(home._midnightTimer, null);
  mem.bbg_test_family = 'UITEST02';
  t.mock.method(store, 'listRecordsLocal', () => []);
  t.mock.method(store, 'listRecords', async () => []);
  for (const p of [pages.home, pages.log, pages.garden]) {
    p.onShow();
    await new Promise(resolve => setImmediate(resolve));
    p.onHide?.();
  }
  assert.equal(pages.home.data.recent.length, 0);
  assert.equal(pages.home.data.latest.feed.detail, '暂无记录');
  assert.equal(pages.home.data.sleeping, false);
  assert.equal(pages.log.data.totalRecords, 0);
  assert.equal(pages.garden.data.totalRecords, 0);
  assert.equal(pages.log.data.flowers[0].stat, '亲喂 · 瓶喂');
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
  assert.equal(app.tabBar.color, native.light.tabColor);
  assert.equal(app.tabBar.selectedColor, native.light.tabSelectedColor);
  assert.equal(app.tabBar.backgroundColor, native.light.tabBgColor);
});
