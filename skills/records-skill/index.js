// skills/records-skill/index.js — 原子接口注册入口
// require 导入名 = registerAPI 第一参数 = mcp.json 的 apis[].name，三者完全一致
const { getTodaySummary } = require('./apis/getTodaySummary')
const { listRecentRecords } = require('./apis/listRecentRecords')
const { getDailySummary } = require('./apis/getDailySummary')

const skill = wx.modelContext.createSkill('skills/records-skill')

skill.registerAPI('getTodaySummary', getTodaySummary)
skill.registerAPI('listRecentRecords', listRecentRecords)
skill.registerAPI('getDailySummary', getDailySummary)

module.exports = skill
