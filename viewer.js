/* Journey Map viewer: draws a journey (data) into any element.
   Used by exported maps (index.html) and by the Studio preview, so both look identical.
   JourneyViewer.mount(rootElement, data, {photoUrl: (hash, thumb) => url}) -> {map, destroy()} */
(function () {
'use strict';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = t => t ? new Date(t * 1000).toLocaleDateString(undefined, {month:'short', year:'numeric'}) : '';
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

const OFM = '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
const CARTO = OSM + ' &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>';
const STYLES = {
  'openfreemap-dark':     {vector:'https://tiles.openfreemap.org/styles/dark', attribution:OFM, bg:'#0b0e14'},
  'openfreemap-positron': {vector:'https://tiles.openfreemap.org/styles/positron', attribution:OFM, bg:'#f2f2ef'},
  'openfreemap-liberty':  {vector:'https://tiles.openfreemap.org/styles/liberty', attribution:OFM, bg:'#f8f4f0'},
  'openfreemap-bright':   {vector:'https://tiles.openfreemap.org/styles/bright', attribution:OFM, bg:'#f8f4f0'},
  'openfreemap-fiord':    {vector:'https://tiles.openfreemap.org/styles/fiord', attribution:OFM, bg:'#45516e'},
  'carto-dark':    {raster:'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png', attribution:CARTO, key:true, bg:'#0e0e0e'},
  'carto-light':   {raster:'https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png', attribution:CARTO, key:true, bg:'#fafaf8'},
  'carto-voyager': {raster:'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', attribution:CARTO, key:true, bg:'#f5f3ee'},
  'osm':           {raster:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution:OSM, maxNativeZoom:19, bg:'#f2efe9'}
};
const THEMES = {
  hud:   {bg:'#05090f', panel:'rgba(8,18,30,.86)', line:'rgba(63,214,255,.35)', accent:'#3fd6ff', accent2:'#ffb347', text:'#d8f3ff', muted:'#7fa3b5'},
  light: {bg:'#f2f2ef', panel:'rgba(255,255,255,.92)', line:'rgba(30,60,90,.25)', accent:'#1f6fb2', accent2:'#e07a1f', text:'#14212d', muted:'#5b6b78'},
  sunset:{bg:'#160c14', panel:'rgba(34,16,28,.88)', line:'rgba(255,140,120,.35)', accent:'#ff8c78', accent2:'#ffd166', text:'#ffeef0', muted:'#c49aa5'}
};

function webgl() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } }

