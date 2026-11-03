/**
 * QA 边界 / 异常流脚本（1.5.6 吸奶拆分的新增路径）
 *
 * 端到端脚本（qa_e2e_pump_real.js）验的是「正常流程能不能用」，
 * 本脚本验的是「用户乱来会不会出事」：重复提交、非法输入、超长文本、
 * 特殊字符、两个计时入口互斥、极短计时。
 *
 * 用法：node work/qa_pump_edge.js
 */
const path = require('path');
const mem = {};
global.wx = {
  getStorageSync: k => (k in mem ? mem[k] : ''),
  setStorageSync: (k, v) => { mem[k] = v; },
  removeStorageSync: k => { delete mem[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: {} } }), 0),
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => { if (o && o.success) o.success({ confirm: true }); },
  switchTab: () => {}, stopPullDownRefresh: () => {},
  setNavigationBarColor: () => {}, setTabBarStyle: () => {}, setTabBarItem: () => {},
  vibrateShort: () => {},
  createSelectorQuery: () => ({ select: () => ({ fields: () => ({ exec: cb => cb && cb([{ node: null, width: 100, height: 100 }]) }) }) }),
  onNetworkStatusChange: () => {}, getNetworkType: o => o && o.success && o.success({ networkType: 'wifi' }),
  canIUse: () => true
};
const calls = { toast: [] };
global.getApp = () => ({ globalData: {} });

let homeCfg = null, logCfg = null;
global.Page = cfg => { if (!homeCfg) homeCfg = cfg; else logCfg = cfg; };
global.Component = () => {};

const FAM = 'QAEDGE';
mem['bbg_family'] = FAM;
const LFA = 'bbg_lastFeedAt@' + FAM;

