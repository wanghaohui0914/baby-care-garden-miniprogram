Component({
  data: { result: null },
  lifetimes: {
    created() {
      this.ctx = wx.modelContext.getContext(this);
      this.ctx.on(wx.modelContext.NotificationType.Result, ({ result }) => {
        this.setData({ result: result && result.structuredContent ? result.structuredContent : null });
      });
    }
  },
  methods: {
    fmtTs(ts) {
      if (!ts) return '';
      var d = new Date(ts);
      var p = (n) => (n < 10 ? '0' : '') + n;
      return p(d.getHours()) + ':' + p(d.getMinutes());
    },
    onOpenApp() {
      this.ctx && this.ctx.sendFollowUpMessage({
        content: [{ type: 'text', text: '打开小程序查看完整记录' }]
      });
    }
  }
});
