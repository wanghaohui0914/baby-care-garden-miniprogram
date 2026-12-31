const test = require('node:test');
const assert = require('node:assert/strict');
const overview = require('../utils/home-overview');
const todo = require('../utils/todo');
const supp = require('../utils/supp');
const util = require('../utils/util');
const latest = (records, time) => overview.latest(overview.pick(records, time), time);

const at = (day, h, m = 0) => +new Date(2026, 7, day, h, m);
const now = at(20, 10);

test('三项记录独立查找，跳过吸奶、外出、未来和无效记录', () => {
  const result = latest([
    { type: 'feed', kind: 'pump', amount: 160, t: at(20, 9) },
    { type: 'feed', kind: 'out', t: at(20, 8) },
    { type: 'feed', kind: 'bottle', amount: 100, t: at(19, 17) },
    { type: 'diaper', pee: 1, poop: 1, t: at(20, 4, 20) },
    { type: 'feed', kind: 'formula', amount: 120, t: at(19, 22, 40) },
    { type: 'sleep', t: at(19, 23, 50), dur: 400 },
    { type: 'sleep', t: at(20, 11), dur: 25 },
    { type: 'diaper', t: 0 }, null
  ], now);
  assert.deepEqual(result.feed, { time: '昨天 22:40', detail: '配方奶 120 ml', elapsed: '11小时20分前' });
  assert.deepEqual(result.sleep, { time: '昨 23:50–今 06:30', detail: '睡了 6小时40分', elapsed: '已醒 3小时30分' });
  assert.deepEqual(result.diaper, { time: '04:20', detail: '小便 + 大便', elapsed: '5小时40分前' });
});

test('亲喂使用总时长或左右侧之和，瓶喂显示奶量', () => {
  const feed = data => latest([{ type: 'feed', kind: 'breast', t: at(20, 7), ...data }], now).feed.detail;
  assert.equal(feed({ dur: 20, durL: 7, durR: 13 }), '亲喂 20分钟');
  assert.equal(feed({ durL: 8, durR: 5 }), '亲喂 13分钟');
  assert.equal(feed({}), '亲喂');
  assert.equal(feed({ kind: 'bottle', amount: 95 }), '母乳瓶喂 95 ml');
});

test('尿布区分小便、大便和未注明类型，历史日期清晰', () => {
  const diaper = data => latest([{ type: 'diaper', t: at(11, 6, 2), ...data }], now).diaper;
  assert.deepEqual(diaper({ pee: 1 }), { time: '8/11 06:02', detail: '小便', elapsed: '9天前' });
  assert.equal(diaper({ poop: 1 }).detail, '大便');
  assert.equal(diaper({}).detail, '已更换');
});

test('同日睡眠保留起止时间，缺少时长和空数据各自提示', () => {
  const sleep = dur => latest([{ type: 'sleep', t: at(20, 7), dur }], now).sleep;
  assert.deepEqual(sleep(90), { time: '07:00–08:30', detail: '睡了 1小时30分', elapsed: '已醒 1小时30分' });
  assert.deepEqual(sleep(0), { time: '07:00 入睡', detail: '待补醒来时间', elapsed: '已睡 3小时', active: true });
  for (const row of Object.values(latest([], now))) {
    assert.deepEqual(row, { time: '', detail: '', elapsed: '暂无记录' });
  }
});

test('同一批记录随时间更新，按屏幕上的时分计算，秒数不影响间隔', () => {
  const last = overview.pick([
    { type: 'feed', kind: 'formula', t: now },
    { type: 'diaper', t: now - 3600000 + 59000 },
    { type: 'sleep', t: now - 30000, dur: 1 }
  ], now);
  const rows = overview.latest(last, now + 30000);
  assert.equal(rows.feed.elapsed, '刚刚');
  assert.equal(rows.diaper.elapsed, '1小时前');
  assert.equal(rows.sleep.elapsed, '刚刚醒来');
  const after = overview.latest(last, now + 60000);
  assert.equal(after.feed.elapsed, '1分钟前');
  assert.equal(after.diaper.elapsed, '1小时1分前');
  assert.equal(after.sleep.elapsed, '已醒 1分钟');
});

test('本机计时优先，跨夜继续计时，取消即恢复上一段睡眠', () => {
  const start = at(19, 23, 50);
  const last = overview.pick([{ type: 'sleep', t: at(19, 18), dur: 60 }], start);
  assert.equal(overview.latest(last, start, start).sleep.elapsed, '刚入睡');
  const later = at(20, 0, 14);
  assert.deepEqual(overview.latest(last, later, start).sleep, {
    time: '昨天 23:50 入睡', detail: '计时中', elapsed: '已睡 24分钟', active: true
  });
  assert.equal(overview.latest(last, later).sleep.elapsed, '已醒 5小时14分');
});

test('待办取今天最后一次打卡，一天多次、部分完成、撤回和跨日均正确', () => {
  const today = util.todayStr();
  const noon = +new Date(today + 'T12:00:00');
  const build = items => todo.build(items, null, today);
  const status = items => overview.todoStatus(build(items), noon);
  let items = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B', perDay: 2 }];
  assert.equal(status([]).elapsed, '暂无待办');
  assert.equal(status(items).elapsed, '尚未打卡');
  items = supp.check(items, 'a', today, noon - 26 * 60000);
  items = supp.check(items, 'b', today, noon);
  assert.equal(build(items).done, 1);
  assert.deepEqual(status(items), { time: '12:00', elapsed: '刚刚打卡' });
  items = supp.uncheck(items, 'b', today);
  assert.deepEqual(status(items), { time: '11:34', elapsed: '26分钟前打卡' });
  const tomorrow = todo.build(items, null, util.addDays(today, 1));
  assert.equal(overview.todoStatus(tomorrow, noon + 86400000).elapsed, '尚未打卡');
  assert.deepEqual(status([{ id: 'old', lastDone: today }]), { time: '', elapsed: '今日已打卡' });
});
