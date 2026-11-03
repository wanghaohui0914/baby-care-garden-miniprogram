// 关联原子接口：atomicApi: 'getDailySummary'
Component({
  data: {
    dateText: '',
    statText: '',
    summaryText: '',
    checkLines: [],
    adviceText: '',
    hasData: false
  },
  lifetimes: {
    created() {
      console.info('[ai-mode] daily-card created')
      const { NotificationType } = wx.modelContext
      const modelCtx = wx.modelContext.getContext(this)
      modelCtx.on(NotificationType.Result, (data) => {
        const result = data && data.result
        if (!result || !result.structuredContent) return
        console.info('[ai-mode] daily-card 收到接口返回', result.structuredContent)

        const date = result.structuredContent.date || ''
        const feedCount = result.structuredContent.feedCount
        const sleepText = result.structuredContent.sleepText
        const diaperCount = result.structuredContent.diaperCount
        const checks = result.structuredContent.checks || []
        const advice = result.structuredContent.advice || []

        this.setData({
          dateText: date ? date.slice(5) : '',
          statText: '喂奶 ' + (feedCount || 0) + ' 次 · 睡眠 ' + (sleepText || '--') + ' · 尿布 ' + (diaperCount || 0) + ' 次',
          summaryText: result.structuredContent.summary || '',
          checkLines: checks.slice(0, 3),
          adviceText: advice.length ? advice[0] : '',
          hasData: true
        })
        console.info('[ai-mode] daily-card setData checks=' + checks.length)

        if (this._viewCtx && this._viewCtx.setRelatedPage) {
          this._viewCtx.setRelatedPage({ query: 'sheet=summary' })
        }
      })

      this._viewCtx = wx.modelContext.getViewContext(this)
      const viewCtx = this._viewCtx
      if (viewCtx.getDimensions) {
        const dims = viewCtx.getDimensions() || {}
        console.info('[ai-mode] daily-card dimensions width=' + dims.width + ' maxHeight=' + dims.maxHeight)
      }
      viewCtx.on(NotificationType.Overflow, (data) => {
        const overflowed = !!(data && data.overflowHeight > 0)
        console.info('[ai-mode] daily-card overflow overflowed=' + overflowed + ' data=' + JSON.stringify(data))
      })
      console.info('[ai-mode] daily-card overflow monitor=on')
    }
  },
  methods: {
    onTapSummary() {
      console.info('[ai-mode] daily-card send api/call name=getTodaySummary args={}')
      wx.modelContext.getContext(this).sendFollowUpMessage({
        content: [
          { type: 'text', text: '看今日概览' },
          { type: 'api/call', data: { name: 'getTodaySummary', arguments: {} } }
        ]
      })
    }
  }
})
