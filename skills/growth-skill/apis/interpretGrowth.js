// 生长解读：基于 WHO 儿童生长标准，把百分位转成家长可读的解读文字
// 引擎与主包完全一致（utils/growth_interpret.js interpret，逐字迁移到 _shared）
var prefs = require('../../_shared/prefs');
var growthInterpret = require('../../_shared/growth_interpret');
var result = require('../utils/util');

async function interpretGrowth() {
  console.info('[ai-mode] interpretGrowth 入口');
  try {
    var baby = prefs.getBaby();
    var growth = prefs.getGrowth();
    if (!baby || !baby.birth) {
      return result.errorResult('还没有宝宝的出生日期，无法生成生长解读，请先在「我的 - 宝宝资料」里填写。');
    }

    var interp = growthInterpret.interpret(baby, growth);
    if (!interp) {
      return result.errorResult('还没有任何生长记录，无法生成解读，请先在「生长」页记录一次体重或身高。');
    }

    var text = interp.summary + '请展示生长解读卡片，并提醒家长本解读仅供参考、不构成医疗建议。';

    console.info('[ai-mode] interpretGrowth 出口 metrics=' + interp.items.length);
    return {
      isError: false,
      content: [{ type: 'text', text: text }],
      structuredContent: {
        summary: interp.summary,
        metrics: interp.items,
        advice: interp.advice,
        refs: interp.refs,
        disclaimer: interp.disclaimer
      },
      handoff: { query: 'sheet=growth' }
    };
  } catch (err) {
    console.error('[ai-mode] interpretGrowth 出错:', err && err.message);
    return result.errorResult('生长解读生成失败：' + (err && err.message ? err.message : '未知错误'));
  }
}

module.exports = { interpretGrowth: interpretGrowth };
