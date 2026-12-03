/* Journey Map Studio: build a journey map in the browser. Photos never leave this computer. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Math.random().toString(16).slice(2, 10) + Date.now().toString(16).slice(-4);
const km = (a, b, c, d) => { const p1 = a * Math.PI / 180, p2 = c * Math.PI / 180, dl = (d - b) * Math.PI / 180;
  return 12742 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2)); };
const dayKey = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayLabel = k => k === 'none' ? 'No date' : new Date(k + 'T12:00:00').toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric', year:'numeric'});
const timeLabel = t => t ? new Date(t * 1000).toLocaleTimeString(undefined, {hour:'numeric', minute:'2-digit'}) : '';
const toast = (msg, ms = 3200) => { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.append(d); setTimeout(() => d.remove(), ms); };
const IMG = /\.(jpe?g|png|webp|heic|heif|gif)$/i, VID = /\.(mp4|mov|m4v|3gp|avi)$/i;

/* ------------------------------------------------------------ storage (IndexedDB, falls back to memory) */
const DB = (() => {
  let dbp, mem = {blobs:new Map(), state:new Map()};
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    try { const r = indexedDB.open('journey-map-studio', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); r.result.createObjectStore('state'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); } catch (e) { rej(e); } }).catch(() => null));
  const run = (store, mode, fn) => open().then(db => {
    if (!db) return fn(null, mem[store]);
    return new Promise((res, rej) => { const t = db.transaction(store, mode), req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined); t.onerror = () => rej(t.error); });
  });
  return {
    get: (st, k) => run(st, 'readonly', (s, m) => s ? s.get(k) : {result:m.get(k)}),
    put: (st, k, v) => run(st, 'readwrite', (s, m) => s ? s.put(v, k) : (m.set(k, v), null)),
    del: (st, k) => run(st, 'readwrite', (s, m) => s ? s.delete(k) : (m.delete(k), null)),
    clear: st => run(st, 'readwrite', (s, m) => s ? s.clear() : (m.clear(), null)),
  };
})();
const urls = new Map();
async function blobUrl(key) {
  if (urls.has(key)) return urls.get(key);
  const b = await DB.get('blobs', key); if (!b) return '';
  const u = URL.createObjectURL(b); urls.set(key, u); return u;
}

/* ------------------------------------------------------------ project state */
const blank = () => ({v:1, title:'', subtitle:'', look:'hud', mapStyle:'openfreemap-dark', animations:true, perPin:8,
  homes:[], photos:{}, pins:[], moments:[], stays:[], routes:[]});
let S = blank();
let saveT;
function save() {
  $('saveState').textContent = 'Saving…';
  clearTimeout(saveT);
  saveT = setTimeout(async () => { try { await DB.put('state', 'current', JSON.stringify(S)); $('saveState').textContent = 'Saved on this device'; }
    catch (e) { $('saveState').textContent = 'Not saved (browser storage full?)'; } }, 400);
}
const photos = () => Object.values(S.photos);
const nearHome = p => p.lat != null && S.homes.some(h => km(h.lat, h.lon, p.lat, p.lon) <= (h.radius_km || 1.5));
const hasLoc = p => p.lat != null && !nearHome(p);
const pinPhotos = pin => photos().filter(p => p.pin === pin.id).sort((a, b) => (a.t || 0) - (b.t || 0));

/* ------------------------------------------------------------ map */
const map = L.map('smap', {zoomControl:true, minZoom:2, maxZoom:19, worldCopyJump:true}).setView([39, -95], 4);
map.zoomControl.setPosition('bottomright');
let baseLayer = null;
function setBase() {
  if (baseLayer) map.removeLayer(baseLayer);
  baseLayer = JourneyViewer.addBaseMap(map, {style:S.mapStyle});
  const root = document.documentElement;
  JourneyViewer.themeVars(root, {theme:{preset:S.look}});
}
let drawn = [];
let openPin = null;
function drawMap(fit) {
  drawn.forEach(l => map.removeLayer(l)); drawn = [];
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const bounds = [];
  for (const pin of S.pins) {
    const n = pinPhotos(pin).length;
    const m = L.marker([pin.lat, pin.lon], {draggable:true, zIndexOffset:pin.heart ? 1000 : 0, title:pin.name,
      icon:pin.heart ? JourneyViewer.heartIcon(pin.heart === 'heart' ? 'heart' : 'heart-' + pin.heart) : JourneyViewer.pinIcon(n, pin.gps)});
    m.on('click', () => { if (mode && mode.kind === 'place') return finishPlace(pin); showTab('places'); openPin = pin.id; renderPlaces(); scrollToCard(pin.id); });
    m.on('dragend', () => { const ll = m.getLatLng(); pin.lat = +ll.lat.toFixed(5); pin.lon = +ll.lng.toFixed(5); save(); });
    m.bindTooltip(esc(pin.name) + ` · ${n} photo${n === 1 ? '' : 's'}`, {direction:'top', offset:[0, -12]});
    drawn.push(m.addTo(map)); bounds.push([pin.lat, pin.lon]);
  }
  for (const mo of S.moments) {
    const m = L.marker([mo.lat, mo.lon], {draggable:true, zIndexOffset:1100, icon:JourneyViewer.momentIcon(mo.icon)});
    m.on('dragend', () => { const ll = m.getLatLng(); mo.lat = +ll.lat.toFixed(5); mo.lon = +ll.lng.toFixed(5); save(); });
    m.bindTooltip(esc(mo.title || 'Moment'), {direction:'top'}); drawn.push(m.addTo(map)); bounds.push([mo.lat, mo.lon]);
  }
  for (const st of S.stays) {
    const m = L.marker([st.lat, st.lon], {draggable:true, zIndexOffset:900, icon:JourneyViewer.houseIcon('stay')});
    m.on('dragend', () => { const ll = m.getLatLng(); st.lat = +ll.lat.toFixed(5); st.lon = +ll.lng.toFixed(5); save(); });
    m.bindTooltip(esc(st.name || 'Stay'), {direction:'top'}); drawn.push(m.addTo(map));
  }
  for (const h of S.homes) {
    drawn.push(L.circle([h.lat, h.lon], {radius:(h.radius_km || 1.5) * 1000, color:'#e0457b', weight:1.5, fillOpacity:.08, dashArray:'4 4', interactive:false}).addTo(map));
    drawn.push(L.marker([h.lat, h.lon], {icon:JourneyViewer.houseIcon('home'), title:'Home (kept private)'}).addTo(map));
  }
  for (const r of S.routes) JourneyViewer.routeLayers(r, css(r.direction === 'back' ? '--accent2' : '--accent')).forEach(l => drawn.push(l.addTo(map)));
  if (mode && mode.kind === 'route' && mode.points.length) drawn.push(L.polyline(mode.points, {color:'#e0457b', dashArray:'4 6'}).addTo(map));
  if (fit && bounds.length) map.fitBounds(bounds, {padding:[60, 60], maxZoom:12});
}

