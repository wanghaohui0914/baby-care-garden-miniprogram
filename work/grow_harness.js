// 生长页（疫苗）运行时冒烟：方案切换 / 自定义 / 改日期 / 完成打卡 / 当天提醒
const path = require('path');
const store = {};
const calls = { modal: [], phone: [], toast: [] };

global.wx = {
  getStorageSync: k => (k in store ? store[k] : ''),
  setStorageSync: (k, v) => { store[k] = v; },
  removeStorageSync: k => { delete store[k]; },
  getAppBaseInfo: () => ({ theme: 'light' }),
  getWindowInfo: () => ({ statusBarHeight: 20, pixelRatio: 2 }),
  getSystemInfoSync: () => ({ theme: 'light', statusBarHeight: 20, pixelRatio: 2 }),
  request: opts => setTimeout(() => opts.success({ statusCode: 200, data: { ok: true, ver: 1, data: { feeds: [], foodRecs: [] } } }), 0),
  showToast: o => { calls.toast.push(o && o.title); },
  showModal: o => {
    calls.modal.push(o);
    if (o && o.success) o.success({ confirm: false });
  },
  switchTab: () => {},
  setNavigationBarColor: () => {}, setTabBarStyle: () => {},
  makePhoneCall: () => {}
};

function today(offset) {
  const d = new Date(Date.now() + (offset || 0) * 86400000);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

let pageCfg = null;
global.Page = cfg => { pageCfg = cfg; };
const TODAY = today(0);
store.bbg_family = 'TESTFAM1';
// 宝宝今天出生 → 乙肝第 1 剂、卡介苗正好今天到期
store['bbg_baby@TESTFAM1'] = { name: '小满', birth: TODAY, gender: '女', birthW: '3.2', birthH: '51' };

require(path.join(__dirname, '..', 'pages/grow/grow.js'));

const page = Object.assign({}, pageCfg);
page.data = JSON.parse(JSON.stringify(pageCfg.data));
page.setData = function (patch, cb) {
  Object.keys(patch).forEach(k => { page.data[k] = patch[k]; });
  if (cb) cb();
};
page.createSelectorQuery = function () {
  return { select: function () { return { fields: function () { return { exec: function (cb) { cb([]); } }; } }; } };
};

const wait = ms => new Promise(r => setTimeout(r, ms));
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('ok   ' + name);
  else { fail++; console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}

(async () => {
  page.onLoad({});
  await wait(60);
  ok('页面加载', !!page.data.theme);
  ok('疫苗入口统计有值', typeof page.data.vacStat === 'string' && page.data.vacStat.length > 0, page.data.vacStat);

  // 打开疫苗面板（默认免费方案）
  page.openVaccine();
  ok('默认免费方案', page.data.vacScheme === 'free', page.data.vacScheme);
  ok('三套方案概览', page.data.vacSummaries.length === 3, page.data.vacSummaries.length);
  ok('免费方案 22 剂', page.data.vacStats.doses === 22, page.data.vacStats);
  ok('待接种列表非空', page.data.vacItems.length === 22, page.data.vacItems.length);
  ok('今天该打 2 剂', page.data.vacDueToday.length === 2, page.data.vacDueToday.map(x => x.name));
  ok('免费方案追加列表只剩自费 13 种', page.data.vacCustomAll.length === 13, page.data.vacCustomAll.length);
  const baseDoses = page.data.vacStats.doses;
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'hepb' } } });
  ok('方案内疫苗不能重复追加', page.data.vacStats.doses === baseDoses, page.data.vacStats.doses);
  ok('首次打开方案卡展开', page.data.vacSchemeOpen === true);

  // 切方案：少打针
  page.chooseVacScheme({ currentTarget: { dataset: { id: 'few' } } });
  ok('切到少打针', page.data.vacScheme === 'few');
  ok('少打针 19 剂', page.data.vacStats.doses === 19, page.data.vacStats.doses);
  ok('少打针自费 4 剂', page.data.vacStats.paid === 4, page.data.vacStats.paid);
  ok('选完方案自动收起', page.data.vacSchemeOpen === false, page.data.vacSchemeOpen);
  ok('收起后仍显示当前方案名', page.data.vacSchemeName === '少打针', page.data.vacSchemeName);
  ok('计划已落库', store['bbg_vaccine_plan@TESTFAM1'].scheme === 'few', store['bbg_vaccine_plan@TESTFAM1']);

  // 切方案：全覆盖
  page.chooseVacScheme({ currentTarget: { dataset: { id: 'max' } } });
  ok('全覆盖 43 剂', page.data.vacStats.doses === 43, page.data.vacStats.doses);
  ok('全覆盖下只剩 5 种可追加', page.data.vacCustomAll.length === 5, page.data.vacCustomAll.map(x => x.id));

  // 任意方案都能追加：全覆盖 + 水痘
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'hib' } } });
  ok('追加 Hib 后 47 剂', page.data.vacStats.doses === 47, page.data.vacStats.doses);
  ok('追加不改方案', page.data.vacScheme === 'max', page.data.vacScheme);
  ok('追加文案含 Hib', /Hib/.test(page.data.vacExtraText), page.data.vacExtraText);
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'hib' } } });
  ok('移除后回到 43 剂', page.data.vacStats.doses === 43, page.data.vacStats.doses);

  // 自定义：加 13 价、加 水痘
  page.chooseVacScheme({ currentTarget: { dataset: { id: 'custom' } } });
  ok('自定义初始为空', page.data.vacStats.doses === 0, page.data.vacStats);
  ok('自定义显示全部 23 种', page.data.vacCustomAll.length === 23, page.data.vacCustomAll.length);
  ok('疫苗清单 23 种', page.data.vacCustomAll.length === 23, page.data.vacCustomAll.length);
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'pcv13' } } });
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'var' } } });
  ok('自定义 2 种 = 6 剂', page.data.vacStats.doses === 6, page.data.vacStats);
  ok('自定义计数', page.data.vacCustomCount === 2, page.data.vacCustomCount);
  ok('清单勾选状态', page.data.vacCustomAll.filter(x => x.checked).length === 2);
  page.toggleCustomProduct({ currentTarget: { dataset: { id: 'var' } } });
  ok('移除后 1 种', page.data.vacCustomCount === 1 && page.data.vacStats.doses === 4, page.data.vacCustomCount);

  // 改日期（未接种 → 改计划日期）
  const item = page.data.vacItems[0];
  page.onVacDate({ currentTarget: { dataset: { k: item.key } }, detail: { value: '2027-01-01' } });
  const moved = page.data.vacItems.filter(x => x.key === item.key)[0];
  ok('计划日期已修改', moved && moved.dueDate === '2027-01-01', moved && moved.dueDate);
  ok('计划日期落库', store['bbg_vaccine_plan@TESTFAM1'].dates[item.key] === '2027-01-01');

  // 完成打卡
  const before = page.data.vacItems.length;
  page.toggleVacDone({ currentTarget: { dataset: { k: item.key } } });
  ok('完成后待接种 -1', page.data.vacItems.length === before - 1, [before, page.data.vacItems.length]);
  ok('已完成列表 +1', page.data.vacDoneList.length === 1, page.data.vacDoneList.length);
  ok('完成日期落库', !!store['bbg_vaccine@TESTFAM1'][item.key]);

  // 接种完成 → 注意事项弹框
  ok('完成后弹注意事项', page.data.showVacCare === true);
  ok('注意事项带疫苗名', page.data.vacCare && page.data.vacCare.vaccine === '13 价肺炎结合疫苗', page.data.vacCare && page.data.vacCare.vaccine);
  ok('注意事项含 24 小时不沾水', page.data.vacCare.items.some(t => t.indexOf('24 小时') >= 0));
  ok('注意事项含留观', page.data.vacCare.items.some(t => t.indexOf('留观') >= 0));
  ok('注意事项有发热提示', !!page.data.vacCare.fever, page.data.vacCare.fever);
  ok('注意事项有就医红线', page.data.vacCare.redFlags.length === 3);
  ok('注意事项有免责声明', /接种门诊/.test(page.data.vacCare.disclaimer));
  page.closeVacCare();
  ok('关闭弹框', page.data.showVacCare === false);

  // 取消勾选不应该弹框
  page.toggleVacDone({ currentTarget: { dataset: { k: item.key } } });
  ok('取消勾选不弹框', page.data.showVacCare === false);
  page.toggleVacDone({ currentTarget: { dataset: { k: item.key } } });
  page.closeVacCare();

  // 已接种改日期
  page.toggleVacOpen();
  ok('展开已接种', page.data.vacDoneOpen === true);
  const doneKey = page.data.vacDoneList[0].key;
  page.onVacDate({ currentTarget: { dataset: { k: doneKey } }, detail: { value: '2027-02-02' } });
  ok('接种日已修改', store['bbg_vaccine@TESTFAM1'][doneKey] === '2027-02-02', store['bbg_vaccine@TESTFAM1'][doneKey]);

  // 运动发育：怎么练
  page.openMotor();
  ok('运动面板打开', page.data.sheetType === 'motor' && page.data.motorCats.length === 2, page.data.motorCats.length);
  page.openMotorHow({ currentTarget: { dataset: { k: 'm3' } } });
  ok('怎么练弹层打开', page.data.showMotorHow === true && page.data.motorHow && page.data.motorHow.name === '独坐', page.data.motorHow && page.data.motorHow.name);
  ok('怎么练有图', (page.data.motorHow.art || '').indexOf('/assets/motor/') === 0, page.data.motorHow.art);
  ok('怎么练有 3 步', page.data.motorHow.steps.length >= 3, page.data.motorHow.steps.length);
  page.closeMotorHow();
  ok('关闭怎么练', page.data.showMotorHow === false);

  // 今天提醒（当天有到期的未接种剂次）
  page.chooseVacScheme({ currentTarget: { dataset: { id: 'free' } } });
  page.checkVaccineDue();
  ok('当天弹提醒', calls.modal.length === 1, calls.modal.length);
  ok('提醒标题', calls.modal[0] && calls.modal[0].title === '今天该打疫苗了', calls.modal[0] && calls.modal[0].title);
  ok('提醒内容含疫苗名', !!(calls.modal[0] && /疫苗/.test(calls.modal[0].content)), calls.modal[0] && calls.modal[0].content);
  ok('提醒日期戳落库', store['bbg_vaccine_remind@TESTFAM1'] === TODAY);

  // 同一天不再重复弹
  page.checkVaccineDue();
  ok('同一天不重复弹', calls.modal.length === 1, calls.modal.length);

  console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e && (e.stack || e.message)); process.exit(1); });
