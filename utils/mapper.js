// 记录格式双向映射：小程序内部格式 <-> babysync（与 H5 版兼容）格式
//
// babysync 数据键（见 /opt/babysync/server.py KEY_MODEL）：
//   feeds —— 喂养域，一条记录用 type 区分：breast/bottle/formula/pump/sleep/out/diaper
//   foodRecs —— 辅食，字段 name/reaction
// （careLogs/suppLogs/growth/baby 走 store 的独立偏好，后续接入）
var util = require('./util');

// 小程序 type -> babysync 键
var TYPE_KEY = { feed: 'feeds', sleep: 'feeds', diaper: 'feeds', food: 'foodRecs' };

// feeds 的 babysync type -> 小程序 {type, kind}
function feedKind(ftype) {
  if (ftype === 'sleep') return { type: 'sleep', kind: '' };
  if (ftype === 'diaper' || ftype === 'pee' || ftype === 'poop') return { type: 'diaper', kind: '' };
  return { type: 'feed', kind: ftype }; // breast/bottle/formula/pump/out
}

// 生成 title/sub（小程序列表渲染用）
function buildTitleSub(rec) {
  var note = rec.note || '';
  function withNote(sub) { return note ? (sub ? sub + ' · ' + note : note) : sub; }
  if (rec.type === 'feed') {
    var kind = rec.kind || 'breast';
    if (kind === 'breast') {
      var hasL = (rec.durL || 0) > 0, hasR = (rec.durR || 0) > 0;
      var side = (hasL && hasR) ? '双侧' : (hasR ? '右侧' : '左侧');
      return { title: '母乳 · ' + side, sub: withNote((rec.dur || 0) + ' 分钟') };
    }
    if (kind === 'bottle') return { title: '母乳瓶喂', sub: withNote((rec.amount || 0) + ' ml') };
    if (kind === 'formula') return { title: '配方奶', sub: withNote((rec.amount || 0) + ' ml') };
    if (kind === 'pump') return { title: '吸奶', sub: withNote((rec.dur || 0) + ' 分钟' + ((rec.amount || 0) > 0 ? ' · ' + rec.amount + ' ml' : '')) };
    if (kind === 'out') return { title: '外出', sub: withNote((rec.dur || 0) + ' 分钟') };
    return { title: '喂养', sub: withNote('') };
  }
  if (rec.type === 'sleep') return { title: '睡眠', sub: withNote((rec.dur || 0) + ' 分钟') };
  if (rec.type === 'diaper') {
    var pee = rec.pee, poop = rec.poop;
    var s = (pee && poop) ? '尿 + 便' : (poop ? '便' : '尿');
    return { title: '尿布', sub: withNote(s) };
  }
  if (rec.type === 'food') return { title: '辅食 · ' + (rec.name || ''), sub: '已添加' };
  return { title: rec.title || '', sub: rec.sub || '' };
}

// 小程序记录 -> babysync 记录 {key, rec}
function toSync(rec) {
  var t = rec.t || Date.now();
  var date = rec.date || util.todayStr();
  var key = TYPE_KEY[rec.type] || 'feeds';
  var out = { id: rec.id, ts: t, date: date, type: '' };
  if (rec.type === 'feed') {
    out.type = rec.kind || 'breast';
    if (out.type === 'breast') {
      out.durL = rec.durL || 0; out.durR = rec.durR || 0;
      out.dur = (rec.durL || 0) + (rec.durR || 0);
    } else if (out.type === 'bottle' || out.type === 'formula') {
      out.amount = rec.amount || 0;
    } else if (out.type === 'pump') {
      out.dur = rec.dur || 0; out.amount = rec.amount || 0;
    } else if (out.type === 'out') {
      out.dur = rec.dur || 0;
    }
    if (rec.note) out.note = rec.note;
  } else if (rec.type === 'sleep') {
    out.type = 'sleep'; out.dur = rec.dur || 0;
    if (rec.note) out.note = rec.note;
  } else if (rec.type === 'diaper') {
    out.type = 'diaper'; out.pee = rec.pee ? 1 : 0; out.poop = rec.poop ? 1 : 0;
    if (rec.note) out.note = rec.note;
  } else if (rec.type === 'food') {
    key = 'foodRecs'; out.name = rec.name || ''; out.reaction = rec.reaction || '';
  }
  return { key: key, rec: out };
}

// babysync 记录 -> 小程序记录（含 title/sub）
function fromSync(key, srec) {
  var rec;
  if (key === 'feeds') {
    var m = feedKind(srec.type);
    rec = {
      id: srec.id, t: srec.ts, date: srec.date, type: m.type, kind: m.kind,
      dur: srec.dur || 0, durL: srec.durL || 0, durR: srec.durR || 0,
      amount: srec.amount || 0, pee: srec.pee || 0, poop: srec.poop || 0, note: srec.note || ''
    };
  } else if (key === 'foodRecs') {
    rec = {
      id: srec.id, t: srec.ts || (srec.date ? new Date(srec.date + 'T00:00:00').getTime() : 0),
      date: srec.date, type: 'food', name: srec.name || '', reaction: srec.reaction || ''
    };
  } else {
    return null; // 非 records 键
  }
  var bs = buildTitleSub(rec);
  rec.title = bs.title; rec.sub = bs.sub;
  return rec;
}

module.exports = { toSync: toSync, fromSync: fromSync, buildTitleSub: buildTitleSub };
