/* Journey Map poster maker: turns a Studio project into a print-ready poster image.
   The preview is live (drag/zoom the map); "Make print file" redraws everything at 300 DPI. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search);
const DPI = +Q.get('dpi') || 300;
const SIZES = {'12x16':[12, 16], '16x20':[16, 20], '18x24':[18, 24], '24x36':[24, 36]};
const LOOKS = {
  hud:   {bg:'#0b0e14', ink:'#eef6fb', muted:'#8fa6b5', accent:'#3fd6ff', accent2:'#ffb347', halo:'rgba(8,12,18,.9)', card:'#141b26'},
  light: {bg:'#f7f4ee', ink:'#1b2833', muted:'#66737e', accent:'#1f6fb2', accent2:'#e07a1f', halo:'rgba(255,255,255,.92)', card:'#ffffff'},
  sunset:{bg:'#1a0f17', ink:'#fff1f2', muted:'#c9a2ad', accent:'#ff8c78', accent2:'#ffd166', halo:'rgba(26,15,23,.9)', card:'#2a1824'},
};
const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const CREDIT = 'Map: OpenFreeMap © OpenMapTiles · Data © OpenStreetMap contributors';

let S = null;               // the project
let getBlob = null;         // (id, 'f'|'t') => Promise<Blob>
const P = {size:'18x24', layout:'photos', look:'hud', mapStyle:'openfreemap-dark', labels:true, routes:true, moments:true, nPhotos:4, title:'', subtitle:'', footer:'', swaps:{}};
let pmap = null, scale = 1, view = null;
const imgCache = new Map();

/* ------------------------------------------------------------ loading a project */
function idb() {
  return new Promise((res, rej) => { const r = indexedDB.open('journey-map-studio', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); r.result.createObjectStore('state'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
const idbGet = (db, st, k) => new Promise(res => { const q = db.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
async function loadMine() {
  try {
    const db = await idb(), st = await idbGet(db, 'state', 'current');
    if (!st) return use(null);
    getBlob = (id, v) => idbGet(db, 'blobs', id + '/' + v);
    use(JSON.parse(st), 'Your Studio map');
  } catch (e) { use(null); }
}
async function loadFile(file) {
  try {
    const zip = await JSZip.loadAsync(file);
    const st = JSON.parse(await zip.file('project.json').async('string'));
    getBlob = async (id, v) => { const e = zip.file(`images/${id}_${v}.jpg`); return e ? e.async('blob') : null; };
    use(st, 'File: ' + file.name);
  } catch (e) { alert('That does not look like a Journey Map project file.'); }
}
function use(st, label) {
  imgCache.clear(); P.swaps = {}; view = null;
  S = st && Object.values(st.photos || {}).length ? st : null;
  $('empty').classList.toggle('hidden', !!S); $('sheet').classList.toggle('hidden', !S); $('renderBtn').disabled = !S;
  $('source').textContent = S ? label : '';
  if (!S) return;
  P.title = S.title || 'Our Journey'; P.subtitle = S.subtitle || ''; P.footer = autoFooter();
  P.look = LOOKS[S.look] ? S.look : 'hud'; P.mapStyle = S.mapStyle && S.mapStyle.startsWith('openfreemap') ? S.mapStyle : 'openfreemap-dark';
  syncControls(); build();
}
const photosOf = pin => Object.values(S.photos).filter(p => p.pin === pin.id).sort((a, b) => (a.t || 0) - (b.t || 0));
const pinsWithPhotos = () => S.pins.filter(p => photosOf(p).length);
function autoFooter() {
  const pins = pinsWithPhotos(), ts = Object.values(S.photos).map(p => p.t).filter(Boolean);
  const ys = ts.length ? [new Date(Math.min(...ts) * 1000).getFullYear(), new Date(Math.max(...ts) * 1000).getFullYear()] : [];
  return [`${pins.length} place${pins.length === 1 ? '' : 's'}`, ys.length ? (ys[0] === ys[1] ? ys[0] : `${ys[0]} – ${ys[1]}`) : ''].filter(Boolean).join('  ·  ');
}

/* ------------------------------------------------------------ geometry (all in print pixels) */
function dims() { const [w, h] = SIZES[P.size]; return [w * DPI, h * DPI]; }
function layout(W, H) {
  const u = W / 100, L = {u};
  if (P.layout === 'full') {
    L.map = {x:0, y:0, w:W, h:H}; L.band = {y:H - 26 * u, h:26 * u};
  } else if (P.layout === 'classic') {
    const m = 6 * u; L.map = {x:m, y:m, w:W - 2 * m, h:H - m - 30 * u}; L.text = {y:L.map.y + L.map.h + 10 * u};
  } else {
    const m = 5 * u, n = P.nPhotos, gap = 2.2 * u, cell = (W - 2 * m - (n - 1) * gap) / n;
    const head = 19 * u, foot = 6 * u, strip = cell + 7.5 * u;
    L.head = {y:m};
    L.map = {x:m, y:m + head, w:W - 2 * m, h:H - m - head - strip - foot - 3 * u};
    L.cells = Array.from({length:n}, (_, i) => ({x:m + i * (cell + gap), y:L.map.y + L.map.h + 3 * u, w:cell, h:cell}));
    L.foot = {y:H - m};
  }
  return L;
}

/* ------------------------------------------------------------ markers as images */
const svgUrl = (svg, size) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace('<svg ', `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" `));
function icon(key, svg) {
  if (imgCache.has(key)) return imgCache.get(key);
  const im = new Image(); im.src = svgUrl(svg, 512); imgCache.set(key, im);
  im.decode().then(() => redraw()).catch(() => {});
  return im;
}
function heartImg(k) {
  const t = HEART_THEMES[k] || HEART_THEMES.heart;
  return icon('h:' + k, `<svg viewBox="0 0 24 24"><path fill="${t.col}" stroke="rgba(0,0,0,.35)" stroke-width=".6" d="${HP}"/>${t.inner || ''}</svg>`);
}
function houseImg(col) { return icon('house:' + col, `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${col}"/><path fill="#fff" d="M12 5.5l6 5h-1.7v6.5h-3v-4h-2.6v4h-3v-6.5H6z"/></svg>`); }

/* ------------------------------------------------------------ photos on the poster */
function heroPhotos() {
  const pins = pinsWithPhotos().slice().sort((a, b) => (!!b.heart - !!a.heart) || photosOf(b).length - photosOf(a).length);
  const out = pins.slice(0, P.nPhotos).map(pin => ({pin, id:(pin.fav || []).find(id => S.photos[id]) || photosOf(pin)[Math.floor(photosOf(pin).length / 3)].id}));
  // fewer places than photo slots: add more photos from the places with the most photos
  for (let round = 1; out.length < P.nPhotos && round < 50; round++) {
    let added = false;
    for (const pin of pins.slice().sort((a, b) => photosOf(b).length - photosOf(a).length)) {
      if (out.length >= P.nPhotos) break;
      const used = new Set(out.map(o => o.id)), ph = photosOf(pin).filter(x => !used.has(x.id));
      const pick = (pin.fav || []).find(id => S.photos[id] && !used.has(id)) || (ph.length ? ph[Math.floor(ph.length * (round % 2 ? .7 : .3))].id : null);
      if (pick) { out.push({pin, id:pick}); added = true; }
    }
    if (!added) break;
  }
  out.forEach((x, i) => { if (P.swaps[i] && S.photos[P.swaps[i]]) { x.id = P.swaps[i]; x.pin = S.pins.find(p => p.id === S.photos[x.id].pin) || x.pin; } });
  return out;
}
async function photoBitmap(id) {
  const k = 'p:' + id; if (imgCache.has(k)) return imgCache.get(k);
  const pr = getBlob(id, 'f').then(b => b ? createImageBitmap(b) : null).catch(() => null);
  imgCache.set(k, pr); return pr;
}

/* ------------------------------------------------------------ drawing */
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function spaced(c, px) { if ('letterSpacing' in c) c.letterSpacing = px + 'px'; }
function fitText(c, text, font, size, maxW) { let s = size; c.font = font.replace('$', s); while (c.measureText(text).width > maxW && s > size * .4) { s *= .94; c.font = font.replace('$', s); } return s; }
function arcPts(a, b) {
  const pts = [], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[1] - a[1], dy = b[0] - a[0], ctl = [mx + dx * .18, my - dy * .18];
  for (let i = 0; i <= 40; i++) { const t = i / 40; pts.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * ctl[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * ctl[1] + t * t * b[1]]); }
  return pts;
}

/* project(lat, lon) => [x, y] in print pixels. mapImg: a rendered map to paste in (print), or null (preview: leave the map area clear). */
async function draw(c, W, H, project, mapImg, heroes) {
  const T = LOOKS[P.look], L = layout(W, H), u = L.u, M = L.map;
  c.save();
  c.fillStyle = T.bg; c.fillRect(0, 0, W, H);
  if (mapImg) c.drawImage(mapImg, M.x, M.y, M.w, M.h); else c.clearRect(M.x, M.y, M.w, M.h);

  // ---- on the map
  c.save(); c.beginPath(); c.rect(M.x, M.y, M.w, M.h); c.clip();
  if (P.routes) for (const r of S.routes || []) {
    if (!r.points || r.points.length < 2) continue;
    const pts = (r.mode === 'flight' && r.points.length === 2 ? arcPts(r.points[0], r.points[1]) : r.points).map(p => project(p[0], p[1]));
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    c.strokeStyle = r.direction === 'back' ? T.accent2 : T.accent; c.lineWidth = .38 * u; c.lineCap = 'round'; c.lineJoin = 'round';
    c.setLineDash(({drive:[1.3, 1.1], flight:[.15, 1.0], cruise:[2, 1], train:[.6, .6, 1.6, .6]}[r.mode] || [1.3, 1.1]).map(x => x * u));
    c.globalAlpha = .9; c.stroke(); c.globalAlpha = 1;
  }
  c.setLineDash([]);
  const boxes = [], labels = [];
  for (const st of S.stays || []) { const [x, y] = project(st.lat, st.lon), s = 2.4 * u; c.drawImage(houseImg(T.accent2), x - s / 2, y - s / 2, s, s); }
  const pins = pinsWithPhotos().slice().sort((a, b) => !!a.heart - !!b.heart);
  for (const pin of pins) {
    const [x, y] = project(pin.lat, pin.lon);
    if (pin.heart) {
      const s = 4.4 * u; c.drawImage(heartImg(pin.heart === 'heart' ? 'heart' : pin.heart), x - s / 2, y - s * .62, s, s);
      boxes.push([x - s / 2, y - s * .6, s, s]);
      labels.push({x, y, r:s * .45, text:pin.badge || pin.name, strong:true});
    } else {
      const r = 1.05 * u; c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = T.accent; c.fill(); c.lineWidth = .32 * u; c.strokeStyle = T.bg; c.stroke();
      boxes.push([x - r, y - r, 2 * r, 2 * r]); labels.push({x, y, r, text:pin.name});
    }
  }
  const overlaps = (a, b) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
  if (P.moments) for (const m of S.moments || []) {
    const [x0, y0] = project(m.lat, m.lon), s = 3.2 * u, svg = MOMENT_ICONS[m.icon] || MOMENT_ICONS.star;
    // if it would cover another marker, move it aside and draw a short line back to the real spot
    let x = x0, y = y0;
    const free = (px, py) => !boxes.some(b => overlaps([px - s / 2, py - s / 2, s, s], b));
    if (!free(x, y)) {
      const d = s * 1.25, tries = [[d, -d], [-d, -d], [d, d], [-d, d], [1.6 * d, 0], [-1.6 * d, 0], [0, -1.6 * d], [0, 1.6 * d]];
      const t = tries.find(([dx, dy]) => free(x0 + dx, y0 + dy)); if (t) { x = x0 + t[0]; y = y0 + t[1]; }
      c.beginPath(); c.moveTo(x0, y0); c.lineTo(x, y); c.strokeStyle = T.ink; c.globalAlpha = .6; c.lineWidth = .18 * u; c.stroke(); c.globalAlpha = 1;
      c.beginPath(); c.arc(x0, y0, .45 * u, 0, 7); c.fillStyle = T.ink; c.fill();
    }
    c.drawImage(icon('m:' + m.icon, svg), x - s / 2, y - s / 2, s, s); boxes.push([x - s / 2, y - s / 2, s, s]);
    if (m.title) labels.push({x, y, r:s / 2, text:m.title});
  }
  if (P.labels) {
    const fs = 1.55 * u; c.textBaseline = 'middle';
    const hit = (a, b) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1];
    for (const lb of labels.sort((a, b) => !!b.strong - !!a.strong)) {
      if (!lb.text) continue;
      c.font = `${lb.strong ? 700 : 600} ${lb.strong ? fs * 1.12 : fs}px ${SANS}`;
      const t = lb.text.length > 34 ? lb.text.slice(0, 32) + '…' : lb.text, w = c.measureText(t).width, h = fs * 1.3, g = lb.r + .7 * u;
      const tries = [[lb.x + g, lb.y - h / 2], [lb.x - g - w, lb.y - h / 2], [lb.x - w / 2, lb.y + g], [lb.x - w / 2, lb.y - g - h], [lb.x + g * .8, lb.y + g * .5], [lb.x - g * .8 - w, lb.y + g * .5], [lb.x + g * .8, lb.y - g * .5 - h], [lb.x - g * .8 - w, lb.y - g * .5 - h], [lb.x + g * 1.6, lb.y - h / 2], [lb.x - w / 2, lb.y + g * 1.9]];
      let spot = tries.find(([x, y]) => { const b = [x, y, w, h]; return x > M.x && x + w < M.x + M.w && y > M.y && y + h < M.y + M.h && !boxes.some(o => hit(b, o)); });
      let leader = false;
      if (!spot && lb.strong) {   // heart captions matter: look further out and draw a thin line back
        const inb = (x, y) => x > M.x && x + w < M.x + M.w && y > M.y && y + h < M.y + M.h && !boxes.some(o => hit([x, y, w, h], o));
        search: for (let k = 2; k <= 7; k++) for (let a = 0; a < 16; a++) {
          const ang = a / 16 * Math.PI * 2, dx = Math.cos(ang) * g * k, dy = Math.sin(ang) * g * k * .8;
          const x = dx >= 0 ? lb.x + dx : lb.x + dx - w, y = lb.y + dy - h / 2;
          if (inb(x, y)) { spot = [x, y]; leader = true; break search; }
        }
      }
      if (!spot) continue;
      if (leader) { const ax = spot[0] > lb.x ? spot[0] : spot[0] + w, ay = spot[1] + h / 2;
        c.beginPath(); c.moveTo(lb.x, lb.y); c.lineTo(ax, ay); c.strokeStyle = T.ink; c.globalAlpha = .55; c.lineWidth = .16 * u; c.stroke(); c.globalAlpha = 1; }
      boxes.push([spot[0], spot[1], w, h]);
      c.lineWidth = .5 * u; c.strokeStyle = T.halo; c.lineJoin = 'round'; c.strokeText(t, spot[0], spot[1] + h / 2);
      c.fillStyle = lb.strong ? T.ink : T.ink; c.fillText(t, spot[0], spot[1] + h / 2);
    }
  }
  c.restore();

  // ---- words and photos
  c.textBaseline = 'alphabetic'; c.fillStyle = T.ink;
  if (P.layout === 'photos') {
    c.textAlign = 'left';
    const ts = fitText(c, P.title, `600 $px ${SERIF}`, 8.2 * u, M.w);
    c.fillText(P.title, M.x, L.head.y + ts * .9);
    if (P.subtitle) { c.font = `600 ${2.3 * u}px ${SANS}`; spaced(c, .45 * u); c.fillStyle = T.accent; c.fillText(P.subtitle.toUpperCase(), M.x, L.head.y + ts * .9 + 4.6 * u); spaced(c, 0); }
    for (const [i, cell] of L.cells.entries()) {
      const h = heroes[i]; c.save(); roundRect(c, cell.x, cell.y, cell.w, cell.h, 1.2 * u);
      c.fillStyle = T.card; c.fill(); c.clip();
      const bm = h && await photoBitmap(h.id);
      if (bm) { const sc = Math.max(cell.w / bm.width, cell.h / bm.height), dw = bm.width * sc, dh = bm.height * sc; c.drawImage(bm, cell.x + (cell.w - dw) / 2, cell.y + (cell.h - dh) / 2, dw, dh); }
      c.restore();
      if (h) { c.fillStyle = T.ink; c.textAlign = 'center'; const fs = fitText(c, h.pin.name || '', `600 $px ${SANS}`, 1.75 * u, cell.w); c.fillText(h.pin.name || '', cell.x + cell.w / 2, cell.y + cell.h + 3.6 * u); }
    }
    c.textAlign = 'left'; c.fillStyle = T.muted; c.font = `500 ${1.7 * u}px ${SANS}`; spaced(c, .25 * u);
    c.fillText(P.footer.toUpperCase(), M.x, L.foot.y); spaced(c, 0);
    c.textAlign = 'right'; c.font = `400 ${1.05 * u}px ${SANS}`; c.fillText(CREDIT, M.x + M.w, L.foot.y);
  } else if (P.layout === 'classic') {
    c.textAlign = 'center';
    const ts = fitText(c, P.title, `600 $px ${SERIF}`, 9 * u, W - 12 * u);
    c.fillText(P.title, W / 2, L.text.y + ts * .3);
    c.fillStyle = T.accent; c.font = `600 ${2.3 * u}px ${SANS}`; spaced(c, .5 * u); if (P.subtitle) c.fillText(P.subtitle.toUpperCase(), W / 2, L.text.y + ts * .3 + 5 * u);
    c.fillStyle = T.muted; c.font = `500 ${1.7 * u}px ${SANS}`; spaced(c, .3 * u); c.fillText(P.footer.toUpperCase(), W / 2, L.text.y + ts * .3 + 9.5 * u); spaced(c, 0);
    c.font = `400 ${1.05 * u}px ${SANS}`; c.fillText(CREDIT, W / 2, H - 3 * u);
    c.strokeStyle = T.muted; c.globalAlpha = .5; c.lineWidth = .15 * u; c.strokeRect(M.x, M.y, M.w, M.h); c.globalAlpha = 1;
  } else {
    const g = c.createLinearGradient(0, L.band.y, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.45, T.bg); g.addColorStop(1, T.bg);
    c.fillStyle = g; c.fillRect(0, L.band.y, W, L.band.h);
    c.textAlign = 'left'; c.fillStyle = T.ink; const m = 5 * u;
    const ts = fitText(c, P.title, `600 $px ${SERIF}`, 8 * u, W - 2 * m); c.fillText(P.title, m, H - 11 * u);
    c.fillStyle = T.accent; c.font = `600 ${2.2 * u}px ${SANS}`; spaced(c, .45 * u); if (P.subtitle) c.fillText(P.subtitle.toUpperCase(), m, H - 6.4 * u);
    c.fillStyle = T.muted; c.font = `500 ${1.6 * u}px ${SANS}`; spaced(c, .25 * u); c.fillText(P.footer.toUpperCase(), m, H - 3.2 * u); spaced(c, 0);
    c.textAlign = 'right'; c.font = `400 ${1.05 * u}px ${SANS}`; c.fillText(CREDIT, W - m, H - 3.2 * u);
  }
  c.restore();
  return L;
}

/* ------------------------------------------------------------ live preview */
let lastL = null, heroes = [], drawing = false, again = false;
function fitPoints() {
  const pts = [...pinsWithPhotos().map(p => [p.lon, p.lat]), ...(P.moments ? (S.moments || []).map(m => [m.lon, m.lat]) : []), ...(S.stays || []).map(s => [s.lon, s.lat])];
  if (P.routes) (S.routes || []).forEach(r => (r.points || []).forEach(p => pts.push([p[1], p[0]])));
  return pts;
}
function fitMap(m) {
  const pts = fitPoints(); if (!pts.length) return;
  const b = pts.reduce((bb, p) => bb.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
  const w = m.getContainer().clientWidth, pad = Math.round(w * .09);
  m.fitBounds(b, {padding:pad, maxZoom:13, duration:0});
}
function build() {
  const [W, H] = dims(), st = $('stage');
  const availW = st.clientWidth - 48, availH = st.clientHeight - 48;
  scale = Math.min(availW / W, (availH > 200 ? availH : 900) / H);
  const sw = Math.round(W * scale), sh = Math.round(H * scale);
  $('sheet').style.width = sw + 'px'; $('sheet').style.height = sh + 'px'; $('sheet').style.background = LOOKS[P.look].bg;
  const L = layout(W, H), M = L.map, pm = $('pmap');
  Object.assign(pm.style, {left:Math.floor(M.x * scale) + 'px', top:Math.floor(M.y * scale) + 'px', width:Math.ceil(M.w * scale) + 1 + 'px', height:Math.ceil(M.h * scale) + 1 + 'px'});
  const over = $('over'), dpr = window.devicePixelRatio || 1; over.width = Math.round(sw * dpr); over.height = Math.round(sh * dpr);
  const styleUrl = JourneyViewer.STYLES[P.mapStyle].vector;
  if (!pmap) {
    pmap = new maplibregl.Map({container:pm, style:styleUrl, attributionControl:false, dragRotate:false, pitchWithRotate:false, fadeDuration:0});
    pmap.touchZoomRotate.disableRotation();
    pmap.on('move', redraw); pmap.on('moveend', () => { view = {center:pmap.getCenter(), zoom:pmap.getZoom()}; });
    pmap.once('load', () => { fitMap(pmap); redraw(); });
  } else {
    pmap.resize();
    if (pmap._styleUrl !== styleUrl) pmap.setStyle(styleUrl);
    if (!view) fitMap(pmap);
  }
  pmap._styleUrl = styleUrl;
  heroes = heroPhotos(); redraw();
}
function redraw() {
  if (!S || !pmap) return;
  if (drawing) { again = true; return; }
  drawing = true;
  requestAnimationFrame(async () => {
    const [W, H] = dims(), over = $('over'), c = over.getContext('2d'), k = over.width / W;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, over.width, over.height); c.setTransform(k, 0, 0, k, 0, 0);
    const L = layout(W, H);
    const project = (lat, lon) => { const p = pmap.project([lon, lat]); return [L.map.x + p.x / scale, L.map.y + p.y / scale]; };
    try { lastL = await draw(c, W, H, project, null, heroes); } catch (e) { console.error(e); }
    drawing = false; if (again) { again = false; redraw(); }
  });
}
window.addEventListener('resize', () => S && build());

/* tap a photo to swap it */
$('sheet').addEventListener('click', e => {
  if (!lastL || !lastL.cells) return;
  const r = $('sheet').getBoundingClientRect(), x = (e.clientX - r.left) / scale, y = (e.clientY - r.top) / scale;
  const i = lastL.cells.findIndex(c => x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h);
  if (i < 0) return;
  const grid = $('pickGrid'); grid.innerHTML = '';
  for (const pin of pinsWithPhotos()) {
    const h = document.createElement('h4'); h.textContent = pin.name || 'Place'; grid.append(h);
    for (const ph of photosOf(pin)) {
      const im = document.createElement('img'); getBlob(ph.id, 't').then(b => { if (b) im.src = URL.createObjectURL(b); });
      im.onclick = () => { P.swaps[i] = ph.id; heroes = heroPhotos(); $('pick').classList.add('hidden'); redraw(); };
      grid.append(im);
    }
  }
  $('pick').classList.remove('hidden');
});
$('pickClose').onclick = () => $('pick').classList.add('hidden');

/* ------------------------------------------------------------ print file */
function maxGL() {
  try { const g = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    return Math.min(g.getParameter(g.MAX_RENDERBUFFER_SIZE), g.getParameter(g.MAX_TEXTURE_SIZE), 16384); } catch (e) { return 4096; }
}
async function renderMapImage(Mw, Mh, progress) {
  const cssW = pmap.getContainer().clientWidth, cssH = pmap.getContainer().clientHeight;
  const lim = maxGL() * .98;
  let pr = Mw / cssW; if (Math.max(cssW, cssH) * pr > lim) pr = lim / Math.max(cssW, cssH);
  const box = document.createElement('div');
  Object.assign(box.style, {position:'fixed', left:'-100000px', top:'0', width:cssW + 'px', height:cssH + 'px'});
  document.body.append(box);
  const m = new maplibregl.Map({container:box, style:JourneyViewer.STYLES[P.mapStyle].vector, center:pmap.getCenter(), zoom:pmap.getZoom(),
    interactive:false, attributionControl:false, preserveDrawingBuffer:true, fadeDuration:0, pixelRatio:pr, maxCanvasSize:[16384, 16384]});
  progress(10);
  await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('The map took too long to load. Check the internet connection and try again.')), 120000);
    m.once('idle', () => { clearTimeout(to); res(); }); m.on('error', e => console.warn(e && e.error)); });
  progress(55);
  const canvas = m.getCanvas(), copy = document.createElement('canvas'); copy.width = canvas.width; copy.height = canvas.height;
  copy.getContext('2d').drawImage(canvas, 0, 0);
  const project = (lat, lon) => { const p = m.project([lon, lat]); return [p.x / cssW, p.y / cssH]; };
  m.remove(); box.remove();
  return {img:copy, project, dpi:Math.round(DPI * copy.width / Mw)};
}
$('renderBtn').onclick = () => makePrint(true);
async function makePrint(save) {
  if (!S) return;
  const [W, H] = dims(), L = layout(W, H), M = L.map;
  const prog = p => { $('busyBar').style.width = p + '%'; };
  $('busy').classList.remove('hidden'); $('busyTitle').textContent = 'Making your print file…'; $('busyMsg').textContent = 'Drawing the map in full detail. This takes up to a minute.'; prog(3);
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    const map = await renderMapImage(M.w, M.h, prog);
    $('busyMsg').textContent = 'Adding pins, words and photos…';
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.imageSmoothingQuality = 'high';
    const project = (lat, lon) => { const [fx, fy] = map.project(lat, lon); return [M.x + fx * M.w, M.y + fy * M.h]; };
    // make sure marker icons are decoded before drawing at full size
    await draw(document.createElement('canvas').getContext('2d'), 10, 10, project, null, heroes).catch(() => {});
    await Promise.all([...imgCache.values()].filter(v => v instanceof Image).map(im => im.decode().catch(() => {})));
    await draw(ctx, W, H, project, map.img, heroes);
    prog(85); $('busyMsg').textContent = 'Saving the image…';
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .95));
    if (!blob) throw new Error('This browser could not make an image this large. Try a smaller size or use Chrome on a computer.');
    if (save === 'blob') { $('busy').classList.add('hidden'); return blob; }
    if (!save) { const t = document.createElement('canvas'); t.width = 900; t.height = Math.round(900 * H / W); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
      $('busy').classList.add('hidden'); return {W, H, mb:+(blob.size / 1048576).toFixed(1), mapDpi:map.dpi, thumb:t.toDataURL('image/jpeg', .85)}; }
    const name = `${(P.title || 'journey-map').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-poster-${P.size}.jpg`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    prog(100);
    $('busyTitle').textContent = 'Print file ready';
    $('busyMsg').innerHTML = `Downloaded <b>${name}</b><br>${W} × ${H} pixels (${P.size.replace('x', ' × ')} in at ${DPI} DPI), ${(blob.size / 1048576).toFixed(1)} MB.` +
      (map.dpi < DPI ? `<br>The map itself was drawn at ${map.dpi} DPI, the most this computer's graphics allow, and scaled up. That still prints well for a map.` : '') +
      `<br><br>Upload it to Printful or Gelato as a ${P.size.replace('x', '″ × ')}″ poster.`;
    window.__lastPoster = {W, H, size:blob.size, mapDpi:map.dpi, name};
    const ok = document.createElement('div'); ok.className = 'row'; ok.innerHTML = '<button class="btn primary">Done</button>'; ok.firstChild.onclick = () => { $('busy').classList.add('hidden'); ok.remove(); };
    $('busyMsg').after(ok);
  } catch (e) {
    console.error(e); $('busyTitle').textContent = 'Something went wrong'; $('busyMsg').textContent = e.message || String(e);
    const ok = document.createElement('div'); ok.className = 'row'; ok.innerHTML = '<button class="btn">Close</button>'; ok.firstChild.onclick = () => { $('busy').classList.add('hidden'); ok.remove(); };
    $('busyMsg').after(ok);
  }
}

