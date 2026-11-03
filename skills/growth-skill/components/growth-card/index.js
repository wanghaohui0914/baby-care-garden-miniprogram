// 关联原子接口：atomicApi: 'getGrowthOverview'
Component({
  data: {
    ageText: '',
    lastDateText: '',
    stats: [],
    summaryText: ''
  },
  lifetimes: {
    created() {
      console.info('[ai-mode] growth-card created')
      const { NotificationType } = wx.modelContext
      const modelCtx = wx.modelContext.getContext(this)
      modelCtx.on(NotificationType.Result, (data) => {
        const result = data && data.result
        if (!result || !result.structuredContent) return
        console.info('[ai-mode] growth-card 收到接口返回', result.structuredContent)

        const ageDays = result.structuredContent.ageDays
        const lastDate = result.structuredContent.lastDate || ''
        const stats = result.structuredContent.stats || []

        this.setData({
          ageText: ageDays ? ('宝宝 ' + ageDays + ' 天') : '',
          lastDateText: lastDate ? ('最近测量 ' + lastDate.slice(5)) : '',
          stats: stats,
          summaryText: result.structuredContent.summary || '暂无数据'
        })
        console.info('[ai-mode] growth-card setData stats=' + stats.length)

        if (this._viewCtx && this._viewCtx.setRelatedPage) {
          this._viewCtx.setRelatedPage({ query: 'sheet=growth' })
        }
      })

      this._viewCtx = wx.modelContext.getViewContext(this)
      const viewCtx = this._viewCtx
      if (viewCtx.getDimensions) {
        const dims = viewCtx.getDimensions() || {}
        console.info('[ai-mode] growth-card dimensions width=' + dims.width + ' maxHeight=' + dims.maxHeight)
      }
      viewCtx.on(NotificationType.Overflow, (data) => {
        const overflowed = !!(data && data.overflowHeight > 0)
        console.info('[ai-mode] growth-card overflow overflowed=' + overflowed + ' data=' + JSON.stringify(data))
      })
      console.info('[ai-mode] growth-card overflow monitor=on')
    }
  },
  methods: {
    onTapInterpret() {
      console.info('[ai-mode] growth-card send api/call name=interpretGrowth args={}')
      wx.modelContext.getContext(this).sendFollowUpMessage({
        content: [
          { type: 'text', text: '看生长解读' },
          { type: 'api/call', data: { name: 'interpretGrowth', arguments: {} } }
        ]
      })
    }
  }
})