/* ------------------------------------------------------------ click-on-map modes */
let mode = null;
function startMode(m, text, done) {
  mode = m; $('hint').classList.remove('hidden'); $('hintText').textContent = text;
  $('hintDone').classList.toggle('hidden', !done); $('smap').classList.add('placing');
}
function endMode() { mode = null; $('hint').classList.add('hidden'); $('smap').classList.remove('placing'); drawMap(); }
$('hintCancel').onclick = endMode;
$('hintDone').onclick = () => { if (mode && mode.kind === 'route') finishRoute(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && mode) endMode(); });
map.on('click', e => { if (mode) handlePoint(+e.latlng.lat.toFixed(5), +e.latlng.lng.toFixed(5)); });
function handlePoint(lat, lon, name) {
  if (mode.kind === 'place') return finishPlace(null, lat, lon, name);
  if (mode.kind === 'move') { mode.item.lat = lat; mode.item.lon = lon; save(); endMode(); renderAll(); return; }
  if (mode.kind === 'moment') { S.moments.push({id:uid(), icon:'star', lat, lon, title:'', when:'', note:''}); save(); endMode(); showTab('extras'); renderExtras(true); return; }
  if (mode.kind === 'stay') { S.stays.push({id:uid(), name:name || '', lat, lon, start:'', end:'', nights:''}); save(); endMode(); showTab('extras'); renderExtras(true); return; }
  if (mode.kind === 'home') { S.homes.push({id:uid(), name:'Home', lat, lon, radius_km:1.5}); save(); endMode(); renderAll(); toast('Photos within 1.5 km of home will never be pinned there.'); return; }
  if (mode.kind === 'route') { mode.points.push([lat, lon]); $('hintText').textContent = `Route: ${mode.points.length} point${mode.points.length === 1 ? '' : 's'}. Keep clicking (or searching) along the way, then Finish.`; drawMap(); map.panTo([lat, lon]); }
}

/* ------------------------------------------------------------ place search
   Uses the free Photon geocoder (OpenStreetMap data). Fair use only: requests are
   debounced and limited. To use a paid geocoder later, change GEOCODER and toResult(). */
const GEOCODER = 'https://photon.komoot.io/api/';
const toResult = f => {
  const p = f.properties || {}, [lon, lat] = f.geometry.coordinates;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const main = p.name || street || p.city || p.county || p.state || p.country || 'Unnamed place';
  const sub = [p.name && street, p.city !== main && p.city, p.state !== main && p.state, p.country !== main && p.country].filter(Boolean).join(', ');
  const zoom = {house:17, street:16, district:14, locality:14, city:12, county:10, state:7, country:5}[p.type] || 15;
  return {lat:+lat.toFixed(5), lon:+lon.toFixed(5), main, sub, zoom, extent:p.extent};
};
let searchT, searchSeq = 0, results = [], searchMark = null;
const sIn = $('searchIn'), sRes = $('searchRes');
async function runSearch(q) {
  const seq = ++searchSeq, c = map.getCenter();
  sRes.innerHTML = '<div class="sr-note">Searching…</div>'; sRes.classList.remove('hidden');
  try {
    const r = await fetch(`${GEOCODER}?q=${encodeURIComponent(q)}&limit=6&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}`);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json(); if (seq !== searchSeq) return;
    results = (d.features || []).map(toResult);
    sRes.innerHTML = results.length ? results.map((x, i) => `<button data-i="${i}"><b>${esc(x.main)}</b><span>${esc(x.sub)}</span></button>`).join('')
      : '<div class="sr-note">No matches. Try adding a city or state.</div>';
    sRes.querySelectorAll('button').forEach(b => b.onclick = () => pickResult(results[+b.dataset.i]));
  } catch (e) { if (seq === searchSeq) sRes.innerHTML = '<div class="sr-note">Search isn\'t available right now. You can still click the map.</div>'; }
}
function pickResult(x) {
  sRes.classList.add('hidden'); sIn.value = x.main; sIn.blur();
  if (searchMark) { map.removeLayer(searchMark); searchMark = null; }
  if (x.extent && x.zoom < 14) map.fitBounds([[x.extent[1], x.extent[0]], [x.extent[3], x.extent[2]]]); else map.setView([x.lat, x.lon], x.zoom);
  if (mode) return handlePoint(x.lat, x.lon, x.main);
  searchMark = L.circleMarker([x.lat, x.lon], {radius:9, color:'#e0457b', weight:3, fillOpacity:.25}).addTo(map).bindTooltip(esc(x.main), {permanent:true, direction:'top', offset:[0, -8]});
  setTimeout(() => { if (searchMark) { map.removeLayer(searchMark); searchMark = null; } }, 8000);
}
sIn.addEventListener('input', () => {
  clearTimeout(searchT); const q = sIn.value.trim();
  if (q.length < 3) { sRes.classList.add('hidden'); return; }
  searchT = setTimeout(() => runSearch(q), 450);
});
sIn.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchT); const q = sIn.value.trim(); if (!q) return;
    if (results.length && !sRes.classList.contains('hidden') && sRes.querySelector('button')) pickResult(results[0]); else runSearch(q); }
  if (e.key === 'Escape') { sRes.classList.add('hidden'); sIn.blur(); }
});
document.addEventListener('click', e => { if (!e.target.closest('#search')) sRes.classList.add('hidden'); });

/* ------------------------------------------------------------ tabs */
function showTab(t) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t));
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));

/* ------------------------------------------------------------ import */
let heicReady = null;
const loadHeic = () => heicReady || (heicReady = new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = 'vendor/heic2any.min.js'; s.onload = res; s.onerror = () => rej(new Error('HEIC converter missing')); document.head.append(s); }));

