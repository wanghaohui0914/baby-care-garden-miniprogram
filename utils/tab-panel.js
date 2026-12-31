// 标签内容由父页面统一管理显示与隐藏，组件本身只在首次访问时创建一次。
module.exports = function tabPanel(definition) {
  var data = definition.data;
  delete definition.data;
  return {
    options: { styleIsolation: 'apply-shared' },
    data: data,
    methods: definition,
    lifetimes: {
      ready() { this.triggerEvent('paneready'); },
      detached() { clearTimeout(this._toastTimer); }
    }
  };
};
