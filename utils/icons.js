// 图标系统：圆角线性图标 path → base64/utf8 SVG data URI
// 用法：icon('feed') 返回白色图标；icon('feed', '#4A6B3A') 返回指定色图标
var PATHS = {
  baby: '<circle cx="12" cy="12.5" r="9.3"/><path d="M13 3.3c-3.5 0-4 5 .2 4.5M8.5 12h.1m6.8 0h.1M10 16c1 1 3 1 4 0"/>',
  report: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 16v-4m4 4V8m4 8v-6"/>',
  feed: '<path d="M7 8h10l1 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9l1-2Zm0 0V6l3-1V4a2 2 0 1 1 4 0v1l3 1v2m-11 4h4m-4 4h3"/>',
  sleep: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/>',
  diaper: '<path d="M2.5 5h19v4.5A11 11 0 0 1 15 20H9A11 11 0 0 1 2.5 9.5V5Zm0 4H7m10 0h4.5M3 12.5c4 0 6.5 3 6.5 7.5m11.5-7.5c-4 0-6.5 3-6.5 7.5"/>',
  care: '<path d="M12 22s8-4 8-12a8 8 0 10-16 0c0 8 8 12 8 12Z"/><path d="M9 11l2 2 4-4"/>',
  supp: '<path d="M12.8 4.5a4.8 4.8 0 1 1 6.8 6.8l-8.3 8.3a4.8 4.8 0 0 1-6.8-6.8l8.3-8.3Zm-4.2 4.1 6.8 6.8"/>',
  food: '<path d="M6 3v8a3 3 0 006 0V3"/><path d="M9 3v8M18 3c-2 0-3 2-3 5s1 5 3 5v8"/>',
  growth: '<path d="M3 4v14a2 2 0 0 0 2 2h16M7 14l4-5 4 3 6-8m-5 0h5v5"/>',
  vaccine: '<path d="m15 3 6 6m-3-3-3.5 3.5M10 5l9 9m-8-8L4 13l-.5 4.5 3 3L11 20l7-7M11 12l-2-2m-1 5-2-2M5 19l-3 3"/>',
  motor: '<circle cx="12" cy="4.5" r="2.5"/><path d="m4 8 5 3h6l5-3m-8 3v5m-4 5 4-5 4 5"/>',
  history: '<path d="M3 12a9 9 0 109-9 9 9 0 00-9 9Z"/><path d="M12 7v5l3 3"/>',
  summary: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-8 8 2.5 2.5 5-5"/>',
  album: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M5 19l5-5 4 4 3-3 2 2"/>',
  setting: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M5 5l2 2M17 17l2 2M2 12h3M19 12h3M5 19l2-2M17 7l2-2"/>',
  family: '<circle cx="9" cy="8" r="4"/><path d="M2 20c0-7 14-7 14 0M16 4a4 4 0 0 1 0 8m1 3c3.3.5 5 2 5 5"/>',
  theme: '<path d="M12 2a10 10 0 0 0 0 20c2.2 0 3-1.3 2.3-3.3-.9-2.6.5-3.7 2.7-3.7 3.4 0 5-1.8 5-5 0-4.4-4.7-8-10-8Z"/><path stroke-width="3" d="M7 10h.1M12 6.8h.1m4.9 2.4h.1M7.5 15h.1"/>',
  backup: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M4 17v3a1 1 0 001 1h14a1 1 0 001-1v-3"/>',
  about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  check: '<path d="M5 13l4 4L19 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M9 4a3 3 0 0 1 3 3v13H8V7a3 3 0 0 1 1-3Z"/><path d="M12 9a1 1 0 0 1 0-2"/>',
  right: '<path d="M15 4a3 3 0 0 0-3 3v13h4V7a3 3 0 0 0-1-3Z"/><path d="M12 9a1 1 0 0 0 0-2"/>',
  breast: '<path d="M12 21S2 15.2 2 8.4a5.3 5.3 0 0 1 10-2.6 5.3 5.3 0 0 1 10 2.6C22 15.2 12 21 12 21Z"/><circle cx="12" cy="11" r="2.2"/>',
  bottle: '<path d="m12.5 6.5 5 5-9 9a2.4 2.4 0 0 1-3.4 0l-1.6-1.6a2.4 2.4 0 0 1 0-3.4l9-9ZM12 6l1.5-1.5 2.1.3 2-2a2.5 2.5 0 0 1 3.6 3.6l-2 2 .3 2.1L18 12ZM9 10l2 2m-5 1 2 2"/>',
  formula: '<rect x="4.5" y="3" width="15" height="18" rx="3"/><path d="M5 7h14M5 17h14"/><path d="M14 13a2 2 0 0 1-4 0c0-1 1-2.4 2-3.5 1 1.1 2 2.5 2 3.5Z"/>',
  pump: '<path d="m4 4 8 3v4L4 14V4Zm8 4h3a2 2 0 0 1 2 2v3m-8-1v3m0 0h11v4a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 9 19v-4Z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  sprout: '<path d="M12 21v-7c0-6 3.5-10 10-10 0 6.3-3.7 10-10 10ZM12 17C5.7 17 2 13.4 2 7c6.3 0 10 3.6 10 10Z"/><path d="m12 14 4.4-4.5M12 17l-4-4"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5a3 3 0 0 0 3 3"/><path d="M16 6h3a3 3 0 0 1-3 3"/><path d="M12 13v5"/><path d="M8 21h8"/><path d="M9 18h6l-.6 2.2a1 1 0 0 1-1 .8h-2.8a1 1 0 0 1-1-.8L9 18Z"/>',
  star: '<path d="M12 3.2l2.6 5.4 5.9.9-4.3 4.2 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.5l5.9-.9L12 3.2Z"/>',
  camera: '<path d="M4 8h3.2l1.8-3h6l1.8 3H20v11H4V8Z"/><circle cx="12" cy="13.2" r="3.4"/>',
  cake: '<path d="M4 20h16v-6.4c0-1.4-1.4-2.4-2.9-2.4-1 0-1.9.5-2.4 1.3-.5-.8-1.4-1.3-2.4-1.3h-1.4c-1 0-1.9.5-2.4 1.3-.5-.8-1.4-1.3-2.4-1.3C5.4 11.2 4 12.2 4 13.6V20Z"/><path d="M4 15.6c1.7 1.2 3.4 1.2 5.1 0 1.7 1.2 3.4 1.2 5.1 0 1.7 1.2 3.4 1.2 5.8 0"/><path d="M12 4v4.2"/><path d="M9.4 4h5.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  heart: '<path d="M12 20.2S4.6 15.6 4.6 10.4A4.6 4.6 0 0 1 12 7.2a4.6 4.6 0 0 1 7.4 3.2c0 5.2-7.4 9.8-7.4 9.8Z"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H12a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2V5.5Z"/><path d="M14 3h3.5A2.5 2.5 0 0 1 20 5.5V19"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4.5h11.5l-2 4 2 4H5"/>'
};

function icon(name, color){
  color = color || '#ffffff';
  var path = PATHS[name] || PATHS.growth;
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

module.exports = {
  icon: icon,
  PATHS: PATHS
};
