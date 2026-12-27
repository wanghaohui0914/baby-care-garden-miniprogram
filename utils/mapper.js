// 记录格式双向映射：小程序内部格式 <-> babysync（与 H5 版兼容）格式
//
// babysync 数据键（见 /opt/babysync/server.py KEY_MODEL）：
//   feeds —— 喂养域，一条记录用 type 区分：breast/bottle/formula/pump/sleep/out/diaper
//   foodRecs —— 辅食，字段 name/reaction
// （careLogs/suppLogs/growth/baby 走 store 的独立偏好，后续接入）
var util = require('./util');
var poop = require('./poop.js');
var span = require('./span.js');

// 小程序 type -> babysync 键
var TYPE_KEY = { feed: 'feeds', sleep: 'feeds', diaper: 'feeds', food: 'foodRecs', note: 'notes' };

// 随手记的类型（存 noteType，展示用）
var NOTE_KINDS = {
  temp: { name: '体温', unit: '℃' },
  poop: { name: '便便', unit: '' },
  mood: { name: '情绪', unit: '' },
  observe: { name: '观察', unit: '' },
  other: { name: '记录', unit: '' }
};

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
      var durL = rec.durL || 0, durR = rec.durR || 0;
      var hasL = durL > 0, hasR = durR > 0;
      var side = (hasL && hasR) ? '双侧' : (hasR ? '右侧' : '左侧');
      // 两侧都单独计过时：左/右各自时长 + 总时长都写出来（一侧没计就没有单独计时数据，
      // 此时总时长就是那一侧，不必再重复一遍）
      var total = (hasL && hasR) ? (durL + durR) : (rec.dur || durL + durR);
      var subText = (hasL && hasR)
        ? '左 ' + durL + ' 分 · 右 ' + durR + ' 分 · 共 ' + total + ' 分钟'
        : total + ' 分钟';
      return { title: '母乳 · ' + side, sub: withNote(subText) };
    }
    if (kind === 'bottle') return { title: '母乳瓶喂', sub: withNote((rec.amount || 0) + ' ml') };
    if (kind === 'formula') return { title: '配方奶', sub: withNote((rec.amount || 0) + ' ml') };
    if (kind === 'pump') return { title: '吸奶', sub: withNote((rec.dur || 0) + ' 分钟' + ((rec.amount || 0) > 0 ? ' · ' + rec.amount + ' ml' : '')) };
    if (kind === 'out') {
      // 进行中：只记了出发时间，还没回家 —— 列表里要说清楚「补结束」这件事
      if (!(rec.dur > 0)) return { title: '外出 · 进行中', sub: withNote(util.fmtTime(rec.t || Date.now()) + ' 出发 · 回家后补结束') };
      return { title: '外出', sub: withNote((rec.dur || 0) + ' 分钟') };
    }
    return { title: '喂养', sub: withNote('') };
  }
  if (rec.type === 'sleep') {
    if (!(rec.dur > 0)) return { title: '睡眠 · 进行中', sub: withNote(util.fmtTime(rec.t || Date.now()) + ' 入睡 · 醒来后补结束') };
    return { title: '睡眠', sub: withNote((rec.dur || 0) + ' 分钟') };
  }
  if (rec.type === 'diaper') {
    var pee = rec.pee, hasPoop = rec.poop;
    var s = (pee && hasPoop) ? '尿 + 便' : (hasPoop ? '便' : '尿');
    // 便便性状 / 颜色：记了就一起展示（列表与小结共用同一份文案）
    var pt = hasPoop ? poop.textOf(rec) : '';
    if (pt) s += ' · ' + pt;
    return { title: '尿布', sub: withNote(s) };
  }
  if (rec.type === 'food') {
    // 排敏反应 + 备注：记了就一起写在副标题里（列表 / 小结都能看到）
    var parts = [];
    if (rec.reaction) parts.push(rec.reaction);
    if (rec.note) parts.push(rec.note);
    return { title: '辅食 · ' + (rec.name || ''), sub: parts.length ? parts.join(' · ') : '已添加' };
  }
  if (rec.type === 'care') return { title: '护理 · ' + (rec.name || ''), sub: '已打卡' };
  if (rec.type === 'supp') return { title: '补剂' + (rec.name ? ' · ' + rec.name : '打卡'), sub: '已服用' };
  if (rec.type === 'note') {
    var nk = NOTE_KINDS[rec.noteType] || NOTE_KINDS.observe;
    var head = nk.name + (rec.value ? ' ' + rec.value + nk.unit : '');
    return { title: '随手记 · ' + head, sub: rec.text || '' };
  }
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
    if (rec.poopTexture) out.poopTexture = rec.poopTexture;
    if (rec.poopColor) out.poopColor = rec.poopColor;
    if (rec.note) out.note = rec.note;
  } else if (rec.type === 'food') {
    key = 'foodRecs'; out.name = rec.name || ''; out.reaction = rec.reaction || '';
    if (rec.note) out.note = rec.note;
  } else if (rec.type === 'note') {
    key = 'notes';
    out = { id: rec.id, ts: t, date: date, type: rec.noteType || 'observe',
            text: rec.text || '', value: rec.value || '' };
  }
  return { key: key, rec: out };
}

