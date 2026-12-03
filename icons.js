/* Built-in icons. Add your own in journey.yaml under `icons:` (24x24 SVG markup). */
const HP = 'M12 21s-7.4-4.5-9.5-9.1C1 8.5 3.1 4.6 6.8 4.6c2.1 0 3.5 1.1 4.2 2.4.7-1.3 2.1-2.4 4.2-2.4 3.7 0 5.8 3.9 4.3 7.3C19.4 16.5 12 21 12 21z';

/* Heart themes: color plus an emblem drawn on the heart. Use as `heart: dine` on a pin. */
const HEART_THEMES = {
  heart:    {col:'#ff6b9a', inner:''},
  wine:     {col:'#d23a6a', inner:'<path fill="#fff4f7" d="M9.4 7.6h5.2c.1 1.9-.8 3.3-2.1 3.6v2.6h1.4v.9H10.1v-.9h1.4v-2.6c-1.3-.3-2.2-1.7-2.1-3.6z"/><path fill="#8e0e3a" d="M9.6 8.5h4.8c-.2 1.2-1.1 2-2.4 2s-2.2-.8-2.4-2z"/>'},
  wheel:    {col:'#c9a2ff', inner:'<g fill="none" stroke="#2a1a44" stroke-width=".9"><circle cx="12" cy="10.2" r="3.4"/><path d="M12 6.8v6.8M8.6 10.2h6.8M9.6 7.8l4.8 4.8M14.4 7.8l-4.8 4.8M12 13.6l-1.8 2.6M12 13.6l1.8 2.6"/></g><circle cx="12" cy="10.2" r=".8" fill="#2a1a44"/>'},
  mountain: {col:'#3fbf8f', inner:'<path fill="#0f3d2c" d="M6.6 13.6l3.3-4.6 1.9 2.5 1.6-2 3.9 4.1z"/><path fill="#effff8" d="M9.9 9l.9 1.2-.9.6-.8-.6zM13.4 9.5l.7.8-.7.5-.6-.4z"/>'},
  dine:     {col:'#f0b44c', inner:'<g fill="#3b2205"><path d="M8.8 7h.5v2.1h.4V7h.5v2.1h.4V7h.5v2.6c0 .7-.4 1.1-.8 1.2v3.7h-.7v-3.7c-.4-.1-.8-.5-.8-1.2z"/><path d="M14.1 7c1.1.5 1.5 2 1.3 3.7h-.7v3.8h-.6z"/></g>'},
  pony:     {col:'#ff8a5c', inner:'<path fill="none" stroke="#3a1405" stroke-width="1.7" stroke-linecap="round" d="M9.3 14.2V10.4a2.7 2.7 0 0 1 5.4 0v3.8"/><g fill="#ffe9df"><circle cx="9.3" cy="11.2" r=".45"/><circle cx="14.7" cy="11.2" r=".45"/><circle cx="10.1" cy="8.9" r=".45"/><circle cx="13.9" cy="8.9" r=".45"/></g>'},
  beach:    {col:'#4cc3e0', inner:'<path fill="#fff6d8" d="M7 13.4c1.6-.9 3.3-.9 5 0s3.4.9 5 0v1.1c-1.6.9-3.3.9-5 0s-3.4-.9-5 0z"/><circle cx="14.4" cy="8.8" r="1.6" fill="#ffd34d"/>'},
  ring:     {col:'#e7c3ff', inner:'<circle cx="12" cy="11.4" r="2.6" fill="none" stroke="#3d1f52" stroke-width="1.2"/><path fill="#ffffff" d="M10.9 7.2h2.2l.8 1.1-1.9 1.4-1.9-1.4z"/>'}
};

