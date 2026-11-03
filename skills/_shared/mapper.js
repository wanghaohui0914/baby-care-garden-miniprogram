// 记录格式映射（自 utils/mapper.js 迁移，仅保留只读方向）
// babysync 数据键：feeds（喂养域，type 区分 breast/bottle/formula/pump/sleep/out/diaper）、foodRecs（辅食）
var util = require('./util');

// feeds 的 babysync type -> 小程序 {type, kind}
function feedKind(ftype) {
  if (ftype === 'sleep') return { type: 'sleep', kind: '' };
  if (ftype === 'diaper' || ftype === 'pee' || ftype === 'poop') return { type: 'diaper', kind: '' };
  return { type: 'feed', kind: ftype }; // breast/bottle/formula/pump/out
}

// 生成 title/sub（与主包列表渲染口径一致）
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

module.exports = { fromSync: fromSync, buildTitleSub: buildTitleSub };
