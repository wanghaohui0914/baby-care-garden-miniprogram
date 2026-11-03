// 端到端自测：用 Mock wx 跑小程序真实数据层，对真实 babysync 服务读写。
// 用法： node work/sync_selftest.js [baseUrl]
// 需要的服务：本地或线上 babysync（默认 http://127.0.0.1:18091）。
// 只使用独立家庭码 TESTSYNC1，不会碰真实家庭数据。

const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BASE = process.argv[2] || 'http://127.0.0.1:18091';
// 每轮独立家庭码：断言里的「条数」才不会受上一轮残留影响
const STAMP = Date.now().toString(36).toUpperCase().slice(-5);
const FAMILY = 'TS' + STAMP;
const FAMILY2 = 'T2' + STAMP;

const storage = {};
let reqCount = 0;

function apiGet(p) {
  const u = new URL(BASE + p);
  return new Promise((resolve, reject) => {
    http.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search }, (res) => {
      let buf = '';
      res.on('data', (d) => (buf += d));
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad json: ' + buf.slice(0, 200))); }
      });
    }).on('error', reject);
  });
}

function postJson(p, body) {
  const u = new URL(BASE + p);
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname, method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8',
                 'Content-Length': Buffer.byteLength(body) }
    }, (res) => {
      let buf = '';
      res.on('data', (d) => (buf += d));
      res.on('end', () => {
        try { resolve(JSON.parse(buf)); } catch (e) { reject(new Error('bad json: ' + buf.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

global.wx = {
  getStorageSync(k) { return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : ''; },
  setStorageSync(k, v) { storage[k] = v; },
  removeStorageSync(k) { delete storage[k]; },
  getAccountInfoSync() { return { miniProgram: { appId: 'wxtest' } }; },
  getAppBaseInfo() { return { theme: 'light' }; },
  request(opt) {
    reqCount++;
    const u = new URL(opt.url);
    const body = opt.data === undefined || opt.data === null ? null : JSON.stringify(opt.data);
    const headers = { 'Content-Type': 'application/json' };
    if (body) headers['Content-Length'] = Buffer.byteLength(body);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      method: opt.method || 'GET', headers
    }, (res) => {
      let buf = '';
      res.on('data', (d) => (buf += d));
      res.on('end', () => {
        let data = {};
        try { data = JSON.parse(buf); } catch (e) { data = { raw: buf }; }
        if (opt.success) opt.success({ statusCode: res.statusCode, data });
      });
    });
    req.on('error', (e) => { if (opt.fail) opt.fail({ errMsg: e.message }); });
    if (body) req.write(body);
    req.end();
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, cond, extra) {
  if (cond) { console.log('  PASS ' + name); }
  else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); }
}

function loadModules() {
  Object.keys(require.cache).forEach((k) => {
    if (k.indexOf(ROOT) === 0 && k.indexOf('node_modules') < 0) delete require.cache[k];
  });
  // 把 utils/config.js 换成测试地址（真机上仍走 https 域名）
  const cfgPath = path.join(ROOT, 'utils/config.js');
  require.cache[cfgPath] = {
    id: cfgPath, filename: cfgPath, loaded: true, children: [], paths: [],
    exports: { ENV: 'test', BASE_URL: BASE, API_PREFIX: '/api/sync2',
               REQUEST_TIMEOUT: 8000, FAMILY_CODE_LENGTH: 8 }
  };
  return {
    store: require(path.join(ROOT, 'utils/store.js')),
    sync: require(path.join(ROOT, 'utils/sync.js'))
  };
}

async function main() {
  console.log('base =', BASE, ' family =', FAMILY);
  storage['bbg_family'] = FAMILY;

  let { store, sync } = loadModules();
  store.init();

  // ---- 1. 各类数据都写一遍 ----
  store.setBaby({ name: '测试宝宝', birth: '2026-08-14', gender: '女', birthW: '3.3', birthH: '50' });
  store.setGrowth({
    weight: { label: '体重', unit: 'kg', pts: [[0, 3.3], [30, 4.9], [73, 6.1]] },
    height: { label: '身高', unit: 'cm', pts: [[0, 50], [30, 56.5], [73, 62]] },
    head: { label: '头围', unit: 'cm', pts: [[0, 34], [73, 39]] }
  });
  store.setVaccinePlan({ scheme: 'free', custom: [], dates: {} });
  store.setVaccine({ 'hepb-1': '2026-08-14', 'bcg-1': '2026-08-15', 'hepb-2': '2026-09-14' });
  store.setMotor({ m1: '2026-09-20', m2: '2026-10-20' });
  store.setChecks('care', [{ id: 'c1', name: '抚触', done: true }, { id: 'c2', name: '洗澡', done: false }]);
  store.setChecks('supp', [{ id: 's1', name: '维生素AD', freq: 1, lastDone: '2026-10-26' }]);
  store.setFeedInterval(3.5);
  await store.addRecord({ type: 'feed', kind: 'formula', amount: 120, note: '测试' });
  await store.addRecord({ type: 'sleep', dur: 90 });
  await store.addRecord({ type: 'diaper', pee: true, poop: true });
  await store.addRecord({ type: 'food', name: '南瓜泥', reaction: '无' });

  check('入队了待推 ops', sync.pendingCount() > 0, sync.pendingCount());
  const gDev = store.getGrowth();
  check('BMI 由同日体重身高派生', gDev.bmi && gDev.bmi.pts.length === 3, gDev.bmi && gDev.bmi.pts);

  // ---- 2. 推到服务端 ----
  const ok1 = await sync.flush();
  await sleep(300);
  check('推送成功', ok1 === true);
  check('队列已清空', sync.pendingCount() === 0, sync.pendingCount());

  // ---- 3. 服务端确实存下了每一类 ----
  const snap = await apiGet('/api/sync2/snapshot?code=' + FAMILY);
  const d = snap.data || {};
  check('baby 已上云', !!(d.baby && d.baby.birth === '2026-08-14'), d.baby);
  check('growth 记录数 = 3', Array.isArray(d.growth) && d.growth.length === 3, d.growth && d.growth.length);
  check('生长记录含体重/身高/头围', !!(d.growth && d.growth[2] && d.growth[2].weight && d.growth[2].height && d.growth[2].head), d.growth && d.growth[2]);
  check('vaccineStatus = 3 剂', Array.isArray(d.vaccineStatus) && d.vaccineStatus.length === 3, d.vaccineStatus && d.vaccineStatus.length);
  check('vaccinePlan 已上云', !!(d.vaccinePlan && d.vaccinePlan.scheme === 'free'), d.vaccinePlan);
  check('motorCheck 已上云', !!(d.motorCheck && d.motorCheck.m1 && d.motorCheck.m2), d.motorCheck);
  check('checks 已上云', !!(d.checks && d.checks.care && d.checks.supp), d.checks && Object.keys(d.checks));
  check('suppLogs 生成 1 条', Array.isArray(d.suppLogs) && d.suppLogs.length === 1, d.suppLogs);
  check('settings 已上云', !!(d.settings && d.settings.feedInterval === 3.5), d.settings);
  check('feeds 含 3 条记录', Array.isArray(d.feeds) && d.feeds.length >= 3, d.feeds && d.feeds.length);
  check('foodRecs 含 1 条', Array.isArray(d.foodRecs) && d.foodRecs.length === 1, d.foodRecs);

  // ---- 4. 知识库上下文可用 ----
  const ctx = await apiGet('/api/sync2/kb/context?code=' + FAMILY + '&days=3');
  check('context ok', ctx.ok === true);
  check('context 有 facts', Array.isArray(ctx.facts) && ctx.facts.length >= 4, ctx.facts && ctx.facts.length);
  check('context 有每日聚合', Array.isArray(ctx.daily) && ctx.daily.length === 3);
  check('context 有宝宝月龄', !!(ctx.profile && ctx.profile.ageDays > 0), ctx.profile);
  check('context text 含概况', typeof ctx.text === 'string' && ctx.text.indexOf('【宝宝概况】') === 0);
  check('生长百分位已算', !!(ctx.growth.latest.weight && ctx.growth.latest.weight.percentile), ctx.growth.latest.weight);
  check('疫苗待种已算', Array.isArray(ctx.vaccine.upcoming) && ctx.vaccine.upcoming.length > 0);

  // ---- 5. 换设备：清空本地，只留家庭码，重进应恢复 ----
  ['bbg_baby@' + FAMILY, 'bbg_growth@' + FAMILY, 'bbg_checks@' + FAMILY,
   'bbg_vaccine@' + FAMILY, 'bbg_motor@' + FAMILY, 'bbg_vaccine_plan@' + FAMILY,
   'bbg_records', 'bbg_syncedOnce', 'bbg_lastPullAt', 'bbg_sync_ver'].forEach((k) => delete storage[k]);

  ({ store, sync } = loadModules());
  store.init();
  await sync.pullNow();
  await sleep(300);

  const baby2 = store.getBaby();
  const growth2 = store.getGrowth();
  check('新设备恢复宝宝资料', !!(baby2 && baby2.name === '测试宝宝'), baby2);
  check('新设备恢复生长点 3 个', growth2.weight.pts.length === 3, growth2.weight.pts);
  check('新设备恢复疫苗 3 剂', Object.keys(store.getVaccine()).length === 3, store.getVaccine());
  check('新设备恢复运动里程碑', Object.keys(store.getMotor()).length === 2, store.getMotor());
  check('新设备恢复护理清单', ((store.getChecks('care') || {}).length) === 2, store.getChecks('care'));
  check('新设备恢复补剂', ((store.getChecks('supp') || [])[0] || {}).name === '维生素AD', store.getChecks('supp'));
  const recs = await store.listRecords();
  check('新设备恢复记录 4 条', recs.length === 4, recs.length);
  check('请求次数合理(<40)', reqCount < 40, reqCount);

  // ---- 6. 护理打卡按天：勾选写 careLogs，取消删当天 ----
  store.setChecks('care', [{ id: 'c1', name: '抚触', done: true }, { id: 'c2', name: '洗澡', done: false }]);
  await sync.flush();
  await sleep(250);
  let snap2 = await apiGet('/api/sync2/snapshot?code=' + FAMILY);
  const careN = (snap2.data.careLogs || []).length;
  check('护理勾选写入 careLogs', careN === 1, careN);
  store.setChecks('care', [{ id: 'c1', name: '抚触', done: false }, { id: 'c2', name: '洗澡', done: false }]);
  await sync.flush();
  await sleep(250);
  snap2 = await apiGet('/api/sync2/snapshot?code=' + FAMILY);
  check('取消勾选删除当天 careLog', (snap2.data.careLogs || []).length === 0,
        (snap2.data.careLogs || []).length);

  // ---- 7. 随手记：带类型/数值，进 records 与云端 notes ----
  await store.addRecord({ type: 'note', noteType: 'temp', text: '有点热', value: '37.8' });
  await sync.flush();
  await sleep(250);
  snap2 = await apiGet('/api/sync2/snapshot?code=' + FAMILY);
  const noteList = snap2.data.notes || [];
  check('随手记已上云', noteList.length === 1 && noteList[0].value === '37.8', noteList);
  const recs2 = await store.listRecords();
  const noteRec = recs2.filter((r) => r.type === 'note')[0];
  check('随手记出现在记录列表', !!(noteRec && noteRec.title.indexOf('体温') >= 0), noteRec && noteRec.title);

  // ---- 8. 问答历史（接大模型用）----
  const qaBody = JSON.stringify({ code: FAMILY, question: '今天吃奶够不够', answer: '近 24h 6 次 720ml', model: 'test' });
  const qaRes = await postJson('/api/sync2/qa', qaBody);
  check('问答已保存', qaRes.ok === true && qaRes.id > 0, qaRes);
  const qaList = await apiGet('/api/sync2/qa?code=' + FAMILY);
  check('问答可回读', qaList.items && qaList.items.length === 1, qaList.items && qaList.items.length);

  // ---- 9. 疫苗旧 key（v1/v2）迁移成语义 key ----
  storage['bbg_family'] = FAMILY2;
  storage['bbg_vaccine@' + FAMILY2] = { v1: '2026-08-14', v3: '2026-09-14' };
  ({ store, sync } = loadModules());
  store.init();
  await sleep(150);
  const vac = store.getVaccine();
  check('旧 key 迁移为语义 key', !!vac['hepb-1'] && !!vac['hepb-2'] && !vac.v1, vac);
  await sync.flush();
  await sleep(300);
  const snap3 = await apiGet('/api/sync2/snapshot?code=' + FAMILY2);
  const vkeys = (snap3.data.vaccineStatus || []).map((x) => x.key).sort();
  check('语义 key 已上云', vkeys.join(',') === 'hepb-1,hepb-2', vkeys);

  console.log(failed ? ('\n' + failed + ' 项失败') : '\n全部通过');
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
