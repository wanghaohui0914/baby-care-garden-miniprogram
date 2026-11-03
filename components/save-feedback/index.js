Component({
  options: {
    // 组件只依赖 CSS 变量（主题色），不继承页面样式
    styleIsolation: 'isolated',
  },

  properties: {
    /** idle | loading | success | error */
    state: { type: String, value: 'idle' },
    label: { type: String, value: '保存' },
    successLabel: { type: String, value: '完成' },
    disabled: { type: Boolean, value: false },
    block: { type: Boolean, value: true },
  },

  methods: {
    onTap() {
      if (this.data.disabled) return
      if (this.data.state !== 'idle') return
      this.triggerEvent('action')
    },
  },
})