/* Add the base map to a Leaflet map. Shared with the Studio editor. */
function addBaseMap(map, cfg) {
  cfg = cfg || {};
  const name = typeof cfg === 'string' ? cfg : (cfg.style || 'openfreemap-dark');
  const s = Object.assign({}, STYLES[name] || {}, typeof cfg === 'object' ? cfg : {});
  if (s.url) { if (s.vector === true) s.vector = s.url; else s.raster = s.url; }
  if (s.bg) map.getContainer().style.background = s.bg;
  const fallback = () => L.tileLayer(STYLES.osm.raster, {attribution:OSM, maxZoom:19}).addTo(map);
  if (typeof s.vector === 'string') {
    if (window.maplibregl && L.maplibreGL && webgl()) {
      const layer = L.maplibreGL({style:s.vector});
      if (s.attribution) layer.getAttribution = () => s.attribution;   // one credit line (styles can repeat it per source)
      return layer.addTo(map);
    }
    console.warn('Vector map unavailable, using OpenStreetMap tiles');
    return fallback();
  }
  if (s.raster) {
    let url = s.raster;
    if (s.key) url += (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(typeof s.key === 'string' ? s.key : '');
    return L.tileLayer(url, {attribution:s.attribution || '', subdomains:s.subdomains || 'abcd', maxZoom:20, maxNativeZoom:s.maxNativeZoom || 18}).addTo(map);
  }
  return fallback();
}

function themeVars(root, v) {
  const t = Object.assign({}, THEMES[(v.theme || {}).preset || 'hud'], v.theme || {});
  for (const [k, css] of Object.entries({bg:'--bg', panel:'--panel', line:'--line', accent:'--accent', accent2:'--accent2', text:'--text', muted:'--muted', font:'--font'}))
    if (t[k]) root.style.setProperty(css, t[k]);
}

function heartIcon(special) {
  const theme = HEART_THEMES[String(special || 'heart').replace(/^heart-?/, '') || 'heart'] || HEART_THEMES.heart;
  return L.divIcon({html:`<div class="heart" style="width:30px;height:30px;color:${theme.col};--hc:${theme.col}"><svg viewBox="0 0 24 24"><path fill="currentColor" d="${HP}"/>${theme.inner}</svg></div>`, className:'', iconSize:[30, 30], iconAnchor:[15, 26]});
}
function pinIcon(count, gps) {
  const s = Math.min(38, 22 + Math.round(Math.log2(count + 1) * 2));
  return L.divIcon({html:`<div class="pin ${gps ? 'gps' : 'placed'}" style="width:${s}px;height:${s}px">${count}</div>`, className:'', iconSize:[s, s]});
}
function momentIcon(icon) {
  return L.divIcon({className:'moment', iconSize:[icon === 'car-alert' ? 40 : 28, 28], html:MOMENT_ICONS[icon] || MOMENT_ICONS.star});
}
function houseIcon(kind) { return L.divIcon({className:kind || 'stay', html:`<div>${UI_ICONS.house}</div>`, iconSize:[22, 22]}); }
function arc(a, b) {
  const pts = [], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[1] - a[1], dy = b[0] - a[0], c = [mx + dx * .18, my - dy * .18];
  for (let i = 0; i <= 32; i++) { const t = i / 32; pts.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]); }
  return pts;
}
function routeLayers(r, col, paneOpts) {
  const pts = (r.points || []).map(x => [x[0], x[1]]);
  if (pts.length < 2) return [];
  const mode = r.mode || 'drive';
  const path = mode === 'flight' && pts.length === 2 ? arc(pts[0], pts[1]) : pts;
  const dash = r.dash || {drive:'7 9', flight:'2 9', cruise:'12 7', train:'4 4 12 4'}[mode] || '7 9';
  const line = L.polyline(path, Object.assign({color:col, weight:r.weight || 2.5, opacity:.9, dashArray:dash, className:'flow'}, paneOpts || {}));
  line.bindTooltip(esc(r.name || cap(mode)), {sticky:true});
  const mid = path[Math.floor(path.length / 2)];
  const icon = L.marker(mid, Object.assign({interactive:false, icon:L.divIcon({className:'route-icon', html:`<div style="color:${col}">${UI_ICONS[mode] || UI_ICONS.drive}</div>`, iconSize:[18, 18]})}, paneOpts || {}));
  return [line, icon];
}