// babysync 记录 -> 小程序记录（含 title/sub）
function isMidnight(ts) {
  if (!ts) return true;
  var d = new Date(ts);
  return d.getHours() === 0 && d.getMinutes() === 0;
}

// 云端历史数据（H5 迁移）可能只有 date 没有 ts：补一个当天 12:00 的时间戳，
// 否则倒计时/时间轴会把这些记录当成无效时间（t=null）全部过滤掉。
function tsOf(srec) {
  if (srec.ts) return srec.ts;
  if (srec.date && /^\d{4}-\d{2}-\d{2}$/.test(srec.date)) {
    return new Date(srec.date + 'T12:00:00').getTime();
  }
  return 0;
}

function fromSync(key, srec) {
  var rec;
  if (key === 'feeds') {
    var m = feedKind(srec.type);
    rec = {
      id: srec.id, t: tsOf(srec), date: srec.date, type: m.type, kind: m.kind,
      dur: srec.dur || 0, durL: srec.durL || 0, durR: srec.durR || 0,
      amount: srec.amount || 0, pee: srec.pee || 0, poop: srec.poop || 0,
      poopTexture: srec.poopTexture || '', poopColor: srec.poopColor || '',
      note: srec.note || ''
    };
  } else if (key === 'foodRecs') {
    rec = {
      id: srec.id, t: tsOf(srec),
      date: srec.date, type: 'food', name: srec.name || '', reaction: srec.reaction || '',
      note: srec.note || ''
    };
  } else if (key === 'careLogs') {
    rec = {
      id: srec.id, t: tsOf(srec),
      date: srec.date, type: 'care', careId: srec.careId || '', name: srec.name || '',
      allDay: isMidnight(srec.ts)
    };
  } else if (key === 'suppLogs') {
    rec = {
      id: srec.id, t: tsOf(srec),
      date: srec.date, type: 'supp', suppId: srec.suppId || '', name: srec.name || '',
      allDay: isMidnight(srec.ts)
    };
  } else if (key === 'notes') {
    rec = {
      id: srec.id, t: tsOf(srec),
      date: srec.date, type: 'note', noteType: srec.type || 'observe',
      text: srec.text || '', value: srec.value || ''
    };
  } else {
    return null; // 非 records 键
  }
  var bs = buildTitleSub(rec);
  rec.title = bs.title; rec.sub = bs.sub;
  return rec;
}

module.exports = { toSync: toSync, fromSync: fromSync, buildTitleSub: buildTitleSub, NOTE_KINDS: NOTE_KINDS };
