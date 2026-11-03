// 本机偏好读取（按家庭码隔离，自 utils/store.js 迁移）
// 独立分包不能 require 主包，因此这里自行拼 `key@家庭码`；
// 拿不到家庭码时读到空后缀键，返回空数据（不抛错、不回退到任何写死的家庭码）。
var request = require('./request');

function _fam() { return request.getFamily(); }
function _k(base) { return base + '@' + _fam(); }
function _read(key) {
  var v = wx.getStorageSync(key);
  return (v === '' || v === null || v === undefined) ? null : v;
}

function getBaby() {
  var v = _read(_k('bbg_baby'));
  return (v && typeof v === 'object') ? v : null;
}

function _emptyGrowth() {
  return {
    weight: { label: '体重', unit: 'kg', pts: [] },
    height: { label: '身高', unit: 'cm', pts: [] },
    head: { label: '头围', unit: 'cm', pts: [] }
  };
}

function getGrowth() {
  var v = _read(_k('bbg_growth'));
  var base = _emptyGrowth();
  if (!v || typeof v !== 'object') return base;
  ['weight', 'height', 'head'].forEach(function (k) {
    if (v[k] && Array.isArray(v[k].pts)) {
      base[k] = {
        label: v[k].label || base[k].label,
        unit: v[k].unit || base[k].unit,
        pts: v[k].pts
      };
    }
  });
  return base;
}

module.exports = { getBaby: getBaby, getGrowth: getGrowth };
