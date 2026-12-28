"""Street furniture and plants of Gachibowli, after pipeline/miyapur/streets.py and plants.py by charan-apex.
Bus stops and signals are mapped. Everything else is set dressing by rule: guess, not an inventory. Vegetation follows the
Sentinel-2 scene of 13 December 2026, which says how green 10 m squares are, not where a single tree stands."""
from collections import Counter, defaultdict
import gzip, json, math, random, re
from pathlib import Path
import numpy as np
from shapely import LineString, Point, Polygon, STRtree

import geo
from geo import RAW, TILE, TX0, TX1, TZ0, TZ1, WORLD, heading, ll2xz, load_osm, way_xz
from scatter_pack import plants, props

MAIN = ('trunk', 'primary', 'secondary', 'tertiary', 'link')
OUT = Path(WORLD) / 'scatter'
KINDS = Path(geo.ROOT, 'src/core/kinds.ts').read_text(encoding='utf8')
PROPS = {k: 100 + i for i, k in enumerate(re.findall(r"'(\w+)'", KINDS.split('export const PROPS = [')[1].split('] as const')[0]))}
K = {m[2]: (int(m[1]), float(m[3])) for m in re.finditer(r"\{ id: (\d+), key: '(\w+)', h: ([\d.]+)", KINDS)}
"""Telugu by the makers of this district; no native reader has checked it."""
NAMES = [['గచ్చిబౌలి', 'Gachibowli'], ['పాత ముంబై రహదారి', 'Old Mumbai Highway'], ['డీఎల్ఎఫ్ రోడ్డు', 'DLF Road'], ['ఐఎస్బీ రోడ్డు', 'ISB Road'],
         ['ఇందిరా నగర్', 'Indira Nagar'], ['గోపీచంద్ రోడ్డు', 'Pullela Gopichand Road'], ['ఔటర్ రింగ్ రోడ్డు', 'Outer Ring Road']]
FLAT = {'manhole', 'manhole_sq', 'drain_grate', 'leaf_litter', 'litter', 'rangoli_a', 'rangoli_b', 'rangoli_c'}
STALLS = ['tea_stall', 'tiffin_cart', 'fruit_cart', 'coconut_cart', 'pan_shop', 'juice_stand', 'flower_stall', 'chaat_cart', 'mirchi_cart', 'idli_bike', 'banana_table']
NARROW = {'ashoka', 'coconut', 'royalpalm', 'foxtail', 'areca', 'cypress', 'datepalm', 'goldcone'}
TREE = ('neem', 'neem', 'gulmohar', 'copperpod', 'peepal', 'pongamia', 'fig', 'raintree', 'alstonia', 'mantaly')
SMALL = ('ashoka', 'foxtail', 'coconut', 'frangipani', 'tecoma', 'areca', 'conocarpus', 'bougpink', 'oleander')
SHRUB = ('oleander', 'ixora', 'duranta', 'lantana', 'castor', 'bougpink', 'bougwhite', 'areca')


def sample(line, at, off=0):
    """Place and compass heading; a positive offset lies to the rider's left."""
    a, b = line.interpolate(max(at - .25, 0)), line.interpolate(min(at + .25, line.length)); dx, dz = b.x - a.x, b.y - a.y; r = off / max(.001, math.hypot(dx, dz)); p = line.interpolate(at)
    return p.x + dz * r, p.y - dx * r, heading(dx, dz)


def road_name(e):
    n = e['name']
    for k, i in (('DLF', 2), ('Dlf', 2), ('ISB', 3), ('Gopichand', 5), ('Outer Ring', 6), ('Old Bombay', 1), ('Old Mumbai', 1)):
        if k in n: return i
    return 4 if e['cls'] not in MAIN else 0


