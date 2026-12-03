"""Pack the files an exported map needs into viewer-bundle.js (window.JMS_FILES),
so the Studio can export even when opened straight from disk (file://).
Run after changing viewer.js, viewer.css, icons.js or map.html:  python build_bundle.py"""
import json, pathlib
root = pathlib.Path(__file__).parent
files = ['map.html', 'viewer.js', 'viewer.css', 'icons.js', 'favicon.svg',
         'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/leaflet.markercluster.js', 'vendor/MarkerCluster.css',
         'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/leaflet-maplibre-gl.js']
files += [str(p.relative_to(root)).replace('\\', '/') for p in sorted((root / 'vendor/licenses').glob('*.txt'))
          if not p.name.startswith(('exifr', 'heic2any', 'jszip'))]
out = {f.replace('vendor/licenses/', 'licenses/'): (root / f).read_text(encoding='utf-8') for f in files}
js = 'window.JMS_FILES=' + json.dumps(out, ensure_ascii=True).replace('</', '<\\/') + ';\n'
(root / 'viewer-bundle.js').write_text(js, encoding='utf-8')
print(f'viewer-bundle.js: {len(out)} files, {len(js) / 1e6:.1f} MB')

# bump cache-busting versions in index.html so browsers fetch the new files
import re, time
v = time.strftime('%Y%m%d%H%M')
for name in ('index.html', 'poster.html'):
    idx = root / name
    idx.write_text(re.sub(r'\?v=\d+', '?v=' + v, idx.read_text(encoding='utf-8')), encoding='utf-8')
print('index.html versions ->', v)