async function decodeImage(blob, name) {
  let b = blob;
  if (/\.(heic|heif)$/i.test(name) || /heic|heif/i.test(blob.type)) {
    try { const bm = await createImageBitmap(blob); return bm; } catch (e) { /* browser can't read HEIC itself */ }
    await loadHeic();
    const out = await heic2any({blob, toType:'image/jpeg', quality:.88});
    b = Array.isArray(out) ? out[0] : out;
  }
  return createImageBitmap(b, {imageOrientation:'from-image'});
}
function toJpeg(bm, max, q) {
  const r = Math.min(1, max / Math.max(bm.width, bm.height));
  const w = Math.max(1, Math.round(bm.width * r)), h = Math.max(1, Math.round(bm.height * r));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bm, 0, 0, w, h);
  return new Promise(res => c.toBlob(res, 'image/jpeg', q));
}
function exifTime(raw, off) {
  if (!raw) return null;
  const m = String(raw).match(/(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):(\d\d)/);
  if (!m) return raw instanceof Date ? Math.round(raw.getTime() / 1000) : null;
  if (off && /^[+-]\d\d:\d\d$/.test(off)) return Math.round(Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${off}`) / 1000);
  return Math.round(new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() / 1000);   // this computer's time zone
}
function findSidecar(jsons, name) {
  if (jsons.has(name + '.json')) return jsons.get(name + '.json');
  const stem = name.replace(/\.[^.]+$/, '');
  for (const [k, v] of jsons) if (k.startsWith(name.slice(0, 46)) || k.startsWith(stem + '.')) return v;
  return null;
}


/* Read date and GPS. If the normal reader finds nothing (some HEIC files), look for the
   EXIF block inside the file ourselves and read that. */
const EXOPT = {gps:true, tiff:true, exif:true, reviveValues:false, translateValues:false, xmp:false, icc:false, iptc:false};
async function readMeta(blob) {
  let ex = null;
  try { ex = await exifr.parse(blob, EXOPT); } catch (e) { /* fall through */ }
  if (ex && (typeof ex.latitude === 'number' || ex.DateTimeOriginal || ex.CreateDate)) return ex;
  try {
    const buf = new Uint8Array(await blob.slice(0, Math.min(blob.size, 4 << 20)).arrayBuffer());
    for (let i = 0; i < buf.length - 10; i++) {
      if (buf[i] === 0x45 && buf[i + 1] === 0x78 && buf[i + 2] === 0x69 && buf[i + 3] === 0x66 && buf[i + 4] === 0 && buf[i + 5] === 0) {
        const t = i + 6;
        const ii = buf[t] === 0x49 && buf[t + 1] === 0x49 && buf[t + 2] === 0x2a, mm = buf[t] === 0x4d && buf[t + 1] === 0x4d && buf[t + 3] === 0x2a;
        if (!ii && !mm) continue;
        const tiff = buf.slice(t);
        const r = await exifr.parse(tiff, EXOPT).catch(() => null);
        if (r) return Object.assign(ex || {}, r);
      }
    }
  } catch (e) { /* no metadata */ }
  return ex;
}

/* Collect {name, size, blob(), json()} entries from files, folders and zips. */
async function collect(files) {
  const items = [], jsonByFolder = new Map();
  const addJson = (folder, name, getText) => { if (!jsonByFolder.has(folder)) jsonByFolder.set(folder, new Map()); jsonByFolder.get(folder).set(name, getText); };
  for (const f of files) {
    const path = f.relPath || f.webkitRelativePath || f.name, folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (/\.zip$/i.test(f.name)) {
      const zip = await JSZip.loadAsync(f);
      zip.forEach((p, e) => {
        if (e.dir || p.startsWith('__MACOSX')) return;
        const name = p.split('/').pop(), fol = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
        if (/\.json$/i.test(name)) addJson('zip:' + f.name + ':' + fol, name, () => e.async('string'));
        else if (IMG.test(name) || VID.test(name)) items.push({name, size:e._data ? e._data.uncompressedSize : 0, folder:'zip:' + f.name + ':' + fol, blob:() => e.async('blob')});
      });
    } else if (/\.json$/i.test(f.name)) addJson(folder, f.name, () => f.text());
    else if (IMG.test(f.name) || VID.test(f.name) || /^image\//.test(f.type)) items.push({name:f.name, size:f.size, folder, blob:async () => f});
  }
  for (const it of items) { const js = jsonByFolder.get(it.folder); it.side = js ? findSidecar(js, it.name) : null; }
  return items;
}

async function importFiles(files) {
  if (!files.length) return;
  $('importing').classList.remove('hidden'); $('bar').style.width = '0%'; $('importNote').textContent = 'Reading files…';
  let items;
  try { items = await collect(files); } catch (e) { toast('Could not open that file: ' + e.message); $('importing').classList.add('hidden'); return; }
  const seen = new Set(photos().map(p => p.name + '|' + p.size));
  let added = 0, videos = 0, failed = 0, dupes = 0, done = 0;
  const report = [];
  const queue = items.slice();
  const worker = async () => {
    while (queue.length) {
      const it = queue.shift();
      try {
        if (VID.test(it.name)) { videos++; continue; }
        if (seen.has(it.name + '|' + it.size)) { dupes++; continue; }
        const blob = await it.blob();
        let t = null, lat = null, lon = null, ex = null;
        const rep = {name:it.name, type:blob.type || (it.name.split('.').pop() || '?').toUpperCase(), kb:Math.round((blob.size || 0) / 1024)};
        report.push(rep);
        try {
          ex = await readMeta(blob);
          if (ex) {
            t = exifTime(ex.DateTimeOriginal || ex.CreateDate || ex.DateTime || ex.ModifyDate, ex.OffsetTimeOriginal || ex.OffsetTime);
            if (typeof ex.latitude === 'number' && !(Math.abs(ex.latitude) < 1e-6 && Math.abs(ex.longitude) < 1e-6)) { lat = ex.latitude; lon = ex.longitude; }
          }
        } catch (e) { /* no metadata */ }
        rep.details = !!ex; rep.date = t != null; rep.camera = !!(ex && (ex.Make || ex.Model));
        rep.gpsTags = !!(ex && (ex.GPSLatitude != null || typeof ex.latitude === 'number')); rep.gps = lat != null;
        if (it.side) {
          try { const d = JSON.parse(await it.side());
            const ts = (d.photoTakenTime || {}).timestamp; if (ts) t = +ts;
            for (const g of [d.geoData, d.geoDataExif]) if (g && (g.latitude || g.longitude)) { lat = +g.latitude; lon = +g.longitude; break; }
          } catch (e) { /* ignore */ }
        }
        if (t == null && it.lastModified) t = Math.round(it.lastModified / 1000);
        const bm = await decodeImage(blob, it.name);
        const id = uid();
        await DB.put('blobs', id + '/f', await toJpeg(bm, 1600, .82));
        await DB.put('blobs', id + '/t', await toJpeg(bm, 360, .72));
        bm.close && bm.close();
        S.photos[id] = {id, name:it.name, size:it.size, t, lat, lon, pin:null};
        rep.gps = lat != null; rep.sidecar = !!it.side;
        seen.add(it.name + '|' + it.size); added++;
      } catch (e) { failed++; console.warn('Skipped', it.name, e); }
      finally {
        done++; $('bar').style.width = Math.round(done / items.length * 100) + '%';
        $('importNote').textContent = `Adding photos… ${done} of ${items.length}`;
        if (done % 12 === 0) { renderPhotos(); save(); }
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  save(); renderAll();
  const bits = [`Added ${added} photo${added === 1 ? '' : 's'}`];
  if (dupes) bits.push(`${dupes} already here`); if (videos) bits.push(`${videos} video${videos === 1 ? '' : 's'} skipped`); if (failed) bits.push(`${failed} couldn't be read`);
  const nGps = report.filter(r => r.gps).length;
  bits.push(`${nGps} with a location`);
  $('importNote').innerHTML = esc(bits.join(' · ')) + '. <button class="linkbtn inline" id="whatCame">What came through?</button>';
  lastReport = report;
  $('whatCame').onclick = showReport;
  const fresh = photos().slice(-added), withLoc = fresh.filter(p => p.lat != null).length;
  if (added && withLoc) {
    const placed = autoPlace(true), rest = added - withLoc;
    toast(`${placed} photo${placed === 1 ? '' : 's'} placed on the map by their location.` + (rest ? ` ${rest} had no location: select them below, tap "Put on the map" and search for the place.` : ' Rename the places in the Places tab.'), 8000);
    if (!rest) showTab('places');
  }
  else if (added >= 3 && !withLoc && IS_IOS) toast('These came in without locations. Next time, tap Options at the top of the photo picker and turn Location on. For now, select a day below and search for the place.', 9000);
  else if (added >= 3 && !withLoc) toast('These came in without locations, so place them by day: select a day below, tap "Put on the map", and search for the place.', 8000);
}

/* file pickers and drag-and-drop (folders included) */
$('pickFiles').onclick = () => $('fileIn').click();
$('pickLibrary').onclick = () => $('libraryIn').click();
$('pickZip').onclick = () => $('zipIn').click();
['libraryIn', 'zipIn'].forEach(id => $(id).onchange = e => { importFiles([...e.target.files]); e.target.value = ''; });
const UA = navigator.userAgent;
const IS_IOS = /iPhone|iPad|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const IS_ANDROID = /Android/.test(UA);
const IS_PHONE = IS_IOS || IS_ANDROID || matchMedia('(pointer:coarse) and (max-width:820px)').matches;
document.documentElement.classList.add(IS_PHONE ? 'is-phone' : 'is-desk');
if (IS_IOS) document.documentElement.classList.add('is-ios');
else if (IS_ANDROID) document.documentElement.classList.add('is-android');
$('pickFolder').onclick = () => $('folderIn').click();
$('fileIn').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
$('folderIn').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
const drop = $('drop');
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); }));
document.addEventListener('drop', async e => {
  e.preventDefault(); showTab('photos');
  const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) return importFiles([...e.dataTransfer.files]);
  const out = [];
  const walk = (entry, prefix) => new Promise(res => {
    if (entry.isFile) entry.file(f => { f.relPath = prefix + f.name; out.push(f); res(); }, () => res());
    else { const r = entry.createReader(); const all = [];
      const read = () => r.readEntries(async ents => { if (!ents.length) { for (const en of all) await walk(en, prefix + entry.name + '/'); res(); } else { all.push(...ents); read(); } }, () => res()); read(); }
  });
  for (const en of entries) await walk(en, '');
  importFiles(out);
});