class Town:
    def __init__(s):
        s.rng = random.Random(20261228); s.level = geo.load('level'); s.ground = geo.Grid(s.level['h'] / 100); W = Path(WORLD)
        s.edges = json.loads((W / 'roads.json').read_text(encoding='utf8'))['edges']; s.lines = [LineString([(p[0], p[2]) for p in e['pts']]) for e in s.edges]
        s.up = [e.get('bridge') or e.get('tunnel') or e['layer'] != 0 for e in s.edges]                 # nothing is put on decks or in trenches
        s.tree = STRtree(s.lines); s.lanes = STRtree([l.buffer(e['w'] / 2, quad_segs=4) for l, e, u in zip(s.lines, s.edges, s.up) if not u])
        walls = Path(geo.ROOT, 'src/districts/gachibowli/landmarks/campus-walls/walls.json'); walls = json.loads(walls.read_text(encoding='utf8')) if walls.exists() else []
        s.houses = STRtree([Polygon(b['p']) for b in json.loads((W / 'buildings/all.json').read_text(encoding='utf8'))] + [LineString(q).buffer(.25) for w in walls for q in w['lines']])
        s.fields = STRtree([Polygon(way_xz(e)).buffer(1) for e in load_osm('land') + load_osm('lines') if e['type'] == 'way' and len(e.get('geometry', [])) > 3 and e.get('tags', {}).get('leisure') in ('pitch', 'track', 'swimming_pool')
                           ] + [LineString([(-615, -457), (-615, -373)]).buffer(56), Point(-516, -625).buffer(48)])
        D = json.loads((W / 'decks.json').read_text(encoding='utf8')); s.decks = STRtree([LineString([(p[0], p[2]) for p in d['pts']]).buffer(d['w'] / 2 + .8, cap_style='flat') for d in D])
        s.taken, s.items, s.count, s.stops, s.rows = defaultdict(list), defaultdict(list), Counter(), [], []
        s.raised = np.zeros(256)
        for k, r in geo.surfaces().values(): s.raised[k] = r
        s.grid = {}
        for i, j in geo.tiles():
            b = (W / f'surf/t_{i}_{j}.bin').read_bytes(); b = gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b; s.grid[i, j] = np.frombuffer(b, np.uint8).reshape(1024, 1024)
        s.parks = []
        for e in load_osm('land') + load_osm('lines'):
            t = e.get('tags', {})
            if e['type'] == 'way' and len(e.get('geometry', [])) > 3 and t.get('leisure') in ('park', 'garden', 'playground', 'dog_park'):
                p = Polygon(way_xz(e)).buffer(0)
                if p.geom_type == 'Polygon' and p.area > 180: s.parks.append(p)
        a = np.load(f'{RAW}/sat/s2_2026-12-13.npz'); r, n = a['B04'].astype(float), a['B08'].astype(float); s.nd = geo.Grid((n - r) / np.maximum(n + r, 1))

    def surface(s, x, z):
        a = s.grid.get((int(x // TILE), int(z // TILE))); return 0 if a is None else int(a[int((z % TILE) * 4), int((x % TILE) * 4)])

    def height(s, x, z): return float(s.ground.at(x, z)) + s.raised[s.surface(x, z)]
    def reserve(s, x, z, r): s.taken[int(x // 8), int(z // 8)].append((x, z, r))

    def free(s, x, z, r):
        i, j = int(x // 8), int(z // 8)
        return all((a - x) ** 2 + (b - z) ** 2 > (r + q) ** 2 for u in range(i - 1, i + 2) for v in range(j - 1, j + 2) for a, b, q in s.taken.get((u, v), ()))

    # ---- furniture ----
    def add(s, kind, x, z, h=0, r=.32, scale=1, extra=(), y=None):
        if not (TX0 + .1 < x < TX1 - .1 and TZ0 + .1 < z < TZ1 - .1): return False
        if kind != 'wire':
            p, sf = Point(x, z), s.surface(x, z)
            if sf in (0, 19, 21) or len(s.decks.query(p, predicate='dwithin', distance=6 if kind.startswith(('lamp_', 'pole_')) else r + .3)): return False
            if kind not in FLAT:
                if not s.free(x, z, r) or sf in (1, 2, 3, 4) or len(s.lanes.query(p, predicate='dwithin', distance=max(.15, r - .07))) or len(s.houses.query(p, predicate='dwithin', distance=r + .1)): return False
                s.reserve(x, z, r)
        s.items[int(x // TILE), int(z // TILE)].append([PROPS[kind], x, s.height(x, z) if y is None else y, z, h % 360, scale, s.rng.randrange(65536), *extra]); s.count[kind] += 1; return True

    def wire(s, a, b, high, n):
        L = math.hypot(a[0] - b[0], a[1] - b[1])
        if not 4 < L < 43 or len(s.decks.query(LineString([a[:2], b[:2]]), predicate='dwithin', distance=4)): return
        y = s.height(*a[:2]) + high; s.add('wire', a[0], a[1], heading(b[0] - a[0], b[1] - a[1]), scale=L, extra=(s.height(*b[:2]) + high - y, n), y=y)

    def transit(s):
        for n in load_osm('nodes'):
            if n.get('tags', {}).get('highway') != 'bus_stop': continue
            p = Point(*ll2xz(n['lat'], n['lon'])); near = []
            for i in s.tree.query(p, predicate='dwithin', distance=24):
                l, e = s.lines[i], s.edges[i]
                if e['cls'] in MAIN and not s.up[i]: q = l.project(p); x, z, _ = sample(l, q, e['w'] / 2 + 1.7); near.append((p.distance(Point(x, z)), int(i), q))
            for _, i, q in sorted(near)[:2]:
                l, e = s.lines[i], s.edges[i]; ok = False
                for d in (0, 5, -5, 10, -10, 16, -16, 21, -21):
                    if not 4 < q + d < l.length - 4: continue
                    x, z, h = sample(l, q + d, e['w'] / 2 + 2.7)
                    if s.add('bus_shelter', x, z, h - 90, 2.42):
                        s.stops.append(dict(name=n['tags'].get('name', ''), kind='bus_shelter', x=round(x, 2), z=round(z, 2), h=round(h, 1), edge=i, s=round(q + d, 1), dir=1)); u, v, _ = sample(l, q + d + 3.5, e['w'] / 2 + .55); s.add('bus_pole', u, v, h, .21); ok = True; break
                if ok: break
        for i, e in enumerate(s.edges):
            if e['cls'] not in MAIN or s.up[i]: continue
            l = s.lines[i]; N = json_nodes(s)
            for n, way in ((e['b'], 1), (e['a'], -1)):
                if not N[n][3] & 1 or way < 0 and e['oneway'] or l.length < 20: continue
                for m in (9, 13, 18, 6):
                    x, z, h = sample(l, l.length - m if way == 1 else m, way * (e['w'] / 2 + .72))
                    if s.add('signal_arm', x, z, h if way == 1 else h + 180, .45, extra=(n, i)): break

    def market(s, x, z, h):
        if not s.add(s.rng.choice(STALLS), x, z, h, 1.65): return
        c, q = math.cos(math.radians(h)), math.sin(math.radians(h))
        for d in (-1, 1):
            if s.rng.random() < .8: s.add(s.rng.choice(['stool', 'crate', 'bottle_crate', 'water_can', 'basket', 'sack']), x + 2.12 * c * d, z + 2.12 * q * d, h + s.rng.uniform(-13, 13), .36)

    def kerbs(s):
        R = s.rng
        for i, e in enumerate(s.edges):
            l, cls, L = s.lines[i], e['cls'], s.lines[i].length; major = cls in MAIN
            if s.up[i] or cls in ('foot', 'service') or L < 15: continue
            hw = e['w'] / 2; side = 1 if e['oneway'] or R.random() < .5 else -1; turn = 0 if side == 1 else 180
            if L > 37 and (major or R.random() < .08): x, z, h = sample(l, 9 if side == 1 else L - 9, side * (hw + .8)); s.add('name_board', x, z, h + turn, .64, extra=(0, road_name(e)))
            if major and L > 48: x, z, h = sample(l, 18, hw + .7); s.add(R.choice(['sign_sp60' if cls == 'trunk' else 'sign_sp40', 'sign_nopark', 'sign_pedwarn', 'sign_hump']), x, z, h, .28)
            if L > 24 and cls != 'trunk' and R.random() < (.46 if major else .07):
                for at in np.arange(15, L - 7, R.uniform(36, 70)): d = 1 if e['oneway'] or R.random() < .5 else -1; x, z, h = sample(l, at, d * (hw + 2.4)); s.market(x, z, h - 90 * d)
            for at in np.arange(R.uniform(7, 22), L - 5, 29 if major else 36):
                x, z, h = sample(l, at, side * (hw + .75)); s.add('lamp_single' if major else 'lamp_lane', x, z, h + turn, .38)
                if major and e['oneway']:
                    u, v, _ = sample(l, at, -(hw + 1.45))
                    if s.surface(u, v) in (8, 9, 11): s.add('lamp_bow2', u, v, h, .57)
            if not major and L > 44 and R.random() < .6:                                               # concrete posts with drooping wires, on the other side
                last = None
                for at in np.arange(8, L - 5, 28):
                    x, z, h = sample(l, at, -side * (hw + .89))
                    if s.add('pole_psc', x, z, h, .32):
                        if last: s.wire(last, (x, z), 7.95, 2); s.wire(last, (x, z), 6.1, 4)
                        last = (x, z)
                    else: last = None
            for at in np.arange(11, L - 7, 23):
                d = 1 if R.random() > .5 else -1; x, z, h = sample(l, at, d * (hw + .77))
                if R.random() < .3: s.add(R.choice(['bin_wet', 'bin_dry', 'bin_pair', 'feeder_box', 'telecom_box', 'post_red', 'letter_box']), x, z, h - 90 * d, .45)
                if R.random() < .45: x, z, h = sample(l, at, d * (hw - .46)); s.add(R.choice(['manhole', 'manhole_sq', 'drain_grate']), x, z, h)
                if R.random() < .3: x, z, h = sample(l, at + 4, d * (hw + 1.06)); s.add(R.choice(['leaf_litter', 'leaf_litter', 'rangoli_a'] if not major else ['leaf_litter']), x, z, h - 90 * d)
        for p in s.parks:
            ring = p.buffer(-5.4).boundary
            if p.area < 45000 and not ring.is_empty:
                for q in np.arange(4, ring.length, 14): x, z, h = sample(ring, q); s.add(R.choice(['lamp_garden', 'bench_stone', 'bench', 'lamp_garden', 'bin_pair']), x, z, h + 90, .82)
        for w in s.level['water']:                                                                      # granite at the shores, as round every lake here
            for g in getattr(w['poly'], 'geoms', [w['poly']]):
                for q in np.arange(2, g.exterior.length, 9):
                    x, z, h = sample(g.exterior, q, R.choice([-1, 1]) * 3.3)
                    if s.surface(x, z) in (1, 2, 3, 4, 10, 19): continue
                    k = R.choice(['boulder_a', 'boulder_b', 'boulder_c', 'boulder_s']); f = R.uniform(.6, 1.2); s.add(k, x, z, h, {'boulder_a': 1.3, 'boulder_b': 1.62, 'boulder_c': 2.43, 'boulder_s': .97}[k] * f + .12, f)

    # ---- plants ----
    def plant(s, name, x, z, k=1, h=None):
        if len(s.fields.query(Point(x, z), predicate='within')): return      # no trees on a football pitch
        if not (TX0 + 1 < x < TX1 - 1 and TZ0 + 1 < z < TZ1 - 1) or s.surface(x, z) in (0, 1, 2, 3, 4, 7, 9, 10, 12, 19, 20, 21): return
        idx, size = K[name]; tall, slim = size * k > 3.6, name in NARROW; r = (1.2 if slim else 2.2) * k if tall else .51 if size > 1.2 else .31
        if not s.free(x, z, r): return
        q = Point(x, z)
        if len(s.houses.query(q, predicate='dwithin', distance=r + .45)) or len(s.lanes.query(q, predicate='dwithin', distance=(1.7 if tall and not slim else .72) if size > 1.1 else .3)) or tall and len(s.decks.query(q, predicate='dwithin', distance=3.2)): return
        s.reserve(x, z, r); s.rows.append((x, z, idx, 0 if h is None else h, k, h is None))

    def green(s):
        R = s.rng
        for l, e, u in zip(s.lines, s.edges, s.up):
            if u or e['cls'] in ('foot', 'service'): continue
            major, hw = e['cls'] in MAIN, e['w'] / 2
            for d in (1, -1):
                mid = d == -1 and e['oneway'] and major
                for q in np.arange(R.uniform(6, 11), l.length - 6, 4 if mid else 8):
                    x, z, h = sample(l, q, d * (hw + (1.3 if mid else R.uniform(1.15, 3.8))))
                    if mid:
                        if s.surface(x, z) == 8:
                            s.plant(R.choice(['oleander', 'tecoma', 'duranta', 'bougpink']), x, z, R.uniform(.74, 1.12))
                            for v in (1.4, 2.55): a, b, _ = sample(l, q + v, d * (hw + 1.3)); s.surface(a, b) == 8 and s.plant('ixora', a, b, 1.2, h + 90)
                        continue
                    if R.random() < (.55 if major else .32): s.plant(R.choice(TREE if R.random() < .58 else SMALL), x, z, R.uniform(.73, 1.12))
                    if R.random() < .28:
                        n = R.choice(SHRUB)
                        for v in (0, 1.35, 2.7): a, b, _ = sample(l, q + v, d * (hw + 1.7)); s.plant(n, a, b, R.uniform(.65, 1.1))
        for p in s.parks:
            ring = p.buffer(-1.35).boundary
            if not ring.is_empty:
                for q in np.arange(0, ring.length, 5.7): x, z, _ = sample(ring, q); s.plant(R.choice(TREE if R.random() > .4 else SMALL), x, z, R.uniform(.8, 1.12))
        for w in s.level['water']:
            for g in getattr(w['poly'], 'geoms', [w['poly']]):
                a = g.buffer(1.8); b = g.buffer(6)
                for ring, step, off, what in ((a.exterior, 1.8, 1.1, ('reeds',)), (b.exterior, 5.4, 2.3, ('prosopis', 'neem', 'datepalm', 'lantana', 'castor'))):
                    for q in np.arange(.2, ring.length, step): x, z, _ = sample(ring, q, R.uniform(-off, off)); s.plant(R.choice(what), x, z, R.uniform(.6, 1.1))
        G = np.random.default_rng(20261213); x, z = np.meshgrid(np.arange(TX0 + 2, TX1, 4), np.arange(TZ0 + 2, TZ1, 4)); x = x + G.uniform(-1.8, 1.8, x.shape); z = z + G.uniform(-1.8, 1.8, z.shape); c = np.clip((s.nd.at(x, z) - .2) / .44, 0, 1); r = G.random(x.shape)
        for u, v, d, q in zip(x.ravel(), z.ravel(), c.ravel(), r.ravel()):
            if q > .05 + .67 * d: continue
            f = s.surface(u, v)
            if f not in (5, 6, 13, 14, 15, 16, 17, 18) or q > .015 + .42 * d and f not in (16, 17): continue
            s.plant(R.choice(TREE if R.random() < min(.65, .18 + d * .56) else ('prosopis', 'lantana', 'castor', 'banyan', 'neem') if f in (15, 17) else (*SMALL, *SHRUB)), u, v, R.uniform(.72, 1.23))

    def write(s):
        OUT.mkdir(parents=True, exist_ok=True); rows = [(i, j, sorted(s.items[i, j], key=lambda v: (v[0], v[1], v[3]))) for i, j in sorted(s.items)]; put = lambda n, o: (OUT / n).write_text(json.dumps(o, separators=(',', ':'), ensure_ascii=False), encoding='utf8')
        (OUT / 'props.bin').write_bytes(gzip.compress(props(rows), 9, mtime=0)); put('props_places.json', dict(gates=[], stops=s.stops)); put('props_names.json', dict(names=NAMES))
        x, z, k, h, f, free = np.array(s.rows).T; k = k.astype(int); y = s.ground.at(x, z) + s.raised[[s.surface(u, v) for u, v in zip(x, z)]]
        u, v = np.meshgrid(np.arange(288) * 16 - 2296, np.arange(320) * 16 - 2552); green = np.clip(s.nd.at(u, v) * 255, 0, 255).astype(np.uint8)
        b = plants(K, [], 0, x, z, y, k, h, f, np.random.default_rng(8367).random(len(k)) < .057, green, False, free.astype(bool)); (OUT / 'plants_all.bin').write_bytes(b)
        print(f'  {sum(s.count.values())} props of {len(s.count)} kinds, {len(s.stops)} bus stops, {s.count["signal_arm"]} signals; {len(k)} plants of {len(set(k))} species', flush=True)


def json_nodes(s, _={}):
    if not _: _['n'] = json.loads(Path(WORLD, 'roads.json').read_text(encoding='utf8'))['nodes']
    return _['n']


WORKS = [((458, -148), (484, -125.5)), ((484, -125.5), (507, -110)), ((507, -110), (552, -88)), ((552, -88), (600, -67)), ((373, -591), (379, -599)), ((396, -617), (403, -624)), ((422, -643), (429, -650)), ((448, -668), (456, -671))]
def main():
    c = geo.Clock(); t = Town(); c('read')
    for (x0, z0), (x1, z1) in WORKS:      # piers, girders and staging of src/districts/gachibowli/landmarks/flyover-works
        for k in np.linspace(0, 1, max(2, int(np.hypot(x1 - x0, z1 - z0) / 4))): t.reserve(x0 + (x1 - x0) * k, z0 + (z1 - z0) * k, 4.5)
    t.transit(); t.kerbs(); c('furniture'); t.green(); c('plants'); t.write()
