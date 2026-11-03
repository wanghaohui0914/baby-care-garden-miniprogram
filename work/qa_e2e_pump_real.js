/**
 * QA 端到端实证脚本（1.5.6 吸奶拆分）
 *
 * 与现有 selftest 的区别：现有脚本把 store.addRecord 整个 mock 掉了，只验「传进来的对象长什么样」，
 * 不验「真的写进本地库没有 / 字段有没有补全 / 计数口径对不对」。
 * 本脚本 **不 mock 数据层**，走真实 store.addRecord → wx.setStorageSync('bbg_records')，
 * 断言真落到本地库里的记录结构，并直接读页面 setData 出来的 flowers / 倒计时做口径核对。
 *
 * 用法：node work/qa_e2e_pump_real.js
 */
const path = require('path');
const mem = {};               // 模拟 wx storage
const netFail = process.argv.indexOf('--offline') >= 0;
const calls = { toast: [], req: 0 };

global.wx = {
  getStorageSync: k => (k in mem ? mem[k] : ''),
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: k => { delete mem[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => {
    calls.req++;
    setTimeout(() => {
      if (netFail) { opts.fail && opts.fail({ errMsg: 'request:fail' }); }
      else opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: {} } });
    }, 0);
  },
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => { if (o && o.success) o.success({ confirm: true }); },
  switchTab: () => {}, stopPullDownRefresh: () => {},
  setNavigationBarColor: () => {}, setTabBarStyle: () => {}, setTabBarItem: () => {},
  vibrateShort: () => {},
  createSelectorQuery: () => ({ select: () => ({ fields: () => ({ exec: cb => cb && cb([{ node: null, width: 100, height: 100 }]) }) }) }),
  createCanvasContext: () => null,
  onNetworkStatusChange: () => {}, getNetworkType: o => o && o.success && o.success({ networkType: 'wifi' }),
  canIUse: () => true, getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } })
};
global.getApp = () => ({ globalData: {} });

let homeCfg = null, logCfg = null;
global.Page = cfg => { if (!homeCfg) homeCfg = cfg; else logCfg = cfg; };
global.Component = () => {};

const FAM = 'QAFAM';
mem['bbg_family'] = FAM;

