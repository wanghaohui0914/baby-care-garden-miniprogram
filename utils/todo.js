// 首页「今日待办」：今天该吃的补剂 + 今天该打的疫苗
//
// 纯函数：补剂条目与疫苗排期都由调用方传入，方便测试，也避免首页直接依赖存储细节。
var util = require('./util');
var supp = require('./supp');
var vaccine = require('./vaccine');

function build(suppItems, schedule, today) {
  today = today || util.todayStr();
  var items = [];
  var lastCheckAt = 0;

  // 今天该打的疫苗排前面（有时效）
  vaccine.dueToday(schedule || { items: [] }, today).forEach(function (x) {
    items.push({
      key: 'vac-' + x.key,
      type: 'vac',
      refId: x.key,
      name: x.name,
      sub: x.label + ' · 今天接种',
      tag: '疫苗',
      done: false
    });
  });

  // 补剂：今天到期的 + 今天已经吃过（但还没吃够次数）的
  supp.list(suppItems, today).forEach(function (x) {
    if (!x.due && !x.done) return;
    // 未达到每日目标次数也有真实打卡，撤回后以剩下的最后一次为准。
    var times = x.dayTimes[today] || [];
    if (times.length) lastCheckAt = Math.max(lastCheckAt, times[times.length - 1]);
    var sub;
    if (x.perDay > 1) {
      // 一天多次：直接写清楚今天吃了几次、还差几次
      sub = '今天 ' + x.todayCount + '/' + x.perDay + ' 次' + (x.done ? '' : ' · 还差 ' + (x.perDay - x.todayCount) + ' 次');
    } else if (x.done) {
      sub = '今天已吃' + (x.lastTime ? ' · ' + x.lastTime : '');
    } else if (x.freq === 1) {
      sub = '每天一次';
    } else {
      sub = x.freqLabel + '一次 · 上次 ' + (x.lastDone || '未记录');
    }
    items.push({
      key: 'supp-' + x.id,
      type: 'supp',
      refId: x.id,
      name: x.name,
      sub: sub,
      tag: '补剂',
      done: x.done,
      perDay: x.perDay,
      todayCount: x.todayCount
    });
  });

  // 未完成的排前面，同组内保持原顺序
  items.sort(function (a, b) {
    if (a.done === b.done) return 0;
    return a.done ? 1 : -1;
  });

  return {
    items: items,
    total: items.length,
    lastCheckAt: lastCheckAt,
    done: items.filter(function (x) { return x.done; }).length
  };
}

module.exports = { build: build };