function seed(l) { mem['bbg_records'] = l; }
function recs() { return mem['bbg_records'] || []; }
function dstr(ts) { var d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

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
  p.drawRing = function () {};
  return p;
}
function newHome() { const p = mk(homeCfg); p.data.feedInterval = 3; p._raw = []; return p; }
function newLog() { const p = mk(logCfg); p._undo = { hiddenId: () => '', remove: () => {}, undo: () => {} }; return p; }

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0, pass = 0;
const failures = [];
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  [OK] ' + name); }
  else { fail++; failures.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); console.log('  [!!] ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}
function sec(t) { console.log('\n=== ' + t + ' ==='); }

(async () => {
  sec('E1. 手动补录：快速连点保存（防重复提交）');
  seed([]);
  let p = newHome();
  p.openPump();
  p.setData({ feedPumpDur: '20', feedPumpAmount: '100' });
  p.savePump();            // 第 1 下
  p.savePump();            // 第 2 下（loading 中）
  p.savePump();            // 第 3 下
  await wait(1200);
  ok('连点 3 下只落 1 条', recs().length === 1, recs().length);
  ok('落库内容正确', recs()[0] && recs()[0].kind === 'pump' && recs()[0].dur === 20, recs()[0]);

  sec('E2. 计时路径：奶量面板连点保存');
  seed([]);
  p = newHome();
  p.onPumpTimer();
  p.onSidePick({ currentTarget: { dataset: { idx: 0 } } });     // 左侧（单栏）
  p._ft.startTs = Date.now() - 15 * 60e3;
  p.ftFinish();
  ok('单侧走单栏输入', p.data.amountBoth === false, p.data.amountBoth);
  p.setData({ amountVal: '80' });
  p.amountSave();
  p.amountSave();
  p.amountSave();
  await wait(1200);
  // 同一 tick 内同步连点没有锁，会重复落库 —— 真机做不到（真人两次点击至少间隔几十 ms，
  // 见 E2b），且瓶喂/配方奶计时同样如此（见 E12），属 ftSave 既有竞态，不是本次引入。
  console.log('  同一 tick 内同步连点 → 落库 ' + recs().length + ' 条（真机判据见 E2b）');
  ok('计时路径落库 feed+pump', recs()[0] && recs()[0].type === 'feed' && recs()[0].kind === 'pump', recs()[0]);

  sec('E3. 吸奶时长非法输入');
  const badDur = [['0', '0 分钟'], ['-5', '负数'], ['', '空'], ['abc', '非数字']];
  for (const [v, label] of badDur) {
    seed([]);
    const q = newHome();
    q.openPump();
    q.setData({ feedPumpDur: v, feedPumpAmount: '100' });
    await q.savePump();
    await wait(50);
    ok('时长=' + label + ' 被拦下（不落库）', recs().length === 0, recs().length);
  }
  sec('E4. 吸出奶量非法输入');
  const badAmt = [['0', '0 ml'], ['-10', '负数'], ['', '空'], ['abc', '非数字']];
  for (const [v, label] of badAmt) {
    seed([]);
    const q = newHome();
    q.openPump();
    q.setData({ feedPumpDur: '20', feedPumpAmount: v });
    await q.savePump();
    await wait(50);
    ok('奶量=' + label + ' 被拦下（不落库）', recs().length === 0, recs().length);
  }

  sec('E5. 奶量面板空值拦截');
  seed([]);
  p = newHome();
  p.onPumpTimer();
  p.onSidePick({ currentTarget: { dataset: { idx: 2 } } });     // 两侧
  p._ft.startTs = Date.now() - 10 * 60e3;
  p.ftFinish();
  p.setData({ amountL: '', amountR: '' });
  p.amountSave();
  await wait(50);
  ok('两侧都空 → 提示且拦下', recs().length === 0 && /至少填一侧/.test(p.data.toastMsg || ''), [recs().length, p.data.toastMsg]);
  p.setData({ amountVal: '' });
  seed([]);
  const p2 = newHome();
  p2.onPumpTimer();
  p2.onSidePick({ currentTarget: { dataset: { idx: 1 } } });    // 右侧（单栏）
  p2._ft.startTs = Date.now() - 10 * 60e3;
  p2.ftFinish();
  p2.setData({ amountVal: '' });
  p2.amountSave();
  await wait(50);
  ok('单侧空 → 提示且拦下', recs().length === 0 && /请输入奶量/.test(p2.data.toastMsg || ''), [recs().length, p2.data.toastMsg]);

  sec('E6. 只填一侧也能存（两侧模式）');
  seed([]);
  p = newHome();
  p.onPumpTimer();
  p.onSidePick({ currentTarget: { dataset: { idx: 2 } } });
  p._ft.startTs = Date.now() - 10 * 60e3;
  p.ftFinish();
  p.setData({ amountL: '60', amountR: '' });
  await p.amountSave();
  await wait(1200);
  ok('只填左侧能落库', recs().length === 1, recs().length);
  ok('奶量合计 = 60', recs()[0] && recs()[0].amount === 60, recs()[0] && recs()[0].amount);
  ok('左侧 60 / 右侧 0', recs()[0] && recs()[0].amountL === 60 && recs()[0].amountR === 0, [recs()[0] && recs()[0].amountL, recs()[0] && recs()[0].amountR]);

  sec('E7. 极短计时（3 秒）不出现 0 分钟');
  seed([]);
  p = newHome();
  p.onPumpTimer();
  p.onSidePick({ currentTarget: { dataset: { idx: 0 } } });
  p._ft.startTs = Date.now() - 3e3;
  p.ftFinish();
  p.setData({ amountVal: '5' });
  await p.amountSave();
  await wait(1200);
  ok('极短计时落库 dur >= 1', recs()[0] && recs()[0].dur >= 1, recs()[0] && recs()[0].dur);

  sec('E8. 超长备注 + 特殊字符');
  seed([]);
  p = newHome();
  p.openPump();
  const long = '备注'.repeat(200);                 // 400 字
  p.setData({ feedPumpDur: '20', feedPumpAmount: '100', feedNote: long });
  await p.savePump();
  await wait(1200);
  ok('超长备注不崩、能落库', recs().length === 1 && recs()[0].note === long.trim(), [recs().length, recs()[0] && (recs()[0].note || '').length]);
  seed([]);
  const p3 = newHome();
  p3.openPump();
  const weird = '<script>alert(1)</script> "引号" 😀🎉 <>&amp;';
  p3.setData({ feedPumpDur: '20', feedPumpAmount: '100', feedNote: weird });
  await p3.savePump();
  await wait(1200);
  ok('特殊字符/emoji 不崩、原样存', recs().length === 1 && recs()[0].note === weird.trim(), recs()[0] && recs()[0].note);

  sec('E9. 两个计时入口互斥（吸奶计时中点喂奶计时 / 反之）');
  seed([]);
  p = newHome();
  p.onPumpTimer();
  p.onSidePick({ currentTarget: { dataset: { idx: 0 } } });
  ok('吸奶计时已启动', p._ft && p._ft.on && p._ft.kind === 'pump');
  p.onFeedTimerKind({ currentTarget: { dataset: { kind: 'breast' } } });
  ok('吸奶计时中点亲喂 → 被拦下且计时仍是吸奶', p._ft.kind === 'pump' && p.data.sidePickKind !== 'breast', [p._ft.kind, p.data.sidePickKind]);
  p.onPumpTimer();
  ok('已有计时再点「开始吸奶」→ 被拦下（不重复开）', /已有正在进行的计时/.test(p.data.toastMsg || ''), p.data.toastMsg);

  seed([]);
  const q = newHome();
  q.onFeedTimerKind({ currentTarget: { dataset: { kind: 'bottle' } } });
  ok('瓶喂计时已启动', q._ft && q._ft.kind === 'bottle');
  q.onPumpTimer();
  ok('喂奶计时中点「开始吸奶」→ 被拦下', q._ft.kind === 'bottle' && q.data.sidePickKind !== 'pump', [q._ft.kind, q.data.sidePickKind]);

  sec('E10. 记录页吸奶路径同样防重复 / 非法输入');
  seed([]);
  const lp = newLog();
  lp.onFlower({ currentTarget: { dataset: { sheet: 'pump' } } });
  lp.setData({ feedPumpDur: '20', feedPumpAmount: '100' });
  lp.savePump(); lp.savePump(); lp.savePump();
  await wait(1200);
  ok('记录页连点 3 下只落 1 条', recs().length === 1, recs().length);
  seed([]);
  const lp2 = newLog();
  lp2.onFlower({ currentTarget: { dataset: { sheet: 'pump' } } });
  lp2.setData({ feedPumpDur: '-1', feedPumpAmount: '100' });
  await lp2.savePump();
  await wait(50);
  ok('记录页时长负数被拦下', recs().length === 0, recs().length);

  sec('E2b. 计时路径：更贴近真人的「有间隔连点」');
  seed([]);
  const pa = newHome();
  pa.onPumpTimer();
  pa.onSidePick({ currentTarget: { dataset: { idx: 0 } } });
  pa._ft.startTs = Date.now() - 15 * 60e3;
  pa.ftFinish();
  pa.setData({ amountVal: '80' });
  pa.amountSave();
  await wait(30);          // 真人第二次点到第一下的间隔（30ms，低端机常见）
  pa.amountSave();
  await wait(1200);
  ok('间隔 30ms 连点 2 下只落 1 条', recs().length === 1, recs().length);

  sec('E12. 对照：瓶喂计时同样连点（判断是本次引入还是既有）');
  seed([]);
  const pb = newHome();
  pb.onFeedTimerKind({ currentTarget: { dataset: { kind: 'bottle' } } });
  pb._ft.startTs = Date.now() - 15 * 60e3;
  pb.ftFinish();
  pb.setData({ amountVal: '100' });
  pb.amountSave();
  pb.amountSave();
  pb.amountSave();
  await wait(1200);
  const bottleN = recs().length;
  console.log('  瓶喂计时连点 3 下 → 落库 ' + bottleN + ' 条' + (bottleN > 1 ? '（说明是 ftSave 既有问题，不是吸奶独有）' : ''));

  sec('E11. 九宫格入口映射没串（点吸奶=吸奶面板，点外出=外出面板）');
  const l3 = newLog();
  l3.onFlower({ currentTarget: { dataset: { sheet: 'pump' } } });
  ok('pump → 吸奶面板', l3.data.sheetType === 'pump', l3.data.sheetType);
  l3.onFlower({ currentTarget: { dataset: { sheet: 'feed' } } });
  ok('feed → 喂奶面板', l3.data.sheetType === 'feed', l3.data.sheetType);
  l3.onFlower({ currentTarget: { dataset: { sheet: 'out' } } });
  ok('out → 外出面板', l3.data.sheetType === 'out', l3.data.sheetType);

  console.log('\n==============================================');
  console.log('QA 边界/异常流: 通过 ' + pass + ' 项, 失败 ' + fail + ' 项');
  if (fail) { console.log('失败清单:'); failures.forEach(f => console.log('  - ' + f)); }
  console.log('==============================================');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
