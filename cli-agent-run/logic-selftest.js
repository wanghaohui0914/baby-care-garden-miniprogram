// 逻辑自测：用 Mock wx 直接跑 5 个原子接口，验证返回值结构与计算口径。
// 说明：这是本地逻辑验证，不等于开发者工具的真机 execute/render（后者依赖 AppID 的「开发计划 - AI 能力开发模式」）。
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

function pad(n) { return n < 10 ? '0' + n : '' + n; }
function dayStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
const today = new Date();
const todayS = dayStr(today);
const yesterday = new Date(Date.now() - 86400000);
const yS = dayStr(yesterday);
const at = (h, m) => new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m).getTime();

const snapshot = {
  feeds: [
    { id: 'f1', ts: at(8, 10), date: todayS, type: 'breast', durL: 20, durR: 15, dur: 35 },
    { id: 'f2', ts: at(11, 30), date: todayS, type: 'bottle', amount: 120 },
    { id: 'f3', ts: at(9, 0), date: todayS, type: 'sleep', dur: 90 },
    { id: 'f4', ts: at(12, 5), date: todayS, type: 'diaper', pee: 1, poop: 1 },
    { id: 'f5', ts: at(15, 0), date: todayS, type: 'formula', amount: 90 },
    { id: 'f6', ts: yesterday.getTime(), date: yS, type: 'bottle', amount: 100 }
  ],
  foodRecs: []
};

const storage = {
  bbg_family: 'SELFTEST1',
  'bbg_baby@SELFTEST1': { name: '测试宝宝', birth: '2026-08-14', gender: '女', birthW: '3.2', birthH: '51' },
  'bbg_growth@SELFTEST1': {
    weight: { label: '体重', unit: 'kg', pts: [[0, 3.2], [30, 4.6], [68, 6.4]] },
    height: { label: '身高', unit: 'cm', pts: [[0, 51], [30, 57], [68, 64.5]] },
    head: { label: '头围', unit: 'cm', pts: [[0, 34.5], [30, 37.2], [68, 40.2]] }
  }
};

global.wx = {
  getStorageSync(key) { return key in storage ? storage[key] : ''; },
  setStorageSync(key, val) { storage[key] = val; },
  request(opts) {
    setTimeout(() => {
      opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: snapshot } });
    }, 0);
  },
  modelContext: {}
};

const { getTodaySummary } = require(path.join(ROOT, 'skills/records-skill/apis/getTodaySummary.js'));
const { listRecentRecords } = require(path.join(ROOT, 'skills/records-skill/apis/listRecentRecords.js'));
const { getDailySummary } = require(path.join(ROOT, 'skills/records-skill/apis/getDailySummary.js'));
const { getGrowthOverview } = require(path.join(ROOT, 'skills/growth-skill/apis/getGrowthOverview.js'));
const { interpretGrowth } = require(path.join(ROOT, 'skills/growth-skill/apis/interpretGrowth.js'));

(async () => {
  const results = {
    getTodaySummary: await getTodaySummary({}),
    listRecentRecords: await listRecentRecords({ limit: 3 }),
    getDailySummary: await getDailySummary({ date: todayS }),
    getGrowthOverview: await getGrowthOverview({}),
    interpretGrowth: await interpretGrowth({})
  };

  let failed = 0;
  for (const [name, res] of Object.entries(results)) {
    const keys = res.structuredContent ? Object.keys(res.structuredContent) : [];
    const hasHandoff = !!res.handoff;
    const ok = res.isError === false && keys.length > 0;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} handoff=${hasHandoff} keys=[${keys.join(',')}]`);
    if (res.isError) console.log('  error:', JSON.stringify(res.content));
  }

  console.log('\n--- getTodaySummary.structuredContent ---');
  console.log(JSON.stringify(results.getTodaySummary.structuredContent, null, 2));
  console.log('\n--- listRecentRecords.items ---');
  console.log(JSON.stringify(results.listRecentRecords.structuredContent.items, null, 2));
  console.log('\n--- getDailySummary.summary ---');
  console.log(results.getDailySummary.structuredContent.summary);
  console.log('\n--- getGrowthOverview.stats ---');
  console.log(JSON.stringify(results.getGrowthOverview.structuredContent.stats, null, 2));
  console.log('\n--- interpretGrowth.summary ---');
  console.log(results.interpretGrowth.structuredContent.summary);

  process.exit(failed ? 1 : 0);
})();
