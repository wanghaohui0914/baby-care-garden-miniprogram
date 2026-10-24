// 图标系统：22 个 Lucide 风格图标 path → base64/utf8 SVG data URI
// 用法：icon('feed') 返回白色图标；icon('feed', '#4A6B3A') 返回指定色图标
var PATHS = {
  feed: '<path d="M10 4h4a3 3 0 0 1 3 3v13H7V7a3 3 0 0 1 3-3Z"/><path d="M12 7v7"/>',
  sleep: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
  diaper: '<path d="M6 3h12v5a6 6 0 0 1-12 0V3Z"/><path d="M6 14c2 1.5 4 1.5 6 0s4 1.5 6 0v7H6v-7Z"/>',
  care: '<path d="M12 22s8-4 8-12a8 8 0 10-16 0c0 8 8 12 8 12Z"/><path d="M9 11l2 2 4-4"/>',
  supp: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M9 7h6l1 14H8L9 7Z"/>',
  food: '<path d="M6 3v8a3 3 0 006 0V3"/><path d="M9 3v8M18 3c-2 0-3 2-3 5s1 5 3 5v8"/>',
  growth: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  vaccine: '<path d="M14 4l6 6-9 9-6 1 1-6 8-10Z"/><path d="M12 6l6 6"/>',
  motor: '<circle cx="12" cy="5" r="2.5"/><path d="M12 8v6l-3 7M12 14l3 7M8 11h8"/>',
  history: '<path d="M3 12a9 9 0 109-9 9 9 0 00-9 9Z"/><path d="M12 7v5l3 3"/>',
  summary: '<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
  album: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M5 19l5-5 4 4 3-3 2 2"/>',
  setting: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M5 5l2 2M17 17l2 2M2 12h3M19 12h3M5 19l2-2M17 7l2-2"/>',
  family: '<circle cx="12" cy="8" r="3"/><path d="M5 21c0-4 3-6 7-6s7 2 7 6"/>',
  theme: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
  backup: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M4 17v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M9 4a3 3 0 0 1 3 3v13H8V7a3 3 0 0 1 1-3Z"/><path d="M12 9a1 1 0 0 1 0-2"/>',
  right: '<path d="M15 4a3 3 0 0 0-3 3v13h4V7a3 3 0 0 0-1-3Z"/><path d="M12 9a1 1 0 0 0 0-2"/>',
  breast: '<circle cx="12" cy="12" r="9"/><path d="M9 12h6M12 9v6"/>',
  bottle: '<path d="M9 3h6v4l-1 14H10L9 7V3Z"/><path d="M9 3h6"/>',
  formula: '<path d="M9 3h6v4l-1 14H10L9 7V3Z"/><path d="M9 7h6"/>',
  pump: '<path d="M8 3h8l-1 5H9L8 3Z"/><path d="M12 8v3"/><path d="M12 11c-2.5 3-4 5-4 7a4 4 0 008 0c0-2-1.5-4-4-7Z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  sprout: '<path d="M12 21v-8"/><path d="M12 13c0-4 3-7 7-8-1 4-4 7-8 8"/><path d="M12 13c0-3-2-5-6-6 1 3 3 5 6 6"/>'
};

function icon(name, color){
  color = color || '#ffffff';
  var path = PATHS[name] || PATHS.growth;
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

module.exports = {
  icon: icon,
  PATHS: PATHS
};