/* ------------------------------------------------------------ auto place GPS photos */
$('autoBtn').onclick = () => autoPlace(false);
function autoPlace(quiet) {
  const todo = photos().filter(p => !p.pin && hasLoc(p)).sort((a, b) => (a.t || 0) - (b.t || 0));
  if (!todo.length) return quiet ? 0 : toast(photos().length ? 'No unplaced photos with a location. Place the rest by hand below.' : 'Add some photos first.');
  let made = 0;
  for (const p of todo) {
    let pin = S.pins.find(x => km(x.lat, x.lon, p.lat, p.lon) <= 1.0);
    if (!pin) {
      pin = S.pins.find(x => x.gps && x._auto && km(x.lat, x.lon, p.lat, p.lon) <= 2.0);
      if (!pin) { pin = {id:uid(), name:'', lat:p.lat, lon:p.lon, gps:true, _auto:true, heart:'', badge:'', fav:[]}; S.pins.push(pin); made++; }
    }
    p.pin = pin.id;
    if (pin._auto) { const ph = photos().filter(x => x.pin === pin.id && x.lat != null);
      pin.lat = +(ph.reduce((a, x) => a + x.lat, 0) / ph.length).toFixed(5); pin.lon = +(ph.reduce((a, x) => a + x.lon, 0) / ph.length).toFixed(5); }
  }
  S.pins.forEach(p => { if (!p.name) { const ph = pinPhotos(p); p.name = ph[0] && ph[0].t ? 'Place on ' + new Date(ph[0].t * 1000).toLocaleDateString(undefined, {month:'short', day:'numeric'}) : 'New place'; } delete p._auto; });
  save(); renderAll(); drawMap(true);
  if (!quiet) toast(`${todo.length} photos placed${made ? `, ${made} new place${made === 1 ? '' : 's'}` : ''}. Rename them in the Places tab.`, 5000);
  return todo.length;
}

/* ------------------------------------------------------------ unplaced tray */
let sel = new Set(), lastClick = null;
async function renderPhotos() {
  const all = photos();
  $('sAll').textContent = all.length;
  $('sGps').textContent = all.filter(hasLoc).length;
  const wait = all.filter(p => !p.pin).sort((a, b) => (a.t || 0) - (b.t || 0));
  $('sWait').textContent = wait.length;
  $('autoBtn').disabled = !wait.some(hasLoc);
  $('selAll').classList.toggle('hidden', !wait.length);
  $('clearAll').parentElement.classList.toggle('hidden', !all.length);
  const days = new Map();
  for (const p of wait) { const k = p.t ? dayKey(p.t) : 'none'; if (!days.has(k)) days.set(k, []); days.get(k).push(p); }
  const tray = $('tray');
  if (!wait.length) { tray.innerHTML = `<div class="empty">${all.length ? 'Every photo is on the map. Nice!' : 'Nothing yet. Drop photos above to begin.'}</div>`; }
  else {
    tray.innerHTML = [...days].map(([k, ps]) => `<div class="day">${esc(dayLabel(k))} <span>${ps.length}</span><button class="btn small" data-day="${k}">Select day</button></div>
      <div class="grid">${ps.map(p => `<div class="ph${sel.has(p.id) ? ' sel' : ''}" data-id="${p.id}" title="${esc(p.name)}"><img alt=""><span class="tm">${esc(timeLabel(p.t))}${hasLoc(p) ? ' &#x1F4CD;' : ''}</span></div>`).join('')}</div>`).join('');
    tray.querySelectorAll('.ph').forEach(async el => { el.querySelector('img').src = await blobUrl(el.dataset.id + '/t'); });
    tray.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { days.get(b.dataset.day).forEach(p => sel.add(p.id)); renderPhotos(); });
    const order = wait.map(p => p.id);
    tray.querySelectorAll('.ph').forEach(el => el.onclick = e => {
      const id = el.dataset.id;
      if (e.shiftKey && lastClick) { const a = order.indexOf(lastClick), b = order.indexOf(id); order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => sel.add(x)); }
      else sel.has(id) ? sel.delete(id) : sel.add(id);
      lastClick = id; renderSel(); el.classList.toggle('sel', sel.has(id));
      if (e.shiftKey) tray.querySelectorAll('.ph').forEach(x => x.classList.toggle('sel', sel.has(x.dataset.id)));
    });
  }
  renderSel();
}
function renderSel() {
  [...sel].forEach(id => { if (!S.photos[id] || S.photos[id].pin) sel.delete(id); });
  $('selbar').classList.toggle('hidden', !sel.size);
  $('selCount').textContent = `${sel.size} selected`;
}
$('selClear').onclick = () => { sel.clear(); renderPhotos(); };
$('selPlace').onclick = () => startMode({kind:'place', ids:[...sel]}, `Search for the place above, click the map where these ${sel.size} photos were taken, or click an existing pin to add them to it.`);
function finishPlace(pin, lat, lon, name) {
  const ids = mode.ids;
  if (!pin) { pin = {id:uid(), name:name || 'New place', lat, lon, gps:false, heart:'', badge:'', fav:[]}; S.pins.push(pin); }
  ids.forEach(id => { if (S.photos[id]) S.photos[id].pin = pin.id; });
  sel.clear(); endMode(); save(); openPin = pin.id; renderAll(); showTab('places'); scrollToCard(pin.id);
  setTimeout(() => { const i = document.querySelector(`.card[data-id="${pin.id}"] input[data-k="name"]`); if (i && pin.name === 'New place') { i.focus(); i.select(); } }, 50);
}



