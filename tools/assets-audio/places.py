"""What the city sounds like where: a coarse grid (32 m, 7 channels) and a list of places, from OpenStreetMap (ODbL) in data/raw.
Writes public/assets/audio/places.bin.gz + places.json. Run: data/.venv/bin/python tools/assets-audio/places.py [preview.png]
Channels: 0 metres to open water / 2, 1 big-road level, 2 junction level, 3 campus, 4 green, 5 shops and food, 6 mall."""
import json, gzip, sys, os, numpy as np
from pathlib import Path
from PIL import Image, ImageDraw
from scipy import ndimage as nd
LAT0, LON0, MX, MZ = 17.438, 78.383, 106212.0, 110668.0
X0, Z0, X1, Z1, C, Q = -2304, -2560, 2304, 2560, 32, 8      # grid edge, cell, fine raster
raw_dir, output = Path('data/raw'), Path('public/assets/audio')
limit_x, limit_z = 2230, 2435
if district := os.getenv('HYD_DISTRICT'):
    region = json.loads(Path(f'src/districts/{district}.json').read_text())
    LAT0, LON0 = region['lat'], region['lon']
    limit_x, limit_z = region['bounds']['x1'], region['bounds']['z1']
    X1, Z1 = (-(-v // 256) * 256 for v in (limit_x, limit_z)); X0, Z0 = -X1, -Z1      # whole tiles
    raw_dir, output = raw_dir/district, Path(f'data/areas/{district}/audio' if Path(f'data/areas/{district}/area.json').exists() else f'public/{district}/audio')
    output.mkdir(parents=True, exist_ok=True)
W, H = (X1 - X0) // Q, (Z1 - Z0) // Q
xz = lambda la, lo: ((lo - LON0) * MX, -(la - LAT0) * MZ)
raw = lambda n: json.load(open(raw_dir/f'{n}.json'))['elements']
land, nodes, lines, bld, roads = (raw(n) for n in ('osm_land', 'osm_nodes', 'osm_lines', 'osm_buildings', 'osm_roads'))
def pts(e): return [xz(g['lat'], g['lon']) for g in e.get('geometry', []) if g]
def mask(sel, src):
    im = Image.new('L', (W, H)); d = ImageDraw.Draw(im)
    for e in src:
        if e.get('type') == 'relation': rings = [[xz(g['lat'], g['lon']) for g in m.get('geometry', []) if g] for m in e.get('members', []) if m.get('role') != 'inner']
        else: rings = [pts(e)]
        if not sel(e.get('tags', {})): continue
        for r in rings:
            if len(r) > 2: d.polygon([((x - X0) / Q, (z - Z0) / Q) for x, z in r], fill=255)
    return np.array(im) > 0
def falloff(m, reach): return np.exp(-(nd.distance_transform_edt(~m) * Q / reach) ** 1.3) if m.any() else np.zeros((H, W))
water = mask(lambda t: t.get('natural') == 'water', land + lines); lab, n = nd.label(water); big = np.isin(lab, [i for i in range(1, n + 1) if (lab == i).sum() * Q * Q > 5000])
lake = np.clip(nd.distance_transform_edt(~big) * Q / 2, 0, 255)
CL = {'trunk': 1.0, 'primary': 1.0, 'secondary': 0.85, 'tertiary': 0.5, 'trunk_link': 0.8, 'primary_link': 0.8, 'secondary_link': 0.6}
major = np.zeros((H, W)); use = {}
for cls, lv in CL.items():
    im = Image.new('L', (W, H)); d = ImageDraw.Draw(im)
    for e in roads:
        if e.get('tags', {}).get('highway') == cls:
            p = pts(e); d.line([((x - X0) / Q, (z - Z0) / Q) for x, z in p], fill=255)
            for k in e.get('nodes', []): use.setdefault(k, set()).add((e['tags'].get('name', e['id']), cls))
    major = np.maximum(major, lv * falloff(np.array(im) > 0, 45 + 35 * lv))
pos = {k: xz(g['lat'], g['lon']) for e in roads for k, g in zip(e.get('nodes', []), e.get('geometry', [])) if g}
jm = np.zeros((H, W), bool); sig = [n for n in nodes if n['tags'].get('highway') == 'traffic_signals']
cross = [pos[k] for k, s in use.items() if k in pos and len({a for a, c in s}) >= 2 and sum(CL[c] >= 0.8 for a, c in s) >= 2] + [xz(n['lat'], n['lon']) for n in sig]
for x, z in cross:
    i, j = int((x - X0) / Q), int((z - Z0) / Q)
    if 0 <= i < W and 0 <= j < H: jm[j, i] = True
junction = falloff(jm, 60) * np.clip(major * 1.4, 0, 1)
campus = falloff(mask(lambda t: t.get('landuse') in ('commercial', 'education') or t.get('amenity') in ('university', 'college'), land + lines), 25)
green = falloff(mask(lambda t: t.get('leisure') in ('park', 'garden', 'golf_course', 'nature_reserve') or t.get('natural') in ('wood', 'scrub', 'grassland') or t.get('landuse') in ('forest', 'grass', 'meadow'), land), 30)
shops = np.zeros((H, W)); FOOD = ('restaurant', 'fast_food', 'cafe', 'food_court', 'marketplace', 'ice_cream')
for n in nodes:
    t = n['tags']
    if 'shop' in t or t.get('amenity') in FOOD:
        x, z = xz(n['lat'], n['lon']); i, j = int((x - X0) / Q), int((z - Z0) / Q)
        if 0 <= i < W and 0 <= j < H: shops[j, i] += 1
shops = np.clip(nd.gaussian_filter(shops, 40 / Q) * 2 * np.pi * (40 / Q) ** 2 / 9, 0, 1)     # nine shops within about 40 m = full market
mall = falloff(mask(lambda t: t.get('shop') == 'mall' or t.get('building') == 'mall', bld), 28)
s = C // Q; small = lambda a: a[:H // s * s, :W // s * s].reshape(H // s, s, W // s, s).mean((1, 3))
g = np.stack([small(lake)] + [small(a) * 255 for a in (major, junction, campus, green, shops, mall)], -1).round().astype(np.uint8)
def centre(e): p = pts(e); return (sum(a for a, _ in p) / len(p), sum(b for _, b in p) / len(p)) if p else None
P, seen = [], []
def put(kind, e, r=0):
    p = xz(e['lat'], e['lon']) if 'lat' in e else centre(e); t = e.get('tags', {})
    if not p or not (abs(p[0]) < limit_x and abs(p[1]) < limit_z) or any(k == kind and (x - p[0]) ** 2 + (z - p[1]) ** 2 < 60 ** 2 for k, x, z in seen): return
    seen.append((kind, *p)); P.append([kind, round(p[0], 1), round(p[1], 1), r, t.get('name:en') or t.get('name') or ''])
for e in nodes + bld + lines + land:
    t = e.get('tags', {}); a = t.get('amenity')
    if a == 'place_of_worship' or t.get('building') in ('temple', 'mosque', 'church'):
        k = {'hindu': 'temple', 'muslim': 'mosque', 'christian': 'church'}.get(t.get('religion')) or t.get('building'); 
        if k in ('temple', 'mosque', 'church'): put(k, e)
    if t.get('shop') == 'mall': put('mall', e)
    if t.get('landuse') == 'construction' or t.get('building') == 'construction': put('site', e)
    if a == 'school': put('school', e)
    if t.get('railway') == 'station' or t.get('public_transport') == 'station': put('station', e)
    if a in ('food_court', 'marketplace'): put('food', e)
    if t.get('power') in ('substation', 'generator'): put('power' if t['power'] == 'substation' else 'gen', e)
    if a == 'fuel': put('fuel', e)
with gzip.GzipFile(output/'places.bin.gz', 'wb', 9, mtime=0) as f:
    f.write(g.tobytes())
json.dump(dict(source='OpenStreetMap contributors, ODbL', x0=X0, z0=Z0, step=C, nx=g.shape[1], nz=g.shape[0], ch=7, points=P), open(output/'places.json', 'w'), ensure_ascii=False, separators=(',', ':'))
import collections; print(g.shape, collections.Counter(p[0] for p in P), 'signals', len(sig), 'cross', len(cross)); print([p for p in P if p[0] in ('temple', 'mosque', 'mall', 'station')])
if len(sys.argv) > 1: Image.fromarray(np.concatenate([g[..., i] if i else 255 - g[..., 0] for i in range(7)], 1)).resize((7 * g.shape[1] * 2, g.shape[0] * 2)).save(sys.argv[1])