/* ------------------------------------------------------------ controls */
function seg(id, key, num) {
  $(id).querySelectorAll('button').forEach(b => b.onclick = () => { P[key] = num ? +b.dataset.v : b.dataset.v; syncControls(); if (key === 'nPhotos') P.swaps = {}; build(); });
}
function syncControls() {
  $('sizes').innerHTML = Object.keys(SIZES).map(k => `<button data-v="${k}" class="${P.size === k ? 'on' : ''}">${k.replace('x', ' × ')}<small>inches</small></button>`).join('');
  seg('sizes', 'size');
  const [w, h] = SIZES[P.size]; $('sizeNote').textContent = `${w * DPI} × ${h * DPI} pixels at ${DPI} DPI.`;
  for (const [id, key] of [['layouts', 'layout'], ['looks', 'look'], ['nPhotos', 'nPhotos']]) $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', String(P[key]) === b.dataset.v));
  $('photoOpts').classList.toggle('hidden', P.layout !== 'photos');
  $('title').value = P.title; $('subtitle').value = P.subtitle; $('footer').value = P.footer; $('mapStyle').value = P.mapStyle;
  $('labels').checked = P.labels; $('routes').checked = P.routes; $('moments').checked = P.moments;
}
seg('layouts', 'layout'); seg('looks', 'look'); seg('nPhotos', 'nPhotos', true);
for (const k of ['title', 'subtitle', 'footer']) $(k).oninput = e => { P[k] = e.target.value; redraw(); };
$('mapStyle').onchange = e => { P.mapStyle = e.target.value; build(); };
for (const k of ['labels', 'routes', 'moments']) $(k).onchange = e => { P[k] = e.target.checked; redraw(); };
$('refit').onclick = () => { view = null; fitMap(pmap); };
$('openBtn').onclick = () => $('openIn').click();
$('openIn').onchange = e => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ''; };
$('useMine').onclick = loadMine;
window.__poster = {P, load:loadFile, test:() => makePrint(false), get S() { return S; }};

