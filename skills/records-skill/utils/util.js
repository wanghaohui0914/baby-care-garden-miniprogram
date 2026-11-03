// skills/records-skill/utils/util.js — 返回值工厂
function errorResult(msg) {
  return { isError: true, content: [{ type: 'text', text: msg }] };
}

function successResult(msg, structuredContent) {
  var result = { isError: false, content: [{ type: 'text', text: msg }] };
  if (structuredContent !== undefined) result.structuredContent = structuredContent;
  return result;
}

module.exports = { errorResult: errorResult, successResult: successResult };
