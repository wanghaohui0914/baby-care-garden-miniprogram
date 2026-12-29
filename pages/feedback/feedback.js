// 意见反馈：首页公告的「查看详情」进来，内容 + 可选联系方式 + 可选截图
// 提交到 /api/sync2/feedback（Java 管理服务），后台「意见反馈」里可见
var store = require('../../utils/store.js');
var config = require('../../utils/config.js');
var themeCfg = require('../../utils/theme.js');

var MAX_IMG = 3;
var MAX_LEN = 500;
// 服务端单张上限 2MB，base64 后约 1.34 倍，留一点余量
var MAX_B64 = 2700000;

Page({
  data: {
    theme: store.getTheme(), dark: store.getDark(), pageBg: themeCfg.winBg(store.getDark()),
    sbH: 20,
    content: '', contact: '',
    len: 0, maxLen: MAX_LEN,
    images: [],
    uploading: false,
    submitting: false,
    canSubmit: false,
    toastShow: false, toastMsg: ''
  },

  onLoad() {
    var win = {};
    try { win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync(); } catch (e) {}
    store.init();
    this._theme = store.getTheme();
    this._dark = store.getDark();
    this.setData({
      sbH: (win && win.statusBarHeight) || 20,
      theme: this._theme,
      dark: this._dark,
      pageBg: themeCfg.winBg(this._dark)
    });
  },

  goBack() {
    wx.navigateBack({
      fail: function () { wx.switchTab({ url: '/pages/home/home' }); }
    });
  },

  onContent(e) {
    var v = (e && e.detail && e.detail.value) || '';
    this.setData({ content: v, len: v.length, canSubmit: !!v.trim() });
  },

  onContact(e) {
    this.setData({ contact: (e && e.detail && e.detail.value) || '' });
  },

  /* ---------------- 截图 ---------------- */
  chooseImages() {
    var that = this;
    if (this.data.uploading) return;
    var left = MAX_IMG - this.data.images.length;
    if (left <= 0) { this.toast('最多 3 张'); return; }

    function accept(files) {
      var queue = (files || []).slice(0, left);
      if (!queue.length) return;
      that.setData({ uploading: true });
      that._uploadQueue(queue, 0, that.data.images.slice());
    }

    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: left, mediaType: ['image'], sizeType: ['compressed'], sourceType: ['album', 'camera'],
        success: function (res) {
          accept(((res && res.tempFiles) || []).map(function (x) { return x.tempFilePath; }));
        }
      });
    } else {
      wx.chooseImage({
        count: left, sizeType: ['compressed'], sourceType: ['album', 'camera'],
        success: function (res) { accept((res && res.tempFilePaths) || []); }
      });
    }
  },

  // 逐张上传，避免并发打满
  _uploadQueue(queue, i, list) {
    var that = this;
    if (i >= queue.length) {
      this.setData({ uploading: false });
      return;
    }
    this._uploadOne(queue[i], function (url) {
      if (url) {
        list.push({ path: queue[i], url: url });
        that.setData({ images: list });
      }
      that._uploadQueue(queue, i + 1, list);
    });
  },

  _extOf(path) {
    var m = /\.([a-zA-Z0-9]+)(\?|$)/.exec(path || '');
    if (!m) return 'jpg';
    var e = m[1].toLowerCase();
    if (e === 'jpeg') e = 'jpg';
    return ['jpg', 'png', 'webp', 'gif'].indexOf(e) >= 0 ? e : 'jpg';
  },

  _uploadOne(path, cb) {
    var that = this;
    var fs = wx.getFileSystemManager();
    fs.readFile({
      filePath: path,
      encoding: 'base64',
      success: function (r) {
        var b64 = (r && r.data) || '';
        if (!b64) { that.toast('图片读取失败'); cb(''); return; }
        if (b64.length > MAX_B64) { that.toast('这张图太大，换一张'); cb(''); return; }
        wx.request({
          url: config.BASE_URL + '/api/sync2/upload',
          method: 'POST',
          header: { 'Content-Type': 'application/json' },
          timeout: 30000,
          data: { data: b64, ext: that._extOf(path) },
          success: function (res) {
            if (res.statusCode === 200 && res.data && res.data.ok && res.data.url) cb(res.data.url);
            else { that.toast((res.data && res.data.error) || '图片上传失败'); cb(''); }
          },
          fail: function () { that.toast('图片上传失败'); cb(''); }
        });
      },
      fail: function () { that.toast('图片读取失败'); cb(''); }
    });
  },

  removeImage(e) {
    var idx = e.currentTarget.dataset.idx;
    var list = this.data.images.slice();
    list.splice(idx, 1);
    this.setData({ images: list });
  },

  previewImage(e) {
    var idx = e.currentTarget.dataset.idx;
    var urls = this.data.images.map(function (x) { return x.path; });
    wx.previewImage({ current: urls[idx], urls: urls });
  },

  /* ---------------- 提交 ---------------- */
  submit() {
    var that = this;
    var content = (this.data.content || '').trim();
    if (!content) { this.toast('写点内容再提交'); return; }
    if (this.data.submitting) return;
    if (this.data.uploading) { this.toast('图片还在上传，稍等一下'); return; }

    this.setData({ submitting: true });

    var sys = {};
    try { sys = wx.getSystemInfoSync() || {}; } catch (e) {}
    var acc = {};
    try { acc = (wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram) || {}; } catch (e) {}
    var meta = {
      ver: acc.version || '',
      env: acc.envVersion || '',
      sdk: sys.SDKVersion || '',
      model: ((sys.brand || '') + ' ' + (sys.model || '')).trim(),
      system: sys.system || '',
      wxver: sys.version || '',
      screen: (sys.screenWidth || 0) + 'x' + (sys.screenHeight || 0)
    };

    wx.request({
      url: config.BASE_URL + '/api/sync2/feedback',
      method: 'POST',
      header: { 'Content-Type': 'application/json' },
      timeout: 20000,
      data: {
        family: store.familyCode() || '',
        content: content,
        contact: (this.data.contact || '').trim(),
        images: (this.data.images || []).map(function (x) { return x.url; }).filter(Boolean),
        meta: meta
      },
      success: function (res) {
        if (res.statusCode === 200 && res.data && res.data.ok) {
          that.setData({ submitting: false });
          wx.showToast({ title: '已收到，谢谢！', icon: 'success', duration: 1400 });
          setTimeout(function () { that.goBack(); }, 1300);
        } else {
          that.setData({ submitting: false });
          that.toast((res.data && res.data.error) || '提交失败，请重试');
        }
      },
      fail: function () {
        that.setData({ submitting: false });
        that.toast('网络不太好，稍后再试');
      }
    });
  },

  toast(msg) {
    var that = this;
    this.setData({ toastShow: true, toastMsg: msg });
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(function () { that.setData({ toastShow: false }); }, 1800);
  }
});
