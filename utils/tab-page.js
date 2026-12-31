var store = require('./store.js');
var theme = require('./theme.js');
var nav = require('./navigation.js');
var share = require('./share.js');

function appearance() {
  var dark = store.getDark();
  var key = store.getTheme();
  if (!Object.prototype.hasOwnProperty.call(theme.THEME_NAMES, key)) key = 'spring';
  var dir = dark ? '/images/tab-dark/' : '/images/tab/';
  return {
    dark: dark, theme: key, pageBg: theme.winBg(dark),
    iconDir: dir,
    selectedDir: dir + (key === 'spring' ? '' : key + '/')
  };
}

// 每个入口共用同一个页面模板。第一次访问才创建对应组件，之后保留滚动位置和表单。
module.exports = function tabPage(entry) {
  return {
    data: Object.assign({ active: entry, mounted: {}, tabs: nav.tabs }, appearance()),

    onLoad(query) {
      this._panes = {};
      this._serial = 0;
      this._target = query && nav.hasTab(query.tab) ? query.tab : entry;
      this._entry = this._target;
      this._query = query || {};
      this._applyTheme();
      this.setData({ active: this._target });
    },

    onShow() {
      this._visible = true;
      this._applyTheme();
      this.showTab(this._target);
    },

    onHide() {
      this._visible = false;
      this._cancelPending();
      if (this._front && this._front.onHide) this._front.onHide();
      this._front = null;
    },

    onUnload() {
      this.onHide();
      Object.keys(this._panes).forEach(key => {
        var pane = this._panes[key];
        if (pane.onUnload) pane.onUnload();
      });
    },

    // 主题选择和系统明暗变化才需要更新窗口颜色，普通切换不动原生窗口。
    _applyTheme() {
      var next = appearance();
      if (this._windowDark !== next.dark) {
        theme.setWindowBg(next.dark);
        this._windowDark = next.dark;
      }
      if (this.data.dark === next.dark && this.data.theme === next.theme) return;
      this.setData(next);
      if (this._front && this._front.data.dark !== next.dark) this._front._applyTheme();
    },

    onTabTap(e) {
      this.showTab(e.currentTarget.dataset.key);
    },

    onPaneReady(e) {
      var key = e.currentTarget.dataset.key;
      this._panes[key] = this.selectComponent('#pane-' + key);
      if (this._target === key) this.showTab(key);
    },

    _cancelPending() {
      this._serial++;
      if (this._pending && this._pending.onHide) this._pending.onHide();
      this._pending = null;
    },

    showTab(key) {
      if (!nav.hasTab(key)) return;
      if (this._target !== key) this._cancelPending();
      this._target = key;
      if (!this._visible) return;
      if (!this.data.mounted[key]) {
        this.setData({ ['mounted.' + key]: true });
        return;
      }
      var pane = this._panes[key];
      if (!pane || pane === this._front || pane === this._pending) return;

      var serial = ++this._serial;
      this._pending = pane;
      if (!pane._tabStarted) {
        pane._tabStarted = true;
        pane.onLoad(key === this._entry ? this._query : {});
      }
      // 直达回顾等入口可能在 onLoad 内改选另一页。
      if (this._serial !== serial) return;
      pane.onShow();

      // 先让目标的本地数据和主题渲染完，再用一次 setData 同时切换可见内容和底栏。
      // 连点或切后台时，较早的回调不能把用户带回前一个标签。
      pane.setData({ renderSerial: serial }, () => {
        if (!this._visible || this._serial !== serial) return;
        if (this._front && this._front.onHide) this._front.onHide();
        this._front = pane;
        this._pending = null;
        if (this.data.active !== key) this.setData({ active: key });
      });
    },

    onShareAppMessage() { return share.msg(this.data.active); },
    onShareTimeline() {
      var result = share.timeline(this.data.active);
      result.query += '&tab=' + this.data.active;
      return result;
    }
  };
};
