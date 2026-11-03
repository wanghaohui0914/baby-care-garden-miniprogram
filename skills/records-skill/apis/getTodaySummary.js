// 今日喂养/睡眠/尿布汇总
// 数据源与口径对齐主包：utils/store.js listRecords() + pages/home/home.js renderHomeFeed / pages/garden/garden.js openSummary
var recordsSvc = require('../../_shared/records');
var feedMetric = require('../../_shared/feed_metric');
var util = require('../../_shared/util');
var result = require('../utils/util');

async function getTodaySummary() {
  console.info('[ai-mode] getTodaySummary 入口');
  try {
    var list = await recordsSvc.listRecords();
    var t0 = recordsSvc.todayStart();
    var today = (list || []).filter(function (r) { return (r.t || 0) >= t0; });

    var feedCount = 0, milkMl = 0, breastMin = 0, pumpMin = 0;
    var sleepCount = 0, sleepMin = 0, diaperCount = 0, peeCount = 0, poopCount = 0;

    today.forEach(function (r) {
      if (r.type === 'feed') {
        // 喂奶次数只数真正喂进去的（亲喂/瓶喂/配方奶），吸奶和外出不计入
        // 与主包 utils/garden.js、首页喂奶倒计时同一口径，避免技能答「5 次」而 App 显示「3 次」
        if (feedMetric.isFeeding(r)) feedCount++;
        if (r.kind === 'breast') breastMin += (r.durL || 0) + (r.durR || 0);
        else if (r.kind === 'bottle' || r.kind === 'formula') milkMl += (r.amount || 0);
        else if (r.kind === 'pump') pumpMin += (r.dur || 0);
      } else if (r.type === 'sleep') {
        sleepCount++;
        sleepMin += (r.dur || 0);
      } else if (r.type === 'diaper') {
        diaperCount++;
        if (r.pee) peeCount++;
        if (r.poop) poopCount++;
      }
    });

    // 上次喂养：全量记录里最新一条「真正的喂养」（主包 renderHomeFeed 同口径）
    // 吸奶 / 外出不算一次喂，所以刚吸完奶不能被当成「上次喂养」——否则倒计时与结论会偏
    var lastFeed = null;
    (list || []).forEach(function (r) {
      if (feedMetric.isFeeding(r) && (!lastFeed || (r.t || 0) > (lastFeed.t || 0))) lastFeed = r;
    });
    var lastFeedAt = lastFeed ? (lastFeed.t || 0) : 0;
    var lastFeedTitle = lastFeed ? (lastFeed.title || '') : '';
    var lastFeedAgo = '';
    if (lastFeedAt) {
      var e = util.durParts(Math.max(0, Date.now() - lastFeedAt));
      lastFeedAgo = (e.h ? e.h + ' 小时 ' : '') + e.m + ' 分钟前';
    }

    var text = '今天喂养 ' + feedCount + ' 次' +
      (milkMl > 0 ? '、奶量 ' + milkMl + ' ml' : '') +
      (breastMin > 0 ? '、亲喂 ' + breastMin + ' 分钟' : '') +
      '；睡眠 ' + sleepCount + ' 段共 ' + sleepMin + ' 分钟；尿布 ' + diaperCount + ' 次（尿 ' + peeCount + ' / 便 ' + poopCount + '）。' +
      (lastFeedTitle ? '上次喂养是 ' + lastFeedTitle + '，' + lastFeedAgo + '。' : '') +
      '请展示今日概览卡片。';

    console.info('[ai-mode] getTodaySummary 出口 feed=' + feedCount + ' sleep=' + sleepCount + ' diaper=' + diaperCount);
    return {
      isError: false,
      content: [{ type: 'text', text: text }],
      structuredContent: {
        date: util.todayStr(),
        feedCount: feedCount,
        milkMl: milkMl,
        breastMin: breastMin,
        pumpMin: pumpMin,
        sleepCount: sleepCount,
        sleepMin: sleepMin,
        diaperCount: diaperCount,
        peeCount: peeCount,
        poopCount: poopCount,
        lastFeedAt: lastFeedAt,
        lastFeedTitle: lastFeedTitle,
        lastFeedAgo: lastFeedAgo
      },
      handoff: { query: 'sheet=feed' }
    };
  } catch (err) {
    console.error('[ai-mode] getTodaySummary 出错:', err && err.message);
    return result.errorResult('今日汇总获取失败：' + (err && err.message ? err.message : '未知错误'));
  }
}

module.exports = { getTodaySummary: getTodaySummary };
