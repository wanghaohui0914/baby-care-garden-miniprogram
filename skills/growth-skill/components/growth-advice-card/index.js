// 关联原子接口：atomicApi: 'interpretGrowth'
Component({
  data: {
    summaryText: '',
    metricLines: [],
    adviceText: ''
  },
  lifetimes: {
    created() {
      console.info('[ai-mode] growth-advice-card created')
      const { NotificationType } = wx.modelContext
      const modelCtx = wx.modelContext.getContext(this)
      modelCtx.on(NotificationType.Result, (data) => {
        const result = data && data.result
        if (!result || !result.structuredContent) return
        console.info('[ai-mode] growth-advice-card 收到接口返回', result.structuredContent)

        const metrics = result.structuredContent.metrics || []
        const advice = result.structuredContent.advice || []
        const metricLines = metrics.slice(0, 3).map(function (m) {
          return m.label + ' ' + m.value + m.unit + ' · ' + m.band + (m.trend ? '｜' + m.trend : '')
        })

        this.setData({
          summaryText: result.structuredContent.summary || '',
          metricLines: metricLines,
          adviceText: advice.length ? advice[0] : ''
        })
        console.info('[ai-mode] growth-advice-card setData metrics=' + metrics.length)

        if (this._viewCtx && this._viewCtx.setRelatedPage) {
          this._viewCtx.setRelatedPage({ query: 'sheet=growth' })
        }
      })

      this._viewCtx = wx.modelContext.getViewContext(this)
      const viewCtx = this._viewCtx
      if (viewCtx.getDimensions) {
        const dims = viewCtx.getDimensions() || {}
        console.info('[ai-mode] growth-advice-card dimensions width=' + dims.width + ' maxHeight=' + dims.maxHeight)
      }
      viewCtx.on(NotificationType.Overflow, (data) => {
        const overflowed = !!(data && data.overflowHeight > 0)
        console.info('[ai-mode] growth-advice-card overflow overflowed=' + overflowed + ' data=' + JSON.stringify(data))
      })
      console.info('[ai-mode] growth-advice-card overflow monitor=on')
    }
  },
  methods: {
    onTapOverview() {
      console.info('[ai-mode] growth-advice-card send api/call name=getGrowthOverview args={}')
      wx.modelContext.getContext(this).sendFollowUpMessage({
        content: [
          { type: 'text', text: '回生长概览' },
          { type: 'api/call', data: { name: 'getGrowthOverview', arguments: {} } }
        ]
      })
    }
  }
})