/* ------------------------------------------------------------ "What came through?" report */
let lastReport = [];
const VERSION = ((document.querySelector('script[src*="studio.js"]') || {}).src || '').split('v=')[1] || 'dev';
function showReport() {
  const r = lastReport, n = r.length;
  const c = k => r.filter(x => x[k]).length;
  const types = [...new Set(r.map(x => x.type))].join(', ');
  const miss = r.filter(x => !x.gps), m = miss.length;
  const lead = n && m && m < n ? `${n - m} of ${n} photos came with a location. For the other ${m}: ` : '';
  let verdict;
  if (!n) verdict = 'No photos were read in the last import.';
  else if (!m) verdict = 'Every photo came with its location. 👍';
  else if (miss.some(x => x.gpsTags)) verdict = lead + 'some location data came through but could not be read. Please send a screenshot of this to the Studio\'s maker.';
  else if (miss.every(x => !x.details)) verdict = lead + `the photos had no details at all (no date, camera or location). The ${IS_IOS ? 'iPhone' : IS_ANDROID ? 'phone' : 'device'} removed them before the Studio got the files.` + (IS_IOS ? ' In the photo picker, tap Options and make sure Location is on, then pick from Photos (not Files).' : '');
  else verdict = lead + `the photos arrived with their ${miss.some(x => x.date) ? 'date' : 'details'} but no location. Either the location was removed when they were picked, or the photos never had one (camera location turned off, or saved from a message, social app or Google Photos download).` + (IS_IOS ? ' To check, open one in the Photos app and swipe up: if no map appears, the photo itself has no location.' : '') + (IS_ANDROID ? ' Android removes locations from photos picked in a browser, so place these by searching.' : '');
  $('reportBody').innerHTML = `<p class="verdict">${esc(verdict)}</p>
    <p class="note">${n} photo${n === 1 ? '' : 's'} · types: ${esc(types)} · with details ${c('details')} · with date ${c('date')} · with location ${c('gps')} · Studio version ${esc(VERSION)} · ${esc(IS_IOS ? 'iPhone/iPad' : IS_ANDROID ? 'Android' : 'computer')}</p>
    <div class="rtable"><table><tr><th>Photo</th><th>Type</th><th>Details</th><th>Date</th><th>Location</th></tr>
    ${r.slice(0, 40).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.type)}</td><td>${x.details ? '✔' : '—'}</td><td>${x.date ? '✔' : '—'}</td><td>${x.gps ? '✔' : x.gpsTags ? '?' : '—'}</td></tr>`).join('')}</table></div>`;
  $('report').classList.remove('hidden');
}

/* ------------------------------------------------------------ deleting photos */
async function deletePhotos(ids) {
  ids = ids.filter(id => S.photos[id]); if (!ids.length) return false;
  const gone = new Set(ids);
  const emptied = S.pins.filter(pin => { const ph = pinPhotos(pin); return ph.length && ph.every(p => gone.has(p.id)); });
  const msg = `Delete ${ids.length} photo${ids.length === 1 ? '' : 's'} from this map?` +
    (emptied.length ? `\n\n${emptied.length === 1 ? `"${emptied[0].name}" will` : `${emptied.length} places will`} have no photos left and will be removed too.` : '') +
    `\n\nThe originals stay on your ${IS_PHONE ? 'phone' : 'computer'}; this only removes them from the Studio.`;
  if (!confirm(msg)) return false;
  for (const id of ids) {
    delete S.photos[id]; sel.delete(id);
    for (const v of ['f', 't']) { const k = id + '/' + v; if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); } await DB.del('blobs', k); }
  }
  S.pins.forEach(pin => { pin.fav = (pin.fav || []).filter(x => !gone.has(x)); });
  S.pins = S.pins.filter(pin => !emptied.includes(pin));
  save(); renderAll();
  toast(`Deleted ${ids.length} photo${ids.length === 1 ? '' : 's'}${emptied.length ? ` and ${emptied.length} empty place${emptied.length === 1 ? '' : 's'}` : ''}.`);
  return true;
}
$('selDelete').onclick = () => deletePhotos([...sel]);
$('selAll').onclick = () => { photos().filter(p => !p.pin).forEach(p => sel.add(p.id)); renderPhotos(); };
$('clearAll').onclick = () => newProject();

/* ------------------------------------------------------------ places */
const heartOptions = () => [['', 'No heart'], ['heart', 'Heart'],
  ...[['wine', 'wine glass'], ['dine', 'fork & knife'], ['wheel', 'Ferris wheel'], ['mountain', 'mountains'], ['beach', 'beach'], ['pony', 'horseshoe'], ['ring', 'engagement ring']].map(([k, l]) => [k, 'Heart · ' + l]),
  ...Object.entries(LIFE_EVENTS).map(([k, e]) => [k, 'Heart · ' + e.label.toLowerCase()])];
const heartSvg = k => { const t = HEART_THEMES[k === 'heart' ? 'heart' : k] || HEART_THEMES.heart; return `<svg viewBox="0 0 24 24"><path fill="${t.col}" d="${HP}"/>${t.inner}</svg>`; };
function scrollToCard(id) { setTimeout(() => { const c = document.querySelector(`.card[data-id="${id}"]`); if (c) c.scrollIntoView({block:'start', behavior:'smooth'}); }, 30); }
async function renderPlaces() {
  const list = $('placeList');
  if (!S.pins.length) { list.innerHTML = '<div class="empty">No places yet. Add photos in step 1 and put them on the map.</div>'; return; }
  const pins = S.pins.slice().sort((a, b) => ((pinPhotos(a)[0] || {}).t || 0) - ((pinPhotos(b)[0] || {}).t || 0));
  list.innerHTML = pins.map(pin => {
    const ph = pinPhotos(pin), open = openPin === pin.id;
    const th = HEART_THEMES[pin.heart] ;
    return `<div class="card${open ? ' open' : ''}" data-id="${pin.id}">
      <div class="head"><img alt="" data-cover="${ph[0] ? ph[0].id : ''}"><div><b>${pin.heart && th ? `<span class="heartmark"><svg viewBox="0 0 24 24"><path fill="${th.col}" d="${HP}"/></svg></span> ` : ''}${esc(pin.name || 'Unnamed place')}</b>
        <span>${ph.length} photo${ph.length === 1 ? '' : 's'}${ph[0] && ph[0].t ? ' · ' + esc(new Date(ph[0].t * 1000).toLocaleDateString()) : ''}${pin.gps ? ' · from photo GPS' : ''}</span></div></div>
      ${open ? `<div class="body">
        <label class="f">Name</label><input class="t" data-k="name" value="${esc(pin.name)}" placeholder="e.g. Golden Gate Bridge">
        <label class="f">Heart <span style="font-weight:400">${esc((heartOptions().find(([k]) => k === (pin.heart || '')) || [, ''])[1])}</span></label>
        <div class="iconpick" data-pick="heart">${heartOptions().map(([k, l]) => `<button type="button" data-v="${k}" title="${esc(l)}" class="${(pin.heart || '') === k ? 'on' : ''}">${k ? heartSvg(k) : '<span class="none">none</span>'}</button>`).join('')}</div>
        <div class="${pin.heart ? '' : 'hidden'}"><label class="f">Heart caption</label><input class="t" data-k="badge" value="${esc(pin.badge || '')}" placeholder="e.g. Our first date ♥"></div>
        <label class="f">Photos <span style="font-weight:400">&#9733; show first &middot; &#x21A9; back to Still to place &middot; &#x1F5D1; delete</span></label>
        <div class="grid">${ph.map(p => `<div class="ph" data-id="${p.id}"><img alt=""><button class="star${(pin.fav || []).includes(p.id) ? ' on' : ''}" title="Show first">&#9733;</button><button class="x" title="Take off this place (back to Still to place)">&#x21A9;</button><button class="del" title="Delete this photo">&#x1F5D1;</button></div>`).join('')}</div>
        <div class="actions"><button class="btn small" data-a="zoom">Show on map</button><button class="btn small" data-a="move">Move pin</button><button class="btn small danger" data-a="del">Remove place</button></div>
      </div>` : ''}</div>`;
  }).join('');
  list.querySelectorAll('img[data-cover]').forEach(async i => { if (i.dataset.cover) i.src = await blobUrl(i.dataset.cover + '/t'); });
  list.querySelectorAll('.card').forEach(card => {
    const pin = S.pins.find(p => p.id === card.dataset.id);
    card.querySelector('.head').onclick = () => { openPin = openPin === pin.id ? null : pin.id; renderPlaces(); if (openPin) map.setView([pin.lat, pin.lon], Math.max(map.getZoom(), 10)); };
    card.querySelectorAll('[data-k]').forEach(inp => inp.oninput = inp.onchange = () => {
      pin[inp.dataset.k] = inp.value; save(); drawMap();
      if (inp.dataset.k === 'heart') renderPlaces();
      else if (inp.dataset.k === 'name') card.querySelector('.head b').lastChild.textContent = inp.value || 'Unnamed place';
    });
    card.querySelectorAll('[data-pick="heart"] button').forEach(b => b.onclick = () => { pin.heart = b.dataset.v; save(); drawMap(); renderPlaces(); });
    card.querySelectorAll('.ph').forEach(async el => {
      el.querySelector('img').src = await blobUrl(el.dataset.id + '/t');
      el.querySelector('.star').onclick = ev => { ev.stopPropagation(); pin.fav = pin.fav || []; const i = pin.fav.indexOf(el.dataset.id);
        i >= 0 ? pin.fav.splice(i, 1) : pin.fav.push(el.dataset.id); ev.target.classList.toggle('on', i < 0); save(); };
      el.querySelector('.del').onclick = ev => { ev.stopPropagation(); deletePhotos([el.dataset.id]); };
      el.querySelector('.x').onclick = ev => { ev.stopPropagation(); S.photos[el.dataset.id].pin = null; pin.fav = (pin.fav || []).filter(x => x !== el.dataset.id); save(); renderAll(); };
    });
    card.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      if (b.dataset.a === 'zoom') map.setView([pin.lat, pin.lon], 13);
      if (b.dataset.a === 'move') startMode({kind:'move', item:pin}, `Search above or click the new spot for "${pin.name}". (You can also drag pins.)`);
      if (b.dataset.a === 'del' && confirm(`Remove "${pin.name}"? Its photos go back to "Still to place".`)) {
        photos().forEach(p => { if (p.pin === pin.id) p.pin = null; }); S.pins = S.pins.filter(x => x !== pin); save(); renderAll(); }
    });
  });
}

