// 喂养记录 SKILL：原子接口实现
// 数据源：阿里云 babysync（与小程序主功能、H5 版同源），只读
// GET /api/sync2/snapshot?code=<family> -> {ok, ver, data:{feeds:[...], foodRecs:[...]}}
// feeds 记录: {id, ts, date:'YYYY-MM-DD', type: breast|bottle|formula|pump|out|sleep|diaper, dur/durL/durR/amount/pee/poop/note}

var BASE = 'https://www.wanghaohui.top';

// 家庭码与主程序一致：本地持久化（bbg_family），老用户 WANGHH，新用户独立随机码
function currentFamily() {
  var saved = wx.getStorageSync('bbg_family');
  return (saved && typeof saved === 'string' && saved.trim()) ? saved.trim().toUpperCase() : 'WANGHH';
}

function todayStr() {
  var d = new Date();
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function fetchSnapshot() {
  return new Promise(function (resolve, reject) {
    wx.request({
      url: BASE + '/api/sync2/snapshot?code=' + encodeURIComponent(currentFamily()),
      method: 'GET',
      timeout: 15000,
      success: function (res) {
        if (res.statusCode >= 200 && res.statusCode < 300 && res.data && res.data.ok) {
          resolve(res.data.data || {});
        } else {
          reject(new Error('snapshot HTTP ' + res.statusCode));
        }
      },
      fail: function (e) { reject(new Error((e && e.errMsg) || '网络错误')); }
    });
  });
}

function feedTitle(r) {
  if (r.type === 'breast') {
    var hasL = (r.durL || 0) > 0, hasR = (r.durR || 0) > 0;
    var side = (hasL && hasR) ? '双侧' : (hasR ? '右侧' : (hasL ? '左侧' : ''));
    return '母乳' + (side ? ' · ' + side : '');
  }
  if (r.type === 'bottle') return '母乳瓶喂';
  if (r.type === 'formula') return '配方奶';
  if (r.type === 'pump') return '吸奶';
  if (r.type === 'out') return '外出';
  if (r.type === 'sleep') return '睡眠';
  if (r.type === 'diaper') return '尿布';
  return '记录';
}

function feedSub(r) {
  if (r.type === 'bottle' || r.type === 'formula') return (r.amount || 0) + ' ml';
  if (r.type === 'sleep' || r.type === 'pump' || r.type === 'out') return (r.dur || 0) + ' 分钟';
  if (r.type === 'breast') return ((r.durL || 0) + (r.durR || 0)) + ' 分钟';
  if (r.type === 'diaper') {
    var s = (r.pee && r.poop) ? '尿 + 便' : (r.poop ? '便' : '尿');
    return s;
  }
  return '';
}

var skill = wx.modelContext.createSkill('skills/records-skill');

// 今日汇总：只读
skill.registerAPI('getTodaySummary', async function () {
  var data;
  try {
    data = await fetchSnapshot();
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: '云端记录获取失败（' + e.message + '），请如实告知用户，禁止编造。' }] };
  }
  var feeds = (data.feeds || []).filter(function (r) { return r.date === todayStr(); });
  feeds.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });

  var feedCount = 0, milkMl = 0, breastMin = 0, pumpMin = 0;
  var sleepCount = 0, sleepMin = 0, diaperCount = 0, peeCount = 0, poopCount = 0;
  feeds.forEach(function (r) {
    if (r.type === 'breast') { feedCount++; breastMin += (r.durL || 0) + (r.durR || 0); }
    else if (r.type === 'bottle' || r.type === 'formula') { feedCount++; milkMl += (r.amount || 0); }
    else if (r.type === 'pump') pumpMin += (r.dur || 0);
    else if (r.type === 'sleep') { sleepCount++; sleepMin += (r.dur || 0); }
    else if (r.type === 'diaper') { diaperCount++; if (r.pee) peeCount++; if (r.poop) poopCount++; }
  });
  var lastFeed = feeds.find(function (r) { return r.type !== 'sleep' && r.type !== 'diaper'; });

  var text = '今天喂养 ' + feedCount + ' 次' +
    (milkMl > 0 ? '、奶量 ' + milkMl + ' ml' : '') +
    (breastMin > 0 ? '、亲喂 ' + breastMin + ' 分钟' : '') +
    '；睡眠 ' + sleepCount + ' 段共 ' + sleepMin + ' 分钟；尿布 ' + diaperCount + ' 次（尿 ' + peeCount + ' / 便 ' + poopCount + '）。请展示记录卡片。';

  return {
    content: [{ type: 'text', text: text }],
    structuredContent: {
      date: todayStr(),
      feedCount: feedCount,
      milkMl: milkMl,
      breastMin: breastMin,
      pumpMin: pumpMin,
      sleepCount: sleepCount,
      sleepMin: sleepMin,
      diaperCount: diaperCount,
      peeCount: peeCount,
      poopCount: poopCount,
      lastFeedAt: lastFeed ? lastFeed.ts : 0,
      lastFeedTitle: lastFeed ? feedTitle(lastFeed) : ''
    }
  };
});

// 最近记录明细：只读
skill.registerAPI('listRecentFeeds', async function (params) {
  var limit = params && parseInt(params.limit, 10);
  if (!isFinite(limit) || limit < 1) limit = 5;
  if (limit > 20) limit = 20;

  var data;
  try {
    data = await fetchSnapshot();
  } catch (e) {
    return { isError: true, content: [{ type: 'text', text: '云端记录获取失败（' + e.message + '），请如实告知用户，禁止编造。' }] };
  }
  var feeds = (data.feeds || []).slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); }).slice(0, limit);

  var items = feeds.map(function (r) {
    return { id: r.id, ts: r.ts || 0, date: r.date || '', title: feedTitle(r), sub: feedSub(r), note: r.note || '' };
  });

  return {
    content: [{ type: 'text', text: '已取到最近 ' + items.length + ' 条记录，请展示记录卡片。' }],
    structuredContent: { mode: 'list', items: items }
  };
});

module.exports = skill;
