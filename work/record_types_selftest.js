// 补剂/护理日志 → 记录：字段与文案
const mapper = require('../utils/mapper.js');
let fail = 0;
const ok = (n, c, e) => { if (c) console.log('ok   ' + n); else { fail++; console.log('FAIL ' + n, e === undefined ? '' : JSON.stringify(e)); } };

const noon = new Date('2026-10-28T15:20:00').getTime();
const care = mapper.fromSync('careLogs', { id: 'c1@2026-10-28', careId: 'c1', date: '2026-10-28', ts: noon, name: '洗澡' });
ok('护理日志能转记录', care && care.type === 'care' && care.allDay === false, care);
ok('护理标题带项目名', care.title === '护理 · 洗澡', care.title);

const supp = mapper.fromSync('suppLogs', { id: 's1@2026-10-28', suppId: 's1', date: '2026-10-28', ts: noon });
ok('补剂日志能转记录', supp && supp.type === 'supp' && supp.allDay === false, supp);
ok('补剂显示打卡时间', require('../utils/timeline.js').fmtTime(supp.t) === '15:20', require('../utils/timeline.js').fmtTime(supp.t));
ok('补剂标题', supp.title === '补剂打卡', supp.title);
const supp2 = mapper.fromSync('suppLogs', { id: 's2@2026-10-28', suppId: 's2', name: 'AD', date: '2026-10-28', ts: 1793000000000 });
ok('补剂带名字', supp2.title === '补剂 · AD', supp2.title);

const note = mapper.fromSync('notes', { id: 'n1', ts: 1793000000000, date: '2026-10-28', type: 'observe', text: '精神好' });
ok('随手记标题', /随手记/.test(note.title), note.title);
ok('随手记正文', note.sub === '精神好', note.sub);

console.log(fail ? ('FAILED ' + fail) : 'ALL PASS');
process.exit(fail ? 1 : 0);