/* ------------------------------------------------------------ extras */
const momentNames = Object.assign({'car-alert':'Car trouble', star:'Star', ring:'Engagement', camera:'Camera', flag:'Flag'}, Object.fromEntries(Object.entries(LIFE_EVENTS).map(([k, e]) => [k, e.label])));
function renderExtras(openLast) {
  const field = (o, k, label, ph, type) => `<label class="f">${label}</label><input class="t" data-k="${k}" type="${type || 'text'}" value="${esc(o[k] || '')}" placeholder="${esc(ph || '')}">`;
  $('momentList').innerHTML = S.moments.map((m, i) => `<div class="card open" data-kind="moments" data-id="${m.id}"><div class="body" style="border:0;padding-top:10px">
    <label class="f">Icon <span style="font-weight:400">${esc(momentNames[m.icon] || m.icon)}</span></label>
    <div class="iconpick" data-pick="icon">${Object.keys(MOMENT_ICONS).map(k => `<button type="button" data-v="${k}" title="${esc(momentNames[k] || k)}" class="${m.icon === k ? 'on' : ''}">${MOMENT_ICONS[k]}</button>`).join('')}</div>
    ${field(m, 'when', 'When', 'e.g. June 2023')}
    ${field(m, 'title', 'What happened', 'e.g. Ava was born!')}${field(m, 'note', 'Note (optional)', 'Funny now.')}
    <div class="actions"><button class="btn small" data-a="move">Move</button><button class="btn small danger" data-a="del">Remove</button></div></div></div>`).join('');
  $('stayList').innerHTML = S.stays.map(s => `<div class="card open" data-kind="stays" data-id="${s.id}"><div class="body" style="border:0;padding-top:10px">
    ${field(s, 'name', 'Name', 'Lake cabin')}
    <div class="row"><div>${field(s, 'start', 'Arrived', '', 'date')}</div><div>${field(s, 'end', 'Left', '', 'date')}</div></div>
    <label class="f">Photo of the place (your own)</label><div class="row"><button class="btn small" data-a="photo">${s.photo ? 'Change photo' : 'Choose photo'}</button>${s.photo ? '<img data-stay style="max-width:90px;border-radius:6px;flex:none">' : ''}</div>
    <div class="actions"><button class="btn small" data-a="move">Move</button><button class="btn small danger" data-a="del">Remove</button></div></div></div>`).join('');
  $('routeList').innerHTML = S.routes.map(r => `<div class="card open" data-kind="routes" data-id="${r.id}"><div class="body" style="border:0;padding-top:10px">
    ${field(r, 'name', 'Name', 'Drive to the coast')}
    <div class="row"><div><label class="f">By</label><select class="t" data-k="mode">${['drive', 'flight', 'cruise', 'train'].map(k => `<option value="${k}"${r.mode === k ? ' selected' : ''}>${{drive:'Car', flight:'Plane', cruise:'Ship', train:'Train'}[k]}</option>`).join('')}</select></div>
    <div><label class="f">Direction</label><select class="t" data-k="direction"><option value="out"${r.direction !== 'back' ? ' selected' : ''}>Going</option><option value="back"${r.direction === 'back' ? ' selected' : ''}>Coming home</option></select></div></div>
    <div class="note">${r.points.length} points</div>
    <div class="actions"><button class="btn small danger" data-a="del">Remove</button></div></div></div>`).join('');
  document.querySelectorAll('[data-kind]').forEach(card => {
    const arr = S[card.dataset.kind], o = arr.find(x => x.id === card.dataset.id);
    card.querySelectorAll('[data-k]').forEach(inp => inp.oninput = inp.onchange = () => {
      o[inp.dataset.k] = inp.value;
      if (card.dataset.kind === 'stays' && o.start && o.end) o.nights = Math.max(0, Math.round((Date.parse(o.end) - Date.parse(o.start)) / 864e5)) || '';
      save(); drawMap(); });
    card.querySelectorAll('[data-pick="icon"] button').forEach(b => b.onclick = () => { o.icon = b.dataset.v; save(); drawMap(); renderExtras(); });
    card.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      if (b.dataset.a === 'del') { S[card.dataset.kind] = arr.filter(x => x !== o); save(); renderExtras(); drawMap(); }
      if (b.dataset.a === 'move') startMode({kind:'move', item:o}, 'Click the new spot on the map.');
      if (b.dataset.a === 'photo') { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,.heic';
        inp.onchange = async () => { const f = inp.files[0]; if (!f) return; const bm = await decodeImage(f, f.name); const id = uid();
          await DB.put('blobs', id + '/f', await toJpeg(bm, 1280, .82)); await DB.put('blobs', id + '/t', await toJpeg(bm, 360, .72)); o.photo = id; save(); renderExtras(); };
        inp.click(); }
    });
    const im = card.querySelector('img[data-stay]'); if (im) blobUrl(o.photo + '/t').then(u => im.src = u);
  });
  if (openLast) { const all = document.querySelectorAll('#side [data-pane="extras"] .card'); const last = all[all.length - 1]; if (last) { last.scrollIntoView({block:'center'}); const i = last.querySelector('input'); if (i) i.focus(); } }
}
$('addMoment').onclick = () => startMode({kind:'moment'}, 'Search for the place above, or click where it happened.');
$('addStay').onclick = () => startMode({kind:'stay'}, 'Search for the address above, or click where you stayed.');
$('addRoute').onclick = () => startMode({kind:'route', points:[]}, 'Click (or search) the start of the route, then each stop along the way, then Finish.', true);
function finishRoute() {
  const pts = mode.points;
  if (pts.length < 2) return toast('Click at least two points for a route.');
  S.routes.push({id:uid(), name:'', mode:pts.length === 2 ? 'flight' : 'drive', direction:'out', points:pts});
  save(); endMode(); showTab('extras'); renderExtras(true);
}

/* ------------------------------------------------------------ style */
function renderStyle() {
  $('title').value = S.title; $('subtitle').value = S.subtitle; $('mapStyle').value = S.mapStyle; $('perPin').value = String(S.perPin); $('anim').checked = S.animations !== false;
  document.querySelectorAll('#looks button').forEach(b => b.classList.toggle('on', b.dataset.look === S.look));
  $('homeList').innerHTML = S.homes.map(h => `<div class="home-item" data-id="${h.id}"><b>${esc(h.name)}</b><select class="t" style="width:auto" data-k="radius_km">${[0.5, 1, 1.5, 3, 5].map(r => `<option value="${r}"${+h.radius_km === r ? ' selected' : ''}>${r} km</option>`).join('')}</select><button class="btn small danger">Remove</button></div>`).join('');
  $('homeList').querySelectorAll('.home-item').forEach(el => { const h = S.homes.find(x => x.id === el.dataset.id);
    el.querySelector('select').onchange = e => { h.radius_km = +e.target.value; save(); renderAll(); };
    el.querySelector('button').onclick = () => { S.homes = S.homes.filter(x => x !== h); save(); renderAll(); }; });
}
$('title').oninput = e => { S.title = e.target.value; save(); };
$('subtitle').oninput = e => { S.subtitle = e.target.value; save(); };
$('mapStyle').onchange = e => { S.mapStyle = e.target.value; save(); setBase(); };
$('perPin').onchange = e => { S.perPin = +e.target.value; save(); };
$('anim').onchange = e => { S.animations = e.target.checked; save(); };
document.querySelectorAll('#looks button').forEach(b => b.onclick = () => {
  S.look = b.dataset.look;
  if (S.look === 'light' && S.mapStyle === 'openfreemap-dark') S.mapStyle = 'openfreemap-positron';
  if (S.look !== 'light' && S.mapStyle === 'openfreemap-positron') S.mapStyle = 'openfreemap-dark';
  save(); renderStyle(); setBase(); drawMap(); });
$('addHome').onclick = () => startMode({kind:'home'}, 'Search for your address above, or click on your home. Photos taken nearby will never be pinned there.');

