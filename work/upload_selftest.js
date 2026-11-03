// 全量上传：把本机记录/资料转成同步 ops 的单元测试
const storeMem = {};
global.wx = {
  getStorageSync: k => (k in storeMem ? storeMem[k] : ''),
  setStorageSync: (k, v) => { storeMem[k] = v; },
  removeStorageSync: k => { delete storeMem[k]; },
  getSystemInfoSync: () => ({ theme: 'light', SDKVersion: '3.17.5' }),
  getWindowInfo: () => ({ statusBarHeight: 20 }),
  getAppBaseInfo: () => ({ theme: 'light' })
};

const R = 'D:/workbuddy/Claw/baby-care-garden-miniprogram/';
const now = Date.now();
storeMem.bbg_family = 'TESTFAM1';
storeMem['bbg_baby@TESTFAM1'] = { name: '小满', birth: '2026-08-14', gender: '女' };
storeMem.bbg_records = [
  { id: 'r1', type: 'feed', kind: 'breast', dur: 15, durL: 8, durR: 7, t: now, date: '2026-10-28', title: '母乳', sub: '' },
  { id: 'r2', type: 'feed', kind: 'bottle', amount: 90, t: now - 1e6, date: '2026-10-28', title: '瓶喂', sub: '' },
  { id: 'r3', type: 'sleep', dur: 120, t: now - 2e6, date: '2026-10-28', title: '睡眠', sub: '' },
  { id: 'r4', type: 'diaper', pee: 1, poop: 0, t: now - 3e6, date: '2026-10-28', title: '尿片', sub: '' },
  { id: 'r5', type: 'food', name: '米粉', t: now - 4e6, date: '2026-10-28', title: '辅食', sub: '' }
];

const store = require(R + 'utils/store.js');
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok   ' + n); else { fail++; console.log('FAIL ' + n, e === undefined ? '' : JSON.stringify(e)); } };
const eq = (n, g, w) => ok(n, JSON.stringify(g) === JSON.stringify(w), { got: g, want: w });

const ops = store.buildFullOps();
const byKey = {};
ops.forEach(o => { (byKey[o.key] = byKey[o.key] || []).push(o); });

eq('记录转 feeds 4 条（含睡眠/尿片）', (byKey.feeds || []).length, 4);
ok('亲喂带 durL/durR', byKey.feeds[0].data.durL === 8 && byKey.feeds[0].data.durR === 7);
ok('瓶喂带 amount', byKey.feeds[1].data.amount === 90);
eq('辅食转 foodRecs', (byKey.foodRecs || []).length, 1);
ok('辅食名字保留', byKey.foodRecs[0].data.name === '米粉');
ok('宝宝资料一起上传', !!byKey.baby);
ok('设置一起上传', !!byKey.settings);
ok('每条都有 id/key/op', ops.every(o => o.id && o.key && (o.op === 'upsert' || o.op === 'set')));

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);