/* Moment icons: little story markers ("we missed the last train!"). Use as `icon: car-alert`. */
const MOMENT_ICONS = {
  'car-alert': '<svg viewBox="0 0 32 24"><path fill="#ff6b6b" d="M3 15.5c0-1.4.8-2.4 2.2-2.8l3.3-.9 3-4.2c.6-.8 1.5-1.3 2.5-1.3h6.4c1 0 1.9.4 2.5 1.2l3.2 4.1 2 .6c1.3.4 2 1.4 2 2.7v2.3c0 .7-.6 1.3-1.3 1.3H4.3c-.7 0-1.3-.6-1.3-1.3z"/><path fill="#05090f" opacity=".55" d="M12.6 8.4c.3-.4.7-.6 1.2-.6h2.9v4.1h-6.2zM18.2 7.8h2.5c.5 0 .9.2 1.2.6l2.3 3.5h-6z"/><circle cx="9" cy="19" r="2.6" fill="#1a1a1a" stroke="#ff6b6b"/><circle cx="24" cy="19" r="2.6" fill="#1a1a1a" stroke="#ff6b6b"/><circle cx="28" cy="5" r="4" fill="#ffb347"/><path fill="#1b1000" d="M27.3 2.6h1.4l-.2 3.2h-1zM28 6.6a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg>',
  star:   '<svg viewBox="0 0 24 24"><path fill="#ffd34d" stroke="#5a3d00" stroke-width=".8" d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z"/></svg>',
  ring:   '<svg viewBox="0 0 24 24"><circle cx="12" cy="14" r="6.5" fill="none" stroke="#ffd34d" stroke-width="2.2"/><path fill="#bfefff" stroke="#3b6b7a" stroke-width=".6" d="M9.5 3h5l1.6 2.3L12 8.6 7.9 5.3z"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><rect x="2.5" y="6.5" width="19" height="13" rx="2.5" fill="#9be7ff" stroke="#123" stroke-width=".8"/><path fill="#9be7ff" stroke="#123" stroke-width=".8" d="M8 6.5l1.5-2.5h5L16 6.5z"/><circle cx="12" cy="13" r="3.6" fill="#123"/><circle cx="12" cy="13" r="2" fill="#4cc3e0"/></svg>',
  flag:   '<svg viewBox="0 0 24 24"><path stroke="#e8f6ff" stroke-width="1.6" d="M5 21V3"/><path fill="#ff6b6b" d="M6 3.5h11l-2.6 3.6L17 10.7H6z"/></svg>'
};

/* Life events: each works as a heart emblem (`heart: baby`) and as a moment marker (`icon: baby`). */
const LIFE_EVENTS = {
  baby:    {label:'New baby', col:'#9fd6ff', inner:'<g fill="#123a55"><path d="M11.2 6.5c0-.5.4-.8.8-.8s.8.3.8.8v.9h-1.6z"/><rect x="10.2" y="7.6" width="3.6" height=".9" rx=".3"/><path d="M10.4 8.8h3.2v5.1c0 .5-.4.9-.9.9h-1.4c-.5 0-.9-.4-.9-.9z"/></g><path fill="none" stroke="#eaf7ff" stroke-width=".5" d="M10.9 10.4h1.2M10.9 11.8h1.2M10.9 13.2h1.2"/>'},
  grad:    {label:'Graduation', col:'#8fb0ff', inner:'<g fill="#14204a"><path d="M12 6.8l5.2 2.4L12 11.6 6.8 9.2z"/><path d="M9.2 10.6v2.1c0 .7 1.3 1.4 2.8 1.4s2.8-.7 2.8-1.4v-2.1L12 11.9z"/></g><path fill="none" stroke="#ffd34d" stroke-width=".6" d="M16.2 9.6v3"/><circle cx="16.2" cy="12.9" r=".55" fill="#ffd34d"/>'},
  wedding: {label:'Wedding', col:'#f6d27a', inner:'<g fill="none" stroke="#4a3400" stroke-width="1.1"><circle cx="10.6" cy="11.2" r="2.4"/><circle cx="13.4" cy="11.2" r="2.4"/></g><path fill="#fff" d="M9.9 7.2h1.4l.5.7-1.2.9-1.2-.9z"/>'},
  home:    {label:'New home', col:'#5fd0a0', inner:'<path fill="#0e3b2a" d="M12 6.6l4.6 3.8h-1.3v4.2h-2.3v-2.6h-2v2.6H8.7v-4.2H7.4z"/>'},
  cake:    {label:'Birthday', col:'#ff9ecf', inner:'<g fill="#4a1030"><rect x="8.4" y="10.4" width="7.2" height="4" rx=".6"/><rect x="11.6" y="8.2" width=".8" height="2.2"/></g><path fill="#ffd34d" d="M12 6.2c.5.6.7 1 .7 1.3 0 .4-.3.7-.7.7s-.7-.3-.7-.7c0-.3.2-.7.7-1.3z"/><path fill="none" stroke="#ffe3f1" stroke-width=".6" d="M8.4 11.8c.9.7 1.8.7 2.7 0s1.8-.7 2.7 0 1.2.5 1.8 0"/>'},
  work:    {label:'New job', col:'#d8b27a', inner:'<g fill="#3a2610"><path d="M10.4 8.2V7.2c0-.4.3-.7.7-.7h1.8c.4 0 .7.3.7.7v1h-.8v-.9h-1.6v.9z"/><rect x="7.8" y="8.2" width="8.4" height="5.8" rx=".8"/></g><path fill="#d8b27a" d="M7.8 10.6h8.4v.6H7.8z"/><rect x="11.4" y="10.3" width="1.2" height="1.2" fill="#ffe7b8"/>'},
  paw:     {label:'New pet', col:'#ffa94d', inner:'<g fill="#3d1e00"><ellipse cx="12" cy="12.4" rx="2.4" ry="2"/><ellipse cx="9.2" cy="9.9" rx=".9" ry="1.2"/><ellipse cx="11" cy="8.3" rx=".9" ry="1.2"/><ellipse cx="13" cy="8.3" rx=".9" ry="1.2"/><ellipse cx="14.8" cy="9.9" rx=".9" ry="1.2"/></g>'},
  trophy:  {label:'Big achievement', col:'#ffd34d', inner:'<g fill="#4a3300"><path d="M9.6 6.8h4.8v2.6c0 1.4-1 2.5-2.4 2.5s-2.4-1.1-2.4-2.5z"/><path d="M11.5 11.6h1v1.6h1.4v1h-3.8v-1h1.4z"/></g><path fill="none" stroke="#4a3300" stroke-width=".7" d="M9.7 7.6H8.4c0 1.4.6 2.1 1.6 2.2M14.3 7.6h1.3c0 1.4-.6 2.1-1.6 2.2"/>'},
  medal:   {label:'Service / promotion', col:'#7fa8ff', inner:'<path fill="#ffffff" d="M9.6 6.4h1.8l1.2 2.6-1 .9zM14.4 6.4h-1.8l-.6 1.4.9 1.9z"/><circle cx="12" cy="11.8" r="2.4" fill="#ffd34d" stroke="#3a2a00" stroke-width=".5"/><path fill="#3a2a00" d="M12 10.5l.4.8.9.1-.6.6.1.9-.8-.4-.8.4.1-.9-.6-.6.9-.1z"/>'},
  flower:  {label:'In loving memory', col:'#b7a6ff', inner:'<g fill="#ffffff"><circle cx="12" cy="8.3" r="1.3"/><circle cx="13.6" cy="9.6" r="1.3"/><circle cx="13" cy="11.4" r="1.3"/><circle cx="11" cy="11.4" r="1.3"/><circle cx="10.4" cy="9.6" r="1.3"/></g><circle cx="12" cy="10.1" r="1" fill="#ffd34d"/><path fill="none" stroke="#2c2160" stroke-width=".8" d="M12 12.6v2.4"/>'},
};
for (const [k, e] of Object.entries(LIFE_EVENTS)) {
  if (!HEART_THEMES[k]) HEART_THEMES[k] = {col:e.col, inner:e.inner};
  if (!MOMENT_ICONS[k]) MOMENT_ICONS[k] = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.2" fill="${e.col}" stroke="#0b1020" stroke-width="1"/><g transform="translate(-5.4 -3.4) scale(1.45)">${e.inner}</g></svg>`;
}