function renderAll() { renderPhotos(); renderPlaces(); renderExtras(); renderStyle(); drawMap(); }

/* ------------------------------------------------------------ build the map data (preview and export) */
function pickHighlights(pin) {
  const ph = pinPhotos(pin), n = S.perPin || ph.length;
  const fav = (pin.fav || []).map(id => ph.find(p => p.id === id)).filter(Boolean);
  const rest = ph.filter(p => !fav.includes(p));
  const k = Math.max(0, n - fav.length), pick = [];
  if (k >= rest.length) pick.push(...rest);
  else for (let i = 0; i < k; i++) pick.push(rest[Math.floor(i * rest.length / k)]);
  return [...fav, ...pick.sort((a, b) => (a.t || 0) - (b.t || 0))];
}
function buildData() {
  const places = S.pins.filter(p => pinPhotos(p).length).map((pin, i) => {
    const ph = pinPhotos(pin), ts = ph.map(p => p.t).filter(Boolean);
    return {id:i + 1, name:pin.name || 'Unnamed place', lat:pin.lat, lon:pin.lon, trip:'', count:ph.length,
      note:pin.gps ? 'Placed by photo location' : '', first:ts.length ? Math.min(...ts) : null, last:ts.length ? Math.max(...ts) : null,
      years:[...new Set(ts.map(t => new Date(t * 1000).getFullYear()))].sort(), gps:!!pin.gps,
      special:pin.heart ? (pin.heart === 'heart' ? 'heart' : 'heart-' + pin.heart) : null, badge:pin.heart ? (pin.badge || '') : '',
      hl:pickHighlights(pin).map(p => ({h:p.id, t:p.t}))};
  });
  const yr = d => d ? Number(String(d).slice(0, 4)) : undefined;
  return {generated:Math.round(Date.now() / 1000),
    view:{title:S.title || 'Our Journey', subtitle:S.subtitle, animations:S.animations !== false, map:{style:S.mapStyle}, theme:{preset:S.look}, homes:[], legend:true},
    places,
    routes:S.routes.map(r => ({name:r.name || (r.mode === 'flight' ? 'Flight' : 'Route'), mode:r.mode, direction:r.direction, points:r.points})),
    moments:S.moments.map(m => ({icon:m.icon, lat:m.lat, lon:m.lon, title:m.title || 'A moment', when:m.when, note:m.note})),
    stays:S.stays.map(s => ({name:s.name || 'Where we stayed', lat:s.lat, lon:s.lon, start:s.start, end:s.end, nights:s.nights, photo:s.photo || undefined})),
  };
}
const usedPhotoIds = d => [...new Set([...d.places.flatMap(p => p.hl.map(x => x.h)), ...d.stays.map(s => s.photo).filter(Boolean)])];

/* ------------------------------------------------------------ preview */
let pv = null;
$('previewBtn').onclick = async () => {
  if (!S.pins.length) return toast('Put some photos on the map first.');
  const d = buildData(), ids = usedPhotoIds(d), u = {};
  for (const id of ids) { u[id + '_t'] = await blobUrl(id + '/t'); u[id] = await blobUrl(id + '/f'); }
  $('preview').classList.remove('hidden');
  pv = JourneyViewer.mount($('jvroot'), d, {photoUrl:(h, thumb) => u[h + (thumb ? '_t' : '')] || ''});
};
$('previewBack').onclick = () => { if (pv) pv.destroy(); pv = null; $('preview').classList.add('hidden'); $('jvroot').className = ''; $('jvroot').removeAttribute('style'); };

/* ------------------------------------------------------------ export */
const F = window.JMS_FILES || {};
const safeJs = s => s.replace(/<\/script/gi, '<\\/script');
const fileName = ext => (S.title || 'our-journey').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + ext;
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
const blobToDataUrl = b => new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
async function exportSingle() {
  if (!F['viewer.js']) return toast('Export files are missing from this copy of the Studio.');
  const d = buildData(), ids = usedPhotoIds(d), P = {};
  let i = 0;
  for (const id of ids) { P[id] = await blobToDataUrl(await DB.get('blobs', id + '/f')); P[id + '_t'] = await blobToDataUrl(await DB.get('blobs', id + '/t')); $('saveState').textContent = `Preparing photos ${++i}/${ids.length}…`; }
  const css = ['vendor/leaflet.css', 'vendor/MarkerCluster.css', 'vendor/maplibre-gl.css', 'viewer.css'].map(k => F[k] || '').join('\n');
  const js = ['vendor/leaflet.js', 'vendor/leaflet.markercluster.js', 'vendor/maplibre-gl.js', 'vendor/leaflet-maplibre-gl.js', 'icons.js'].map(k => `<script>${safeJs(F[k] || '')}</script>`).join('\n');
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(d.view.title)}</title>
<style>${css}\nhtml,body{margin:0;height:100%}#journey{position:fixed;inset:0}</style></head><body><div id="journey"></div>
${js}
<script>window.JOURNEY_DATA=${safeJs(JSON.stringify(d))};window.JOURNEY_PHOTOS=${safeJs(JSON.stringify(P))};</script>
<script>${safeJs(F['viewer.js'])}</script></body></html>`;
  const blob = new Blob([html], {type:'text/html'});
  download(blob, fileName('.html'));
  $('saveState').textContent = 'Saved on this device';
  toast(`Downloaded ${fileName('.html')} (${(blob.size / 1048576).toFixed(1)} MB). Double-click it to open your map.`, 6000);
}
async function exportZip() {
  if (!F['viewer.js']) return toast('Export files are missing from this copy of the Studio.');
  const d = buildData(), ids = usedPhotoIds(d), zip = new JSZip(), root = zip.folder(fileName(''));
  for (const [k, v] of Object.entries(F)) if (k !== 'map.html') root.file(k, v);
  root.file('index.html', F['map.html']); root.file('data.js', 'window.JOURNEY_DATA=' + JSON.stringify(d) + ';');
  for (const id of ids) { root.file(`photos/${id}.jpg`, await DB.get('blobs', id + '/f')); root.file(`photos/${id}_t.jpg`, await DB.get('blobs', id + '/t')); }
  root.file('README.txt', 'Your journey map\n\nOpen index.html to see it (double-click works).\nTo put it online, upload this whole folder to any web host (for example Netlify Drop, GitHub Pages or Cloudflare Pages).\n\nMap data: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors. Libraries: see licenses/.\n');
  const blob = await zip.generateAsync({type:'blob'}, m => { $('saveState').textContent = `Packing ${Math.round(m.percent)}%…`; });
  download(blob, fileName('.zip')); $('saveState').textContent = 'Saved on this device';
  toast(`Downloaded ${fileName('.zip')}. Unzip it and open index.html.`, 6000);
}

/* ------------------------------------------------------------ project file */
async function buildProject(progress) {
  const zip = new JSZip(); zip.file('project.json', JSON.stringify(S));
  const ids = [...new Set([...Object.keys(S.photos), ...S.stays.map(s => s.photo).filter(Boolean)])];
  let i = 0;
  for (const id of ids) {
    for (const v of ['f', 't']) { const b = await DB.get('blobs', id + '/' + v); if (b) zip.file(`images/${id}_${v}.jpg`, b); }
    if (progress) progress(`Gathering photos ${++i} of ${ids.length}…`);
  }
  // photos are already compressed JPEGs, so store them as-is (much faster on phones)
  return zip.generateAsync({type:'blob', compression:'STORE'}, m => progress && progress(`Packing ${Math.round(m.percent)}%…`));
}
async function saveProject() { download(await buildProject(), fileName('.journey')); }

/* Send my map: build the project file first, then open the phone's share menu with it attached.
   (Share menus need a fresh tap, so building and sharing are two taps.) */
let sendFile = null;
async function sendProject() {
  if (!photos().length) return toast('Add some photos first.');
  sendFile = null;
  $('sendBox').classList.remove('hidden'); $('sendReady').classList.add('hidden'); $('sendWork').classList.remove('hidden');
  const blob = await buildProject(msg => { $('sendWork').textContent = msg; });
  sendFile = new File([blob], fileName('.journey'), {type:'application/zip'});
  const mb = blob.size / 1048576;
  const canShare = !!(navigator.canShare && navigator.canShare({files:[sendFile]}));
  $('sendWork').classList.add('hidden'); $('sendReady').classList.remove('hidden');
  $('sendSize').textContent = `${sendFile.name} · ${mb < 1 ? '<1' : mb.toFixed(mb < 10 ? 1 : 0)} MB · ${photos().length} photos`;
  $('sendShare').classList.toggle('hidden', !canShare);
  $('sendHow').innerHTML = canShare
    ? `Tap <b>Send</b> and choose how: ${IS_IOS ? '<b>AirDrop</b>, <b>Messages</b> or <b>Mail</b>' : '<b>Messages</b>, <b>Gmail</b> or <b>Drive</b>'}.` + (mb > 20 ? ' It\'s large, so a text or AirDrop works better than email (most email stops at 20–25 MB).' : '')
    : `Tap <b>Download</b>, then attach the file from your ${IS_PHONE ? 'Files / Downloads' : 'Downloads folder'} to a text or email.` + (mb > 20 ? ' It\'s large, so a shared Google Drive, iCloud or Dropbox link works better than email attachments (most email stops at 20–25 MB).' : '');
}
$('sendShare').onclick = async () => {
  try { await navigator.share({files:[sendFile], title:S.title || 'Our journey map', text:'Here\'s my journey map project. Open it in Journey Map Studio with Project → Open project file.'}); $('sendBox').classList.add('hidden'); }
  catch (e) { if (e.name !== 'AbortError') toast('Sharing didn\'t work here. Use Download instead.'); }
};
$('sendDownload').onclick = () => { if (sendFile) download(sendFile, sendFile.name); };
$('sendBtn').onclick = sendProject;
$('sendClose').onclick = () => $('sendBox').classList.add('hidden');
async function openProject(file) {
  try {
    const zip = await JSZip.loadAsync(file); const st = JSON.parse(await zip.file('project.json').async('string'));
    await DB.clear('blobs'); urls.forEach(u => URL.revokeObjectURL(u)); urls.clear();
    const imgs = []; zip.folder('images').forEach((p, e) => imgs.push([p, e]));
    for (const [p, e] of imgs) { const m = p.match(/^(.+)_(f|t)\.jpg$/); if (m) await DB.put('blobs', m[1] + '/' + m[2], await e.async('blob')); }
    S = Object.assign(blank(), st); save(); setBase(); renderAll(); drawMap(true); toast('Project opened.');
  } catch (e) { toast('That does not look like a Journey Map project file.'); }
}
async function newProject() {
  const n = photos().length;
  if (!confirm(`Clear the whole project and start over?\n\nThis removes all ${n} photo${n === 1 ? '' : 's'}, places, moments and settings from the Studio. It can't be undone. Your original photos are not touched.\n\nTo keep a copy first, cancel and use Project → Save project file.`)) return;
  if (mode) endMode(); sel.clear(); openPin = null;
  await DB.clear('blobs'); urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); S = blank(); save(); setBase(); renderAll(); map.setView([39, -95], 4); showTab('photos'); toast('Project cleared.');
}

