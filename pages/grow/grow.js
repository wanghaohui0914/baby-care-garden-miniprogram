var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var who = require('../../utils/who.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var interpret = require('../../utils/growth_interpret.js');
var plan = require('../../utils/plan.js');

Page({
  data: {
    theme: 'spring', dark: false, c: {},
    sproutIcon: '', growthIcon: '', growthEntryIcon: '', vaccineIcon: '', motorIcon: '', checkIcon: '',
    curGrow: 'weight',
    growSegs: [{ k: 'weight', label: '体重' }, { k: 'height', label: '身高' }, { k: 'head', label: '头围' }],
    bannerT: '', bannerS: '',
    growStats: [],
    interp: null,
    // 成长计划
    growthStat: '', vacStat: '', motorStat: '',
    sheetType: '',
    // 生长数据录入
    growthForm: { date: '', weight: '', height: '', head: '' },
    growthLast: '',
    vacNext: null, vacPending: [], vacDone: [], vacDoneOpen: false,
    motorCats: [],
    toastShow: false, toastMsg: ''
  },

  onLoad() {
    var win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    this.setData({ sbH: win.statusBarHeight || 20 });
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this._applyTheme();
    this.renderGrowth();
    this.refreshPlan();
  },

  onShow() {
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._dark = store.getDark();
      this._applyTheme();
      this.renderGrowth();
    }
    this.refreshPlan();
  },

  _applyTheme() {
    // 暗色模式下同步 tabBar 配色/图标与窗口背景（theme.js 统一处理，防切页闪白）
    themeCfg.applyChrome(store.getDark());
    var dark = store.getDark();
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c,
      sproutIcon: icons.icon('sprout', '#ffffff'),
      growthIcon: icons.icon('growth', '#ffffff'),
      growthEntryIcon: icons.icon('growth', c.leafD),
      vaccineIcon: icons.icon('vaccine', c.skyD),
      motorIcon: icons.icon('motor', c.sun2),
      checkIcon: icons.icon('check', '#ffffff')
    });
  },

  switchGrow(e) {
    var k = e.currentTarget.dataset.k;
    this.setData({ curGrow: k }, () => this.renderGrowth());
  },

  renderGrowth() {
    var baby = store.getBaby();
    var growth = store.getGrowth();
    this._calcStats(baby, growth);
    var that = this;
    this.createSelectorQuery().select('#growCanvas').fields({ node: true, size: true }).exec(function (res) {
      if (!res || !res[0] || !res[0].node) return;
      var canvas = res[0].node;
      var ctx = canvas.getContext('2d');
      var dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      var W = res[0].width, H = res[0].height;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.scale(dpr, dpr);
      that._drawGrowth(ctx, W, H, baby, growth[that.data.curGrow]);
    });
  },

  _calcStats(baby, growth) {
    var labels = { weight: '体重', height: '身高', head: '头围' };
    var stats = ['weight', 'height', 'head'].map(function (k) {
      var meta = growth[k];
      var last = meta.pts[meta.pts.length - 1];
      var dateStr = util.addDays(baby.birth, last[0]);
      var r = who.growthPct(baby.birth, dateStr, last[1], k);
      var band = r ? who.pctLabel(r.p) + ' · ' + r.band : '--';
      var cls = 'good';
      if (r) { if (r.p < 15) cls = 'low'; else if (r.p > 85) cls = 'warn'; }
      return { label: labels[k], value: last[1], unit: meta.unit, band: band, cls: cls };
    });
    // banner 用当前指标
    var meta = growth[this.data.curGrow];
    var last = meta.pts[meta.pts.length - 1];
    var dateStr = util.addDays(baby.birth, last[0]);
    var r = who.growthPct(baby.birth, dateStr, last[1], this.data.curGrow);
    var bannerT = r ? (who.pctLabel(r.p) + ' · ' + r.band) : '暂无数据';
    var bannerS = r ? (meta.label + ' ' + last[1] + meta.unit + ' · 生长' + r.band) : '请先记录生长数据';
    var interp = interpret.interpret(baby, growth);
    this.setData({ growStats: stats, bannerT: bannerT, bannerS: bannerS, interp: interp });
  },

  _drawGrowth(ctx, W, H, baby, meta) {
    var c = this.data.c;
    var padL = 34, padR = 40, padT = 16, padB = 28;
    var VW = 360, VH = 200;
    var sx = W / VW, sy = H / VH;
    function Y(v, mn, mx) { return padT + (1 - (v - mn) / (mx - mn)) * (VH - padT - padB); }

    ctx.clearRect(0, 0, W, H);

    // 数据点 → 百分位
    var pts = [];
    meta.pts.forEach(function (p) {
      var dateStr = util.addDays(baby.birth, p[0]);
      var r = who.growthPct(baby.birth, dateStr, p[1], this.data.curGrow);
      if (r && r.ageM >= 0 && r.ageM <= 24) pts.push({ x: r.ageM, v: p[1], r: r });
    }.bind(this));

    // xMax：横轴取「今天月龄」与「最后数据点月龄」的较大者，留 6% 右余量
    var todayAge = who.ageMonths(baby.birth, util.todayStr());
    var xMax = Math.max(todayAge || 1, pts.length ? pts[pts.length - 1].x : 1);
    xMax = Math.min(24, Math.max(1, xMax * 1.06));
    function X(ageM) { return padL + (ageM / xMax) * (VW - padL - padR); }

    // 采样 5 条百分位曲线
    var SEG = 24;
    var yAll = [];
    var curves = who.PCT_Z.map(function (pz) {
      var seg = [];
      for (var k = 0; k <= SEG; k++) {
        var am = xMax * k / SEG;
        var lms = who.lmsAt(this.data.curGrow, am);
        if (lms) { var v = who.lmsX(lms, pz.z); seg.push([am, v]); yAll.push(v); }
      }
      return { p: pz.p, seg: seg };
    }.bind(this));
    pts.forEach(function (p) { yAll.push(p.v); });
    var mn = Math.min.apply(null, yAll), mx = Math.max.apply(null, yAll);
    var pad = (mx - mn) * 0.06 || 1;
    mn -= pad; mx += pad;

    // 网格线（3 段）
    ctx.strokeStyle = c.line; ctx.lineWidth = 1;
    ctx.fillStyle = '#AAB39F'; ctx.font = Math.round(9 * sx) + 'px sans-serif'; ctx.textAlign = 'right';
    for (var gi = 0; gi <= 3; gi++) {
      var gv = mn + (mx - mn) * gi / 3;
      var gy = Y(gv, mn, mx) * sy;
      ctx.beginPath(); ctx.moveTo(padL * sx, gy); ctx.lineTo((VW - padR) * sx, gy); ctx.stroke();
      ctx.fillText(gv.toFixed(1), (padL - 4) * sx, gy + 3 * sy);
    }

    // 5 条曲线
    curves.forEach(function (cv) {
      ctx.strokeStyle = cv.p === 50 ? c.leaf : c.line;
      ctx.lineWidth = (cv.p === 50 ? 2 : 1) * sx;
      if (cv.p !== 50) ctx.setLineDash([3 * sx, 3 * sx]); else ctx.setLineDash([]);
      ctx.beginPath();
      cv.seg.forEach(function (s, i) {
        var px = X(s[0]) * sx, py = Y(s[1], mn, mx) * sy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      // 右端标签
      var lastSeg = cv.seg[cv.seg.length - 1];
      ctx.fillStyle = cv.p === 50 ? c.leaf : '#AAB39F';
      ctx.textAlign = 'left';
      ctx.fillText('P' + cv.p, (VW - padR + 4) * sx, Y(lastSeg[1], mn, mx) * sy + 3 * sy);
    });

    // 数据折线 + 点
    if (pts.length) {
      ctx.strokeStyle = c.leafD; ctx.lineWidth = 2 * sx; ctx.setLineDash([]);
      ctx.beginPath();
      pts.forEach(function (p, i) {
        var px = X(p.x) * sx, py = Y(p.v, mn, mx) * sy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.fillStyle = c.leafD;
      pts.forEach(function (p) {
        ctx.beginPath(); ctx.arc(X(p.x) * sx, Y(p.v, mn, mx) * sy, 3.5 * sx, 0, Math.PI * 2); ctx.fill();
      });
    }

    // 月龄刻度
    ctx.fillStyle = '#AAB39F'; ctx.textAlign = 'center';
    var mStep = xMax <= 6 ? 1 : (xMax <= 12 ? 2 : 3);
    for (var m = 0; m <= xMax; m += mStep) {
      ctx.fillText(m + '月', X(m) * sx, (VH - padB + 14) * sy);
    }
  },

  /* ============ 成长计划：疫苗 / 运动发育 ============ */
  refreshPlan() {
    var baby = store.getBaby();
    var growth = store.getGrowth();
    var vac = store.getVaccine();
    var motor = store.getMotor();

    var nv = plan.nextVaccine(baby.birth, vac);
    var vacStat = nv ? ('下次 · ' + shortName(nv.name) + ' ' + md(nv.expectedDate)) : '全部完成';

    var cats = plan.motorList(baby.birth, motor);
    var pending = [];
    cats.forEach(function (cat) { cat.items.forEach(function (it) { if (!it.done && !it.overdue) pending.push(it); }); });
    var motorStat = pending.length ? pending.slice(0, 2).map(function (x) { return x.name; }).join(' · ') : '全部达成';

    // 生长数据统计：最近一次体重 + 测量日期
    var wpts = growth.weight.pts || [];
    var growthStat = wpts.length
      ? ('最近 ' + wpts[wpts.length - 1][1] + 'kg · ' + md(util.addDays(baby.birth, wpts[wpts.length - 1][0])))
      : '未记录';

    this.setData({ growthStat: growthStat, vacStat: vacStat, motorStat: motorStat });
  },

  openVaccine() {
    var baby = store.getBaby();
    var vac = store.getVaccine();
    var list = plan.vaccineList(baby.birth, vac);
    var nv = plan.nextVaccine(baby.birth, vac);
    this.setData({
      sheetType: 'vaccine',
      vacNext: nv,
      vacPending: list.filter(function (v) { return !v.done; }),
      vacDone: list.filter(function (v) { return v.done; }),
      vacDoneOpen: false
    });
  },

  toggleVacDone(e) {
    var key = e.currentTarget.dataset.k;
    var vac = store.getVaccine();
    if (vac[key]) delete vac[key]; else vac[key] = util.todayStr();
    store.setVaccine(vac);
    this.openVaccine();
    this.refreshPlan();
  },

  toggleVacOpen() { this.setData({ vacDoneOpen: !this.data.vacDoneOpen }); },

  openMotor() {
    var baby = store.getBaby();
    var motor = store.getMotor();
    this.setData({ sheetType: 'motor', motorCats: plan.motorList(baby.birth, motor) });
  },

  toggleMotor(e) {
    var key = e.currentTarget.dataset.k;
    var motor = store.getMotor();
    if (motor[key]) delete motor[key]; else motor[key] = util.todayStr();
    store.setMotor(motor);
    this.openMotor();
    this.refreshPlan();
  },

  /* ============ 生长数据录入 ============ */
  openGrowth() {
    var baby = store.getBaby();
    var growth = store.getGrowth();
    var wpts = growth.weight.pts || [];
    var last = wpts.length ? wpts[wpts.length - 1] : null;
    var lastDate = (baby.birth && last) ? util.addDays(baby.birth, last[0]) : '';
    this.setData({
      sheetType: 'growth',
      growthLast: last ? ('上次测量：' + lastDate + ' · 体重 ' + last[1] + 'kg') : '',
      growthForm: { date: util.todayStr(), weight: '', height: '', head: '' }
    });
  },
  onGrowthDate(e) { this.setData({ 'growthForm.date': e.detail.value }); },
  onGrowthW(e) { this.setData({ 'growthForm.weight': e.detail.value }); },
  onGrowthH(e) { this.setData({ 'growthForm.height': e.detail.value }); },
  onGrowthHead(e) { this.setData({ 'growthForm.head': e.detail.value }); },
  saveGrowth() {
    var f = this.data.growthForm;
    var baby = store.getBaby();
    if (!baby.birth) { this.toast('请先在「我的」里填写出生日期'); return; }
    var w = parseFloat(f.weight), h = parseFloat(f.height), hc = parseFloat(f.head);
    if (!isFinite(w) && !isFinite(h) && !isFinite(hc)) { this.toast('请至少填写一项数据'); return; }
    if (!f.date) { this.toast('请选择测量日期'); return; }
    var day = util.daysBetween(baby.birth, f.date);
    if (!isFinite(day) || day < 0) { this.toast('测量日期需在出生之后'); return; }
    var growth = store.getGrowth();
    var fields = [['weight', w], ['height', h], ['head', hc]];
    var saved = 0;
    fields.forEach(function (item) {
      var k = item[0], v = item[1];
      if (!isFinite(v)) return;
      var meta = growth[k];
      if (!meta) return;
      var pts = (meta.pts || []).slice();
      var found = false;
      pts = pts.map(function (p) { if (p[0] === day) { found = true; return [day, v]; } return p; });
      if (!found) pts.push([day, v]);
      pts.sort(function (a, b) { return a[0] - b[0]; });
      meta.pts = pts;
      saved++;
    });
    if (!saved) { this.toast('请至少填写一项数据'); return; }
    store.setGrowth(growth);
    this.setData({ sheetType: '' });
    this.renderGrowth();
    this.refreshPlan();
    this.toast('已记录生长数据');
  },

  closeSheet() { this.setData({ sheetType: '' }); },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
});

function shortName(name) {
  return (name || '').replace(/（第.*?）/, '');
}
function md(dateStr) {
  if (!dateStr) return '';
  var p = dateStr.split('-');
  return (parseInt(p[1], 10)) + '-' + (parseInt(p[2], 10));
}
