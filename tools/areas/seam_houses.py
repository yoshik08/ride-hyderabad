"""Houses of the strip between two areas, where both bakes ended: outlines from Overture (OpenStreetMap, Google, Microsoft), heights from Google Open Buildings 2.5D (2023).
Use, style and colour are those of the nearest house of similar size and height (guess). Usage: python tools/areas/seam_houses.py <overture buildings.json> <folder for the height raster>
Writes data/areas/gachibowli/seam-houses.json, which tools/areas/join.mjs reads. World metres of HITEC City."""
import json, math, os, sys
sys.path.insert(0, 'pipeline')
import numpy as np, geo, shapely
from shapely.geometry import shape, Polygon, LineString
from shapely.ops import unary_union
W, E, N, S = -2297., -2230., -1712., 716.
src, raw = sys.argv[1:3]; geo.RAW = raw; geo.PX0, geo.PX1, geo.PZ0, geo.PZ1 = W - 30, E + 30, N, S
import buildings_fetch_heights as F
F.OUT = raw + '/open_buildings'
f = F.OUT + '/height_2023.npz'
if not os.path.exists(f): F.main()
d = np.load(f); print({k: d[k].shape for k in d.files})
H, x0, z0 = d['h'], float(d['x0']), float(d['z0'])
xz = lambda g: shapely.transform(g, lambda p: np.stack([(p[:, 0] - geo.LON0) * geo.MX, -(p[:, 1] - geo.LAT0) * geo.MZ], 1))
import gzip
load = lambda p: json.loads((gzip.open if open(p, 'rb').read(2) == b'\x1f\x8b' else open)(p, 'rt', encoding='utf8').read())
SX, SZ = json.load(open('src/districts/gachibowli.json'))['shift']
def there(b): b['p'] = [[x + SX, z + SZ] for x, z in b['p']]; return b
# Gachibowli's houses as they were baked, not as join.mjs left them: this may be run again and again.
near = [b for l in (load('public/world/buildings/all.json'), map(there, load('data/areas/gachibowli/world/buildings/all.json'))) for b in l if W - 260 < b['p'][0][0] < E + 260 and N < b['p'][0][1] < S]
P = [Polygon(b['p']) for b in near]; C = np.array([[p.centroid.x, p.centroid.y] for p in P]); A = np.array([p.area for p in P]); T = np.array([b['h'] for b in near]); plain = np.array([0. if 'lm' not in b and 'name' not in b else 99. for b in near])    # looks are borrowed from nameless houses only
roads = unary_union([LineString([(q[0], q[2]) for q in e['pts']]).buffer(e['w'] / 2 + .6) for e in load('public/gachibowli/world/roads.json')['edges'] if not e['bridge'] and any(W - 30 < q[0] < E + 30 for q in e['pts'])]
                    + [LineString([(q[0], q[2]) for q in e['pts']]).buffer(e['w'] / 2 + .6) for e in load('public/world/roads.json')['edges'] if not e['bridge'] and any(q[0] < E + 40 for q in e['pts'])])
taken = shapely.STRtree(P); out = []; why = {}
turn = lambda p: sum(p[i - 1][0] * p[i][1] - p[i][0] * p[i - 1][1] for i in range(len(p)))
def no(k): why[k] = why.get(k, 0) + 1
rows = sorted(json.load(open(src)), key=lambda r: (r['sources'][0]['dataset'] != 'OpenStreetMap', r['id'])); done = []
for r in rows:
    g = xz(shape(r['geometry'])); g = max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g; c = g.centroid
    if not (W < c.x < E and N < c.y < S): continue
    if g.area < 14: no('too small'); continue
    if any(P[i].intersection(g).area > .15 * min(P[i].area, g.area) for i in taken.query(g)) or any(q.intersection(g).area > .15 * min(q.area, g.area) for q in done): no('stands there already'); continue
    g = g.difference(roads); g = max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') and len(g.geoms) else g
    for i in taken.query(g): g = g.difference(P[i].buffer(.4))
    for q in done: g = g.difference(q.buffer(.4))
    g = max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') and len(g.geoms) else g
    g = shapely.simplify(g, .35)
    if g.is_empty or g.area < 14 or g.geom_type != 'Polygon' or g.buffer(-1.4).is_empty: no('on a road or in another house'); continue
    X, Z = np.meshgrid(np.arange(math.floor(g.bounds[0]), g.bounds[2]) + .5, np.arange(math.floor(g.bounds[1]), g.bounds[3]) + .5); m = shapely.contains_xy(g, X, Z)
    v = H[np.clip((Z[m] - z0).astype(int), 0, H.shape[0] - 1), np.clip((X[m] - x0).astype(int), 0, H.shape[1] - 1)].astype(float); v = v[np.isfinite(v)]; h = float(np.percentile(v, 70)) if len(v) else 0.
    src_h = 'raster'
    c = g.centroid; score = np.hypot(*(C - [c.x, c.y]).T) / 60 + 2.2 * np.abs(np.log(A / g.area)) + 1.6 * np.abs(np.log(T / max(h, 3.2))) + plain; b = near[int(np.argmin(score))]
    if h < 2.6: h, src_h = float(b['h']), 'guess'
    done.append(g); p = [(round(x, 1), round(z, 1)) for x, z in g.exterior.coords[:-1]]
    if (turn(p) > 0) != (turn(near[0]['p']) > 0): p = p[::-1]
    lv = max(1, round(h / (b['h'] / b['lv']))); s = r['sources'][0]; seed = int(abs(c.x * 71 + c.y * 37)) % 65536
    out.append(dict(id='seam-' + (s['record_id'].split('@')[0] if s['dataset'] == 'OpenStreetMap' else r['id'][:10]), p=p, h=round(h, 1), lv=lv, use=b['use'], style=b['style'], seed=seed, col=b['col'], src=src_h))
# Houses that a street of the strip runs through (a passage under a block): our houses have no gateways, so the block is cut in two there.
cut = {}; lanes = [LineString([(q[0], q[2]) for q in e['pts']]).buffer(max(e['w'] / 2, 1.8) + .7, cap_style='flat') for e in load('public/gachibowli/world/roads.json')['edges'] if not e['bridge'] and e['cls'] != 'foot' and any(W < q[0] < E for q in e['pts'])]
for b, p in zip(near, P):
    hit = [l for l in lanes if l.intersection(p.buffer(-.3)).area > 2]
    if not hit or b['p'][0][0] > E or '.' in b['id']: continue
    rest = p.difference(unary_union(hit)); parts = [shapely.simplify(q, .2) for q in getattr(rest, 'geoms', [rest]) if q.area > 25]
    cut[b['id']] = [[(round(x, 1), round(z, 1)) for x, z in q.exterior.coords[:-1]] for q in parts]
    cut[b['id']] = [q if (turn(q) > 0) == (turn(near[0]['p']) > 0) else q[::-1] for q in cut[b['id']]]; print('cut', b['id'], round(p.area), 'into', [round(q.area) for q in parts])
json.dump(dict(cut=cut, from_='Overture Maps buildings 2026-12-16.0 (OpenStreetMap ODbL, Google Open Buildings, Microsoft ML Buildings); heights Google Open Buildings 2.5D Temporal 2023 (CC BY 4.0); use, style and colour: guess, after the nearest house of similar size', houses=out), open('data/areas/gachibowli/seam-houses.json', 'w'), separators=(',', ':'))
print(len(out), 'houses', why, 'heights', np.percentile([o['h'] for o in out], [5, 50, 95]), sum(o['src'] == 'guess' for o in out), 'guessed')
