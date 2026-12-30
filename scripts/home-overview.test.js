const test = require('node:test');
const assert = require('node:assert/strict');
const { latest } = require('../utils/home-overview');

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
  assert.deepEqual(result.feed, { time: '昨天 22:40', detail: '配方奶 120 ml' });
  assert.deepEqual(result.sleep, { time: '昨 23:50–今 06:30', detail: '6小时40分' });
  assert.deepEqual(result.diaper, { time: '04:20', detail: '小便 + 大便' });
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
  assert.deepEqual(diaper({ pee: 1 }), { time: '8/11 06:02', detail: '小便' });
  assert.equal(diaper({ poop: 1 }).detail, '大便');
  assert.equal(diaper({}).detail, '已更换');
});

test('同日睡眠保留起止时间，缺少时长和空数据各自提示', () => {
  const sleep = dur => latest([{ type: 'sleep', t: at(20, 7), dur }], now).sleep;
  assert.deepEqual(sleep(90), { time: '07:00–08:30', detail: '1小时30分' });
  assert.equal(sleep(0).detail, '待补醒来时间');
  for (const row of Object.values(latest([], now))) {
    assert.deepEqual(row, { time: '', detail: '暂无记录' });
  }
});