const UI_ICONS = {
  house: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2.8 2.6 10.3l1.2 1.5L5 10.9V21h5.2v-6h3.6v6H19V10.9l1.2.9 1.2-1.5z"/></svg>',
  drive: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M5 11l1.6-4.6C6.9 5.6 7.6 5 8.5 5h7c.9 0 1.6.6 1.9 1.4L19 11c1.1.2 2 1.2 2 2.4V18h-2v1.5a1 1 0 0 1-2 0V18H7v1.5a1 1 0 0 1-2 0V18H3v-4.6C3 12.2 3.9 11.2 5 11zm2.1 0h9.8l-1.2-3.6c-.1-.3-.3-.4-.6-.4H8.9c-.3 0-.5.1-.6.4zM6.5 15.5a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zm11 0a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4z"/></svg>',
  flight: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M21 15.5v-2L13.5 9V3.8c0-.9-.7-1.6-1.5-1.6s-1.5.7-1.5 1.6V9L3 13.5v2l7.5-2.3v5L8.4 19.8v1.5l3.6-1 3.6 1v-1.5l-2.1-1.6v-5z"/></svg>',
  cruise: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M4 15l1.4-5H9V6h2V4h2v2h2v4h3.6L20 15zm-1 2.2c1.3 0 2.1.8 3 .8s1.7-.8 3-.8 2.1.8 3 .8 1.7-.8 3-.8 2.1.8 3 .8 1.7-.8 3-.8V19c-1.3 0-2.1.8-3 .8s-1.7-.8-3-.8-2.1.8-3 .8-1.7-.8-3-.8-2.1.8-3 .8-1.7-.8-3-.8z"/></svg>',
  train: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2c-4 0-7 .5-7 4v9.5A3.5 3.5 0 0 0 8.5 19L7 20.5v.5h2l2-2h2l2 2h2v-.5L15.5 19a3.5 3.5 0 0 0 3.5-3.5V6c0-3.5-3-4-7-4zM8.5 17a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM11 10H7V6h4zm4.5 7a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zM17 10h-4V6h4z"/></svg>'
};