/* ?project=<url>&size=18x24&layout=photos&look=hud&style=openfreemap-dark&n=4&dpi=300 : open a project file from a URL
   (used for the sample map and for making listing images). window.__shot() returns the print file as base64. */
async function fromUrl() {
  const url = Q.get('project');
  if (!url) return loadMine();
  try {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status);
    await loadFile(new File([await r.blob()], url.split('/').pop()));
    if (Q.get('size') && SIZES[Q.get('size')]) P.size = Q.get('size');
    if (Q.get('layout')) P.layout = Q.get('layout');
    if (Q.get('look') && LOOKS[Q.get('look')]) P.look = Q.get('look');
    if (Q.get('style') && JourneyViewer.STYLES[Q.get('style')]) P.mapStyle = Q.get('style');
    if (Q.get('n')) P.nPhotos = +Q.get('n');
    if (Q.get('title')) P.title = Q.get('title');
    syncControls(); build();
  } catch (e) { use(null); alert('Could not open that project: ' + e.message); }
}
window.__shot = async () => {
  await new Promise(res => { const ok = () => pmap && pmap.loaded() && pmap.areTilesLoaded(); if (ok()) return res(); const t = setInterval(() => { if (ok()) { clearInterval(t); res(); } }, 300); });
  const blob = await makePrint('blob');
  const buf = new Uint8Array(await blob.arrayBuffer()); let bin = '';
  for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
  return btoa(bin);
};
fromUrl();
})();
