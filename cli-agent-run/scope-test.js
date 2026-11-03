// 家庭隔离逻辑自测（Mock wx，不跑真机）：迁移 / 切换 / 新家庭空资料 / 切回恢复
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const storage = {
  bbg_family: 'TESTFAM',
  bbg_baby: { name: '王苡茉', birth: '2026-08-14', gender: '女', birthW: '3.2', birthH: '51' },
  bbg_growth: { weight: { label: '体重', unit: 'kg', pts: [[0, 3.2], [68, 6.4]] } },
  bbg_checks: { care: [{ id: 'c1', name: '抚触', done: true }] },
  bbg_vaccine: { v1: '2026-08-14' },
  bbg_motor: { m1: '2026-09-01' },
  bbg_lastFeedAt: '1790000000000',
  bbg_records: []
};

const feedsFor = code => code === 'TESTFAM'
  ? [{ id: 'r1', ts: Date.now(), date: '2026-10-25', type: 'bottle', amount: 120 }]
  : [];

global.wx = {
  getStorageSync(key) { return key in storage ? storage[key] : ''; },
  setStorageSync(key, val) { storage[key] = val; },
  removeStorageSync(key) { delete storage[key]; },
  request(opts) {
    const code = decodeURIComponent((opts.url.match(/code=([^&]+)/) || [])[1] || '');
    setTimeout(() => {
      opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: { feeds: feedsFor(code), foodRecs: [] } } });
    }, 0);
  }
};

const babysync = require(path.join(ROOT, 'utils/babysync.js'));
const store = require(path.join(ROOT, 'utils/store.js'));

function assert(cond, msg) {
  if (!cond) { console.error('FAIL', msg); process.exitCode = 1; }
  else console.log('PASS', msg);
}

(async () => {
  // 1) 迁移：全局资料归到升级时家庭（TESTFAM），测试覆盖键仍存在
  store.init();
  assert(storage['bbg_baby@TESTFAM'] && storage['bbg_baby@TESTFAM'].name === '王苡茉', '迁移 bbg_baby -> bbg_baby@TESTFAM');
  assert(storage['bbg_growth@TESTFAM'], '迁移 bbg_growth -> @TESTFAM');
  assert(storage['bbg_checks@TESTFAM'], '迁移 bbg_checks -> @TESTFAM');
  assert(storage['bbg_lastFeedAt@TESTFAM'] === '1790000000000', '迁移 lastFeedAt -> @TESTFAM');
  assert(storage['bbg_profile_scope_v1'] === '1', '写入迁移标记');

  // 2) TESTFAM：资料与记录都在
  assert(store.getBaby() && store.getBaby().name === '王苡茉', 'TESTFAM getBaby 正常');
  const wangRecs = await store.listRecords();
  assert(wangRecs.length === 1, 'TESTFAM listRecords = 1');

  // 3) 切到全新家庭：显式切换应清掉测试覆盖键，资料/生长/打卡为空
  storage.bbg_test_family = 'SOMETEST'; // 模拟自动化遗留
  babysync.setFamily('NEWFAM01');
  store.resetFamilyRuntime();
  assert(!storage.bbg_test_family, 'setFamily 清除 bbg_test_family');
  assert(store.getBaby() === null, '新家庭 getBaby = null（不继承）');
  const g = store.getGrowth();
  assert(g.weight.pts.length === 0 && g.height.pts.length === 0, '新家庭 growth 为空点集');
  assert(store.getChecks('care') === null, '新家庭 checks = null');
  assert(Object.keys(store.getVaccine()).length === 0, '新家庭 vaccine 为空');
  assert(store.getLastFeedAt() === 0, '新家庭 lastFeedAt = 0');
  const newRecs = await store.listRecords();
  assert(newRecs.length === 0, '新家庭 listRecords = 0');

  // 4) 切回 TESTFAM：原资料与记录恢复
  babysync.setFamily('TESTFAM');
  store.resetFamilyRuntime();
  assert(store.getBaby() && store.getBaby().name === '王苡茉', '切回 TESTFAM 资料恢复');
  const back = await store.listRecords();
  assert(back.length === 1, '切回 TESTFAM 记录恢复');
  console.log(process.exitCode ? 'RESULT: FAIL' : 'RESULT: PASS');
})();
