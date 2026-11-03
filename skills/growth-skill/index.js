// skills/growth-skill/index.js — 原子接口注册入口
const { getGrowthOverview } = require('./apis/getGrowthOverview')
const { interpretGrowth } = require('./apis/interpretGrowth')

const skill = wx.modelContext.createSkill('skills/growth-skill')

skill.registerAPI('getGrowthOverview', getGrowthOverview)
skill.registerAPI('interpretGrowth', interpretGrowth)

module.exports = skill
