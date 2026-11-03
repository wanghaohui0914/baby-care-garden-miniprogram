// 成长相册：照片保存在小程序本地用户目录（USER_DATA_PATH），不占云端空间
// 说明：照片只存在当前设备，换设备/清缓存后不可恢复；家庭码只用于区分不同家庭的相册列表。
var babysync = require('./babysync');

var MAX_PHOTOS = 60;   // 单个家庭最多保留 60 张，避免本地空间无上限增长

function _dir() {
  var fam = 'default';
  try { fam = babysync.getFamily() || 'default'; } catch (e) {}
  return wx.env.USER_DATA_PATH + '/album/' + fam;
}

function _key() {
  var fam = 'default';
  try { fam = babysync.getFamily() || 'default'; } catch (e) {}
  return 'bbg_album@' + fam;
}

function list() {
  var v = wx.getStorageSync(_key());
  return Array.isArray(v) ? v : [];
}

function _save(items) {
  wx.setStorageSync(_key(), items);
}

function _ensureDir(dir) {
  var fs = wx.getFileSystemManager();
  try {
    fs.accessSync(dir);
  } catch (e) {
    try { fs.mkdirSync(dir, true); } catch (e2) {}
  }
}

function count() { return list().length; }

// 把临时文件复制到用户目录，返回 { id, path, t }
function add(tempFilePath) {
  if (!tempFilePath) throw new Error('图片路径为空');
  var items = list();
  if (items.length >= MAX_PHOTOS) {
    throw new Error('相册已满（上限 ' + MAX_PHOTOS + ' 张），请先删除一些');
  }
  var dir = _dir();
  _ensureDir(dir);
  var fs = wx.getFileSystemManager();
  var extMatch = /\.(\w{2,5})$/.exec(tempFilePath);
  var ext = extMatch ? extMatch[1] : 'jpg';
  var name = 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6) + '.' + ext;
  var dest = dir + '/' + name;
  try {
    fs.copyFileSync(tempFilePath, dest);
  } catch (e) {
    fs.saveFileSync(tempFilePath, dest);
  }
  var item = { id: 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), path: dest, t: Date.now() };
  items.unshift(item);
  _save(items);
  return item;
}

function remove(id) {
  var items = list();
  var idx = -1;
  for (var i = 0; i < items.length; i++) {
    if (items[i].id === id) { idx = i; break; }
  }
  if (idx < 0) return false;
  var item = items[idx];
  items.splice(idx, 1);
  _save(items);
  try { wx.getFileSystemManager().unlinkSync(item.path); } catch (e) { /* 文件可能已被系统清理 */ }
  return true;
}

module.exports = { list: list, add: add, remove: remove, count: count, MAX_PHOTOS: MAX_PHOTOS };
