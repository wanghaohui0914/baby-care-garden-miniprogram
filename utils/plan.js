// 成长计划：疫苗 + 运动发育里程碑（与 H5 版「宝宝带娃工作台」一致）
var util = require('./util');

// 疫苗清单（18 条手写清单，与 H5 版一致，是长期积累的数据资产，勿自动生成）
var VACCINES = [
  { key: 'v1', name: '乙肝疫苗（第1剂）', month: 0, desc: '出生时接种' },
  { key: 'v2', name: '卡介苗', month: 0, desc: '出生时接种' },
  { key: 'v3', name: '乙肝疫苗（第2剂）', month: 1, desc: '1月龄' },
  { key: 'v4', name: '脊灰疫苗（第1剂）', month: 2, desc: '2月龄' },
  { key: 'v5', name: '乙肝疫苗（第3剂）', month: 6, desc: '6月龄' },
  { key: 'v6', name: '五联疫苗（第1剂）', month: 3, desc: '3月龄·含百白破+脊灰+Hib' },
  { key: 'v7', name: '五联疫苗（第2剂）', month: 4, desc: '4月龄' },
  { key: 'v8', name: '五联疫苗（第3剂）', month: 5, desc: '5月龄' },
  { key: 'v9', name: 'A群流脑多糖疫苗（第1剂）', month: 6, desc: '6月龄' },
  { key: 'v10', name: 'A群流脑多糖疫苗（第2剂）', month: 9, desc: '9月龄' },
  { key: 'v11', name: '麻腮风疫苗（第1剂）', month: 8, desc: '8月龄' },
  { key: 'v12', name: '乙脑减毒活疫苗（第1剂）', month: 8, desc: '8月龄' },
  { key: 'v13', name: '麻腮风疫苗（第2剂）', month: 18, desc: '18月龄' },
  { key: 'v14', name: '百白破疫苗（加强）', month: 18, desc: '18月龄' },
  { key: 'v15', name: '甲肝减毒活疫苗', month: 18, desc: '18月龄' },
  { key: 'v16', name: '乙脑减毒活疫苗（第2剂）', month: 24, desc: '2岁' },
  { key: 'v17', name: 'A+C群流脑多糖疫苗（第1剂）', month: 36, desc: '3岁' },
  { key: 'v18', name: '脊灰疫苗（加强）', month: 48, desc: '4岁' }
];

// 运动发育里程碑（两大分类）
var MOTOR = [
  { key: 'gross', title: '大运动里程碑', items: [
    { key: 'm1', name: '抬头稳', month: 2 },
    { key: 'm2', name: '翻身', month: 4 },
    { key: 'm3', name: '独坐', month: 6 },
    { key: 'm4', name: '匍匐爬行', month: 8 },
    { key: 'm5', name: '扶站', month: 9 },
    { key: 'm6', name: '独站', month: 11 },
    { key: 'm7', name: '独走', month: 12 },
    { key: 'm8', name: '跑', month: 18 },
    { key: 'm9', name: '双脚跳', month: 24 }
  ] },
  { key: 'fine', title: '精细运动里程碑', items: [
    { key: 'f1', name: '抓握玩具', month: 2 },
    { key: 'f2', name: '双手传递', month: 5 },
    { key: 'f3', name: '拇指食指捏', month: 8 },
    { key: 'f4', name: '用勺子（辅助）', month: 10 },
    { key: 'f5', name: '搭2块积木', month: 12 },
    { key: 'f6', name: '翻书页', month: 12 },
    { key: 'f7', name: '画线条', month: 18 },
    { key: 'f8', name: '搭6块积木', month: 24 }
  ] }
];

function monthDate(birth, month) {
  var d = new Date(birth + 'T00:00:00');
  d.setMonth(d.getMonth() + month);
  return util.pad2(d.getFullYear()) + '-' + util.pad2(d.getMonth() + 1) + '-' + util.pad2(d.getDate());
}

// 疫苗列表（含 done / date / expectedDate / overdue）
function vaccineList(birth, doneMap) {
  var td = util.todayStr();
  return VACCINES.map(function (v) {
    var d = doneMap[v.key] || null;
    var exp = birth ? monthDate(birth, v.month) : '';
    return {
      key: v.key, name: v.name, month: v.month, desc: v.desc,
      done: !!d, date: d || '', expectedDate: exp,
      overdue: !!d ? false : (exp ? exp < td : false)
    };
  });
}

// 下一针：第一个未接种疫苗
function nextVaccine(birth, doneMap) {
  var list = vaccineList(birth, doneMap);
  for (var i = 0; i < list.length; i++) {
    if (!list[i].done) return list[i];
  }
  return null;
}

// 月龄（30.4375 口径，与 H5 一致）
function motorAgeMonths(birth, dateStr) {
  if (!birth) return null;
  var d = util.daysBetween(birth, dateStr || util.todayStr());
  if (isNaN(d)) return null;
  return d / 30.4375;
}

// 运动里程碑列表（含 done / date / overdue）
function motorList(birth, checkMap) {
  var ageM = motorAgeMonths(birth);
  return MOTOR.map(function (cat) {
    var items = cat.items.map(function (it) {
      var doneDate = checkMap[it.key] || '';
      return {
        key: it.key, name: it.name, month: it.month,
        done: !!doneDate, date: doneDate,
        overdue: !doneDate && ageM !== null && ageM >= it.month
      };
    });
    var doneCount = items.filter(function (x) { return x.done; }).length;
    return { key: cat.key, title: cat.title, items: items, doneCount: doneCount, total: items.length };
  });
}

module.exports = {
  VACCINES: VACCINES,
  MOTOR: MOTOR,
  vaccineList: vaccineList,
  nextVaccine: nextVaccine,
  motorList: motorList,
  motorAgeMonths: motorAgeMonths
};
