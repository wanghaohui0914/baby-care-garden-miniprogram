const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../utils/store');
const theme = require('../utils/theme');
const tabPage = require('../utils/tab-page');
const nav = require('../utils/navigation');

function createPage(t, entry = 'home', query = {}) {
  const windows = t.mock.method(theme, 'setWindowBg', () => {});
  t.mock.method(store, 'getDark', () => false);
  t.mock.method(store, 'getTheme', () => 'spring');
  const page = tabPage(entry);
  const panes = {}, renders = [];
  page.setData = patch => {
    for (const [key, value] of Object.entries(patch)) {
      if (key.startsWith('mounted.')) page.data.mounted[key.split('.')[1]] = value;
      else page.data[key] = value;
    }
  };
  page.selectComponent = id => panes[id.slice('#pane-'.length)];
  function ready(key) {
    assert.equal(page.data.mounted[key], true);
    panes[key] = {
      data: { dark: false }, onLoad: t.mock.fn(), onShow: t.mock.fn(),
      onHide: t.mock.fn(), onUnload: t.mock.fn(), _applyTheme: t.mock.fn(),
      setData(patch, cb) { Object.assign(this.data, patch); renders.push(cb); }
    };
    page.onPaneReady({ currentTarget: { dataset: { key } } });
  }
  page.onLoad(query);
  page.onShow();
  const first = page.data.active;
  ready(first);
  renders.shift()();
  return { page, panes, windows, renders, ready };
}

test('切换时旧内容保持到新内容渲染完成，返回页保留实例且不重设窗口', t => {
  const { page, ready, panes, renders, windows } = createPage(t);
  for (const { key } of nav.tabs.slice(1)) {
    const previous = page.data.active;
    page.onTabTap({ currentTarget: { dataset: { key } } });
    ready(key);
    assert.equal(page.data.active, previous);
    assert.equal(panes[previous].onHide.mock.callCount(), 0);
    renders.shift()();
    assert.equal(page.data.active, key);
    assert.equal(panes[previous].onHide.mock.callCount(), 1);
  }
  page.showTab('home');
  renders.shift()();
  page.showTab('home');
  page.showTab('invalid');
  assert.equal(renders.length, 0);
  assert.equal(panes.home.onLoad.mock.callCount(), 1);
  assert.equal(panes.home.onShow.mock.callCount(), 2);
  assert.equal(windows.mock.callCount(), 1);
  page.onUnload();
  for (const p of Object.values(panes)) assert.equal(p.onUnload.mock.callCount(), 1);
});

test('快速连点时忽略晚到的组件和绘制回调，切后台后不跳页', t => {
  const { page, ready, panes, renders } = createPage(t);
  page.showTab('log');
  page.showTab('grow');
  ready('log');
  assert.equal(panes.log.onLoad.mock.callCount(), 0);
  ready('grow');
  page.showTab('garden');
  ready('garden');
  assert.equal(panes.grow.onHide.mock.callCount(), 1);
  renders.pop()();
  renders.pop()();
  assert.equal(page.data.active, 'garden');
  page.showTab('grow');
  page.showTab('garden');
  renders.shift()();
  assert.equal(page.data.active, 'garden');
  page.showTab('home');
  page.onHide();
  renders.shift()();
  assert.equal(page.data.active, 'garden');
  page.onShow();
  renders.shift()();
  assert.equal(page.data.active, 'home');
  assert.equal(panes.home.onLoad.mock.callCount(), 1);
});

test('五个外部入口、分享与直达面板仍可用，参数只交给首次进入的标签', t => {
  const { page, ready, panes, renders } = createPage(t, 'log', { sheet: 'sleep' });
  assert.equal(page.data.active, 'log');
  assert.deepEqual(panes.log.onLoad.mock.calls[0].arguments, [{ sheet: 'sleep' }]);
  page.showTab('garden');
  ready('garden');
  renders.shift()();
  assert.deepEqual(panes.garden.onLoad.mock.calls[0].arguments, [{}]);
  assert.equal(page.onShareAppMessage().path, '/pages/garden/garden');
  assert.match(page.onShareTimeline().query, /tab=garden/);
  const app = require('../app.json');
  for (const { key } of nav.tabs) {
    assert.ok(app.pages.includes('pages/' + key + '/' + key));
    assert.equal(app.usingComponents['panel-' + key], '/components/' + key + '/' + key);
    for (const dir of ['tab', 'tab-dark']) {
      for (const variant of Object.keys(theme.THEME_NAMES)) {
        const base = path.join(__dirname, '..', 'images', dir);
        assert.ok(fs.existsSync(path.join(base, key + '.png')));
        assert.ok(fs.existsSync(path.join(base, variant === 'spring' ? '' : variant, key + '_on.png')));
      }
    }
  }
});

test('五个标签的交互事件都绑定到实际组件方法', t => {
  const oldWx = global.wx, oldComponent = global.Component;
  global.wx = { getStorageSync: () => '', getWindowInfo: () => ({ statusBarHeight: 40 }) };
  t.after(() => { global.wx = oldWx; global.Component = oldComponent; });
  for (const { key } of nav.tabs) {
    let component;
    global.Component = definition => { component = definition; };
    const base = path.join(__dirname, '..', 'components', key, key);
    require(base + '.js');
    const markup = fs.readFileSync(base + '.wxml', 'utf8');
    for (const [, name] of markup.matchAll(/(?:bind|catch):?[\w-]+="(\w+)"/g)) {
      assert.equal(typeof component.methods[name], 'function', key + '.' + name);
    }
  }
});

test('进入新标签后，旧的绘制任务不能覆盖已更新的生长图', t => {
  const oldWx = global.wx, oldComponent = global.Component;
  global.wx = { getStorageSync: () => '', getWindowInfo: () => ({ pixelRatio: 2 }) };
  t.after(() => { global.wx = oldWx; global.Component = oldComponent; });
  const file = require.resolve('../components/grow/grow.js');
  delete require.cache[file];
  let draw;
  global.Component = definition => { draw = definition.methods._renderChart; };
  require(file);
  const scale = t.mock.fn(), render = t.mock.fn();
  const node = { getContext: () => ({ scale }) };
  const rect = { node, width: 320, height: 180 };
  const panel = {
    data: { curGrow: 'weight', theme: 'spring', dark: false },
    _chartRevision: 2,
    _drawGrowth: render,
    createSelectorQuery() {
      return { select() { return this; }, fields() { return this; }, exec(cb) { cb([rect]); } };
    }
  };
  const baby = { birth: '2026-03-23', gender: '女' };
  const growth = { weight: { pts: [[0, 3.1]] } };
  draw.call(panel, baby, growth, 1);
  assert.equal(render.mock.callCount(), 0);
  draw.call(panel, baby, growth, 2);
  draw.call(panel, baby, growth, 2);
  assert.equal(render.mock.callCount(), 1);
  growth.weight.pts.push([30, 4.2]);
  draw.call(panel, baby, growth, 2);
  panel.data.dark = true;
  draw.call(panel, baby, growth, 2);
  assert.equal(render.mock.callCount(), 3);
  assert.equal(scale.mock.callCount(), 1);
  rect.width = 340;
  draw.call(panel, baby, growth, 2);
  assert.equal(scale.mock.callCount(), 2);
  assert.equal(node.width, 680);
});