const H = 3600e3;
const now = Date.now();
const dayStart = (() => { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); })();
function todayAt(hh, mm) { var d = new Date(dayStart); d.setHours(hh, mm, 0, 0); return d.getTime(); }
function dstr(ts) { var d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function hmstr(ts) { var d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

function seed(list) { mem['bbg_records'] = list; }
function localRecs() { return mem['bbg_records'] || []; }
// 注意：store 里 lastFeedAt 是按家庭隔离的（_k('bbg_lastFeedAt') = bbg_lastFeedAt@<家庭码>）
const LFA = 'bbg_lastFeedAt@' + FAM;
function lastFeedAt() { return mem[LFA] || ''; }
function clearLastFeedAt() { delete mem[LFA]; }

// 顺序 require：先 home 后 log（Page 捕获两次）
require(path.join(__dirname, '..', 'pages', 'home', 'home.js'));
require(path.join(__dirname, '..', 'pages', 'log', 'log.js'));

function mk(cfg) {
  const p = Object.assign({}, cfg);
  p.data = JSON.parse(JSON.stringify(cfg.data));
  p.setData = function (patch, cb) {
    Object.keys(patch).forEach(k => {
      const ks = String(k).split('.');
      let cur = p.data;
      for (let i = 0; i < ks.length - 1; i++) {
        if (!cur[ks[i]] || typeof cur[ks[i]] !== 'object') cur[ks[i]] = {};
        cur = cur[ks[i]];
      }
      cur[ks[ks.length - 1]] = patch[k];
    });
    if (cb) cb();
  };
  p.createSelectorQuery = global.wx.createSelectorQuery;
  p.drawRing = function () {};      // canvas 不参与逻辑验证
  p.sleepTick = p.sleepTick || function () {};
  return p;
}

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0, pass = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [OK] ' + name); }
  else {
    fail++; failures.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
    console.log('  [!!] ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : ''));
  }
}
function sec(t) { console.log('\n=== ' + t + ' ==='); }

// 渲染出九宫格文案（走页面真实 _renderRecords → _buildFlowers）
function flowerStats(list) {
  const p = mk(logCfg);
  p._undo = { hiddenId: () => '' };
  p._renderRecords(list);
  const out = {};
  (p.data.flowers || []).forEach(f => { out[f.name] = f.stat; });
  return out;
}

(async () => {
  /* ------------------------------------------------------------------ */
  sec('A. 记录页计数口径（任务书判据：2 亲喂 + 1 吸奶 + 1 外出）');
  const base = [
    { id: 'a1', type: 'feed', kind: 'breast', title: '母乳 · 左侧', sub: '15 分钟', t: todayAt(8, 0), date: dstr(todayAt(8, 0)) },
    { id: 'a2', type: 'feed', kind: 'bottle', title: '母乳瓶喂', sub: '120 ml', amount: 120, t: todayAt(11, 0), date: dstr(todayAt(11, 0)) },
    { id: 'a3', type: 'feed', kind: 'pump', title: '吸奶', sub: '20 分钟 · 80ml', dur: 20, amount: 80, t: todayAt(13, 0), date: dstr(todayAt(13, 0)) },
    { id: 'a4', type: 'feed', kind: 'out', title: '外出', sub: '45 分钟', dur: 45, t: todayAt(15, 0), date: dstr(todayAt(15, 0)) }
  ];
  let st = flowerStats(base);
  ok('喂奶格 = 今天 2 次', st['喂奶'] === '今天 2 次', st['喂奶']);
  ok('吸奶格 = 今天 1 次', st['吸奶'] === '今天 1 次', st['吸奶']);
  ok('外出格 = 今天 1 次', st['外出'] === '今天 1 次', st['外出']);
  ok('睡眠/尿布/辅食格不受影响（回落文案）', st['睡眠'] === '开始 · 结束' && st['尿布'] === '尿 · 便' && st['辅食'] === '米粉 · 果泥', [st['睡眠'], st['尿布'], st['辅食']]);

  sec('A2. 计数口径边界');
  st = flowerStats([base[2]]);   // 只有吸奶
  ok('只有吸奶时：喂奶格回落文案（不显示 0 次/不串数）', st['喂奶'] === '亲喂 · 瓶喂', st['喂奶']);
  ok('只有吸奶时：外出格仍回落', st['外出'] === '遛弯 · 晒太阳', st['外出']);
  st = flowerStats([base[3]]);   // 只有外出
  ok('只有外出时：喂奶格回落文案（外出不串到喂奶）', st['喂奶'] === '亲喂 · 瓶喂', st['喂奶']);
  const yest = [{ id: 'y1', type: 'feed', kind: 'pump', dur: 10, amount: 50, t: dayStart - 2 * H, date: dstr(dayStart - 2 * H) }];
  st = flowerStats(yest);
  ok('昨天的吸奶不计入今天', st['吸奶'] === '记时长 · 吸出奶量', st['吸奶']);
  st = flowerStats([{ id: 'n1', type: 'feed', title: '老数据无 kind', sub: '15 分钟', t: todayAt(9, 0), date: dstr(todayAt(9, 0)) }]);
  ok('无 kind 的历史喂奶仍算喂奶（不丢数）', st['喂奶'] === '今天 1 次', st['喂奶']);

  /* ------------------------------------------------------------------ */
  sec('1. 首页倒计时口径：吸奶不进「上次喂奶」');
  const hp = mk(homeCfg);
  hp.data.feedInterval = 3;
  hp._raw = [
    { id: 'p1', type: 'feed', kind: 'pump', dur: 20, amount: 80, t: now - 1 * H, date: dstr(now - 1 * H) },
    { id: 'f1', type: 'feed', kind: 'breast', t: now - 2 * H, date: dstr(now - 2 * H) }
  ];
  hp.renderHomeFeed();
  ok('倒计时取真正喂养那条（不是最新那条吸奶）', hp.data.feedCd && hp.data.feedCd.lastT === (now - 2 * H), hp.data.feedCd && hp.data.feedCd.lastT);
  ok('倒计时「上次喂养」按亲喂那条算', /上次喂养 2 小时/.test(hp.data.todoV || ''), hp.data.todoV);

  const hp2 = mk(homeCfg);
  hp2.data.feedInterval = 3;
  hp2._raw = [{ id: 'p2', type: 'feed', kind: 'pump', dur: 20, amount: 80, t: now - 1 * H, date: dstr(now - 1 * H) }];
  hp2.renderHomeFeed();
  ok('只有吸奶 → 空态「还没有喂养记录」（不拿吸奶顶数）', hp2.data.hasFeed === false && /还没有喂养记录/.test(hp2.data.cdMain || ''), [hp2.data.hasFeed, hp2.data.cdMain]);
  ok('只有吸奶 → 喂奶次数 0', (hp2.data.quickStats || []).some(s => s.k === 'feed' && s.n === '0'), hp2.data.quickStats);
  ok('只有吸奶 → 今日奶量显示「—」（吸出的不算宝宝摄入）', (hp2.data.quickStats || []).some(s => s.k === 'milk' && s.n === '—'), hp2.data.quickStats);

  /* ------------------------------------------------------------------ */
  sec('2/3. 首页吸奶「开始吸奶」计时全链路（真实落库）');
  seed([]); clearLastFeedAt();
  const h = mk(homeCfg);
  h.data.feedInterval = 3;
  h._raw = [];
  h.onPumpTimer();
  ok('点「开始吸奶」弹侧别选择', h.data.sheetType === 'side' && h.data.sidePickKind === 'pump', h.data.sidePickKind);
  ok('吸奶侧别三档（左/右/两侧）', (h.data.sidePickItems || []).length === 3, h.data.sidePickItems);
  h.onSidePick({ currentTarget: { dataset: { idx: 2 } } });   // 两侧
  ok('计时启动 kind=pump mode=both', h._ft && h._ft.kind === 'pump' && h._ft.mode === 'both', h._ft && [h._ft.kind, h._ft.mode]);
  h._ft.startTs = Date.now() - 20 * 60e3;                      // 假装吸了 20 分钟
  h.ftFinish();
  ok('结束计时 → 弹吸出奶量面板（两侧两栏）', h.data.sheetType === 'amount' && h.data.amountBoth === true, [h.data.sheetType, h.data.amountBoth]);
  ok('奶量面板标题是「记录吸奶量」', h.data.amountTitle === '记录吸奶量', h.data.amountTitle);
  h.setData({ amountL: '40', amountR: '50' });
  await h.amountSave();
  await wait(1200);
  let recs = localRecs();
  ok('计时路径落库 1 条', recs.length === 1, recs.length);
  const r1 = recs[0] || {};
  ok('结构 = type:feed + kind:pump（铁律）', r1.type === 'feed' && r1.kind === 'pump', r1);
  ok('时长 20 分钟', r1.dur === 20, r1.dur);
  ok('两侧奶量合计 90', r1.amount === 90 && r1.amountL === 40 && r1.amountR === 50, [r1.amount, r1.amountL, r1.amountR]);
  ok('落库补齐 id / date / title / sub', !!r1.id && !!r1.date && !!r1.title && !!r1.sub, [r1.id, r1.date, r1.title, r1.sub]);
  ok('★ 吸奶不刷新上次喂奶时间', lastFeedAt() === '', lastFeedAt());

  sec('3b. 首页「手动补录」路径（真实落库）');
  h.openPump();
  ok('手动补录打开吸奶面板（新增态）', h.data.sheetType === 'pump' && h.data.editing === false, [h.data.sheetType, h.data.editing]);
  await h.savePump();
  ok('时长空被拦下', /吸奶时长/.test(h.data.toastMsg || ''), h.data.toastMsg);
  h.setData({ feedPumpDur: '15' });
  await h.savePump();
  ok('奶量空被拦下', /吸出奶量/.test(h.data.toastMsg || ''), h.data.toastMsg);
  h.setData({ feedPumpAmount: '120' });
  await h.savePump();
  await wait(1200);
  recs = localRecs();
  ok('手动补录落库 1 条（共 2 条）', recs.length === 2, recs.length);
  const r2 = recs[0] || {};
  ok('结构 = feed + pump', r2.type === 'feed' && r2.kind === 'pump', r2);
  ok('时长 15 / 奶量 120', r2.dur === 15 && r2.amount === 120, [r2.dur, r2.amount]);
  ok('★ 手动补录也不刷新上次喂奶时间', lastFeedAt() === '', lastFeedAt());

  sec('3c. 记录页「吸奶」格子路径（真实落库）');
  const lp = mk(logCfg);
  lp._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp.onFlower({ currentTarget: { dataset: { sheet: 'pump' } } });
  ok('点吸奶格子打开吸奶面板', lp.data.sheetType === 'pump' && lp.data.editing === false, lp.data.sheetType);
  lp.setData({ feedPumpDur: '25', feedPumpAmount: '95' });
  await lp.savePump();
  await wait(1200);
  recs = localRecs();
  ok('记录页吸奶落库（共 3 条）', recs.length === 3, recs.length);
  const r3 = recs[0] || {};
  ok('结构 = feed + pump', r3.type === 'feed' && r3.kind === 'pump', r3);
  ok('时长 25 / 奶量 95', r3.dur === 25 && r3.amount === 95, [r3.dur, r3.amount]);
  ok('★ 记录页吸奶也不刷新上次喂奶时间', lastFeedAt() === '', lastFeedAt());

  sec('3d. 跨端字段口径：吸奶只带约定字段，没有自造 type');
  const pumpRecs = localRecs().filter(r => r.kind === 'pump');
  ok('三条吸奶全是 type:feed', pumpRecs.every(r => r.type === 'feed'), pumpRecs.map(r => r.type));
  ok('没有出现 type:pump / type:pumping 之类的新 type',
    pumpRecs.every(r => r.type === 'feed'), pumpRecs.map(r => r.type));

  /* ------------------------------------------------------------------ */
  sec('4. 老吸奶记录可编辑（点记录打开吸奶面板 + 回填 + 改完保存）');
  const oldT = todayAt(7, 30);
  seed([
    { id: 'old1', type: 'feed', kind: 'pump', title: '吸奶', sub: '18 分钟 · 70ml', dur: 18, amount: 70, t: oldT, date: dstr(oldT), note: '左侧' },
    { id: 'old2', type: 'feed', kind: 'breast', title: '母乳 · 左侧', sub: '15 分钟', t: todayAt(6, 0), date: dstr(todayAt(6, 0)) }
  ]);
  const lp2 = mk(logCfg);
  lp2._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp2._renderRecords(localRecs().slice());
  lp2.editRecord({ currentTarget: { dataset: { id: 'old1' } } });
  ok('点吸奶记录 → 打开吸奶面板（不是喂奶面板）', lp2.data.sheetType === 'pump', lp2.data.sheetType);
  ok('进入编辑态', lp2.data.editing === true && lp2._editId === 'old1', [lp2.data.editing, lp2._editId]);
  ok('时长回填 18', lp2.data.feedPumpDur === '18', lp2.data.feedPumpDur);
  ok('奶量回填 70', lp2.data.feedPumpAmount === '70', lp2.data.feedPumpAmount);
  ok('日期回填', lp2.data.feedDate === dstr(oldT), [lp2.data.feedDate, dstr(oldT)]);
  ok('时间回填 07:30', lp2.data.feedTime === '07:30', lp2.data.feedTime);
  ok('备注回填', lp2.data.feedNote === '左侧', lp2.data.feedNote);
  lp2.setData({ feedPumpDur: '22', feedPumpAmount: '85' });
  await lp2.savePump();
  await wait(1200);
  const edited = localRecs().filter(r => r.id === 'old1')[0] || {};
  ok('改完落库仍是 feed + pump', edited.type === 'feed' && edited.kind === 'pump', edited);
  ok('新值生效（22 / 85）', edited.dur === 22 && edited.amount === 85, [edited.dur, edited.amount]);
  ok('没有新增一条重复记录', localRecs().length === 2, localRecs().length);
  ok('编辑吸奶也不刷新上次喂奶时间', lastFeedAt() === '', lastFeedAt());

  sec('4b. 首页点今日记录里的吸奶 → 也走吸奶面板');
  const h2 = mk(homeCfg);
  h2._raw = localRecs().slice();
  h2._records = localRecs().slice();
  h2.editRecord({ currentTarget: { dataset: { id: 'old1' } } });
  ok('首页点吸奶 → 吸奶面板', h2.data.sheetType === 'pump' && h2.data.editing === true, [h2.data.sheetType, h2.data.editing]);
  ok('首页回填时长 22 奶量 85', h2.data.feedPumpDur === '22' && h2.data.feedPumpAmount === '85', [h2.data.feedPumpDur, h2.data.feedPumpAmount]);

  sec('4c. 老「喂奶」记录仍走喂奶面板（没被吸奶分流误伤）');
  const lp3 = mk(logCfg);
  lp3._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp3._renderRecords(localRecs().slice());
  lp3.editRecord({ currentTarget: { dataset: { id: 'old2' } } });
  ok('点亲喂记录 → 喂奶面板', lp3.data.sheetType === 'feed', lp3.data.sheetType);

  /* ------------------------------------------------------------------ */
  sec('3e. ★ 真实时序：先喂奶 → 再吸奶，「上次喂奶」不该被吸奶顶掉');
  seed([]); clearLastFeedAt();
  const seq = mk(homeCfg);
  seq.data.feedInterval = 3; seq._raw = [];
  seq.openFeed('breast');
  seq.setData({ feedKind: 'breast', feedDurL: '10', feedDurR: '10', feedDate: dstr(now), feedTime: '08:00' });
  await seq.saveFeed();
  await wait(900);
  const afterFeed = lastFeedAt();
  ok('喂奶后 lastFeedAt 已写入', !!afterFeed, afterFeed);
  seq.openPump();
  seq.setData({ feedPumpDur: '20', feedPumpAmount: '100', feedDate: dstr(now), feedTime: '09:30' });
  await seq.savePump();
  await wait(1000);
  ok('★ 吸奶保存后 lastFeedAt 没变（不被顶掉）', String(lastFeedAt()) === String(afterFeed), [lastFeedAt(), afterFeed]);
  const pumpT = localRecs().filter(r => r.kind === 'pump')[0] || {};
  ok('★ 吸奶时间更晚，但仍没污染 lastFeedAt', pumpT.t > Number(afterFeed) && String(lastFeedAt()) === String(afterFeed), [pumpT.t, afterFeed, lastFeedAt()]);
  seq._raw = localRecs().slice();
  seq.renderHomeFeed();
  ok('★ 首页倒计时仍按喂奶那条算', seq.data.feedCd && String(seq.data.feedCd.lastT) === String(afterFeed), seq.data.feedCd && seq.data.feedCd.lastT);

  sec('5. 没把喂奶弄坏（三种类型 + 刷新上次喂奶时间）');
  let fedOk = 0, lastOk = 0;
  for (const kind of ['breast', 'bottle', 'formula']) {
    seed([]); clearLastFeedAt();
    const p = mk(homeCfg);
    p.data.feedInterval = 3; p._raw = [];
    p.openFeed(kind);
    p.setData({ feedKind: kind, feedDate: dstr(now), feedTime: '10:00' });
    if (kind === 'breast') p.setData({ feedDurL: '12', feedDurR: '8' });
    else p.setData({ feedAmount: '130' });
    await p.saveFeed();
    await wait(900);
    const rr = localRecs()[0] || {};
    const good = rr.type === 'feed' && rr.kind === kind;
    if (good) fedOk++;
    else console.log('     feed 落库异常 ' + kind + ' :: ' + JSON.stringify(rr));
    if (String(lastFeedAt()) === String(rr.t)) lastOk++;
    else console.log('     lastFeedAt 未刷新 ' + kind + ' :: ' + lastFeedAt() + ' vs ' + rr.t);
  }
  ok('首页三种喂奶类型都能落库', fedOk === 3, fedOk);
  ok('三种喂奶都会刷新上次喂奶时间', lastOk === 3, lastOk);

  sec('5b. 记录页喂奶面板也能存（亲喂 + 瓶喂）');
  seed([]); clearLastFeedAt();
  const lp4 = mk(logCfg);
  lp4._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp4.openFeed();
  lp4.setData({ feedKind: 'breast', feedDurL: '10', feedDurR: '10', feedDate: dstr(now), feedTime: '09:00' });
  await lp4.saveFeed();
  await wait(1000);
  const fr = localRecs()[0] || {};
  ok('记录页亲喂落库', fr.type === 'feed' && fr.kind === 'breast', fr);
  ok('记录页亲喂刷新上次喂奶时间', String(lastFeedAt()) === String(fr.t), [lastFeedAt(), fr.t]);

  sec('5c. 首页喂奶面板已无吸奶档');
  const kindsHome = (homeCfg.data.feedKinds || []).map(k => k.kind);
  ok('FEED_KINDS 不含 pump', kindsHome.indexOf('pump') < 0, kindsHome);
  ok('FEED_KINDS 仍含三种喂奶 + 外出', ['breast', 'bottle', 'formula', 'out'].every(k => kindsHome.indexOf(k) >= 0), kindsHome);

  /* ------------------------------------------------------------------ */
  sec('6. 回归受影响面：外出 / 尿布 / 睡眠 / 辅食');
  // 外出（记录页）
  seed([]); clearLastFeedAt();
  const lp5 = mk(logCfg);
  lp5._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp5.openOut();
  lp5.setData({ outDur: '45', outDate: dstr(now), outTime: '14:00' });
  await lp5.saveOut();
  await wait(1000);
  let or = localRecs()[0] || {};
  ok('外出落库 feed + out', or.type === 'feed' && or.kind === 'out' && or.dur === 45, or);
  ok('外出不刷新上次喂奶时间', lastFeedAt() === '', lastFeedAt());
  ok('外出计入外出格不计入喂奶格', (() => { const s = flowerStats(localRecs()); return s['外出'] === '今天 1 次' && s['喂奶'] === '亲喂 · 瓶喂'; })(), flowerStats(localRecs()));

  // 尿布（首页）
  seed([]);
  const h3 = mk(homeCfg);
  h3.data.feedInterval = 3; h3._raw = [];
  h3.openDiaper();
  // 首页尿布字段是 diaperPee / diaperPoo / diaperBoth（记录页是 diaperPee / diaperPoop，两页命名不同，属历史遗留）
  h3.setData({ diaperBoth: true, diaperTexture: '稀糊', diaperColor: '金黄', diaperDate: dstr(now), diaperTime: '15:00' });
  await h3.saveDiaper();
  await wait(1000);
  const dr = localRecs()[0] || {};
  ok('尿布落库 type:diaper', dr.type === 'diaper', dr);
  ok('尿布 pee/poop 都在', dr.pee === 1 && dr.poop === 1, [dr.pee, dr.poop]);
  ok('尿布性状/颜色挂上了', dr.poopTexture === '稀糊' && dr.poopColor === '金黄', [dr.poopTexture, dr.poopColor]);

  // 睡眠（首页计时结束）
  seed([]);
  const h4 = mk(homeCfg);
  h4.data.feedInterval = 3; h4._raw = [];
  h4._sleepStartTs = Date.now() - 90 * 60e3;
  await h4.sleepEnd();
  await wait(300);
  const sr = localRecs()[0] || {};
  ok('睡眠落库 type:sleep', sr.type === 'sleep', sr);
  ok('睡眠时长 90 分钟', sr.dur === 90, sr.dur);

  // 辅食（记录页）
  seed([]);
  const lp6 = mk(logCfg);
  lp6._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} };
  lp6.openFood();
  lp6.setData({ foodName: '米粉', foodDate: dstr(now), foodTime: '16:00' });
  await lp6.saveFood();
  await wait(1000);
  const frr = localRecs()[0] || {};
  ok('辅食落库 type:food', frr.type === 'food', frr);
  ok('辅食格计数 +1', flowerStats(localRecs())['辅食'] === '今天 1 次', flowerStats(localRecs())['辅食']);

  /* ------------------------------------------------------------------ */
  sec('7. 断网兜底（--offline 时才跑真实断言）');
  console.log('  网络模式：' + (netFail ? '断网（验证离线兜底）' : '正常'));
  if (netFail) {
    seed([]);
    const h5 = mk(homeCfg);
    h5.data.feedInterval = 3; h5._raw = [];
    h5.openPump();
    h5.setData({ feedPumpDur: '12', feedPumpAmount: '60' });
    await h5.savePump();
    await wait(1200);
    const nr = localRecs()[0] || {};
    ok('断网下吸奶仍能落库（离线队列兜底）', nr.type === 'feed' && nr.kind === 'pump', nr);
    ok('断网下保存成功提示（不静默失败）', /吸奶/.test(h5.data.toastMsg || ''), h5.data.toastMsg);
  } else {
    console.log('  （本次跑的是联网模式；断网变体用 node work/qa_e2e_pump_real.js --offline）');
  }

  /* ------------------------------------------------------------------ */
  console.log('\n==============================================');
  console.log('QA 端到端实证: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
  if (fail) { console.log('失败清单:'); failures.forEach(f => console.log('  - ' + f)); }
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
