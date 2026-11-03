// 关联原子接口：atomicApi: 'getTodaySummary'
Component({
  data: {
    dateText: '',
    feedText: '',
    sleepText: '',
    diaperText: '',
    lastFeedText: '',
    hasData: false
  },
  lifetimes: {
    created() {
      console.info('[ai-mode] summary-card created')
      const { NotificationType } = wx.modelContext
      const modelCtx = wx.modelContext.getContext(this)
      modelCtx.on(NotificationType.Result, (data) => {
        const result = data && data.result
        if (!result || !result.structuredContent) return
        console.info('[ai-mode] summary-card 收到接口返回', result.structuredContent)

        const feedCount = result.structuredContent.feedCount
        const milkMl = result.structuredContent.milkMl
        const breastMin = result.structuredContent.breastMin
        const sleepCount = result.structuredContent.sleepCount
        const sleepMin = result.structuredContent.sleepMin
        const diaperCount = result.structuredContent.diaperCount
        const peeCount = result.structuredContent.peeCount
        const poopCount = result.structuredContent.poopCount
        const lastFeedTitle = result.structuredContent.lastFeedTitle
        const lastFeedAgo = result.structuredContent.lastFeedAgo
        const date = result.structuredContent.date || ''

        let feedText = (feedCount || 0) + ' 次'
        if (milkMl > 0) feedText += ' · ' + milkMl + ' ml'
        if (breastMin > 0) feedText += ' · 亲喂 ' + breastMin + ' 分'

        this.setData({
          dateText: date ? date.slice(5) : '',
          feedText: feedText,
          sleepText: (sleepCount || 0) + ' 段 · ' + (sleepMin || 0) + ' 分钟',
          diaperText: (diaperCount || 0) + ' 次（尿 ' + (peeCount || 0) + ' / 便 ' + (poopCount || 0) + '）',
          lastFeedText: lastFeedTitle ? (lastFeedTitle + ' · ' + lastFeedAgo) : '暂无',
          hasData: true
        })
        console.info('[ai-mode] summary-card setData done')

        if (this._viewCtx && this._viewCtx.setRelatedPage) {
          this._viewCtx.setRelatedPage({ query: 'sheet=feed' })
        }
      })

      this._viewCtx = wx.modelContext.getViewContext(this)
      const viewCtx = this._viewCtx
      if (viewCtx.getDimensions) {
        const dims = viewCtx.getDimensions() || {}
        console.info('[ai-mode] summary-card dimensions width=' + dims.width + ' maxHeight=' + dims.maxHeight)
      }
      viewCtx.on(NotificationType.Overflow, (data) => {
        const overflowed = !!(data && data.overflowHeight > 0)
        console.info('[ai-mode] summary-card overflow overflowed=' + overflowed + ' data=' + JSON.stringify(data))
      })
      console.info('[ai-mode] summary-card overflow monitor=on')
    }
  },
  methods: {
    onTapRecent() {
      console.info('[ai-mode] summary-card send api/call name=listRecentRecords args={"limit":3}')
      wx.modelContext.getContext(this).sendFollowUpMessage({
        content: [
          { type: 'text', text: '看最近记录' },
          { type: 'api/call', data: { name: 'listRecentRecords', arguments: { limit: 3 } } }
        ]
      })
    }
  }
})
