// 关联原子接口：atomicApi: 'listRecentRecords'
Component({
  data: {
    visibleItems: [],
    omittedText: '',
    totalText: ''
  },
  lifetimes: {
    created() {
      console.info('[ai-mode] records-card created')
      const { NotificationType } = wx.modelContext
      const modelCtx = wx.modelContext.getContext(this)
      modelCtx.on(NotificationType.Result, (data) => {
        const result = data && data.result
        if (!result || !result.structuredContent) return
        console.info('[ai-mode] records-card 收到接口返回', result.structuredContent)

        const allItems = result.structuredContent.items || []
        const total = result.structuredContent.total || allItems.length
        const visibleItems = allItems.slice(0, 4)
        const omitted = total - visibleItems.length

        this.setData({
          visibleItems: visibleItems,
          omittedText: omitted > 0 ? ('还有 ' + omitted + ' 条未展示') : '',
          totalText: '共 ' + total + ' 条'
        })
        console.info('[ai-mode] records-card setData total=' + total + ' visible=' + visibleItems.length)

        if (this._viewCtx && this._viewCtx.setRelatedPage) {
          this._viewCtx.setRelatedPage({ query: 'sheet=feed' })
        }
      })

      this._viewCtx = wx.modelContext.getViewContext(this)
      const viewCtx = this._viewCtx
      if (viewCtx.getDimensions) {
        const dims = viewCtx.getDimensions() || {}
        console.info('[ai-mode] records-card dimensions width=' + dims.width + ' maxHeight=' + dims.maxHeight)
      }
      viewCtx.on(NotificationType.Overflow, (data) => {
        const overflowed = !!(data && data.overflowHeight > 0)
        console.info('[ai-mode] records-card overflow overflowed=' + overflowed + ' data=' + JSON.stringify(data))
      })
      console.info('[ai-mode] records-card overflow monitor=on')
    }
  },
  methods: {
    _sendUserAction(text, name, args) {
      console.info('[ai-mode] records-card send api/call name=' + name + ' args=' + JSON.stringify(args))
      wx.modelContext.getContext(this).sendFollowUpMessage({
        content: [
          { type: 'text', text: text },
          { type: 'api/call', data: { name: name, arguments: args } }
        ]
      })
    },
    onTapItem(e) {
      const date = e.currentTarget.dataset.date
      if (!date) return
      this._sendUserAction('看这天小结', 'getDailySummary', { date: date })
    },
    onTapSummary() {
      this._sendUserAction('看今日汇总', 'getTodaySummary', {})
    }
  }
})