/* ------------------------------------------------------------ menus */
function menu(btn, list, handler) {
  $(btn).onclick = e => { e.stopPropagation(); const l = $(list), hid = l.classList.contains('hidden'); document.querySelectorAll('.menu .list').forEach(x => x.classList.add('hidden')); if (hid) l.classList.remove('hidden'); };
  $(list).querySelectorAll('button').forEach(b => b.onclick = () => { $(list).classList.add('hidden'); handler(b.dataset.act); });
}
document.addEventListener('click', () => document.querySelectorAll('.menu .list').forEach(x => x.classList.add('hidden')));
menu('exportBtn', 'exportMenu', act => { if (!S.pins.length) return toast('Put some photos on the map first.'); act === 'zip' ? exportZip() : exportSingle(); });
menu('projBtn', 'projMenu', act => {
  if (act === 'save') saveProject();
  if (act === 'send') sendProject();
  if (act === 'poster') location.href = 'poster.html';
  if (act === 'new') newProject();
  if (act === 'help') $('welcome').classList.remove('hidden');
  if (act === 'report') showReport();
  if (act === 'open') { const i = document.createElement('input'); i.type = 'file'; i.accept = '.journey,.zip'; i.onchange = () => i.files[0] && openProject(i.files[0]); i.click(); }
});

/* ------------------------------------------------------------ sample photos (try it without your own) */
let demoBusy = false;
async function makeDemo() {
  if (demoBusy) return;
  if (photos().some(p => p.name.startsWith('Golden_Gate_Bridge'))) return toast('The sample photos are already here.');
  demoBusy = true; toast('Making sample photos…', 2500);
  try {
  const spots = [['Golden Gate Bridge', 37.8199, -122.4783, '#f26b38', '#2b4c7e', true], ['Ferry Building', 37.7955, -122.3937, '#e9c46a', '#264653', true],
    ['Bixby Bridge', null, null, '#90be6d', '#1d3557', false], ['McWay Falls', null, null, '#43aa8b', '#0b3954', false], ['Anniversary dinner', null, null, '#f4a261', '#3d1f2b', false]];
  const base = new Date(2025, 5, 14, 9, 0).getTime() / 1000;
  let k = 0;
  for (const [label, lat, lon, c1, c2, gps] of spots) {
    for (let i = 0; i < 4; i++) {
      const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const g = c.getContext('2d');
      const gr = g.createLinearGradient(0, 0, 0, 800); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, 1200, 800);
      g.fillStyle = c2; for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(120 + j * 240 + i * 30, 520, 160, 50, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(40, 660, 560, 90); g.fillStyle = '#fff'; g.font = 'bold 44px sans-serif'; g.fillText(`${label} #${i + 1}`, 60, 720);
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82)); const bm = await createImageBitmap(blob); const id = uid();
      await DB.put('blobs', id + '/f', blob); await DB.put('blobs', id + '/t', await toJpeg(bm, 360, .72));
      S.photos[id] = {id, name:`${label.replace(/ /g, '_')}_${i + 1}.jpg`, size:blob.size, t:base + Math.floor(k / 4) * 86400 * .5 + i * 420, lat:gps ? lat + i * .0004 : null, lon:gps ? lon : null, pin:null};
    }
    k += 4;
  }
  S.title = 'Alex & Jordan'; S.subtitle = 'California coast · June 2025'; save(); renderAll();
  toast('Sample photos added. Try "Put photos with a location on the map", then place the rest by hand.', 6000);
  } finally { demoBusy = false; }
}

/* ------------------------------------------------------------ start */
(async () => {
  try { const st = await DB.get('state', 'current'); if (st) S = Object.assign(blank(), JSON.parse(st)); } catch (e) { /* fresh start */ }
  setBase(); renderAll(); drawMap(true);
  // ?open=<url of a .journey file>: open that project (e.g. the full sample map)
  const openUrl = new URLSearchParams(location.search).get('open');
  if (openUrl && (!photos().length || confirm('Open the project from this link? It replaces the map in your Studio (save a project file first to keep it).'))) {
    try { const r = await fetch(openUrl); if (!r.ok) throw new Error(r.status); await openProject(new File([await r.blob()], openUrl.split('/').pop())); drawMap(true); history.replaceState(null, '', location.pathname); return; }
    catch (e) { toast('Could not open that project: ' + e.message); }
  }
  if (!photos().length) $('welcome').classList.remove('hidden');
})();
$('welcomeGo').onclick = () => { $('welcome').classList.add('hidden'); showTab('photos'); };
$('tryDemo').onclick = () => { $('welcome').classList.add('hidden'); makeDemo(); };
})();