function mount(root, D, opts) {
  opts = opts || {};
  const photoUrl = opts.photoUrl || ((h, thumb) => 'photos/' + h + (thumb ? '_t' : '') + '.jpg');
  const v = D.view || {};
  root.classList.add('jv');
  root.innerHTML = `<div id="jv-map" role="application" aria-label="Journey map"></div>
  <section id="jv-panel" aria-label="Map summary"><div class="kicker"></div><div class="sub"></div>
    <div class="stats"><div><b class="nPlaces">0</b><span>Places</span></div><div><b class="nPhotos">0</b><span>Photos</span></div></div>
    <div class="years" role="group" aria-label="Filter by year"></div><div class="legend"></div>
    <button class="collapse" aria-label="Hide panel" title="Hide panel">&#x2212;</button></section>
  <div id="jv-gx" hidden role="dialog" aria-modal="true" aria-label="Photos">
    <header><span id="jv-gxTitle"></span><span id="jv-gxCount"></span><button id="jv-gxClose" aria-label="Close">&#x2715;</button></header>
    <button class="gxNav prev" aria-label="Previous photo">&#x2039;</button><div id="jv-gxTrack"></div>
    <button class="gxNav next" aria-label="Next photo">&#x203A;</button><div id="jv-gxThumbs"></div></div>`;
  const q = s => root.querySelector(s);
  themeVars(root, v);
  if (v.animations !== false) root.classList.add('anim');
  q('.kicker').textContent = v.title || 'Our Journey';
  q('.sub').textContent = v.subtitle || '';
  for (const [k, ic] of Object.entries(v.icons || {})) {
    if (ic.heart !== false) HEART_THEMES[k] = {col:ic.color || '#ff6b9a', inner:ic.svg || ''};
    MOMENT_ICONS[k] = `<svg viewBox="0 0 24 24" style="color:${esc(ic.color || '#fff')}">${ic.svg || ''}</svg>`;
  }
  const map = L.map(q('#jv-map'), {zoomControl:true, worldCopyJump:true, minZoom:2, maxZoom:19}).setView([39, -95], 4);
  map.zoomControl.setPosition('bottomright');
  map.createPane('routes').style.zIndex = 450;
  addBaseMap(map, v.map);
  const active = new Set();
  let layers = [];
  const places = D.places || [];
  const years = [...new Set(places.flatMap(p => p.years || []))].sort();
  const yb = q('.years');
  const mk = (label, y) => { const b = document.createElement('button'); b.textContent = label; b.dataset.y = y ?? '';
    b.onclick = () => { if (y == null) active.clear(); else active.has(y) ? active.delete(y) : active.add(y); draw(); }; yb.append(b); };
  if (years.length > 1) { mk('All', null); years.forEach(y => mk(String(y), y)); }
  q('.collapse').onclick = () => q('#jv-panel').classList.toggle('min');
  const css = n => getComputedStyle(root).getPropertyValue(n).trim();
  if (v.legend !== false) {
    const L2 = [];
    if (places.some(p => p.gps)) L2.push(`<span><i class="pin gps" style="width:9px;height:9px;display:inline-block"></i>Photo GPS</span>`);
    if (places.some(p => !p.gps)) L2.push(`<span><i class="pin placed" style="width:9px;height:9px;display:inline-block"></i>Placed by date</span>`);
    if (places.some(p => p.special)) L2.push(`<span><svg viewBox="0 0 24 24"><path fill="#ff6b9a" d="${HP}"/></svg>Special moments</span>`);
    const modes = new Set((D.routes || []).map(r => r.mode || 'drive'));
    for (const m of modes) {
      if ((D.routes || []).some(r => (r.mode || 'drive') === m && r.direction !== 'back')) L2.push(`<span style="color:${css('--accent')}"><i class="ln" style="border-color:${css('--accent')}"></i>${esc(cap(m))} there</span>`);
      if ((D.routes || []).some(r => (r.mode || 'drive') === m && r.direction === 'back')) L2.push(`<span style="color:${css('--accent2')}"><i class="ln" style="border-color:${css('--accent2')}"></i>${esc(cap(m))} home</span>`);
    }
    if ((v.homes || []).length) L2.push(`<span style="color:#e8f6ff">${UI_ICONS.house}Home</span>`);
    if ((D.stays || []).length) L2.push(`<span style="color:#ffd8a8">${UI_ICONS.house}Stay</span>`);
    q('.legend').innerHTML = L2.join('');
  }
  const show = yrs => !active.size || (yrs || []).some(y => active.has(y));

  function draw(fit) {
    layers.forEach(l => map.removeLayer(l)); layers = [];
    [...yb.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.y === '' ? !active.size : active.has(Number(b.dataset.y)))));
    const cluster = L.markerClusterGroup({showCoverageOnHover:false, maxClusterRadius:45,
      iconCreateFunction: c => L.divIcon({html:`<div><span>${c.getAllChildMarkers().reduce((a, m) => a + (m.options.count || 0), 0)}</span></div>`, className:'marker-cluster', iconSize:[40, 40]})});
    const shown = places.filter(p => show(p.years)); const bounds = []; let photos = 0;
    for (const p of shown) {
      photos += p.count; bounds.push([p.lat, p.lon]);
      const m = p.special ? L.marker([p.lat, p.lon], {count:p.count, zIndexOffset:1000, title:p.badge || p.name, icon:heartIcon(p.special)})
                          : L.marker([p.lat, p.lon], {count:p.count, title:p.name, icon:pinIcon(p.count, p.gps)});
      m.bindPopup(() => popup(p), {maxWidth:300});
      if (p.special) layers.push(m.addTo(map)); else cluster.addLayer(m);
    }
    layers.push(cluster.addTo(map));
    for (const r of D.routes || []) {
      if (active.size && r.year && !active.has(r.year)) continue;
      routeLayers(r, r.color || css(r.direction === 'back' ? '--accent2' : '--accent'), {pane:'routes'}).forEach(l => { layers.push(l.addTo(map)); bounds.push(...(r.points || []).slice(0, 1)); });
    }
    for (const s of D.stays || []) {
      if (active.size && s.start && !active.has(Number(String(s.start).slice(0, 4)))) continue;
      const img = s.image || (s.photo ? photoUrl(s.photo, false) : '');
      layers.push(L.marker([s.lat, s.lon], {zIndexOffset:900, title:s.name, icon:houseIcon('stay')})
        .bindPopup(`<div class="pp-title">${esc(s.name)}</div><div class="pp-meta">${esc(s.when || [s.start, s.end].filter(Boolean).join(' – '))}${s.nights ? ' · ' + esc(s.nights) + ' nights' : ''}</div>${s.note ? `<div>${esc(s.note)}</div>` : ''}${img ? `<img class="pp-img" src="${esc(img)}" alt="">` : ''}`).addTo(map));
    }
    for (const h of v.homes || []) layers.push(L.marker([h.lat, h.lon], {zIndexOffset:900, title:h.name, icon:houseIcon('home')}).bindPopup(`<div class="pp-title">${esc(h.name)}</div>`).addTo(map));
    for (const m of D.moments || []) {
      if (active.size && m.year && !active.has(m.year)) continue;
      layers.push(L.marker([m.lat, m.lon], {pane:'routes', zIndexOffset:1100, title:m.title, icon:momentIcon(m.icon)})
        .bindPopup(`<div class="pp-title">${esc((m.when || '').toUpperCase())}</div><div class="pp-big" style="font-size:16px">${esc(m.title)}</div>${m.note ? `<div class="pp-meta">${esc(m.note)}</div>` : ''}`).addTo(map));
    }
    q('.nPlaces').textContent = shown.length.toLocaleString();
    q('.nPhotos').textContent = photos.toLocaleString();
    if (fit && bounds.length) map.fitBounds(bounds, {padding:[60, 60], maxZoom:11});
  }

  function popup(p) {
    const span = p.first ? (fmt(p.first) === fmt(p.last) ? fmt(p.first) : `${fmt(p.first)} – ${fmt(p.last)}`) : '';
    const el = document.createElement('div');
    el.innerHTML = `<div class="pp-title">${esc(p.name)}</div>${p.badge ? `<div class="pp-badge">${esc(p.badge)}</div>` : ''}
      <div class="pp-big">${p.count.toLocaleString()} photo${p.count === 1 ? '' : 's'}</div>
      <div class="pp-meta">${esc(span)}${p.trip ? ' · ' + esc(p.trip) : ''}</div>${p.note ? `<div class="pp-meta">${esc(p.note)}</div>` : ''}
      ${p.hl && p.hl.length ? `<div class="pp-thumbs">${p.hl.slice(0, 4).map((x, i) => `<img src="${esc(photoUrl(x.h, true))}" alt="" data-i="${i}">`).join('')}</div>
        <button class="pp-btn">View ${p.hl.length} photo${p.hl.length === 1 ? '' : 's'}</button>` : ''}`;
    el.querySelectorAll('img').forEach(img => img.onclick = () => gallery(p, +img.dataset.i));
    const b = el.querySelector('.pp-btn'); if (b) b.onclick = () => gallery(p, 0);
    return el;
  }

  /* gallery */
  let gIdx = 0, gN = 0, lastFocus = null, jumping = false, jt;
  const gx = q('#jv-gx'), track = q('#jv-gxTrack'), thumbs = q('#jv-gxThumbs'), count = q('#jv-gxCount');
  function gallery(p, start) {
    lastFocus = document.activeElement;
    q('#jv-gxTitle').textContent = p.name;
    track.innerHTML = p.hl.map(x => `<figure><img src="${esc(photoUrl(x.h, false))}" alt="" loading="lazy"></figure>`).join('');
    thumbs.innerHTML = p.hl.map((x, i) => `<img src="${esc(photoUrl(x.h, true))}" alt="Photo ${i + 1}" data-i="${i}">`).join('');
    thumbs.querySelectorAll('img').forEach(t => t.onclick = () => go(+t.dataset.i));
    gN = p.hl.length; gx.hidden = false; q('#jv-gxClose').focus();
    requestAnimationFrame(() => go(start || 0));
  }
  function go(i) {
    if (!gN) return;
    gIdx = (i + gN) % gN;
    const imgs = track.querySelectorAll('img');
    [gIdx - 1, gIdx, gIdx + 1].forEach(k => { const im = imgs[(k + gN) % gN]; if (im) im.loading = 'eager'; });
    jumping = true; track.scrollLeft = track.clientWidth * gIdx;
    clearTimeout(jt); jt = setTimeout(() => { jumping = false; }, 150);
    count.textContent = `${gIdx + 1} / ${gN}`;
    [...thumbs.children].forEach((t, k) => { t.classList.toggle('on', k === gIdx); if (k === gIdx) t.scrollIntoView({block:'nearest', inline:'center'}); });
  }
  function closeG() { gx.hidden = true; track.innerHTML = ''; gN = 0; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  q('.gxNav.prev').onclick = () => go(gIdx - 1); q('.gxNav.next').onclick = () => go(gIdx + 1); q('#jv-gxClose').onclick = closeG;
  track.addEventListener('scroll', () => { if (jumping) return; const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    if (i !== gIdx && i < gN) { gIdx = i; count.textContent = `${gIdx + 1} / ${gN}`; [...thumbs.children].forEach((t, k) => t.classList.toggle('on', k === gIdx)); } }, {passive:true});
  const onKey = e => { if (gx.hidden) return;
    if (e.key === 'Escape') closeG(); else if (e.key === 'ArrowRight') go(gIdx + 1); else if (e.key === 'ArrowLeft') go(gIdx - 1); };
  document.addEventListener('keydown', onKey);

  draw(true);
  return {map, redraw:() => draw(false), destroy() { document.removeEventListener('keydown', onKey); map.remove(); root.innerHTML = ''; }};
}

window.JourneyViewer = {mount, addBaseMap, heartIcon, pinIcon, momentIcon, houseIcon, routeLayers, themeVars, STYLES, THEMES};

/* Exported maps: start automatically. data.js (window.JOURNEY_DATA) lets index.html open straight from disk. */
if (!window.JOURNEY_STUDIO) {
  const boot = () => {
    const root = document.getElementById('journey');
    if (!root) return;
    const P = window.JOURNEY_PHOTOS, opts = P ? {photoUrl:(h, t) => P[h + (t ? '_t' : '')] || ''} : {};
    const start = d => { document.title = (d.view && d.view.title) || 'Our Journey'; mount(root, d, opts); };
    if (window.JOURNEY_DATA) return start(window.JOURNEY_DATA);
    fetch('data.json', {cache:'no-store'}).then(r => r.json()).then(start).catch(() => {
      root.innerHTML = '<p style="padding:40px;text-align:center;font-family:sans-serif">Could not load the map data (data.js or data.json).</p>'; });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
}
})();
