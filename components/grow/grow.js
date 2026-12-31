var util = require('../../utils/util.js');
var store = require('../../utils/store.js');
var who = require('../../utils/who.js');
var icons = require('../../utils/icons.js');
var themeCfg = require('../../utils/theme.js');
var interpret = require('../../utils/growth_interpret.js');
var motor = require('../../utils/motor.js');
var vaccine = require('../../utils/vaccine.js');
var sync = require('../../utils/sync.js');
var babysync = require('../../utils/babysync.js');
var pr = require('../../utils/pull-refresh.js');
var nav = require('../../utils/navigation.js');
var tabPanel = require('../../utils/tab-panel.js');

Component(tabPanel({
  data: {
    sbH: themeCfg.statusBarHeight(),
    theme: store.getTheme(), dark: store.getDark(), c: {},
    sproutIcon: '', growthIcon: '', growthEntryIcon: '', vaccineIcon: '', motorIcon: '', checkIcon: '',
    // 自绘下拉刷新（状态机在 utils/pull-refresh.js，跟随手势的动画在 utils/pull-refresh.wxs）
    pull: pr.initial(),
    curGrow: 'weight',
    growSegs: [{ k: 'weight', label: '体重' }, { k: 'height', label: '身高' },
               { k: 'head', label: '头围' }, { k: 'bmi', label: 'BMI' }],
    whoHint: '',
    bannerT: '', bannerS: '',
    growStats: [],
    interp: null,
    // 成长计划
    growthStat: '', vacStat: '', motorStat: '',
    sheetType: '',
    // 生长数据录入
    growthForm: { date: '', weight: '', height: '', head: '' },
    growthLast: '',
    vacDoneOpen: false, vacCare: null, showVacCare: false,
    vacDose: null, showVacDose: false, vacProofMiss: 0,
    vacScheme: 'free', vacSchemeName: '免费基础', vacSchemeOpen: false,
    vacSummaries: [], vacStats: null,
    vacItems: [], vacDoneList: [], vacDueToday: [], vacCustomAll: [], vacCustomCount: 0,
    vacExtraText: '', showVacAdd: false,
    vacEntry: { total: 0, done: 0, pct: 0, ok: false, count: 0, groups: [], gapIds: [], gapText: '', daysLeft: null },
    motorCats: [], motorHow: null, showMotorHow: false,
    toastShow: false, toastMsg: ''
  },

  onLoad(query) {
    var q = query || {};
    if (typeof q === 'string') {
      var m = /(?:^|&)sheet=([^&]+)/.exec(q);
      q = m ? { sheet: decodeURIComponent(m[1]) } : {};
    }
    store.init();
    this._fam = store.familyCode();
    this._theme = store.getTheme();
    this._applyTheme();
    this.renderGrowth();
    this.refreshPlan();
    // AI 卡片 handoff：按 query.sheet 打开对应面板
    if (q.sheet) {
      if (q.sheet === 'growth') this.openGrowth();
      else if (q.sheet === 'vaccine') this.openVaccine();
      else if (q.sheet === 'motor') this.openMotor();
    }
  },

  onShow() {
    // onLoad 已加载首次内容，首次 onShow 只处理入口和同步。
    var fam = store.familyCode();
    var refresh = this._shown || this._fam !== fam;
    this._shown = true;
    if (this._fam !== fam) {
      this.setData({ vacItems: [], vacStats: null, motorCats: [], items: [] });
    }
    this._fam = fam;
    // 主题可能已在"我的"页切换，回来时同步
    if (this._theme !== store.getTheme() || this._dark !== store.getDark()) {
      this._theme = store.getTheme();
      this._applyTheme(refresh);
    }
    if (refresh) {
      this.renderGrowth();
      this.refreshPlan();
    }
    // 今天正好是接种日 → 弹一次提醒（同一天只弹一次）
    this.checkVaccineDue();
    // 从首页「今日待办」点疫苗过来：直接打开疫苗面板
    if (wx.getStorageSync('bbg_open_vaccine') === '1') {
      try { wx.removeStorageSync('bbg_open_vaccine'); } catch (e) {}
      this.openVaccine();
    }
    // 准实时同步：生长/疫苗在另一台手机改过 → 拉到后重算曲线与计划
    var that = this;
    sync.poke().then(function (changed) {
      if (!changed) return;
      that.renderGrowth();
      that.refreshPlan();
    }).catch(function () {});
  },

  /* ============ 下拉刷新（自绘，5 个页面共用一套状态机） ============ */
  // 状态机在 utils/pull-refresh.js：五态切换、最短展示 700ms、1.5s 合并窗口、
  // 超时兜底、成功/失败都一定收起，都在那里。这里只负责挂载 + 定义「刷新什么」。
  _ensurePull() {
    if (this._pull) return this._pull;
    var that = this;
    this._pull = pr.create({
      setData: function (patch) { that.setData(patch); },
      work: function () { return that._pullWork(); },
      vibrate: function () { if (wx.vibrateShort) wx.vibrateShort({ type: 'light' }); },
      // 兼容：万一页面级下拉仍开着，每次下拉都顺手收尾，防系统圈卡住
      stopSystem: function () { wx.stopPullDownRefresh(); }
    });
    return this._pull;
  },

  // 下拉真正干的事：强制拉一次全量快照，再重算曲线与计划（不受 poke 节流限制）
  _pullWork() {
    var that = this;
    if (!babysync.enabled()) {
      this.renderGrowth();     // 本地模式：只重算本机数据，秒回（③ 的最短展示由状态机兜住）
      this.refreshPlan();
      return;
    }
    return sync.pullNow(true).then(function () {
      that.renderGrowth();
      that.refreshPlan();
    });
  },

  // 松手达阈值 → 触发刷新（scroll-view 的 bindrefresherrefresh）
  onPullRefresh() { this._ensurePull().refresh(); },
  // 兼容别名，仅供旧自检脚本调用；页面级下拉已关闭，不会被系统调用
  onPullDownRefresh() { this.onPullRefresh(); },
  // 下面四个由 WXS（逐帧跟随手势那一套）回调
  onPullBegin() { this._ensurePull().begin(); },
  onPullArmed() { this._ensurePull().armed(); },
  onPullDisarmed() { this._ensurePull().disarmed(); },
  onPullRestore() { this._ensurePull().restore(); },

  _applyTheme(willRender) {
    var dark = store.getDark();
    var redraw = this.data.dark !== dark && this.data.growStats.length > 0;
    this._dark = dark;
    var c = themeCfg.canvasColors(this._theme, dark);
    this.setData({
      theme: this._theme, dark: dark, c: c,
      sproutIcon: icons.icon('sprout', '#ffffff'),
      growthIcon: icons.icon('growth', '#ffffff'),
      growthEntryIcon: icons.icon('growth', c.leafD),
      vaccineIcon: icons.icon('vaccine', c.skyD),
      motorIcon: icons.icon('motor', c.sun2),
      // 下拉刷新「已更新」态里的对勾
      checkIcon: icons.icon('check', '#ffffff')
    });
    // 跟随系统切换时，当前页的 canvas 不会自动重绘。
    if (redraw && !willRender) this.renderGrowth();
  },

  switchGrow(e) {
    var k = e.currentTarget.dataset.k;
    this.setData({ curGrow: k }, () => this.renderGrowth());
  },

  renderGrowth() {
    var revision = this._chartRevision = (this._chartRevision || 0) + 1;
    var baby = store.getBaby();
    if (!baby || !baby.birth) {
      this._chart = null;
      this.setData({
        growStats: [],
        bannerT: '请先录入宝宝资料',
        bannerS: '录入出生日期后，才能按 WHO 标准评估生长百分位',
        interp: null,
        whoHint: ''
      });
      return;
    }
    // 早产/超龄提示
    var cw = who.correctedWeeksOf(baby.gestWeeks);
    var hint = '';
    if (cw) {
      var cM = who.ageMonthsCorrected(baby.birth, util.todayStr(), baby.gestWeeks);
      hint = '早产 ' + baby.gestWeeks + ' 周：百分位按矫正月龄 ' + (cM || 0).toFixed(1) + ' 月算（2 岁后不再校正）';
    } else {
      var am = who.ageMonths(baby.birth, util.todayStr());
      if (am != null && am > who.MAX_MONTH) hint = '宝宝已超过 5 岁，WHO 0–5 岁标准不再适用';
    }
    this.setData({ whoHint: hint });
    var growth = store.getGrowth();
    // 首次建档时，等 wx:if 创建画布后再查询实际尺寸。
    this._calcStats(baby, growth, () => this._renderChart(baby, growth, revision));
  },

  _renderChart(baby, growth, revision) {
    var that = this;
    this.createSelectorQuery().select('#growCanvas').fields({ node: true, size: true }).exec(function (res) {
      if (revision !== that._chartRevision || !res || !res[0] || !res[0].node) return;
      var canvas = res[0].node;
      var dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      var W = res[0].width, H = res[0].height;
      if (!W || !H) return;
      var metric = that.data.curGrow;
      var key = JSON.stringify([W, H, dpr, metric, growth[metric].pts, baby.birth, baby.gender,
        baby.gestWeeks, util.todayStr(), that.data.theme, that.data.dark]);
      var last = that._chart;
      // 设置 width/height 会清空整张画布。返回时保留原图，仅在尺寸变化后重置坐标。
      var resize = !last || last.canvas !== canvas || last.w !== W || last.h !== H || last.dpr !== dpr;
      if (!resize && last.key === key) return;
      var ctx = canvas.getContext('2d');
      if (resize) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        ctx.scale(dpr, dpr);
      }
      that._drawGrowth(ctx, W, H, baby, growth[metric]);
      that._chart = { canvas: canvas, key: key, w: W, h: H, dpr: dpr };
    });
  },

  _calcStats(baby, growth, onRendered) {
    var labels = { weight: '体重', height: '身高', head: '头围', bmi: 'BMI' };
    var stats = ['weight', 'height', 'head', 'bmi'].map(function (k) {
      var meta = growth[k];
      var pts = (meta && meta.pts) || [];
      if (!pts.length) {
        return { label: labels[k], value: '--', unit: (meta && meta.unit) || '', band: '未记录', cls: 'low', pct: 0 };
      }
      var last = pts[pts.length - 1];
      var dateStr = util.addDays(baby.birth, last[0]);
      var r = who.growthPct(baby.birth, dateStr, last[1], k, baby.gender, baby.gestWeeks);
      var band = r ? who.pctLabel(r.p) + ' · ' + r.band : '--';
      var cls = 'good';
      if (r) { if (r.p < 15) cls = 'low'; else if (r.p > 85) cls = 'warn'; }
      return { label: labels[k], value: last[1], unit: meta.unit, band: band, cls: cls, pct: r ? Math.round(r.p) : 0 };
    });
    // banner 用当前指标
    var meta = growth[this.data.curGrow];
    var pts = (meta && meta.pts) || [];
    var bannerT = '暂无数据';
    var bannerS = '还没有' + ((meta && meta.label) || '生长') + '记录';
    if (pts.length) {
      var last = pts[pts.length - 1];
      var dateStr = util.addDays(baby.birth, last[0]);
      var r = who.growthPct(baby.birth, dateStr, last[1], this.data.curGrow, baby.gender, baby.gestWeeks);
      bannerT = r ? (who.pctLabel(r.p) + ' · ' + r.band) : '暂无数据';
      bannerS = r ? (meta.label + ' ' + last[1] + meta.unit + ' · 生长' + r.band) : '请先记录生长数据';
    }
    var interp = interpret.interpret(baby, growth);
    this.setData({ growStats: stats, bannerT: bannerT, bannerS: bannerS, interp: interp }, onRendered);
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
      var r = who.growthPct(baby.birth, dateStr, p[1], this.data.curGrow, baby.gender, baby.gestWeeks);
      if (r && r.ageM >= 0 && r.ageM <= who.MAX_MONTH) pts.push({ x: r.ageM, v: p[1], r: r });
    }.bind(this));

    // xMax：横轴取「今天月龄」与「最后数据点月龄」的较大者，留 6% 右余量
    var todayAge = who.ageMonthsCorrected(baby.birth, util.todayStr(), baby.gestWeeks);
    var xMax = Math.max(todayAge || 1, pts.length ? pts[pts.length - 1].x : 1);
    xMax = Math.min(who.MAX_MONTH, Math.max(1, xMax * 1.06));
    function X(ageM) { return padL + (ageM / xMax) * (VW - padL - padR); }

    // 采样 5 条百分位曲线
    var SEG = 24;
    var yAll = [];
    var curves = who.PCT_Z.map(function (pz) {
      var seg = [];
      for (var k = 0; k <= SEG; k++) {
        var am = xMax * k / SEG;
        var lms = who.lmsAt(this.data.curGrow, am, baby.gender);        if (lms) { var v = who.lmsX(lms, pz.z); seg.push([am, v]); yAll.push(v); }
      }
      return { p: pz.p, seg: seg };
    }.bind(this));
    pts.forEach(function (p) { yAll.push(p.v); });
    var mn = Math.min.apply(null, yAll), mx = Math.max.apply(null, yAll);
    var pad = (mx - mn) * 0.06 || 1;
    mn -= pad; mx += pad;

    // 网格线（3 段）
    ctx.strokeStyle = c.line; ctx.lineWidth = 1;
    // 轴文字颜色走主题变量（原来写死 #AAB39F，个别主题下发灰看不清）
    ctx.fillStyle = c.ink3 || '#AAB39F'; ctx.font = Math.max(10, Math.round(12 * sx)) + 'px sans-serif'; ctx.textAlign = 'right';
    for (var gi = 0; gi <= 3; gi++) {
      var gv = mn + (mx - mn) * gi / 3;
      var gy = Y(gv, mn, mx) * sy;
      ctx.beginPath(); ctx.moveTo(padL * sx, gy); ctx.lineTo((VW - padR) * sx, gy); ctx.stroke();
      ctx.fillText(gv.toFixed(1), (padL - 4) * sx, gy + 3 * sy);
    }

    // 5 条曲线
    curves.forEach(function (cv) {
      ctx.strokeStyle = cv.p === 50 ? c.leaf : c.line;
      ctx.lineWidth = (cv.p === 50 ? 1.5 : 1) * sx;
      ctx.setLineDash(cv.p === 50 ? [5 * sx, 4 * sx] : [3 * sx, 3 * sx]);
      ctx.beginPath();
      cv.seg.forEach(function (s, i) {
        var px = X(s[0]) * sx, py = Y(s[1], mn, mx) * sy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.setLineDash([]);
      // 右端标签
      var lastSeg = cv.seg[cv.seg.length - 1];
      ctx.fillStyle = cv.p === 50 ? c.leafD : (c.ink3 || '#AAB39F');
      ctx.textAlign = 'left';
      ctx.fillText('P' + cv.p, (VW - padR + 4) * sx, Y(lastSeg[1], mn, mx) * sy + 3 * sy);
    });

    // 数据折线 + 点
    if (pts.length) {
      ctx.strokeStyle = c.leafD; ctx.lineWidth = 2.5 * sx; ctx.setLineDash([]);
      ctx.beginPath();
      pts.forEach(function (p, i) {
        var px = X(p.x) * sx, py = Y(p.v, mn, mx) * sy;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.fillStyle = c.leafD; ctx.strokeStyle = c.card2; ctx.lineWidth = 1.5 * sx;
      pts.forEach(function (p) {
        ctx.beginPath(); ctx.arc(X(p.x) * sx, Y(p.v, mn, mx) * sy, 4 * sx, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
    }

    // 月龄刻度
    ctx.fillStyle = c.ink3 || '#AAB39F'; ctx.textAlign = 'center';
    var mStep = xMax <= 6 ? 1 : (xMax <= 12 ? 2 : (xMax <= 24 ? 3 : (xMax <= 36 ? 6 : 12)));
    for (var m = 0; m <= xMax; m += mStep) {
      ctx.fillText(m + '月', X(m) * sx, (VH - padB + 14) * sy);
    }
  },

  /* ============ 成长计划：疫苗 / 运动发育 ============ */
  // 新家庭未录入宝宝资料时，统一引导到「我的」并自动打开资料表单
  _requireBaby() {
    if (store.getBaby()) return true;
    try { wx.setStorageSync('bbg_open_baby', '1'); } catch (e) {}
    nav.go('me');
    return false;
  },

  refreshPlan() {
    var baby = store.getBaby();
    if (!baby || !baby.birth) {
      this.setData({ growthStat: '待录入资料', vacStat: '--', motorStat: '--' });
      return;
    }
    var growth = store.getGrowth();
    var motorDone = store.getMotor();

    // 疫苗：优先显示「今天该打」，否则显示下一针
    var vacStat = '未设置方案';
    try {
      var ctx = this._vacCtx();
      var sched = vaccine.buildSchedule({
        birth: baby.birth, scheme: ctx.planData.scheme, custom: ctx.planData.custom,
        dates: ctx.planData.dates, doneMap: ctx.done
      });
      var due = vaccine.dueToday(sched);
      var nd = vaccine.nextDose(sched);
      // 方案漏了入园必查的疫苗时，卡片上直接点名，比「下次打什么」更值得提醒
      var entry0 = vaccine.entryCheck({ items: sched.items, doneMap: ctx.done, birth: baby.birth });
      if (due.length) vacStat = '今天该打 · ' + shortName(due[0].name);
      else if (entry0.gapIds.length) vacStat = '入园必查缺 ' + entry0.gapIds.length + ' 种';
      else if (nd) vacStat = '下次 · ' + shortName(nd.name) + '\n' + md(nd.dueDate);
      else vacStat = '全部完成';
    } catch (e) {
      console.warn('[grow] 疫苗排期失败', e);
    }

    var cats = motor.motorList(baby.birth, motorDone);
    var pending = [];
    cats.forEach(function (cat) { cat.items.forEach(function (it) { if (!it.done && !it.overdue) pending.push(it); }); });
    var motorStat = pending.length ? pending.slice(0, 2).map(function (x) { return x.name; }).join(' · ') : '全部达成';

    // 生长数据统计：最近一次体重 + 测量日期
    var wpts = growth.weight.pts || [];
    var growthStat = wpts.length
      ? ('最近 ' + wpts[wpts.length - 1][1] + 'kg\n' + md(util.addDays(baby.birth, wpts[wpts.length - 1][0])))
      : '未记录';

    this.setData({ growthStat: growthStat, vacStat: vacStat, motorStat: motorStat });
  },

  /* ============ 疫苗方案 ============ */
  // 统一取数：旧版 18 条记录先迁移到新剂次 key，方案缺省用「免费基础」
  _vacCtx() {
    var baby = store.getBaby();
    var done = vaccine.migrateDone(store.getVaccine());
    var planData = store.getVaccinePlan();
    if (!planData) planData = { scheme: 'free', custom: [], dates: {} };
    planData.custom = planData.custom || [];
    planData.dates = planData.dates || {};
    if (!planData.scheme) planData.scheme = 'free';
    return { baby: baby, planData: planData, done: done };
  },

  openVaccine() {
    if (!this._requireBaby()) return;
    var ctx = this._vacCtx();
    // 旧记录迁移一次，避免每次重算
    var rawDone = store.getVaccine();
    if (JSON.stringify(rawDone) !== JSON.stringify(ctx.done)) store.setVaccine(ctx.done);

    var birth = ctx.baby.birth;
    var sched = vaccine.buildSchedule({
      birth: birth, scheme: ctx.planData.scheme, custom: ctx.planData.custom,
      dates: ctx.planData.dates, doneMap: ctx.done
    });
    var summaries = vaccine.schemeSummaries(birth);
    var cur = null;
    summaries.forEach(function (s) { if (s.id === ctx.planData.scheme) cur = s; });

    // 追加疫苗：当前方案之上额外选的整套产品
    var extraNames = [];
    (ctx.planData.custom || []).forEach(function (id) {
      var p = vaccine.productById(id);
      if (p) extraNames.push(p.name.replace(/（.*?）/, ''));
    });

    // 首次还没选过方案时展开方案卡；选过之后收起成一个按钮
    var shouldOpen = this.data.vacSchemeOpen;
    if (ctx.planData.chosen !== true) shouldOpen = true;

    // 入园必查：满 3 岁报名要交接种查验证明，缺哪几种在这儿点名
    var entry = vaccine.entryCheck({ items: sched.items, doneMap: ctx.done, birth: birth });
    entry.groups = entry.groups.map(function (g) {
      return {
        id: g.id, name: g.name, need: g.need, got: g.got, ok: g.ok, gap: g.gap,
        text: g.ok ? '✓' : (g.got + '/' + g.need),
        nextText: g.next ? (g.next.name.replace(/（.*?）/, '') + ' ' + g.next.label) : ''
      };
    });

    var doneItems = sched.items.filter(function (x) { return x.done; });
    // 有几条已接种记录没填门诊/批号，在「已接种」标题上提示补录
    var proofMiss = doneItems.filter(function (x) { return !x.clinic && !x.batch; }).length;

    this.setData({
      sheetType: 'vaccine',
      vacEntry: entry,
      vacScheme: ctx.planData.scheme,
      vacSchemeName: ctx.planData.scheme === 'custom'
        ? ('自定义' + (ctx.planData.custom.length ? '（' + ctx.planData.custom.length + ' 种）' : ''))
        : (cur ? cur.name : '免费基础'),
      vacSchemeOpen: shouldOpen,
      vacSummaries: summaries,
      vacStats: sched.stats,
      vacItems: sched.items.filter(function (x) { return !x.done; }),
      vacDoneList: doneItems,
      vacProofMiss: proofMiss,
      vacDueToday: vaccine.dueToday(sched),
      vacCustomAll: vaccine.customCatalog(ctx.planData.custom, vaccine.schemeProductIds(ctx.planData.scheme)),
      vacCustomCount: ctx.planData.custom.length,
      vacExtraText: extraNames.join('、'),
      vacDoneOpen: this.data.vacDoneOpen
    });
  },

  toggleVacScheme() {
    this.setData({ vacSchemeOpen: !this.data.vacSchemeOpen });
  },

  chooseVacScheme(e) {
    var id = e.currentTarget.dataset.id;
    var ctx = this._vacCtx();
    ctx.planData.scheme = id;
    ctx.planData.chosen = true;
    // 新方案已经包含的疫苗，从「追加」里剔掉，避免出现“已追加但等于没追”的情况
    var base = vaccine.schemeProductIds(id);
    ctx.planData.custom = (ctx.planData.custom || []).filter(function (pid) {
      return base.indexOf(pid) < 0;
    });
    store.setVaccinePlan(ctx.planData);
    this.setData({ vacSchemeOpen: false });
    this.openVaccine();
    this.refreshPlan();
    if (id === 'custom') this.toast('到「追加疫苗」里挑选，生成自己的方案');
  },

  // 入园必查有缺口时一键补齐：把方案里缺的必查疫苗追加进去（只补没包含的，已打完的不动）
  fillEntry() {
    var ctx = this._vacCtx();
    var sched = vaccine.buildSchedule({
      birth: ctx.baby.birth, scheme: ctx.planData.scheme, custom: ctx.planData.custom,
      dates: ctx.planData.dates, doneMap: ctx.done
    });
    var entry = vaccine.entryCheck({ items: sched.items, doneMap: ctx.done, birth: ctx.baby.birth });
    var add = entry.gapIds || [];
    if (!add.length) { this.toast('方案里已经有这些疫苗了'); return; }
    ctx.planData.custom = (ctx.planData.custom || []).concat(add);
    ctx.planData.chosen = true;
    store.setVaccinePlan(ctx.planData);
    this.openVaccine();
    this.refreshPlan();
    this.toast('已补进 ' + add.length + ' 种必查疫苗');
  },

  // 追加/移除某个疫苗（任何方案都能追加）
  toggleCustomProduct(e) {
    var id = e.currentTarget.dataset.id;
    var ctx = this._vacCtx();
    // 方案里已经有的不重复追加
    if (vaccine.schemeProductIds(ctx.planData.scheme).indexOf(id) >= 0) {
      this.toast('当前方案已包含这支疫苗');
      return;
    }
    var list = ctx.planData.custom.slice();
    var i = list.indexOf(id);
    var product = vaccine.productById(id);
    if (i >= 0) {
      list.splice(i, 1);
      this.toast('已移除 ' + (product ? product.name : ''));
    } else {
      list.push(id);
      this.toast('已追加 ' + (product ? product.name : ''));
    }
    ctx.planData.custom = list;
    ctx.planData.chosen = true;
    store.setVaccinePlan(ctx.planData);
    this.openVaccine();
    this.refreshPlan();
  },

  openVacAdd() { this.setData({ showVacAdd: true }); },
  closeVacAdd() { this.setData({ showVacAdd: false }); },

  // 改日期：已接种改「实际接种日」，未接种改「计划日」
  onVacDate(e) {
    var key = e.currentTarget.dataset.k;
    var val = e.detail.value;
    if (!key || !val) return;
    var done = vaccine.migrateDone(store.getVaccine());
    if (done[key]) {
      // 改已接种的日期：门诊/批号/反应要留着，只换日期
      var rec = vaccine.doseOf(done[key]);
      rec.date = val;
      done[key] = vaccine.packDose(rec);
      store.setVaccine(done);
    } else {
      var planData = store.getVaccinePlan() || { scheme: 'free', custom: [], dates: {} };
      planData.dates = planData.dates || {};
      planData.dates[key] = val;
      store.setVaccinePlan(planData);
    }
    this.openVaccine();
    this.refreshPlan();
    this.toast('日期已改为 ' + val);
  },

  toggleVacDone(e) {
    var key = e.currentTarget.dataset.k;
    var done = vaccine.migrateDone(store.getVaccine());
    if (done[key]) {
      // 取消勾选：直接撤销，不弹注意事项
      delete done[key];
      store.setVaccine(done);
      this.openVaccine();
      this.refreshPlan();
      return;
    }
    // 勾选完成前先取到这一剂的信息（openVaccine 后列表会重建）
    var hit = null;
    (this.data.vacItems || []).forEach(function (x) { if (x.key === key) hit = x; });
    done[key] = util.todayStr();
    store.setVaccine(done);
    this.openVaccine();
    this.refreshPlan();
    if (hit) {
      this.setData({
        vacCare: vaccine.aftercareFor(hit.productId, hit.label),
        showVacCare: true
      });
    }
  },

  closeVacCare() { this.setData({ showVacCare: false }); },

  toggleVacOpen() { this.setData({ vacDoneOpen: !this.data.vacDoneOpen }); },

  /* ---------------- 接种详情：门诊 / 批号 / 反应 ---------------- */
  openVacDose(e) {
    var key = e.currentTarget.dataset.k;
    var hit = null;
    (this.data.vacDoneList || []).forEach(function (x) { if (x.key === key) hit = x; });
    if (!hit) return;
    this.setData({
      vacDose: {
        key: key, name: hit.name, label: hit.label,
        date: hit.doneDate || '', clinic: hit.clinic || '',
        batch: hit.batch || '', note: hit.note || ''
      },
      showVacDose: true
    });
  },

  closeVacDose() { this.setData({ showVacDose: false }); },

  onDoseDate(e) {
    var v = e.detail.value;
    if (v) this.setData({ 'vacDose.date': v });
  },

  onDoseInput(e) {
    var f = e.currentTarget.dataset.f;
    if (['clinic', 'batch', 'note'].indexOf(f) < 0) return;
    var patch = {};
    patch['vacDose.' + f] = e.detail.value || '';
    this.setData(patch);
  },

  saveVacDose() {
    var d = this.data.vacDose;
    if (!d || !d.key) return;
    var done = vaccine.migrateDone(store.getVaccine());
    if (!done[d.key]) { this.closeVacDose(); return; }
    done[d.key] = vaccine.packDose({
      date: d.date || util.todayStr(),
      clinic: (d.clinic || '').trim(),
      batch: (d.batch || '').trim(),
      note: (d.note || '').trim()
    });
    store.setVaccine(done);
    this.setData({ showVacDose: false, vacDose: null });
    this.openVaccine();
    this.refreshPlan();
    this.toast('接种记录已保存');
  },

  // 撤销接种：从已接种里删掉这一剂（二次确认，避免误触）
  undoVacDose() {
    var d = this.data.vacDose;
    if (!d || !d.key) return;
    var that = this;
    wx.showModal({
      title: '撤销这一剂？',
      content: d.name + ' · ' + d.label + ' 会从「已接种」里去掉，排期按参考月龄重算，门诊/批号也会一起清掉。',
      confirmText: '撤销',
      cancelText: '再想想',
      success: function (res) {
        if (!res.confirm) return;
        var done = vaccine.migrateDone(store.getVaccine());
        delete done[d.key];
        store.setVaccine(done);
        that.setData({ showVacDose: false, vacDose: null });
        that.openVaccine();
        that.refreshPlan();
        that.toast('已撤销');
      }
    });
  },

  // 每天到接种日提醒一次；另外按「满 3 岁倒计时」做 4 个入园查漏节点提醒（每节点只弹一次）
  checkVaccineDue() {
    var baby = store.getBaby();
    if (!baby || !baby.birth) return;
    var today = util.todayStr();
    var ctx = this._vacCtx();
    var gates = store.getVaccineGate();
    var r = vaccine.reminder({
      birth: baby.birth, scheme: ctx.planData.scheme, custom: ctx.planData.custom,
      dates: ctx.planData.dates, doneMap: ctx.done, today: today,
      dueFired: store.getVaccineRemind() === today,
      gatesFired: gates
    });
    if (!r) return;
    if (r.kind === 'due') store.setVaccineRemind(today);
    else { gates[r.gateId] = today; store.setVaccineGate(gates); }
    var that = this;
    wx.showModal({
      title: r.title,
      content: r.content,
      confirmText: r.confirmText,
      cancelText: '知道了',
      success: function (res) { if (res.confirm) that.openVaccine(); }
    });
  },

  openMotor() {
    if (!this._requireBaby()) return;
    var baby = store.getBaby();
    this.setData({ sheetType: 'motor', motorCats: motor.motorList(baby.birth, store.getMotor()) });
  },

  // 每个动作怎么练：文字步骤 + 示意图
  openMotorHow(e) {
    var key = e.currentTarget.dataset.k;
    var c = this.data.c || {};
    var colors = { ink: c.ink, accent: c.sun2 };
    var how = motor.trainingFor(key, colors);
    if (how) this.setData({ motorHow: how, showMotorHow: true });
  },

  closeMotorHow() { this.setData({ showMotorHow: false }); },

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
    if (!this._requireBaby()) return;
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
    if (!baby || !baby.birth) { this.toast('请先在「我的」里填写出生日期'); return; }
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
  noop() {},

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1600);
  }
}));

function shortName(name) {
  return (name || '').replace(/（第.*?）/, '');
}
function md(dateStr) {
  if (!dateStr) return '';
  var p = dateStr.split('-');
  return (parseInt(p[1], 10)) + '-' + (parseInt(p[2], 10));
}
