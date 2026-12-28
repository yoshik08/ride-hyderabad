"""Street furniture: where every lamp, pole, sign, stall, wall and boulder stands. Writes public/world/scatter/props_<i>_<j>.json and
props_names.json. Run: node tools/heavy.mjs cpu -- data/.venv/bin/python pipeline/scatter_props.py   (about a minute; same input, same result)

Exact, from OpenStreetMap (ODbL): traffic signals, bus stops, benches, power towers, gates, lift gates, letter box, cash machines, walls.
Exact to a few metres, from positioned photographs (data/raw/photos/street/sources.json): see PHOTO below.
Everything else is placed by rule from the baked roads, the surface raster, buildings and land use. Those positions are guesses that look
like these streets; the rules and spacings are listed beside each step.
Nothing but manholes and signs overhead may touch a carriageway: `put` looks at the raster under the whole foot of a thing."""
import glob, gzip
import json, math, os, re, subprocess, sys
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.strtree import STRtree
from shapely import prepare, unary_union
from PIL import Image, ImageDraw
import geo
from geo import Grid, ll2xz, load_osm, way_xz, cum, heading, WORLD, ROOT, TI0, TI1, TJ0, TJ1, TX0, TX1, TZ0, TZ1, TILE

T = geo.Clock(); rng = np.random.default_rng(20261224)
KINDS = re.search(r"export const PROPS = \[(.*?)\] as const", open(f'{ROOT}/src/core/kinds.ts').read(), re.S)[1]; KIND = {k: 100 + i for i, k in enumerate(re.findall(r"'(\w+)'", KINDS))}
SURF = geo.surfaces(); SID = {k: v[0] for k, v in SURF.items()}; RAISE = np.zeros(256); RAISE[[v[0] for v in SURF.values()]] = [v[1] for v in SURF.values()]
ROAD = np.zeros(256, bool); ROAD[[SID['asphalt'], SID['asphalt_old'], SID['concrete'], SID['hole'], SID['none'], SID['water']]] = True
WALK = np.zeros(256, bool); WALK[[SID[k] for k in ('footpath', 'shoulder', 'kerb', 'kerb_yb', 'kerb_bw', 'path', 'plaza', 'plot', 'soil', 'grass', 'scrub', 'rock', 'dirt')]] = True
MEDIAN = np.zeros(256, bool); MEDIAN[[SID[k] for k in ('median', 'median_hard', 'kerb_yb', 'kerb_bw', 'kerb')]] = True
SOFT = np.zeros(256, bool); SOFT[[SID[k] for k in ('plot', 'soil', 'grass', 'scrub', 'rock')]] = True
OPEN = SOFT.copy(); OPEN[[SID[k] for k in ('plaza', 'shoulder', 'dirt', 'path')]] = True

# ---- the world as baked ----
hj = json.load(open(f'{WORLD}/height.json')); hb = np.fromfile(f'{WORLD}/height.bin', np.int16).reshape(hj['nz'], hj['nx']) / 100; H = Grid(hb, hj['x0'], hj['z0'], hj['step'])
NI, NJ = TI1 - TI0 + 1, TJ1 - TJ0 + 1; R = np.zeros((NJ * 1024, NI * 1024), np.uint8)
for i, j in geo.tiles():
    f = f'{WORLD}/surf/t_{i}_{j}.bin'
    if os.path.exists(f): R[(j - TJ0) * 1024:(j - TJ0 + 1) * 1024, (i - TI0) * 1024:(i - TI0 + 1) * 1024] = np.fromfile(f, np.uint8).reshape(1024, 1024)
def S(x, z):
    u = ((np.asarray(x) - TX0) * 4).astype(int); v = ((np.asarray(z) - TZ0) * 4).astype(int); ok = (u >= 0) & (v >= 0) & (u < R.shape[1]) & (v < R.shape[0])
    return np.where(ok, R[np.clip(v, 0, R.shape[0] - 1), np.clip(u, 0, R.shape[1] - 1)], 0)
RJ = json.load(open(f'{WORLD}/roads.json')); NODES, EDGES = RJ['nodes'], RJ['edges']
DECKS = json.load(open(f'{WORLD}/decks.json')); deck_poly = [LineString([(p[0], p[2]) for p in d['pts']]).buffer(d['w'] / 2 + 0.8, cap_style='flat') for d in DECKS if d['level'] > 0]; DT = STRtree(deck_poly)
# Unpaved lanes are `dirt` in the raster, like the verge beside them. Within half the width of a road, such ground is carriageway too.
LANE = 250; ROAD[LANE] = True; assert LANE not in SID.values()
def mark_lanes():
    LOOSE = np.zeros(256, bool); LOOSE[[SID[k] for k in ('dirt', 'soil', 'shoulder', 'path', 'plot', 'grass', 'scrub', 'rock', 'plaza')]] = True; by = {}
    for e in EDGES:
        if e['cls'] == 'foot' or e.get('bridge') or e.get('tunnel') or e.get('layer', 0) != 0 or len(e['pts']) < 2: continue
        g = LineString([(p[0], p[2]) for p in e['pts']]).buffer(e['w'] / 2, cap_style='flat')
        a, b, c, d = g.bounds
        for i in range(max(TI0, int(a // TILE)), min(TI1, int(c // TILE)) + 1):
            for j in range(max(TJ0, int(b // TILE)), min(TJ1, int(d // TILE)) + 1): by.setdefault((i, j), []).extend(g.geoms if g.geom_type == 'MultiPolygon' else [g])
    n = 0
    for (i, j), l in by.items():
        im = Image.new('L', (1024, 1024)); dr = ImageDraw.Draw(im)
        for g in l:
            dr.polygon([((x - i * TILE) * 4, (z - j * TILE) * 4) for x, z in g.exterior.coords], fill=1)
            for h in g.interiors: dr.polygon([((x - i * TILE) * 4, (z - j * TILE) * 4) for x, z in h.coords], fill=0)
        v = R[(j - TJ0) * 1024:(j - TJ0 + 1) * 1024, (i - TI0) * 1024:(i - TI0 + 1) * 1024]; m = (np.asarray(im) > 0) & LOOSE[v]; v[m] = LANE; n += int(m.sum())
    return n / 16
T('unpaved carriageway', round(mark_lanes()), 'm2')
CAMPUS = []; MARKS = []; B, BH, SITE = [], [], {}                                       # SITE: Mindspace Buildings 8 and 1, still building sites
for f in sorted(os.listdir(f'{WORLD}/buildings')):
    if not f.startswith('t_'): continue
    for b in json.load(open(f'{WORLD}/buildings/{f}')):
        p = Polygon(b['p']); p = p if p.is_valid else p.buffer(0)
        if not p.is_empty: B.append(p); BH.append((b.get('h', 8), b.get('use', ''), b.get('y', 0))); SITE.update({b['id']: p} if b.get('id') in ('w89898428', 'w122449734') else {}); CAMPUS += [p] if b.get('lm') in ('inorbit', 'knowledge-city', 'knowledge-city-west') else []; MARKS += [p] if b.get('lm') else []
BT = STRtree(B); T(f'{len(EDGES)} edges, {len(B)} buildings, {len(DECKS)} decks')

# ---- placing ----
OUT = {}; COUNT = {}; CELL = {}; REJECT = {}
# Room in front of landmarks (docs/CONTRACTS.md): inside these rings the landmark dresses the street itself.
CLEAR = []
for f in sorted(glob.glob(f'{ROOT}/data/dossier/clear/*.json')):
    c = json.load(open(f)); keep = set(c.get('keepProps') or []); keep |= {k for k in KIND if k.startswith('lamp_')} if 'street_lamp' in keep else set()
    for ring in c.get('props') or []:
        g = Polygon(ring); g = g if g.is_valid else g.buffer(0); CLEAR.append((g, g.bounds, keep, c.get('id', f)))
# The first view of the game stays tidy: round the start only thin things stand, nothing that hides Sattva or the bridge.
START = (float((78.382439 - geo.LON0) * geo.MX), float(-(17.4357 - geo.LAT0) * geo.MZ)); THIN = {k for k in KIND if k.startswith(('lamp_', 'pole_psc', 'pole_tube', 'sign_', 'rail_', 'manhole', 'drain_grate', 'spring_post', 'bollard', 'leaf_litter'))} | {'wire'}
CLEAR.append((Point(*START).buffer(25), Point(*START).buffer(25).bounds, THIN, 'start'))
g = Polygon([(-558.5, -358.5), (-544.5, -358.5), (-544.5, -318.5), (-558.5, -318.5)]); CLEAR.append((g, g.bounds, {k for k in KIND if not k.startswith(('lamp_', 'pole_'))}, 'mindspace portal'))      # its soffit is 7.6 m up and carries its own lights
g = Polygon([(-94, -8), (-74, -8), (-74, 2), (-94, 2)]); CLEAR.append((g, g.bounds, {k for k in KIND if not k.startswith(('lamp_', 'pole_'))}, 'canopy of building 11'))      # no post under the canopy before the entrance (wish of the builder of mindspace-south)
# Cyber Towers has a stone fence, gates, a cabin and lamps of its own (src/landmarks/cyber-towers/site.ts): nothing of ours up to that fence, and nothing tall
# between the main road and the lettering in its north-east slot. The outline is read from the model, so that both stay together.
CT = (-200., -1381.3); ct_at = lambda h, d: (CT[0] + d * math.sin(math.radians(h)), CT[1] - d * math.cos(math.radians(h)))
m = re.search(r'const EDGE = \[([^\]]+)\]', open(f'{ROOT}/src/landmarks/cyber-towers/kit.ts').read()); assert m, 'Cyber Towers: fence outline not found in kit.ts'
EDGE = [float(v) for v in m[1].split(',')]; g = Polygon([CT] + [ct_at(h, float(np.interp(h, np.arange(len(EDGE)) * 5 - 75, EDGE)) + .5) for h in range(-75, 105)]); CLEAR.append((g, g.bounds, {'manhole', 'manhole_sq', 'drain_grate', 'leaf_litter', 'litter'}, 'cyber-towers fence'))
TALL = ('pole_', 'lamp_', 'hoarding', 'flex_', 'gantry', 'transformer', 'cctv', 'pylon', 'name_board', 'bus_', 'police_', 'signal_')
CT_VIEW = Polygon([ct_at(56.5, 40), *(ct_at(h, 82) for h in range(46, 68))]); CLEAR.append((CT_VIEW, CT_VIEW.bounds, {k for k in KIND if not k.startswith(TALL)}, 'cyber-towers lettering'))
g = Point(329., 490.).buffer(32); CLEAR.append((g, g.bounds, {k for k in KIND if not k.startswith(TALL)}, 'inorbit cylinder'))      # the mall's white cylinder: no pole or lamp before it (dossier: centre +-3 m)
# Large hoardings keep 120 m away from landmarks (at Inorbit's west gate stands a big peepal, and the photos show free sky). The strip at Inorbit between the service lane (OSM way through (309,526) and (376,274)) and the west wall is dressed by the landmark.
ADS = {k for k in KIND if k.startswith('hoarding')}; g = unary_union([p.buffer(120, 3) for p in MARKS] + [Point(345., 505.).buffer(120), LineString([(540., 748.), (950., 643.)]).buffer(120)]); CLEAR.append((g, g.bounds, set(KIND) - ADS, 'no hoardings near landmarks'))      # 120 m round every landmark building and the cable bridge
g = Polygon([(311, 526), (319, 483), (334, 430), (349, 376), (364, 323), (378, 274), (387.1, 270.4), (365.2, 341.3), (321.4, 482.6), (321, 526)]); CLEAR.append((g, g.bounds, {k for k in KIND if k.startswith(('manhole', 'drain_grate', 'leaf_litter'))} | {'wire'}, 'inorbit west lane'))
# Knowledge City's lane side: the landmark draws gate 6 (canopy, pylon), the wavy wall and the guitar. The plot line before them carries nothing of ours but street lamps, covers and
# the mapped boom (corridor-knowledge.md, 1800 and 1850 m: columns, fin fence, trees, no office wall); and no pole or board between the lane and the gate or the guitar.
g = Polygon([(-85.8, 565.5), (-39.2, 510.6), (-43.7, 506.7), (-34.7, 496.1), (-14.9, 512.9), (-23.9, 523.6), (-19.2, 527.6), (-65.9, 582.4)]); keep = {k for k in KIND if k.startswith(('lamp_single', 'lamp_twin', 'manhole', 'drain_grate', 'leaf_litter', 'boom_'))} | {'wire'}
for g in (g, Point(-55.5, 560.).buffer(13), Point(-24.5, 531.).buffer(13)): CLEAR.append((g, g.bounds, keep, 'elixir'))
# Tech Park Block A: its ring ends 1 m before the kerb (out 21) and at gate 1. Dossier, April and October 2026: no stalls, poles or boards on this front, and gate 1 is a granite portal with
# nothing before it. So the zone goes on over the kerb and 12 m past the gate; our two stone piers, the poles and the carts there go. Speed and no-stopping signs may stay at the kerb.
tp = lambda u, o: (78.44 - .78609 * u - .61811 * o, 336.28 - .61811 * u + .78609 * o)      # the landmark's own frame (src/landmarks/tech-park/frame.ts): along the front, out from the glass
g = Polygon([tp(-10, 0), tp(210, 0), tp(210, 26), tp(-10, 26)]); CLEAR.append((g, g.bounds, {k for k in KIND if k.startswith(('lamp_single', 'lamp_twin', 'manhole', 'drain_grate', 'leaf_litter', 'sign_sp', 'sign_nostop', 'rail_arch', 'rail_median'))} | {'wire'}, 'tech-park front'))
def cleared(kind, x, z, x1=None, z1=None):
    for g, (a, b, c, d), keep, _ in CLEAR:
        if kind in keep: continue
        if x1 is not None:
            if g.intersects(LineString([(x, z), (x1, z1)])): return True
        elif a - 2 < x < c + 2 and b - 2 < z < d + 2 and g.distance(Point(x, z)) < (1.5 if kind.startswith('wall_') else .01): return True
    return False
def near(x, z, r):
    a, b = int(x // 4), int(z // 4); n = int(r // 4) + 2
    for i in range(a - n, a + n + 1):
        for j in range(b - n, b + n + 1):
            for q in CELL.get((i, j), ()): yield q
def free(x, z, r):
    for X, Z, q in near(x, z, r + 2):
        if (X - x) ** 2 + (Z - z) ** 2 < (r + q) ** 2: return False
    return True
RING = np.array([(math.cos(a), math.sin(a)) for a in np.arange(8) * math.pi / 4] + [(0, 0)])
FLAT = {'wire', 'manhole', 'manhole_sq', 'drain_grate', 'bunting', 'gantry_beam', 'gantry_panel', 'kite', 'pole_banner', 'litter', 'leaf_litter', 'coil_a', 'coil_b', 'coil_c', 'coil_d'}
TOP = {'lamp_mast': 22, 'pylon': 25, 'hoarding_uni': 14, 'hoarding': 7, 'signal_arm': 7, 'cctv_pole': 7, 'gantry_leg': 8, 'lane_arch': 8}
# Piers of flyovers and metro, by the game's own sum. Seen on 25 December: rails, carts and even a bus shelter stood inside some of them.
PIERS = json.loads(subprocess.run(['node', f'{ROOT}/tests/props-piers.mjs'], capture_output=True, text=True, check=True, cwd=ROOT).stdout); assert len(PIERS) > 300, 'piers not found'
PA = np.array(PIERS)
for x, z, r, *_ in PIERS: CELL.setdefault((int(x // 4), int(z // 4)), []).append((x, z, r + .1))
def in_pier(x, z, y, r=.12): d = np.hypot(PA[:, 0] - x, PA[:, 1] - z) - PA[:, 2]; return bool(((d < r) & (PA[:, 3] - 1.5 < y) & (y < PA[:, 4])).any())
def in_lane(x, z, y, top=2, by=.1):
    """Inside the lanes of any road or deck at about this height. The rasters only know the ground."""
    p = Point(x, z)                                             # top: how high the thing reaches, so that no lamp grows through a deck above it
    for k in LT.query(p.buffer(9)):
        q = LQ[k]; l = LANES[k]
        if l.distance(p) < q.w / 2 - by:
            s = l.project(p)
            if 0 < s < l.length and -1.6 < float(np.interp(s, q.s, q.P[:, 2])) - y < top: return True
    return False
# Every 50 m of these roads was looked at (docs/research/corridor-*.md, tables with x, z): hedges, stone walls and concrete barriers in the median, lamps with crossed arms, one line of poles.
def surveyed(f): return [[float(v) for v in m] for m in re.findall(r'^\| *\d+ *\| *17\.\d+, *78\.\d+ *\| *(-?[\d.]+), *(-?[\d.]+) *\|', open(f'{ROOT}/docs/research/{f}').read(), re.M)]
KCR = np.array(surveyed('corridor-knowledge.md')); RODE = np.vstack([KCR, surveyed('corridor-bridge.md')]); assert len(KCR) > 60, 'corridor tables not read'
def on_ride(A, x, z, d): return float(np.hypot(A[:, 0] - x, A[:, 1] - z).min()) < d
BOW = {'lamp_twin': 'lamp_bow2', 'lamp_single': 'lamp_bow1'}       # crossed arms with folded triangles: photos kv3277305_0156, _0159, kv3322917_0111, _0114 on Knowledge City Road; guess: the same type on the rest of that ride
# Nobody sells anything on a median: stalls, carts, kiosks, their goods and what else needs people on foot. A rule for all of them, wherever in this file they are placed; tested in tests/props-scatter.test.ts.
TRADE = {'tea_stall', 'tiffin_cart', 'fruit_cart', 'coconut_cart', 'pan_shop', 'juice_stand', 'chaat_cart', 'mirchi_cart', 'flower_stall', 'stall_shut', 'umbrella_stand', 'stool', 'chair', 'crate', 'bottle_crate', 'basket', 'carton', 'sack', 'water_can', 'coconut', 'gas_cyl', 'bucket', 'atm', 'shrine', 'cycle_stand', 'bike_dock', 'laundry', 'garbage_heap', 'rangoli_a', 'rangoli_b', 'rangoli_c', 'fastfood', 'idli_bike', 'banana_table', 'helmet_rack', 'plot_notice'} & set(KIND)
FOOT = {SID[k] for k in ('footpath', 'kerb', 'kerb_yb', 'kerb_bw')}
def between(x, z, reach=13.):
    """On a median by the map: to the right of two one-way carriageways that run in opposite directions, both close by (traffic keeps left, so the median is on everybody's right)."""
    p = Point(x, z); H_ = []
    for k in LT.query(p.buffer(22)):
        q = LQ[k]
        if q.cls not in MAJOR and q.cls != 'tertiary' or not q.e['oneway'] or q.deck or q.under: continue
        s = LANES[k].project(p); i = min(len(q.s) - 1, int(round(s / max(q.L, .1) * (len(q.s) - 1)))); dx, dz = x - q.P[i, 0], z - q.P[i, 1]
        if 1 < s < q.L - 1 and dx * q.N[i, 0] + dz * q.N[i, 1] < 0 and LANES[k].distance(p) < q.w / 2 + reach: H_.append(float(q.H[i]))
    return any(abs(((a - b + 180) % 360) - 180) > 140 for i, a in enumerate(H_) for b in H_[i + 1:])
def island(x, z):
    """Nobody walks here: a median, or planted ground with a carriageway close by on nearly every side."""
    s = int(S(x, z))
    if s in (SID['median'], SID['median_hard']) or between(x, z): return True
    if s in FOOT: return False
    r = np.arange(1, 16, .5); return sum(bool(ROAD[S(x + r * math.sin(a), z + r * math.cos(a))].any()) for a in np.arange(0, 6.28, .393)) > 11
def emit(kind, x, y, z, h, scale=1, seed=None, *more):
    if kind != 'wire' and cleared(kind, x, z): return no('kept clear for a landmark')
    if kind in TRADE and island(x, z) and not (kind in ('crate', 'stool') and math.dist((x, z), (201.4, 457.2)) < 4): return no('trade on a median')      # seats of the kiosk under the tube bridge: the raster calls its forecourt a paved median
    if kind in BOW and on_ride(KCR, x, z, 45): kind = BOW[kind]
    if kind not in ('wire', 'bunting', 'kite') and in_pier(x, z, y): return no('in a pier')
    if kind not in FLAT and kind != 'lane_arch':                # the arch stands over a lane; its own rule looks at both feet
        t = TOP.get(kind) or (10 if kind.startswith(('lamp_', 'pole_')) else 2)
        if in_lane(x, z, y, t): return no('in a lane')
        if kind.startswith('rail_'):                            # panels are 2.4 m long: their ends must stay out too
            c, sn = math.cos(math.radians(h)), math.sin(math.radians(h))
            if any(in_lane(x + c * d, z + sn * d, y, 2, .05) for d in (-1.2, -.8, -.4, .4, .8, 1.2)): return no('in a lane')
            if any(in_pier(x + c * d, z + sn * d, y, .05) for d in (-1.2, -.8, -.4, .4, .8, 1.2)): return no('in a pier')
    k = (int(x // TILE), int(z // TILE))
    if not (TI0 <= k[0] <= TI1 and TJ0 <= k[1] <= TJ1): return no('outside')
    seed = int(rng.integers(0, 1000)) if seed is None else seed; l = [KIND[kind], round(float(x), 2), round(float(y), 2), round(float(z), 2), round(float(h) % 360, 3), round(float(scale), 3), seed, *[round(float(m), 2) if isinstance(m, float) else m for m in more]]
    OUT.setdefault(k, []).append([int(v) if isinstance(v, float) and v == int(v) else v for v in l]); COUNT[kind] = COUNT.get(kind, 0) + 1; return True
def no(why): REJECT[why] = REJECT.get(why, 0) + 1; return False
def put(kind, x, z, h, r=0.3, scale=1, seed=None, more=(), y=None, tall=False, ok=None, gap=None, house=0.15, hold=True, shape=None):
    """One thing on the ground. r: radius of its foot (or shape=(half width, half depth) turned by the heading); gap: free room to others."""
    g = r if gap is None else gap
    if shape: c, s = math.cos(math.radians(h)), math.sin(math.radians(h)); L = [(x + a * shape[0] * c - b * shape[1] * s, z + a * shape[0] * s + b * shape[1] * c) for a in np.linspace(-1, 1, max(3, int(shape[0] * 4) + 1)) for b in (-1, 0, 1)]; px, pz = np.array(L).T
    else: px, pz = x + RING[:, 0] * r, z + RING[:, 1] * r
    s = S(px, pz)
    if ROAD[s].any(): return no('road')
    if ok is not None and not ok[s].all(): return no('surface')
    if g > 0 and not free(x, z, g): return no('crowded')
    foot = Point(x, z).buffer(max(r, max(shape) if shape else 0) + house, 4) if not shape else Polygon([L[0], L[2], L[-1], L[-3]]).buffer(house)
    if len(BT.query(foot, 'intersects')): return no('building')
    if tall and len(DT.query(Point(x, z).buffer(1.2), 'intersects')): return no('deck above')
    if y is None: y = float(np.min(H.at(px, pz))) if r > 0.8 or shape else float(H.at(x, z)); y += float(RAISE[S(x, z)])
    if kind not in FLAT and (shape or r > .5) and any(in_lane(a, b, y, 2, .2) for a, b in (((L[i][0], L[i][1]) for i in (0, 2, -1, -3, len(L) // 2 - 1, len(L) // 2 + 1)) if shape else zip(px, pz))): return no('in a lane')      # the whole foot, not only its middle
    if kind not in FLAT and (shape or r > .5) and any(in_pier(a, b, y, .1) for a, b in zip(px, pz)): return no('in a pier')
    if not emit(kind, x, y, z, h, scale, seed, *more): return False
    if hold: CELL.setdefault((int(x // 4), int(z // 4)), []).append((x, z, g))
    return True
def hold(x, z, r): CELL.setdefault((int(x // 4), int(z // 4)), []).append((x, z, r))

# ---- road edges, sampled every 2 m, with what lies on either side ----
OFF = np.arange(-1.5, 11, 0.25)
class Edge: pass
E = []
for i, e in enumerate(EDGES):
    p = np.array(e['pts'], float)[:, [0, 2, 1]]; L = float(cum(p)[-1]); q = Edge(); q.i, q.e, q.L, q.cls, q.w, q.name = i, e, L, e['cls'], e['w'], e.get('name') or ''; q.deck = bool(e.get('bridge')) or e.get('layer', 0) > 0; q.under = e.get('layer', 0) < 0 or bool(e.get('tunnel'))
    n = max(1, int(round(L / 2))); s = cum(p); t = np.linspace(0, L, n + 1); q.s = t; q.P = np.stack([np.interp(t, s, p[:, k]) for k in range(3)], 1); q.N = geo.normals(q.P); q.H = np.degrees(np.arctan2(-q.N[:, 1], -q.N[:, 0])) ; d = np.gradient(q.P[:, :2], axis=0) if n > 1 else np.repeat(np.diff(q.P[:, :2], axis=0), 2, 0); q.H = np.degrees(np.arctan2(d[:, 0], -d[:, 1])) % 360
    q.side = {}
    if not q.deck and not q.under:
        for sd in (1, -1):                                     # 1 left of travel, -1 right
            o = q.w / 2 + OFF; ids = S(q.P[:, 0, None] + sd * q.N[:, 0, None] * o, q.P[:, 1, None] + sd * q.N[:, 1, None] * o); off = ~ROAD[ids] | (ids == SID['water']); k0 = np.where(off.any(1), off.argmax(1), 999)
            kk = np.minimum(k0, len(OFF) - 1); after = np.arange(len(OFF))[None] >= kk[:, None]; stop = after & ROAD[ids]; k1 = np.where(stop.any(1), stop.argmax(1), len(OFF)); pick = np.minimum(kk + 3, len(OFF) - 1)
            q.side[sd] = dict(k=np.where(k0 < 999, o[kk], np.nan), room=np.where(k0 < 999, (k1 - kk) * 0.25, 0), id=np.where(k0 < 999, ids[np.arange(len(ids)), pick], 0), ids=ids, kk=kk)
    E.append(q)
LQ = [q for q in E if q.cls != 'foot' and q.L > .5]; LANES = [LineString([(a[0], a[2]) for a in q.e['pts']]) for q in LQ]; LT = STRtree(LANES)      # the road as drawn: points taken every 2 m cut its bends short by up to 0.4 m
MAJOR = {'trunk', 'primary', 'secondary'}; MID = MAJOR | {'tertiary', 'link'}
INC = {}
for q in E: INC.setdefault(q.e['a'], []).append((q, 0)); INC.setdefault(q.e['b'], []).append((q, 1))
def degree(n): return len([1 for q, _ in INC.get(n, ()) if q.cls != 'foot'])
def spot(q, s, sd, off):
    """Point `off` metres beyond the road edge on a side; None where there is no verge."""
    k = max(0, min(len(q.s) - 1, int(round(s / q.L * (len(q.s) - 1))))) if q.L else 0; d = q.side.get(sd)
    if d is None or not np.isfinite(d['k'][k]) or d['k'][k] > q.w / 2 + 2.5: return None
    o = d['k'][k] + off; return q.P[k, 0] + sd * q.N[k, 0] * o, q.P[k, 1] + sd * q.N[k, 1] * o, float(q.H[k]), float(d['room'][k]), int(d['id'][k]), k
T('road sides read')
elems = {n: load_osm(n) for n in ('nodes', 'lines', 'land')}
def osm(key, val): return [(float((e['lon'] - geo.LON0) * geo.MX), float(-(e['lat'] - geo.LAT0) * geo.MZ), e.get('tags', {})) for e in elems['nodes'] if (e.get('tags') or {}).get(key) == val]
ROADLINES = [LineString(q.P[:, :2]) for q in E if q.cls != 'foot' and not q.deck and not q.under]; RIDX = [q for q in E if q.cls != 'foot' and not q.deck and not q.under]; RT = STRtree(ROADLINES)
def nearest_road(x, z, r=25, want=None):
    best = None
    for k in RT.query(Point(x, z).buffer(r)):
        q = RIDX[k]; d = ROADLINES[k].distance(Point(x, z))
        if (want is None or want(q)) and (best is None or d < best[0]): best = (d, q, ROADLINES[k].project(Point(x, z)))
    return best
def along(q, s): k = min(len(q.s) - 1, max(0, int(round(s / max(q.L, .1) * (len(q.s) - 1))))); return q.P[k], q.N[k], float(q.H[k]), k

# ---- trees already planted keep their place ----
nt = 0
for f in glob.glob(f'{WORLD}/scatter/plants_*_*.json'):
    for t in json.load(open(f)):
        if t[0] <= 11: hold(t[1], t[3], .4); nt += 1
T('trees kept clear', nt)
# ---- things with a place of their own, seen on photos; first, so that nothing else takes their room ----
if 'tea_kiosk' in KIND:
    def here(kind, x, z, h, seed=1, dy=0): y = float(H.at(x, z)) + float(RAISE[S(x, z)]) + dy; ok = emit(kind, x, y, z, h, 1, seed); ok and hold(x, z, 1.4 if kind not in ('crate', 'stool', 'bucket') else .3); return ok
    # Blue tube bridge (docs/research/landmarks/tube-bridge.md, section 6): kiosk under the north stair, front to the road; food cart and seats before it (corridor-knowledge.md, 100 m); umbrella seller at the south stair.
    n0 = here('tea_kiosk', 201.4, 457.2, 38, 3) + here('tiffin_cart', 198.2, 459.9, 128, 5) + here('fruit_cart', 193.5, 489.5, 218, 7); c, s = math.cos(math.radians(38)), math.sin(math.radians(38))
    for a, b, k in ((-2.2, 1.7, 'crate'), (-1.75, 1.75, 'crate'), (-.9, 2.3, 'crate'), (.2, 2.2, 'stool'), (.7, 2.0, 'stool')): n0 += here(k, 201.4 + a * c - b * s, 457.2 + a * s + b * c, 38 + 40 * a, 11)      # guess: how the seats lie
    # (The double grey bins and the NO HALTING board before building 12A are drawn by src/landmarks/mindspace-south.)
    T('things with a place of their own', n0, 'of 8')

# ---- 1. measured things ----
xy = lambda la, lo: tuple(float(v) for v in ll2xz(la, lo))
# PHOTO: positioned photographs. The camera position is known, the thing stands a few metres away: search outwards from there.
def around(kind, la, lo, h, r, reach=14, **kw):
    x, z = xy(la, lo)
    for d in np.arange(0, reach, 0.75):
        for a in range(0, 360, 30 if d else 360):
            if put(kind, x + math.sin(math.radians(a)) * d, z - math.cos(math.radians(a)) * d, h, r, **kw): return True
    print('  no room for', kind, la, lo); return False
around('police_booth', 17.437419, 78.380156, 200, 1.05); around('barricade', 17.437419, 78.380156, 170, 0.8); around('barricade', 17.437445, 78.380175, 230, 0.8)
around('totem', 17.4491389, 78.3793389, 190, 0.7, house=0); around('cctv_pole', 17.4507583, 78.3801639, 150, 0.4); around('police_umbrella', 17.4507583, 78.3801639, 180, 0.8)
SIG = osm('highway', 'traffic_signals'); nsig = 0
for x, z, _ in SIG:
    # Several nodes lie on the approach at the stop line: that is where the post belongs. Others sit on the crossing: walk back to the kerb.
    seen = set()
    for q in RIDX:
        if q.cls not in MID or q.cls == 'link' and q.L < 12: continue
        l = LineString(q.P[:, :2]); d = l.distance(Point(x, z))
        if d > 3: continue
        s = l.project(Point(x, z)); dirs = [1] if q.e['oneway'] else [1, -1]
        for dr in dirs:
            if (dr > 0 and s < 6) or (dr < 0 and s > q.L - 6): continue
            key = round(((q.H[0] if dr > 0 else q.H[0] + 180) % 360) / 40)
            if key in seen: continue
            t = s
            for _ in range(14):
                p = spot(q, t, dr, 0.7)
                if p and p[3] > 0.9 and put('signal_arm', p[0], p[1], p[2] + (0 if dr > 0 else 180), 0.25, more=(q.e['b'] if dr > 0 else q.e['a'], q.i), tall=True, house=0): seen.add(key); nsig += 1; break
                t -= dr * 2
                if t < 2 or t > q.L - 2: break
            else: continue
            m = spot(q, t, -dr, 0.6)
            if m and MEDIAN[m[4]] and m[3] > 0.8: put('signal_post', m[0], m[1], m[2] + (0 if dr > 0 else 180), 0.2, more=(q.e['b'] if dr > 0 else q.e['a'], q.i), house=0)
T('signals', nsig, 'from', len(SIG), 'mapped')
nstop = 0; STOPS = []; BOOMS = []                               # for traffic, written to props_places.json
for x, z, t in osm('highway', 'bus_stop'):
    b = nearest_road(x, z, 22, lambda q: q.cls in MID or q.cls in ('residential', 'service'))
    if not b: continue
    d, q, s = b; P, N, h, k = along(q, s); left = (x - P[0]) * N[0] + (z - P[1]) * N[1] > -0.5 or q.e['oneway']; sd = 1 if left else -1; hh = h if left else h + 180; done = False
    for ds in [0, 4, -4, 8, -8, 12, -12, 18, -18]:
        for kind, half, dep, off in (('bus_shelter_long', 4.7, 1.15, 1.75), ('bus_shelter', 2.75, 1.0, 1.55)):
            if kind == 'bus_shelter_long' and (q.cls not in MAJOR): continue
            p = spot(q, s + ds, sd, off)
            if p and 0 <= s + ds <= q.L and p[3] > off + dep and put(kind, p[0], p[1], hh - 90, shape=(half, dep), gap=2.6, more=(0, int(rng.integers(0, 99))), house=0.05): done = True; STOPS.append(dict(name=t.get('name') or '', kind=kind, x=round(p[0], 2), z=round(p[1], 2), h=round(hh % 360, 1), edge=q.i, s=round(float(s + ds), 1), dir=1 if left else -1)); break
        if done: break
    p = spot(q, s + (ds if done else 0) + (6.2 if left else -6.2), sd, 0.55)
    if p and put('bus_pole', p[0], p[1], hh, 0.2, house=0) and not done: STOPS.append(dict(name=t.get('name') or '', kind='bus_pole', x=round(p[0], 2), z=round(p[1], 2), h=round(hh % 360, 1), edge=q.i, s=round(float(s), 1), dir=1 if left else -1))
    if done:
        nstop += 1; p = spot(q, s + ds - (6 if left else -6), sd, 0.8)
        if p: put('bin_pair', p[0], p[1], hh - 90, 0.5, house=0)
T('bus shelters', nstop, 'of 47 stops')
for x, z, _ in osm('amenity', 'bench'):
    b = nearest_road(x, z, 60); h = heading(x - along(b[1], b[2])[0][0], z - along(b[1], b[2])[0][1]) if b else 0; put('bench', x, z, h + 180, 0.7, house=0)
for x, z, _ in osm('amenity', 'post_box'): around('letter_box', *[float(v) for v in geo.xz2ll(x, z)], 90, 0.3)
towers = [(x, z) for x, z, _ in osm('power', 'tower')]
for e in elems['lines']:
    if (e.get('tags') or {}).get('power') == 'line' and 'geometry' in e:
        p = way_xz(e)
        for k, (x, z) in enumerate(p):
            if min([math.dist((x, z), t) for t in towers], default=9) > 3: towers.append((float(x), float(z)))
LINES = [way_xz(e) for e in elems['lines'] if (e.get('tags') or {}).get('power') == 'line' and 'geometry' in e]; pylon_at = {}
for x, z in towers:
    h = 0
    for p in LINES:
        d = np.hypot(p[:, 0] - x, p[:, 1] - z); k = int(d.argmin())
        if d[k] < 4: a, b = p[max(0, k - 1)], p[min(len(p) - 1, k + 1)]; h = heading(b[0] - a[0], b[1] - a[1])
    for r, a in [(0, 0)] + [(r, a) for r in (.8, 1.5, 2.2, 3, 4.5) for a in range(0, 360, 45)]:
        X, Z = x + r * math.cos(math.radians(a)), z + r * math.sin(math.radians(a))
        if put('pylon', X, Z, h, 1.6, gap=1.8, house=0, shape=(1.6, 1.6)): pylon_at[(round(x, 1), round(z, 1))] = (X, Z, h, float(H.at(X, Z)) + float(RAISE[S(X, Z)])); break
def wire(x0, y0, z0, x1, y1, z1, n=1, sag=None):
    if cleared('wire', x0, z0, x1, z1): return no('kept clear for a landmark')
    l = math.dist((x0, z0), (x1, z1)); emit('wire', x0, y0, z0, heading(x1 - x0, z1 - z0), l, None, round(y1 - y0, 2), n)
for p in LINES:
    q = [pylon_at.get((round(float(a), 1), round(float(b), 1))) for a, b in p]
    for a, b in zip(q, q[1:]):
        if a and b and math.dist(a[:2], b[:2]) < 420:
            for y, r in ((16.3, 2.6), (18.9, 2.3), (21.5, 2.0)):
                for sd in (-1, 1): ca, sa, cb, sb = math.cos(math.radians(a[2])), math.sin(math.radians(a[2])), math.cos(math.radians(b[2])), math.sin(math.radians(b[2])); s2 = sd if ca * cb + sa * sb > 0 else -sd; wire(a[0] + ca * r * sd, a[3] + y, a[1] + sa * r * sd, b[0] + cb * r * s2, b[3] + y, b[1] + sb * r * s2)
T('pylons', COUNT.get('pylon', 0), 'of', len(towers))

# ---- 2. gates. Lift gates get a boom, a cabin and a visitor board; compound gates get pillars where the road enters an office plot ----
LAND = [(Polygon(way_xz(e)), e.get('tags') or {}) for e in elems['land'] if 'geometry' in e and len(e['geometry']) > 3]; LAND = [(p if p.is_valid else p.buffer(0), t) for p, t in LAND]
OFFICE = [p for p, t in LAND if t.get('landuse') in ('commercial', 'industrial', 'education', 'government')]; OT = STRtree(OFFICE); BUILDING = [p for p, t in LAND if t.get('landuse') == 'construction']; HOMES = [p for p, t in LAND if t.get('landuse') == 'residential']; HT = STRtree(HOMES)
# The Mindspace campus (docs/research/landmarks/mindspace.md, section 6) has street furniture of its own: no hawkers, loose cables or banners; its gates, cabins, totems and hoardings belong to the landmark.
PARK = next((Polygon(way_xz(e)).buffer(0) for e in elems['land'] if e.get('id') == 292816639), None); assert PARK is not None, 'Mindspace outline (way 292816639) not in the map data'
NOT_PARK = {'boom_post', 'boom_arm', 'boom_rest', 'cabin', 'visitor_board', 'gate_board', 'gate_pier', 'totem', 'hoarding', 'hoarding_uni', 'wall_site', 'wall_paint', 'poster_row', 'flex_banner', 'pole_banner', 'bunting', 'wire', 'pole_psc', 'pole_tube', 'transformer_dp', 'garbage_heap',
            'bin_wet', 'bin_dry', 'bin_pair', 'rail_foot', 'laundry', 'shrine', 'rangoli_a', 'rangoli_b', 'rangoli_c', 'stall_shut', 'umbrella_stand', 'tea_stall', 'tiffin_cart', 'fruit_cart', 'coconut_cart', 'pan_shop', 'juice_stand', 'flower_stall', 'chaat_cart', 'mirchi_cart', 'fastfood', 'idli_bike', 'banana_table', 'helmet_rack', 'auto_stand', 'plot_notice', 'lane_arch', 'median_box', 'police_kiosk', 'gate_mirror', 'nopark_board'}
CLEAR.append((PARK, PARK.bounds, set(KIND) - NOT_PARK, 'mindspace')); IN_PARK = lambda x, z, r=0: PARK.distance(Point(x, z)) <= r
# No private banners, posters or painted walls along the fronts of the campuses: Mindspace, Sattva and its neighbour, Inorbit.
NOTICE = {'flex_banner', 'poster_row', 'wall_paint', 'bunting', 'plot_notice'}; assert CAMPUS, 'no buildings of the campuses found'
g = unary_union([PARK.buffer(45, 3)] + [p.buffer(70, 3) for p in CAMPUS]); CLEAR.append((g, g.bounds, set(KIND) - NOTICE, 'campus front'))
INNER = {q.i for q in E if q.cls == 'tertiary' and q.e['oneway'] and not q.deck and not q.under and IN_PARK(*q.P[len(q.P) // 2, :2])}
def within(tree, x, z, r=0): return len(tree.query(Point(x, z).buffer(r) if r else Point(x, z), 'intersects')) > 0
GATES = []
def stable(x, z):
    """Id of a boom from its place as the pack stores it; src/props/town.ts has the same sum."""
    f = lambda v: math.floor((v // TILE + round((round(float(v), 2) / TILE - v // TILE) * 65535) / 65535) * TILE)
    return f'b{f(x)}_{f(z)}'
def gate(x, z, lift):
    if IN_PARK(x, z, 3): return
    b = nearest_road(x, z, 9, lambda q: q.cls in ('service', 'residential', 'tertiary'))
    if not b or any(math.dist((x, z), g[:2]) < 14 for g in GATES): return
    d, q, s = b; P, N, h, k = along(q, s); w = q.w
    if w > 13 or q.L < 6: return
    # inwards = away from the bigger road
    a, bn = q.e['a'], q.e['b']; ra = max([{'primary': 4, 'trunk': 4, 'secondary': 3, 'tertiary': 2, 'residential': 1}.get(o.cls, 0) for o, _ in INC[a] if o is not q], default=0); rb = max([{'primary': 4, 'trunk': 4, 'secondary': 3, 'tertiary': 2, 'residential': 1}.get(o.cls, 0) for o, _ in INC[bn] if o is not q], default=0); inn = h if ra >= rb else h + 180
    nx, nz = -math.cos(math.radians(inn)), -math.sin(math.radians(inn)); fx, fz = math.sin(math.radians(inn)), -math.cos(math.radians(inn)); y = float(P[2]); GATES.append((float(P[0]), float(P[1]), inn, w, lift))
    side = lambda o, f: (P[0] + nx * o + fx * f, P[1] + nz * o + fz * f)          # o to the left when going in
    for sd in (1, -1):
        px, pz = side(sd * (w / 2 + 0.75), -1.0); put('gate_pier', px, pz, inn, 0.42, gap=0.3, house=0)
    if lift:
        two = w > 5.4; arm = (w / 2 - 0.15) if two else w - 0.3
        for sd in ((1, -1) if two else (1,)):
            f = 3.5 if sd > 0 else 4.3; px, pz = side(sd * (w / 2 + 0.45), f)
            # the arm points along local +x: from the left post that is to the right when going in
            if put('boom_post', px, pz, inn if sd > 0 else inn + 180, 0.25, gap=0.25, house=0, more=(round(arm / 3.6, 3), sd)): BOOMS.append(dict(id=stable(px, pz), x=round(px, 2), y=round(y, 2), z=round(pz, 2), h=round((inn if sd > 0 else inn + 180) % 360, 1), both=not two, edge=q.i, s=round(float(s), 1), dir=(1 if inn == h else -1) * (1 if sd > 0 else -1), w=round(float(w), 1), open=round(arm, 2)))
        for sd in (1, -1):
            px, pz = side(sd * (w / 2 + 1.75), 5.6)
            if put('cabin', px, pz, inn + 90 * sd, 1.35, gap=1.0, house=0):
                # what stands round a guard's cabin (street-kit.md section 13): his chair, a can of water, cones at the kerb, a round mirror for those who leave. guess: how many gates have which
                for what, o, f, a, c in (('chair', 1.5, 3.75, 180, .9), ('water_can', 1.3, 7.35, 0, .6), ('cone', .32, -7.6, 0, .55), ('cone', .32, -9.0, 0, .55), ('cone', .32, 9.2, 0, .3)):
                    if rng.random() < c: put(what, *side(sd * (w / 2 + o), f), inn + a + rng.normal(0, 14), .22 if what == 'chair' else .16, gap=.2, house=0)
                if rng.random() < .5: put('gate_mirror', *side(-sd * (w / 2 + .6), -1.9), inn + 180 + sd * 22, .12, gap=.2, house=0)
                if rng.random() < .3: put('nopark_board', *side(sd * (w / 2 + .75), -5.2), inn, .25, gap=.25, house=0)
                break
        px, pz = side(w / 2 + 1.0, -3.2); put('visitor_board', px, pz, inn, 0.45, house=0); px, pz = side(w / 2 + 0.5, 1.2); put('gate_board', px, pz, inn, 0.2, gap=0.1, house=0) if rng.random() < .4 else None
        for sd in (1, -1):
            for f in (-3, -4.6, -6.2):
                px, pz = side(sd * (w / 2 + 0.35), f); put('bollard', px, pz, inn, 0.1, house=0) if rng.random() < .8 else None
for x, z, _ in osm('barrier', 'lift_gate'): gate(x, z, True)
nl = len(GATES)
for x, z, _ in osm('barrier', 'gate'):
    if within(OT, x, z, 6): gate(x, z, rng.random() < 0.35)
T('gates', nl, 'lift gates and', len(GATES) - nl, 'office gates')

# ---- 3. compound walls. Mapped walls as mapped; office plots along their land-use outline where it runs beside a road; building sites in blue sheets ----
def wall_run(kind, p, piece, tint, pier=None, ok=OPEN, gate_gap=True, h_in=None, keep=lambda x, z: True, paint=0.0):
    """Walls stand on the outline p, cut where a road, path or building comes through."""
    P = np.asarray(p, float); s = cum(P); L = s[-1]; n = int(L / piece)
    if n < 2: return 0
    q = np.stack([np.interp(np.linspace(0, L, n + 1), s, P[:, k]) for k in (0, 1)], 1); done = 0; prev = False
    for a, b in zip(q, q[1:]):
        m = (a + b) / 2; l = math.dist(a, b); good = l > 0.4 and keep(*m)
        if good:
            g = np.linspace(0, 1, 5)[:, None]; pts = a + (b - a) * g; ids = S(pts[:, 0], pts[:, 1]); good = ok[ids].all() and not len(BT.query(LineString([a, b]).buffer(0.5), 'intersects')) and not any(math.dist(m, G[:2]) < G[3] / 2 + 2.2 for G in GATES)
            if good:
                nb = nearest_road(*m, 9)
                if nb and nb[0] < nb[1].w / 2 + 0.45: good = False
        if good:
            h = heading(b[0] - a[0], b[1] - a[1]) - 90; y = float(min(H.at(*a), H.at(*b)) + max(0, RAISE[ids].min()))
            emit(kind, m[0], y, m[1], h, 1, tint, round(l + 0.02, 3)); done += 1
            for t in np.arange(0, 1, 1.5 / l): hold(*(a + (b - a) * t), 0.25)
            if pier and not prev: emit(pier, a[0], y, a[1], h, 1, tint)
            if paint and rng.random() < paint and l > 1.8: PAINT.append((m[0], y, m[1], h))
        elif prev and pier: emit(pier, a[0], float(H.at(*a)), a[1], 0, 1, tint)
        prev = good
    return done
PAINT = []; nw = 0
for e in elems['lines'] + elems['land']:
    t = e.get('tags') or {}
    if t.get('barrier') in ('wall', 'fence') and 'geometry' in e: nw += wall_run('wall_precast' if t['barrier'] == 'wall' and rng.random() < .5 else 'wall_it', way_xz(e), 3, int(rng.integers(0, 90)), 'wall_pier')
def toroad(r): return lambda x, z: (lambda b: b is not None and b[1].cls != 'service')(nearest_road(x, z, r))
for p in OFFICE:
    if p.area < 1500 or p.geom_type != 'Polygon': continue
    tint = int(rng.integers(0, 90)); nw += wall_run('wall_it', np.array(p.buffer(-0.6).exterior.coords) if p.buffer(-0.6).geom_type == 'Polygon' and not p.buffer(-0.6).is_empty else np.array(p.exterior.coords), 3, tint, 'wall_pier', keep=toroad(20))
for p in BUILDING:
    if p.geom_type == 'Polygon': nw += wall_run('wall_site', p.exterior.coords, 2.4, int(rng.integers(0, 90)), keep=toroad(40))
T('wall pieces', nw)

# ---- 4. junction furniture: high masts, booths, umbrellas, blinkers, cones ----
BIG = []
for n, nd in enumerate(NODES):
    c = [q for q, _ in INC.get(n, ()) if q.cls in MAJOR and not q.deck]
    if len(c) >= 3 and all(math.dist((nd[0], nd[2]), b[:2]) > 90 for b in BIG): BIG.append((nd[0], nd[2], n))
for x, z, n in BIG:
    for r in np.arange(0, 45, 3):
        if any(put('lamp_mast', x + r * math.cos(a), z + r * math.sin(a), 0, 0.8, gap=1.2, tall=True) for a in rng.permutation(12) * math.pi / 6): break
for k, (x, z, n) in enumerate(BIG):
    want = [('police_booth', 1.05, .3), ('police_umbrella', 0.8, .45), ('cctv_pole', 0.35, .9), ('feeder_box', 0.6, .9), ('telecom_box', 0.6, .6)]
    for kind, r, pr in want:
        if rng.random() > pr: continue
        for t in range(60):
            a, d = rng.random() * 6.28, 8 + rng.random() * 34; X, Z = x + d * math.cos(a), z + d * math.sin(a); s = int(S(X, Z))
            if s in (SID['median_hard'], SID['footpath'], SID['median'], SID['kerb_yb']) and put(kind, X, Z, heading(X - x, Z - z), r, gap=r + .4): break
T('big junctions', len(BIG))

# ---- 5. lamps. Dual roads: twin arms in the median every 30 m; others: one arm on the left; lanes: small lamp on alternate sides, 36 m ----
LAMPS = []; PLACED = []                                        # PLACED: stretches whose lamps were measured, no others there
def lamp_ok(x, z, d=17): return all((x - a) ** 2 + (z - b) ** 2 > d * d for a, b in PLACED) and all((x - a) ** 2 + (z - b) ** 2 > d * d for a, b in LAMPS[-900:])
# In front of Sattva Knowledge City: twin arms, 11.5 to 12 m high, every 28.6 m on the median, solved from six photo frames (c = -9.9, +-3 m). Frame a, c: pipeline/ground_sattva.py.
import ground_sattva
ns = 0
for a, tol in ((-97., 3), (-68., 3), (-39., 3), (-11., 3), (18., 3), (47., 3), (75., 3), (104., 6)):
    c = None
    for da in sorted(np.arange(-tol, tol + .1, 1), key=abs):   # the median ends near a = 97: guess: the last lamp is moved up to 6 m back to stand on it
        ok = {round(float(c), 2) for c in np.arange(-14, -5, .25) if MEDIAN[S(*ground_sattva.xz(a + da, c))]}; mid = [c for c in ok if round(c - .25, 2) in ok and round(c + .25, 2) in ok]
        if mid: c = sorted(mid)[len(mid) // 2]; a += da; break
    if c is None: print('  sattva lamp: no median at a =', a); continue
    x, z = ground_sattva.xz(a, c); X, Z = ground_sattva.xz(a + 1, c); done = emit('lamp_twin', x, float(H.at(x, z)) + float(RAISE[S(x, z)]), z, heading(X - x, Z - z), 1.24); ns += done; hold(x, z, .4); print(f'  sattva lamp a = {a:.0f}, c = {c:.2f}', done)
for a in np.arange(-104, 110, 8): PLACED.append(tuple(float(v) for v in ground_sattva.xz(a, -9.85)))
T('measured lamps at Sattva', ns, 'of 8')
# Flyovers: on the concrete blocks that src/ground/deck.ts casts every 28 m, 0.17 m outside one side of each deck (right of travel for odd numbers in decks.json, else left), 0.86 m above the deck.
# Two directions side by side: twin arms on the median blocks, or on the joined parapets where the decks nearly touch. A deck alone: one arm, over the road.
class Deck: pass
DK = []
for i, d in enumerate(DECKS):
    if d['level'] <= 0: continue
    o = Deck(); o.i, o.d, o.w = i, d, d['w']; o.P = np.array(d['pts'], float)[:, [0, 2, 1]]; o.line = LineString(o.P[:, :2]); o.s = np.r_[0, np.cumsum(np.hypot(*np.diff(o.P[:, :2], axis=0).T))]; o.L = float(o.s[-1]); DK.append(o)
def deck_at(o, s): x, z, y = (float(np.interp(s, o.s, o.P[:, c])) for c in range(3)); a, b = (np.array([np.interp(v, o.s, o.P[:, c]) for c in (0, 1)]) for v in (max(0, s - 1), min(o.L, s + 1))); t = (b - a) / (np.hypot(*(b - a)) or 1); return x, z, y, float(t[0]), float(t[1])
def decks_by(x, z, r): return [(o, *deck_at(o, o.line.project(Point(x, z))), o.line.distance(Point(x, z))) for o in (DK[k] for k in DT.query(Point(x, z).buffer(r)))]
nd = {'lamp_twin': 0, 'lamp_single': 0}
for o in DK:
    if o.d['kind'] not in ('flyover', 'ramp') or 'Cable Bridge' in o.d['name']: continue
    for s in np.arange(12, o.L - 6, 28):
        x, z, y, dx, dz = deck_at(o, s); h = heading(dx, dz); kind = 'lamp_single'; side = 1 if o.i % 2 else -1; off = o.w / 2 + .17; mate = None
        for t in decks_by(x, z, o.w / 2 + 4):                  # the other direction, on the right (India drives on the left)
            if t[0] is not o and abs(t[3] - y) < 1.5 and t[4] * dx + t[5] * dz < -.8 and (t[1] - x) * -dz + (t[2] - z) * dx > 0 and t[6] < o.w / 2 + t[0].w / 2 + 4 and (mate is None or t[6] < mate[6]): mate = t
        if mate:
            gap = mate[6] - o.w / 2 - mate[0].w / 2
            if gap < .6:
                if mate[0].i < o.i: continue
                kind, side, off, y = 'lamp_twin', 1, o.w / 2 + gap / 2, max(y, mate[3])
            elif o.i % 2:
                if mate[0].i % 2 and mate[0].i < o.i: continue
                kind = 'lamp_twin'
            elif mate[0].i % 2: continue
        x, z = x - dz * side * off, z + dx * side * off
        if ROAD[S(x, z)] and y - float(H.at(x, z)) < 1.4: continue                             # the foot of the ramp: road on both sides
        if any(t[6] < t[0].w / 2 + 2.2 and y + 1.5 < t[3] < y + 11 for t in decks_by(x, z, 3)): continue      # another deck passes over it
        if any(t[0] is not o and t[6] < t[0].w / 2 - .45 and abs(t[3] - y) < 1.5 for t in decks_by(x, z, 1)): continue      # a ramp joins here
        if lamp_ok(x, z, 13) and emit(kind, x, y + .86, z, h if kind == 'lamp_twin' or side < 0 else h + 180): LAMPS.append((x, z)); hold(x, z, .3); nd[kind] += 1
T('lamps on decks', nd)
for q in E:
    if q.cls == 'foot' or q.under or q.L < 14 or 'Cable Bridge' in q.name: continue
    if q.deck: continue
    big = q.cls in MAJOR or q.cls == 'link' and q.w > 6 or q.i in INNER; step = 30 if big else 30 if q.cls == 'tertiary' else 80 if q.cls == 'service' else 37; start = 8 + rng.random() * 6
    for s in np.arange(start, q.L - 5, step):
        if big and q.e['oneway']:
            m = spot(q, s, -1, 0)
            if m and MEDIAN[m[4]] and 0.7 < m[3] < 9:
                for ds in (0, 3, -3):
                    m = spot(q, s + ds, -1, 0)
                    if m and MEDIAN[m[4]] and 0.7 < m[3] < 9:
                        o = m[3] / 2; x, z = m[0] - q.N[m[5]][0] * o, m[1] - q.N[m[5]][1] * o
                        if not lamp_ok(x, z, 22): break
                        if put('lamp_twin', x, z, m[2], 0.22, gap=.45, tall=True, ok=MEDIAN, seed=int(s)): LAMPS.append((x, z)); break
                continue
        sd = 1 if big or q.cls == 'tertiary' or int(s // step) % 2 == 0 else -1; kind = 'lamp_single' if big or q.cls == 'tertiary' else 'lamp_lane'
        for ds in (0, 3, -3, 6):
            p = spot(q, s + ds, sd, 0.45)
            if not p or p[3] < 0.5: continue
            if not lamp_ok(p[0], p[1], 21): break
            if put(kind, p[0], p[1], p[2] if sd > 0 else p[2] + 180, 0.18, gap=.45, tall=True, house=.1): LAMPS.append((p[0], p[1])); break
# No dark holes on main roads: where the median pauses or a slot was taken, one arm on the left kerb instead.
LA = np.array(LAMPS); nfill = 0
for q in E:
    if q.cls not in MID or q.deck or q.under or 'Cable Bridge' in q.name: continue
    for s in np.arange(1, q.L, 5):
        P = along(q, s)[0]
        if np.hypot(LA[:, 0] - P[0], LA[:, 1] - P[1]).min() < 21: continue
        for ds in (0, 3, -3, 6):
            p = spot(q, min(max(s + ds, 0), q.L), 1, 0.45)
            if p and p[3] >= .5 and all(math.dist(p[:2], c) > 15 for c in PLACED) and put('lamp_single', p[0], p[1], p[2], 0.18, gap=.45, tall=True, house=.1): LAMPS.append((p[0], p[1])); LA = np.vstack([LA, p[:2]]); nfill += 1; break
T('lamps to fill dark stretches', nfill)
for q in E:                                                    # park and lake paths: low garden lamps every 22 m
    if q.cls == 'foot' and not q.deck and not q.under and q.L > 20:
        for s in np.arange(6, q.L, 22):
            p = spot(q, s, 1, 0.5)
            if p and lamp_ok(p[0], p[1], 14) and put('lamp_garden', p[0], p[1], p[2], 0.12, gap=.4): LAMPS.append((p[0], p[1]))
T('lamps', len(LAMPS))

# ---- 5b. Mindspace: bollards with wires, planter benches, picket wall, brown bins, banded posts at the circles, plant at the two sites ----
WALK = [SID[k] for k in ('footpath', 'kerb', 'kerb_yb', 'kerb_bw')]; CIRCLES = ((-391., -246.), (-281., -430.)); CROSS = CIRCLES + ((-262., -125.),); nc = {}
def camp(kind, *a, **kw): ok = put(kind, *a, **kw); nc[kind] = nc.get(kind, 0) + ok; return ok
def walk_back(q, s):
    """Left verge at s: the point at the kerb, and how far the paved walk reaches from there."""
    p = spot(q, s, 1, 0)
    if not p: return None, 0
    k = p[5]; row = q.side[1]['ids'][k][int(q.side[1]['kk'][k]):]; w = np.isin(row, WALK); return p, (len(row) if w.all() else int((~w).argmax())) * .25
def verge(q, off, ok):
    """The line `off` metres past the end of the paved walk (off < 0: past the kerb by -off), as pieces without jumps. Samples lie every 2 m, so evenly spaced things need this line."""
    out = []; cur = []
    for s in np.arange(1, q.L - .5, 1):
        p, b = walk_back(q, s); t = spot(q, s, 1, -off if off < 0 else b + off) if p and b >= 1.5 and ok(p, b) else None
        if t and cur and math.dist(cur[-1], t[:2]) < .5: continue
        if t and (not cur or math.dist(cur[-1], t[:2]) < 3.4): cur.append(t[:2]); continue
        if len(cur) > 1: out.append(LineString(cur))
        cur = [t[:2]] if t else []
    return out + ([LineString(cur)] if len(cur) > 1 else [])
for q in (q for q in E if q.i in INNER and q.L > 8):
    north = q.N[len(q.N) // 2][1] < 0                          # the side with the wall behind the walk
    # guess: bollards the whole length of the N walk, on the S walk only within 45 m of circles and the crossing; a way through every 21 m
    for g in verge(q, -.35, lambda p, b: north or min(math.dist(p[:2], c) for c in CROSS) < 45):
        P = [g.interpolate(d) for d in np.arange(0, g.length + .01, 1.5)]; stands = False
        for i in range(len(P) - 1, -1, -1):                    # from the far end, so that wires only run to a post that stands
            if i % 14 > 11: stands = False; continue
            a, n = P[i], P[i + 1] if i + 1 < len(P) else P[i - 1]; wired = stands and i % 14 < 11
            stands = camp('bollard_wires' if wired else 'bollard_bronze', a.x, a.y, heading(n.x - a.x, n.y - a.y) - 90, .12, gap=.3, house=.1)
    if not north: continue
    # The walk of the ground is 2 m wide: wall, benches and bins stand behind it. guess: a way through the wall every 58 m; spacing of benches and bins
    for g in verge(q, 1.25, lambda p, b: p[3] > b + 1.5):
        for i, d in enumerate(np.arange(1.2, g.length - 1.2, 2.4)):
            a, b, c = g.interpolate(d - 1.2), g.interpolate(d + 1.2), g.interpolate(d); h = heading(b.x - a.x, b.y - a.y); ux, uz = math.sin(math.radians(h)), -math.cos(math.radians(h))
            if i % 24 > 1: camp('rail_picket', c.x, c.y, h - 90, shape=(1.18, .16), gap=0, house=.1)
            x, z = c.x - uz * .72, c.y + ux * .72              # to the right of travel: between wall and walk
            if i % 9 == 4: camp('planter_bench', x, z, h - 90, shape=(1.2, .42), gap=.2)
            if i % 23 == 11: camp('bin_twin' if i % 46 == 11 and 'bin_twin' in KIND else 'bin_brown', x, z, h - 90, shape=(.55, .28), gap=.2)      # both kinds stand there: photo Mindspace_Madhapur_road_(98175)
for cx, cz in CIRCLES:                                         # guess: 2 m apart, just inside the kerb of the island
    if ROAD[S(cx, cz)]: print('  mindspace: no island at', cx, cz); continue
    last = None
    for a in np.arange(0, 360, 1.5):
        ux, uz = math.sin(math.radians(a)), -math.cos(math.radians(a)); rr = np.arange(2, 30, .25); hit = ROAD[S(cx + ux * rr, cz + uz * rr)]
        if not hit.any(): continue
        t = float(rr[hit.argmax()]) - .4; x, z = cx + ux * t, cz + uz * t
        if (last is None or math.dist((x, z), last) >= 2) and camp('post_red', x, z, 0, .06, gap=.3): last = (x, z)
for bid, kinds in (('w89898428', ('site_mixer', 'site_tanker')), ('w122449734', ('site_mixer',))):      # guess: where exactly they stand
    ring = SITE[bid].exterior if bid in SITE else None
    if ring is None: print('  mindspace: site', bid, 'not among the buildings'); continue
    for kind in kinds:
        for t in range(500):
            u = rng.random() * ring.length; a, b = ring.interpolate(u), ring.interpolate((u + 1) % ring.length); dx, dz = b.x - a.x, b.y - a.y; d = (3.5 + rng.random() * 14) * (1 if t % 2 else -1); x, z = a.x - dz * d, a.y + dx * d
            if not IN_PARK(x, z) or not camp(kind, x, z, heading(dx, dz), shape=(1.3, 3.8), gap=4, house=.5, ok=OPEN): continue
            for j in range(4): camp('water_barrier', x - dz * 2.6 * np.sign(d) + dx * (j - 1.5) * 1.3, z + dx * 2.6 * np.sign(d) + dz * (j - 1.5) * 1.3, heading(dx, dz) - 90, shape=(.6, .2), gap=0, ok=~ROAD, seed=0 if j % 2 else 1)             # seeds that town.ts paints red and yellow
            break
        else: print('  mindspace: no room for', kind, 'at', bid)
gx, gz = -550., -338.                                          # W gate: red barriers and cones round the island in front of the middle pier
for j in range(60):
    if nc.get('gate', 0) >= 7: break
    a, d = rng.random() * 6.28, 1 + rng.random() * 9; k = 'water_barrier' if nc.get('gate', 0) < 3 else 'cone'; nc['gate'] = nc.get('gate', 0) + put(k, gx + d * math.cos(a), gz + d * math.sin(a), 23 + rng.random() * 12, .2, shape=(.6, .2) if k == 'water_barrier' else None, gap=.4, ok=~ROAD, seed=0)
T('mindspace', len(INNER), 'pieces of inner road', nc)

# ---- 6. electric poles with their cables: right-hand side of lanes and smaller roads, 30 m apart; a transformer every 12th or so ----
npole = 0; drops = 0; since = 5; rc = np.random.default_rng(576); nc_ = 0
for q in sorted((q for q in E if q.cls in ('residential', 'tertiary', 'secondary', 'primary') and not q.deck and not q.under and q.L > 16), key=lambda q: (q.name, q.i)):
    sd = 1 if q.e['oneway'] and q.cls != 'residential' else -1; prev = None; kind = 'pole_tube' if q.cls in MAJOR else 'pole_psc'; off = 1.0 if q.cls in MAJOR else 0.5; mid = False
    if q.cls in MAJOR and q.e['oneway']:                        # one line for both carriageways (dossier: 3 poles per 100 m), so only along one of them; on Knowledge City Road it stands in the median (photos 0156, 0159)
        way = q.P[-1, :2] - q.P[0, :2]
        if (heading(way[0], way[1]) + 20) % 360 >= 180: continue
        mid = on_ride(KCR, *q.P[len(q.P) // 2, :2], 60)
    for s in list(np.arange(4, q.L - 3, 30)) + [q.L - 3]:
        if prev and s - prev[0] < 16: continue
        for ds in (0, 2.5, -2.5, 5, 10, -10, 12.5, -12.5, 15, -15):
            if mid:
                p = spot(q, min(max(s + ds, 0), q.L), -1, .3); p = p and MEDIAN[p[4]] and .9 < p[3] < 9 and spot(q, min(max(s + ds, 0), q.L), -1, p[3] / 2)
                if not p: continue
            else: p = spot(q, min(max(s + ds, 0), q.L), sd, off)
            if not p or not mid and p[3] < off + .1: continue
            if abs(ds) > 5 and CT_VIEW.distance(Point(p[0], p[1])) > 16: break      # wide steps only beside the lettering of Cyber Towers
            if put(kind, p[0], p[1], p[2], 0.16, gap=.4, tall=True, house=.05, seed=int(rng.integers(0, 9))):
                y = float(H.at(p[0], p[1])) + float(RAISE[S(p[0], p[1])]); npole += 1; since += 1
                # coils and splice boxes: dossier 2.5 to 3 per 100 m where poles stand every 30 m; clumped, four poles in ten carry none. guess: which pole carries what
                for c in range(0 if rc.random() < .42 else 1 + int(rc.random() < .4) + int(rc.random() < .15)):
                    emit(str(rc.choice(['coil_a', 'coil_b', 'coil_c', 'coil_d'], p=[.32, .3, .16, .22])), p[0], y + 3.0 + rc.random() * 2.3 - (.9 if c else 0), p[1], p[2] + (0, 180, 90, 270)[int(rc.integers(0, 4))] + rc.random() * 24 - 12, .7 + rc.random() * .65); nc_ += 1
                if prev:
                    l = math.dist(prev[1:3], p[:2])
                    if 8 < l < 48 and not len(DT.query(LineString([prev[1:3], p[:2]]), 'intersects')):
                        c, sn = math.cos(math.radians(p[2])), math.sin(math.radians(p[2]))
                        for o in ((-.7, 0, .7) if kind == 'pole_psc' else ()): wire(prev[1] + c * o, prev[3] + 7.95, prev[2] + sn * o, p[0] + c * o, y + 7.95, p[1] + sn * o)
                        wire(prev[1], prev[3] + 6.1, prev[2], p[0], y + 6.1, p[1], int(rng.integers(3, 8)))         # the tangle of fibre and television cable
                        if rng.random() < .55: wire(prev[1], prev[3] + 5.5, prev[2], p[0], y + 5.4, p[1], int(rng.integers(2, 6)))
                if q.cls == 'residential' or rng.random() < .4:                                                  # service lines to the houses
                    near_b = sorted(((B[k].distance(Point(p[0], p[1])), k) for k in BT.query(Point(p[0], p[1]).buffer(16))))[:2]
                    for d, k in near_b:
                        if d > 2 and rng.random() < .8: n = B[k].exterior.interpolate(B[k].exterior.project(Point(p[0], p[1]))); wire(p[0], y + 6.6, p[1], n.x, float(H.at(n.x, n.y)) + min(BH[k][0] - .4, 3.4 + rng.random() * 3.4), n.y, 1); drops += 1
                prev = (s + ds, p[0], p[1], y)
                if since > 11:
                    for dd in (4, -4, 7):
                        t = spot(q, s + ds + dd, sd, 2.0)
                        if t and t[3] > 3.4 and put('transformer', t[0], t[1], t[2] + 90, 1.9, gap=1.4): since = 0; break
                        t = spot(q, s + ds + dd, sd, 0.9)
                        if t and t[3] > 1.8 and put('transformer_dp', t[0], t[1], t[2] + 90, 1.1, gap=.8, tall=True): since = 0; break
                break
T('poles', npole, 'house lines', drops, 'coils and splice boxes', nc_)

# ---- 7. medians and footpath rails. The arched rail alternates tan and black panels (one photo, Khajaguda road: kv_2483759897) ----
nr = 0; RAILS = set()
# No steel rail on the medians of the roads that were looked at (RODE), except on the cable bridge, which draws its own.
for q in E:
    if q.cls not in MAJOR or not q.e['oneway'] or q.deck or q.under or q.L < 24: continue
    style = (sum(map(ord, q.name)) * 7 + int(q.P[0, 0] // 420) * 13 + int(q.P[0, 1] // 420) * 5) % 10
    if style < 7: continue                                     # guess: three medians in ten carry a rail, one of them the arched one; the rest have hedges only
    kind = 'rail_arch' if style == 7 else 'rail_median'; n = 0
    for s in np.arange(7, q.L - 8, 2.4):
        P, N, h, k = along(q, s); d = q.side[-1]
        if not (np.isfinite(d['k'][k]) and MEDIAN[d['id'][k]] and .8 < d['room'][k] < 8): continue
        o = d['k'][k] + d['room'][k] / 2; x, z = P[0] - N[0] * o, P[1] - N[1] * o; c = (int(x // 1.6), int(z // 1.6))
        if on_ride(RODE, x, z, 60): continue
        if c in RAILS or any((c[0] + a, c[1] + b) in RAILS for a in (-1, 0, 1) for b in (-1, 0, 1) if (a, b) != (0, 0) and n == 0): continue
        p2 = along(q, min(s + 1.2, q.L)); p1 = along(q, max(0, s - 1.2)); hh = heading(p2[0][0] - p1[0][0], p2[0][1] - p1[0][1])
        if any((a - x) ** 2 + (b - z) ** 2 < .36 for a, b, _ in near(x, z, 1)): x, z = x + N[0] * .35, z + N[1] * .35
        if not MEDIAN[S(x, z)]: continue
        emit(kind, x, float(H.at(x, z)) + float(RAISE[S(x, z)]), z, hh - 90, 1, n % 2); RAILS.add(c); n += 1; nr += 1
for q in E:                                                    # footpath rail for 26 m on either side of big junctions and stations
    if q.cls not in MAJOR or q.deck or q.under: continue
    for s in np.arange(2, q.L - 2, 2.4):
        P, N, h, k = along(q, s)
        if not any(12 < math.dist(P[:2], b[:2]) < 46 for b in BIG): continue
        p = spot(q, s, 1, 0.3)
        if p and p[4] == SID['footpath'] and p[3] > 2.2 and free(p[0], p[1], .5): emit('rail_foot', p[0], float(H.at(p[0], p[1])) + float(RAISE[S(p[0], p[1])]), p[1], h - 90); hold(p[0], p[1], .2); nr += 1
T('rail panels', nr)

# ---- 8. barriers at flyover noses, spring posts where lanes split ----
nj = 0
for q in E:
    if not q.deck: continue
    for n, end in ((q.e['a'], 0), (q.e['b'], 1)):
        g = [o for o, _ in INC[n] if not o.deck and not o.under]
        if not g or q.cls not in MID: continue
        P = q.P[0 if end == 0 else -1]; N = q.N[0 if end == 0 else -1]; h = float(q.H[0 if end == 0 else -1]); up = 1 if end == 0 else -1; f = np.array([math.sin(math.radians(h)), -math.cos(math.radians(h))])
        for sd in (1, -1):
            for t in range(5):
                x, z = P[:2] + N * sd * (q.w / 2 + .55 + .06 * t) - f * up * (1.2 + t * 2.1)
                if not ROAD[S(x + RING[:, 0] * .35, z + RING[:, 1] * .35)].any() and free(x, z, .5): emit('jersey_chevron' if t in (3, 4) else 'jersey_yb', x, float(H.at(x, z)) + float(RAISE[S(x, z)]), z, h - 90 * sd * up if t < 3 else h - 90 * sd * up, 1); hold(x, z, .9); nj += 1
        for t in range(6):
            for sd in (1, -1):
                x, z = P[:2] + N * sd * (q.w / 2 + .25) - f * up * (13 + t * 3)
                if put('spring_post', x, z, h, .08, gap=.3, house=0): nj += 1
T('flyover noses', nj)

# ---- 9. signs ----
SGN = []
def sign(kind, q, s, sd=1, off=.55, rev=False, r=.16, more=(), gap=.5):
    for ds in (0, 2, -2, 4, -4):
        p = spot(q, s + ds, sd, off) if 0 <= s + ds <= q.L else None
        if p and p[3] > .6 and put(kind, p[0], p[1], p[2] + (180 if rev else 0), r, gap=gap, house=0, more=more): SGN.append((p[0], p[1], kind)); return True
    return False
def nosame(x, z, kind, d): return all(k != kind or (x - a) ** 2 + (z - b) ** 2 > d * d for a, b, k in SGN)
limit = lambda v: 'sign_sp60' if v >= 60 else 'sign_sp50' if v >= 50 else 'sign_sp40' if v >= 40 else 'sign_sp30'
for q in E:
    if q.deck or q.under or q.cls == 'foot' or q.L < 40: continue
    P = q.P[min(8, len(q.P) - 1)]; v = q.e['kmh']
    if q.cls in MID and nosame(P[0], P[1], 'sp', 260) and sign(limit(v), q, 14): SGN.append((P[0], P[1], 'sp'))
    if q.cls in MAJOR:
        for s in np.arange(40, q.L - 20, 70):
            p = along(q, s)[0]
            if nosame(p[0], p[1], 'np', 75) and sign('sign_nopark' if rng.random() < .7 else 'sign_nostop', q, s): SGN.append((p[0], p[1], 'np'))
        if q.e['oneway'] and degree(q.e['b']) >= 3 and nosame(*q.P[-1][:2], 'ut', 200):
            m = spot(q, q.L - 7, -1, .6)
            if m and MEDIAN[m[4]] and m[3] > .7 and put('sign_uturn' if rng.random() < .55 else 'sign_nouturn', m[0], m[1], m[2], .16, house=0): SGN.append((*q.P[-1][:2], 'ut'))
        if q.e['oneway'] and degree(q.e['a']) >= 3 and nosame(*q.P[0][:2], 'kl', 90):
            m = spot(q, 3, -1, .8)
            if m and MEDIAN[m[4]] and m[3] > .7 and put('hazard_post' if rng.random() < .4 else 'sign_keepleft', m[0], m[1], m[2], .16, house=0): SGN.append((*q.P[0][:2], 'kl'))
    if q.cls == 'residential' and q.e['oneway'] and nosame(P[0], P[1], 'ow', 150) and sign('sign_oneway', q, 7): SGN.append((P[0], P[1], 'ow'))
    if q.cls in ('residential', 'service') and max([o.cls in MAJOR for o, _ in INC[q.e['b']]], default=False) and nosame(*q.P[-1][:2], 'st', 60) and sign('sign_stop' if rng.random() < .5 else 'sign_giveway', q, q.L - 7): SGN.append((*q.P[-1][:2], 'st'))
for key, kind in (('school', 'sign_school'), ('hospital', 'sign_hospital'), ('parking', 'sign_parking')):
    for x, z, _ in osm('amenity', key):
        b = nearest_road(x, z, 70, lambda q: q.cls in MID or q.cls == 'residential')
        if b: sign(kind, b[1], max(3, b[2] - (28 if key == 'school' else 12)))
for x, z, _ in osm('highway', 'crossing'):
    b = nearest_road(x, z, 8, lambda q: q.cls in MID)
    if b: sign('sign_pedx', b[1], b[2] - 2)
for q in E:                                                    # curves: chevrons on the outside
    if q.cls in MID and not q.deck and not q.under and q.L > 60:
        for k in range(8, len(q.H) - 8, 6):
            t = ((q.H[k + 6] - q.H[k - 6] + 180) % 360) - 180
            if abs(t) > 26:
                p = spot(q, q.s[k], 1 if t > 0 else -1, .7)
                if p and p[3] > .8: put('chevron', p[0], p[1], p[2], .2, gap=6, house=0, more=(1 if t > 0 else -1,))
BUMPS = json.load(open(f'{WORLD}/bumps.json'))
for b in BUMPS:                                                # speed breakers: a warning 18 m before, on both approaches
    n = nearest_road(b[0], b[1], 6)
    if n: sign('sign_hump', n[1], n[2] - 18); None if n[1].e['oneway'] else sign('sign_hump', n[1], n[2] + 18, -1, rev=True)
T('signs by rule', len(SGN), 'bumps', len(BUMPS))
# Fill up to the dossier's density (street-kit.md, section 1: traffic signs per 100 m of road, both sides) with the sign that belongs to the spot.
# guess: which sign stands where; only the numbers per road class are the dossier's (3, 2.5, 1, 0.3, 0.2; a little less here, because chevrons and signs of the next road count too). Decks have none yet (2 per 100 m wanted): that needs a sign for the parapet.
SIGNS = {'primary': 2.75, 'secondary': 2.05, 'tertiary': .95, 'residential': .22, 'service': .13}; rs = np.random.default_rng(67); nfill = 0
def places(*tags): return np.array([(x, z) for k, v in tags for x, z, _ in osm(k, v)] or [(9e9, 9e9)])
SIGNALS, CROSS = places(('highway', 'traffic_signals')), places(('highway', 'crossing'))
SCHOOLS, QUIET = places(('amenity', 'school')), places(('amenity', 'hospital'), ('amenity', 'clinic'), ('amenity', 'school'))
def ahead(q, p, h, A, a, b):
    """Is one of the points A between a and b metres ahead, on this road?"""
    dx, dz, sn, cs = A[:, 0] - p[0], A[:, 1] - p[1], math.sin(math.radians(h)), math.cos(math.radians(h)); f, r = dx * sn - dz * cs, abs(dx * cs + dz * sn)
    return bool(((f > a) & (f < b) & (r < q.w / 2 + 9)).any())
def fitting(q, p, h, left, end, back, front):
    """Kinds that make sense here, best first, each with the distance to the next one of its kind. left, end: metres since the last junction and to the next; back, front: the roads that meet there."""
    big, r, o = q.cls in MAJOR, rs.random(), []
    if ahead(q, p, h, SIGNALS, 45, 130): o.append(('sign_signal', 300))
    if ahead(q, p, h, CROSS, 18, 60): o.append(('sign_pedwarn', 120))
    if ahead(q, p, h, SCHOOLS, 15, 120): o.append(('sign_school', 160))
    if ahead(q, p, h, QUIET, 10, 110): o.append(('sign_horn', 160))
    if big and q.e['oneway'] and 14 < end < 60 and len(front) > 1: o.append(('sign_nouturn' if r < .5 else 'sign_noright', 150))
    if big and 40 < end < 110 and any(c.cls == 'link' for c in front): o.append(('sign_merge', 200))
    if not big and left < 45 and any(c.cls in MAJOR for c in back): o.append(('sign_noheavy', 130))
    if left > 25: o.append((limit(q.e['kmh']), 170))
    return o + ([('sign_nopark', 55), ('sign_nostop', 70)] if r < .62 else [('sign_nostop', 55), ('sign_nopark', 55)] if r < .84 else [('sign_parking', 110), ('sign_nopark', 55)] if not big else [('sign_horn', 220), ('sign_nopark', 50)])
for q in E:
    if q.cls not in SIGNS or q.deck or q.under or q.L < 24: continue
    x0, z0, x1, z1 = LineString(q.P[:, :2]).buffer(q.w / 2 + 3.5).bounds; mine = [(x, z) for x, z, k in SGN if k[:5] == 'sign_' and x0 < x < x1 and z0 < z < z1]
    meet = [[o for o, _ in INC[q.e[n]] if o is not q and o.cls != 'foot'] for n in 'ab']; have = {1: 0, -1: 0}
    for x, z in mine:
        d = np.hypot(q.P[:, 0] - x, q.P[:, 1] - z); k = int(d.argmin())
        if d[k] < q.w / 2 + 3.5: have[1 if (x - q.P[k, 0]) * q.N[k, 0] + (z - q.P[k, 1]) * q.N[k, 1] > 0 else -1] += 1
    for sd in (1,) if q.e['oneway'] else (1, -1):               # the left side of each direction of travel, where a rider looks for it
        n = int(SIGNS[q.cls] / 200 * q.L - have[sd] + rs.random())
        for s in rs.permutation(np.arange(9, q.L - 8, 7)) if n > 0 else ():
            p, N, h, k = along(q, s); left, end = (s, q.L - s) if sd > 0 else (q.L - s, s); back, front = meet[::sd]
            if any((x - p[0]) ** 2 + (z - p[1]) ** 2 < 14 ** 2 for x, z in mine): continue
            for kind, far in fitting(q, p, h if sd > 0 else h + 180, left, end, back, front):
                if nosame(p[0], p[1], kind, far) and sign(kind, q, s, sd, rev=sd < 0): mine.append(SGN[-1][:2]); n -= 1; nfill += 1; break
            if n <= 0: break
T('signs filled up to the dossier', nfill)

# Direction gantries: real destinations. guess: where they stand. Each panel goes where its arrows are true by compass, ahead of a big junction.
DEST = {'Cyber Towers': (17.4504, 78.3810), 'Kondapur': (17.4700, 78.3570), 'Gachibowli': (17.4401, 78.3489), 'Mindspace': (17.4405, 78.3795), 'Jubilee Hills': (17.4300, 78.4080), 'Madhapur': (17.4485, 78.3908), 'Cable Bridge': (17.4297, 78.3890), 'Inorbit Mall': (17.4347, 78.3866), 'Kukatpally': (17.4849, 78.4138), 'Kothaguda': (17.4600, 78.3640), 'Airport': (17.2403, 78.4294), 'Raidurg': (17.4418, 78.3772), 'Mehdipatnam': (17.3950, 78.4400), 'Secunderabad': (17.4399, 78.4983), 'HITEC City': (17.4490, 78.3830), 'Durgam Cheruvu': (17.4300, 78.3890), 'Knowledge City': (17.4330, 78.3810), 'Miyapur': (17.4960, 78.3570), 'Shilparamam': (17.4526, 78.3795), 'Financial District': (17.4140, 78.3420), 'Nanakramguda': (17.4190, 78.3480)}
art = open(f'{ROOT}/src/props/art.ts').read(); art = art[art.index('const GAN'):art.index('export const GANTRY_TEXT')]; PANEL = [re.findall(r"\['([lru])', '[^']*', '([^']*)'\]", g) for g in re.findall(r"\{ p: \[(.*?\])\]", art)]; ng = 0; placed = []
for pi, lines in enumerate(PANEL):
    best = []
    for q in E:
        if q.cls not in MAJOR or q.deck or q.under or q.L < 70 or q.w < 6.5 or not q.e['oneway']: continue
        for s in (q.L - 60, q.L * .5):
            P, N, h, k = along(q, s); err = 0; bad = degree(q.e['b']) < 3
            for a, d in lines:
                X, Z = xy(*DEST[d]); dist = math.dist((X, Z), P[:2]); t = ((heading(X - P[0], Z - P[1]) - h + 180) % 360) - 180; w = {'u': 0, 'l': -75, 'r': 75}[a]; e = abs(t - w); err += e; bad |= e > 50 or dist < 220
            if not bad: best.append((err, q.i, s))
    for err, i, s in sorted(best):
        q = E[i]; P, N, h, k = along(q, s); l, r = spot(q, s, 1, .75), spot(q, s, -1, .6)
        if not l or not r or l[3] < 1.2 or r[3] < .8 or any(math.dist(P[:2], g) < 260 for g in placed) or len(DT.query(LineString([l[:2], r[:2]]), 'intersects')): continue
        span = math.dist(l[:2], r[:2]); y = max(float(H.at(*l[:2])), float(H.at(*r[:2])))
        if span > 19 or cleared('gantry_leg', l[0], l[1], r[0], r[1]) or not free(l[0], l[1], .7) or not free(r[0], r[1], .7): continue
        put('gantry_leg', l[0], l[1], h, .4, y=y, house=0, tall=True); put('gantry_leg', r[0], r[1], h, .4, y=y, house=0, tall=True); mx, mz = (l[0] + r[0]) / 2, (l[1] + r[1]) / 2
        emit('gantry_beam', mx, y, mz, h, 1, 0, round(span / 10, 3)); c, sn = math.cos(math.radians(h)), math.sin(math.radians(h)); emit('gantry_panel', mx - c * span * .12, y, mz - sn * span * .12, h, 1, 0, 0, pi); placed.append(tuple(P[:2])); ng += 1; break
T('gantries', ng, 'of', len(PANEL))
# The same panels on two posts beside the road. Dossier: 0.25 direction boards per 100 m on primary roads, 0.15 on secondary ones. guess: where they stand; every arrow is true by compass (50 degrees).
nd = 0; room = {'primary': .0025, 'secondary': .0015}; quota = {c: r * sum(q.L * (.5 if q.e['oneway'] else 1) for q in E if q.cls == c) for c, r in room.items()}
cand = []
for q in E:
    if q.cls not in room or q.deck or q.under or q.L < 60 or not q.e['oneway'] or degree(q.e['b']) < 3: continue
    P, N, h, k = along(q, q.L - 42)
    for pi, lines in enumerate(PANEL):
        e = []
        for a, d in lines:
            X, Z = xy(*DEST[d]); dist = math.dist((X, Z), P[:2]); w = {'u': 0, 'l': -75, 'r': 75}[a]; e.append(abs(((heading(X - P[0], Z - P[1]) - h - w + 180) % 360) - 180) if 220 < dist < 6000 or d == 'Airport' else 999)
        if max(e) < 50: cand.append((sum(e), q.i, pi))
got = {c: 0 for c in room}
for e, i, pi in sorted(cand):
    q = E[i]
    if got[q.cls] >= quota[q.cls]: continue
    for s in (q.L - 42, q.L - 50, q.L - 34):
        P, N, h, k = along(q, s); p = spot(q, s, 1, 1.75)
        if not p or p[3] < 3.1 or any(math.dist(P[:2], g) < 230 for g in placed): continue
        if put('dir_board', p[0], p[1], h, shape=(1.35, .2), gap=1.4, house=0, tall=True, more=(0, pi)): placed.append(tuple(P[:2])); got[q.cls] += 1; nd += 1; break
T('direction boards beside the road', got, 'wanted', {c: round(v) for c, v in quota.items()})

# ---- 10. street name boards, Telugu over English ----
TE = {l.split('|')[0]: l.split('|')[1] for l in open(f'{ROOT}/src/props/names_te.txt', encoding='utf8').read().split('\n') if '|' in l and not l.startswith('#')}
NUM = [(r'^Road No\. ?(\w+),? Jubilee Hills$', 'రోడ్ నం. {}, జూబ్లీ హిల్స్'), (r'^Road No\. ?(\w+)$', 'రోడ్ నం. {}'), (r'^Street No\. ?(\w+)$', 'వీధి నం. {}'), (r'^Lane No\. ?(\w+)$', 'లేన్ నం. {}'), (r'^Cross Street (\w+)$', 'క్రాస్ స్ట్రీట్ {}')]
def telugu(n):
    if n in TE: return TE[n]
    for r, t in NUM:
        m = re.match(r, n)
        if m: return t.format(m[1])
names, used, missing = [], {}, set()
order = {}
for q in E:
    if q.name and q.cls in MID | {'residential'} and not q.deck and not q.under: order[q.name] = order.get(q.name, 0) + q.L
for n, _ in sorted(order.items(), key=lambda t: (-t[1], t[0])):
    t = telugu(n)
    if not t: missing.add(n); continue
    if len(names) < 104: used[n] = len(names); names.append([t, n.replace('–', ' – ').replace('  ', ' ')])
nb = 0
for q in E:
    if q.name not in used or q.deck or q.under or q.cls not in MID | {'residential'} or q.L < 20: continue
    for end in (0, 1):
        if degree(q.e['a'] if end == 0 else q.e['b']) < 3: continue
        s = 6 if end == 0 else q.L - 6; P = along(q, s)[0]
        if not nosame(P[0], P[1], 'nm' + q.name, 170): continue
        for sd in (1, -1):
            p = spot(q, s, sd, 1.0)
            # the board stands along the kerb of its road and is read from the road it meets
            if p and p[3] > 1.4 and put('name_board', p[0], p[1], p[2] + (0 if end == 0 else 180), .5, gap=.5, house=0, more=(0, used[q.name])): SGN.append((P[0], P[1], 'nm' + q.name)); nb += 1; break
x, z = xy(17.4457778, 78.3807444); names.append(['సెకండ్ అవెన్యూ, పత్రికా నగర్', 'SECOND AVENUE, PATRIKANAGAR', 'ST NO 7 · 500081']) if len(names) < 104 else None
if names[-1][1].startswith('SECOND'): around('name_board', 17.4457778, 78.3807444, 40, .5, more=(0, len(names) - 1), house=0)
T('name boards', nb, 'names', len(names), 'without Telugu', len(missing), sorted(missing)[:12])

# ---- 11. stalls: where people pass on foot and there is room off the road ----
STALLS = []
food = [(x, z) for k in ('restaurant', 'fast_food', 'cafe', 'bar', 'food_court', 'college', 'university', 'hospital') for x, z, _ in osm('amenity', k)] + [(x, z) for x, z, _ in osm('highway', 'bus_stop')] * 2; rail = [xy(17.4422, 78.3772), xy(17.4490, 78.3831), xy(17.4429, 78.3876), xy(17.4373, 78.4004)]
FX = np.array(food + rail * 5)
def buzz(x, z): d = np.hypot(FX[:, 0] - x, FX[:, 1] - z); return float(np.exp(-(d / 110) ** 2).sum())
MIX = {'day': [('tea_stall', 9), ('tiffin_cart', 5), ('fruit_cart', 5), ('coconut_cart', 5), ('pan_shop', 6), ('juice_stand', 4), ('chaat_cart', 4), ('mirchi_cart', 4), ('flower_stall', 2), ('stall_shut', 2), ('fastfood', 5), ('idli_bike', 2), ('banana_table', 2), ('helmet_rack', 1)]}      # guess: the last four, each seen in one photo (evening, morning)
SIZE = {'tea_stall': (1.15, .75), 'tiffin_cart': (1.3, .8), 'fruit_cart': (1.25, .8), 'coconut_cart': (1.25, .8), 'pan_shop': (1.1, 1.0), 'juice_stand': (1.35, .8), 'chaat_cart': (1.2, .8), 'mirchi_cart': (1.15, .75), 'flower_stall': (1.2, .7), 'stall_shut': (1.2, .6), 'fastfood': (1.3, .85), 'idli_bike': (.95, .35), 'banana_table': (.55, .35), 'helmet_rack': (1.3, .5)}
FOODY = ('tea_stall', 'tiffin_cart', 'chaat_cart', 'mirchi_cart', 'fastfood')
def goods(kind, x, z, h):
    """Stools, crates and cans round a stall, on the customers' side and beside it."""
    c, s = math.cos(math.radians(h)), math.sin(math.radians(h)); at = lambda a, b: (x + a * c - b * s, z + a * s + b * c); col = int(rng.integers(0, 90))
    if kind in FOODY:
        # Seats stand beside the stall: before it runs the road (a stall keeps 0.55 m from its edge), so nearly all that were tried there fell away: 45 left at 1400 stalls on 24 December.
        for k in range(int(rng.integers(2, 6))):
            for _ in range(6):
                if put('stool' if rng.random() < .75 else 'chair', *at((1 if rng.random() < .5 else -1) * (1.55 + rng.random() * 1.2), -.55 + rng.random() * 1.2), rng.random() * 360, .2, seed=col, gap=.22, house=0): break
    if kind == 'banana_table': put('chair', *at(.95, -.25), h + 20, .22, seed=col, gap=.22, house=0)
    for k in range(0 if kind in ('helmet_rack', 'idli_bike') else int(rng.integers(1, 4))):
        g = {'juice_stand': ['crate', 'crate', 'water_can', 'basket'], 'fruit_cart': ['crate', 'basket', 'carton', 'crate'], 'coconut_cart': ['coconut', 'sack', 'crate', 'coconut'], 'pan_shop': ['bottle_crate', 'crate', 'carton', 'water_can'], 'flower_stall': ['basket', 'bucket', 'basket', 'bucket']}.get(kind, ['water_can', 'gas_cyl', 'bucket', 'crate'])
        p = at((1.6 + rng.random() * .4) * (1 if rng.random() < .5 else -1), -.4 + rng.random() * 1.0); put(str(rng.choice(g)), *p, rng.random() * 360, .22, gap=.24, house=0)
    if rng.random() < .5: p = at(2.1 * (1 if rng.random() < .5 else -1), .2); put('bin_wet' if rng.random() < .5 else 'bin_dry', *p, h, .33, gap=.35, house=0)
def stall(kind, q, s, sd, d=8):
    if sd < 0 and q.e['oneway']: return False                  # that side is the median
    w, dep = SIZE[kind]; p = spot(q, s, sd, dep + .55)
    if p and island(p[0], p[1]): return False
    if not p or p[3] < 2 * dep + .7 or any(math.dist(p[:2], t[:2]) < d for t in STALLS) or any(math.dist(p[:2], g[:2]) < g[3] / 2 + 4.5 for g in GATES): return False
    h = p[2] - 90 if sd > 0 else p[2] + 90
    if not put(kind, p[0], p[1], h, shape=(w, dep), gap=1.35, more=(0, 0), house=.05): return False
    STALLS.append((p[0], p[1], kind)); goods(kind, p[0], p[1], h); return True
kinds, wts = zip(*MIX['day']); wts = np.array(wts) / sum(wts)
for q in E:
    if q.deck or q.under or q.cls in ('foot', 'link', 'trunk') or q.L < 18 or 'Flyover' in q.name: continue
    for s in np.arange(9, q.L - 6, 9):
        for sd in (1, -1):
            P = along(q, s)[0]; b = buzz(P[0], P[1]); base = {'service': .011, 'residential': .069, 'tertiary': .32, 'secondary': .235, 'primary': .07}[q.cls]      # set so that the counts meet docs/research/street/street-kit.md section 2: 1.5, 2, 2.5, 0.6 and 0.1 per 100 m of road
            if rng.random() < base * (.25 + min(b, 5) * .75) and not any(math.dist(P[:2], n[:2]) < 18 for n in BIG): stall(str(rng.choice(kinds, p=wts)), q, s, sd)
for x, z in rail:                                              # a cluster at the foot of every station
    c = 0
    for q in sorted((q for q in RIDX if q.cls != 'link' and np.hypot(q.P[:, 0] - x, q.P[:, 1] - z).min() < 130), key=lambda q: np.hypot(q.P[:, 0] - x, q.P[:, 1] - z).min()):
        for s in np.arange(5, q.L - 4, 5):
            if c < 9 and np.hypot(*(along(q, s)[0][:2] - (x, z))) < 130 and rng.random() < .6: c += stall(str(rng.choice(kinds, p=wts)), q, s, 1, 4.5)
T('stalls', len(STALLS))

# ---- 12. adverts: unipoles beside big roads, ground hoardings, lamp-post kiosks, banners, painted walls, film posters ----
HO = []
for q in E:
    if q.cls not in MAJOR or q.under or q.deck or q.L < 40: continue
    for s in np.arange(20, q.L - 15, 25):
        P, N, h, k = along(q, s)
        if any(math.dist(P[:2], g) < 210 for g in HO) or rng.random() > .5: continue
        for o in (5.5, 7.5, 9.5):
            x, z = P[:2] + N * (q.w / 2 + o)
            if not OPEN[S(x, z)] or len(BT.query(Polygon([tuple(P[:2] + N * (q.w / 2 + o) + np.array([math.sin(math.radians(h + a)), -math.cos(math.radians(h + a))]) * 6.6) for a in (60, 120, 240, 300)]), 'intersects')): continue
            if put('hoarding_uni', x, z, h + 12, 1.0, gap=1.6, tall=True, house=1, more=(0, int(rng.integers(0, 99)))): HO.append(tuple(P[:2])); break
        else:
            p = spot(q, s, 1, 3.2)
            if p and p[3] > 4.4 and put('hoarding', p[0], p[1], h + 20, 2.2, gap=2.4, tall=True, ok=OPEN, more=(0, int(rng.integers(0, 99)))): HO.append(tuple(P[:2]))
nk = 0
for k, l in list(OUT.items()):                                 # printed kiosks on the median lamps of the shopping and office streets
    for t in list(l):
        if t[0] in (KIND['lamp_twin'], KIND['lamp_bow2']) and buzz(t[1], t[3]) > .9 and (int(t[1]) + int(t[3])) % 5 < 3: emit('pole_banner', t[1], t[2], t[3], t[4] + 90, 1, None, 0, int(t[1] // 300 + t[3] // 300) % 6); nk += 1
WALKWAY = [SID[k] for k in ('footpath', 'kerb', 'kerb_yb', 'kerb_bw')]
def flex(q, s, sd, scale=1.0):
    """A banner on two poles, along the road and never across the walk: at the back edge of the footpath, or well off the road where there is none."""
    p = spot(q, s, sd, 0)
    if not p: return False
    d = q.side[sd]; k = p[5]; row = d['ids'][k][int(d['kk'][k]):]; walk = np.isin(row, WALKWAY); back = (len(row) if walk.all() else int((~walk).argmax())) * .25; off = max(back + .3, 1.9)
    if p[3] < off + .3: return False
    x, z, h = spot(q, s, sd, off)[:3]; h = h - 90 * sd
    c, sn = math.cos(math.radians(h)), math.sin(math.radians(h)); w = 2.1 * scale
    if np.isin(S([x - w * c, x, x + w * c], [z - w * sn, z, z + w * sn]), WALKWAY).any(): return False              # bends: an end would stand in the walk
    return put('flex_banner', x, z, h, shape=(w, .15), gap=1.2, scale=scale, ok=~ROAD, more=(0, int(rng.integers(0, 99))))
FL = []
for q in E:                                                    # greetings and offers on frames beside the road, thicker where people gather
    if q.cls not in MID or q.under or q.deck or q.L < 30: continue
    for s in np.arange(10, q.L - 8, 11):
        P = along(q, s)[0]
        if rng.random() > .28 + .1 * min(buzz(P[0], P[1]), 3) or any(math.dist(P[:2], f) < 24 for f in FL): continue
        if flex(q, s, 1 if q.e['oneway'] or rng.random() < .5 else -1, .62 + .2 * rng.random()): FL.append(tuple(P[:2]))
for x, z, n in BIG:                                            # one big one at every large junction
    for t in range(30):
        a, d = rng.random() * 6.28, 16 + rng.random() * 30; b = nearest_road(x + d * math.cos(a), z + d * math.sin(a), 20, lambda q: q.cls in MID)
        if b and flex(b[1], b[2], 1 if rng.random() < .6 else -1): break
def on_wall(kinds_, every, up):
    """Paint and posters go on the road side of compound walls."""
    n = 0; W = {KIND['wall_precast'], KIND['wall_it'], KIND['wall_brick']}
    for k, l in list(OUT.items()):
        for t in list(l):
            if t[0] not in W or rng.random() > every: continue
            b = nearest_road(t[1], t[3], 24)
            if not b: continue
            P = along(b[1], b[2])[0]; h = heading(t[1] - P[0], t[3] - P[1]); hh = t[4] if abs(((h - t[4] + 180) % 360) - 180) < 90 else t[4] + 180
            if abs(((h - hh + 180) % 360) - 180) > 50: continue
            c = math.radians(hh); d = .14; emit(kinds_, t[1] - math.sin(c) * d, t[2] + up, t[3] + math.cos(c) * d, hh, 1, None, 0, int(rng.integers(0, 99))); n += 1
    return n
T('hoardings', len(HO), 'kiosks', nk, 'painted', on_wall('wall_paint', .04, .55), 'posters', on_wall('poster_row', .05, 0))

# (The ground draws covers of its own among its road decals: these are the other half of the dossier's 3 to 4 per 100 m.)
# ---- 13. underfoot and at the kerb: covers, grates, boxes, bins, heaps, leaves; piles near building sites ----
nm = 0
for q in E:
    if q.deck or q.under or q.cls in ('foot', 'trunk', 'link'): continue
    for s in np.arange(14 + rng.random() * 12, q.L - 4, {'primary': 110, 'secondary': 100, 'tertiary': 80}.get(q.cls, 75)):
        P, N, h, k = along(q, s); o = (rng.random() - .5) * .5 * q.w; x, z = P[:2] + N * o
        if S(x, z) in (1, 2, 3) and P[2] - float(H.at(x, z)) < .15: emit('manhole' if rng.random() < .7 else 'manhole_sq', x, float(H.at(x, z)) + .004, z, h); nm += 1
        if rng.random() < .6:
            p = spot(q, s + 5, 1, -.42)
            if p and np.isin(S(p[0], p[1]), (1, 2, 3)) and np.isin(p[4], [SID['footpath'], SID['kerb'], SID['kerb_bw']]): emit('drain_grate', p[0], float(H.at(p[0], p[1])) + .003, p[1], p[2] - 90); nm += 1
ex = {'telecom_box': (190, .75), 'feeder_box': (240, .75)}; LAST = {k: [] for k in ('telecom_box', 'feeder_box', 'bins', 'heap', 'pile', 'work', 'slabs')}
def spaced(k, p, d):
    if any(math.dist(p, o) < d for o in LAST[k]): return False
    LAST[k].append(p); return True
for q in E:
    if q.deck or q.under or q.cls in ('foot', 'trunk'): continue
    for s in np.arange(8, q.L - 5, 12):
        sd = 1 if q.e['oneway'] or rng.random() < .5 else -1; P = tuple(along(q, s)[0][:2]); u = rng.random(); home = q.cls in ('residential', 'service')
        if u < .10 and all(math.dist(P, o) > 170 for o in LAST['telecom_box']):
            p = spot(q, s, sd, 1.6)
            if p and p[3] > 2.2 and put('telecom_box' if u < .06 else 'feeder_box', p[0], p[1], p[2] - 90 * sd, .55, gap=.5): LAST['telecom_box'].append(P)
        elif u < .2 and all(math.dist(P, o) > 85 for o in LAST['bins']):
            p = spot(q, s, sd, .9)
            if p and p[3] > 1.6 and (put('bin_pair', p[0], p[1], p[2] - 90 * sd, .5, gap=.4) if not home else put('bin_wet', p[0], p[1], p[2] - 90 * sd, .3, gap=.35) and (put('bin_dry', p[0] + .7 * math.sin(math.radians(p[2])), p[1] - .7 * math.cos(math.radians(p[2])), p[2] - 90 * sd, .3, gap=.3) or True)): LAST['bins'].append(P)
        elif u < .26 and all(math.dist(P, o) > (90 if home else 130) for o in LAST['heap']):
            p = spot(q, s, sd, 1.1)
            if p and p[3] > 2 and put('garbage_heap', p[0], p[1], rng.random() * 360, 1.0, scale=.7 + rng.random() * .5, gap=.8): LAST['heap'].append(P)
        elif u < .31 and all(math.dist(P, o) > 150 for o in LAST['pile']):
            p = spot(q, s, sd, 1.6)
            if p and p[3] > 3 and put(str(rng.choice(['sand_pile', 'gravel_pile', 'brick_pile', 'soil_pile'])), p[0], p[1], p[2], 1.4, scale=.7 + rng.random() * .3, gap=1.2): LAST['pile'].append(P)
        elif u < .34 and all(math.dist(P, o) > 130 for o in LAST['slabs']):
            p = spot(q, s, sd, .55)
            if p and p[4] in (SID['shoulder'], SID['footpath']) and p[3] > 1.2 and free(p[0], p[1], 1.2): emit('drain_slabs', p[0], float(H.at(p[0], p[1])) + float(RAISE[S(p[0], p[1])]), p[1], p[2] - 90); hold(p[0], p[1], 1); LAST['slabs'].append(P)
        elif u < .62:
            p = spot(q, s, sd, .3 + rng.random() * .8)
            if p and p[3] > 1 and free(p[0], p[1], .3): emit('leaf_litter' if rng.random() < .62 else 'litter', p[0], float(H.at(p[0], p[1])) + float(RAISE[S(p[0], p[1])]), p[1], rng.random() * 360, .7 + rng.random() * .7)
for p in BUILDING:
    c = np.array(p.exterior.coords) if p.geom_type == 'Polygon' else []
    for t in range(40):
        if not len(c): break
        a = c[int(rng.integers(0, len(c)))]; x, z = a + rng.normal(0, 9, 2); put(str(rng.choice(['sand_pile', 'gravel_pile', 'brick_pile', 'soil_pile'])), x, z, rng.random() * 360, 1.6, gap=1.5, ok=OPEN)
def heap_free(x, z, h):
    """The heap and the board of a road work lie 1.2 to 2 m behind the middle of its trench: they too must be off every lane."""
    c, s = math.cos(math.radians(h - 90)), math.sin(math.radians(h - 90)); P = [(x + a * c - b * s, z + a * s + b * c) for a in (-2.2, -1.1, -.7, 0, .7, 1.1, 2.2) for b in (-1.2, -1.7, -1.95)]; X, Z = np.array(P).T
    return not ROAD[S(X, Z)].any() and not any(in_lane(a, b, float(H.at(a, b)), 2, .2) for a, b in P) and not len(BT.query(Polygon([P[0], P[2], P[-1], P[-3]]).buffer(.1), 'intersects'))
nwk = 0                                                        # road works: dug strip on the verge behind cones and water barriers
for q in E:
    if q.cls not in ('secondary', 'tertiary', 'primary') or q.deck or q.under or q.L < 70 or rng.random() > .11: continue
    p = spot(q, q.L * .45, 1, 1.5)
    if p and p[3] > 3.9 and all(math.dist(p[:2], o) > 500 for o in LAST['work']) and heap_free(*p[:3]) and put('road_work', p[0], p[1], p[2] - 90, shape=(2.2, .8), gap=2):
        LAST['work'].append(p[:2]); nwk += 1; f = np.array([math.sin(math.radians(p[2])), -math.cos(math.radians(p[2]))])
        for t in (-8, -6.3, -4.6, 4.4, 6): a = np.array(p[:2]) + f * t; put('water_barrier' if t in (-4.6, 4.4) else 'cone', a[0], a[1], p[2] - (0 if t in (-4.6, 4.4) else 0), .3 if t not in (-4.6, 4.4) else .55, gap=.2)
        a = np.array(p[:2]) - f * 11; put('sign_merge', a[0], a[1], p[2], .16, house=0)
T('covers', nm, 'bins', len(LAST['bins']), 'heaps', len(LAST['heap']), 'works', nwk)

# ---- 14. police barricades and cones near the big junctions, on the edge of the road where the verge begins ----
for x, z, n in BIG:
    for q, end in INC[n]:
        if q.cls not in MID or q.deck or q.L < 45 or rng.random() > .8: continue
        s = q.L - 24 if end else 24
        for t in range(int(rng.integers(2, 6))):
            p = spot(q, s - t * 2.1, 1, .75)
            if p and p[3] > 1.6: put('barricade' if rng.random() < .6 else 'barricade_slow', p[0], p[1], p[2] - 90 + rng.normal(0, 7), .8, gap=.85, house=0)
        for t in range(3):
            p = spot(q, s - 9 - t * 1.8, 1, .4)
            if p and p[3] > .8: put('cone', p[0], p[1], 0, .2, gap=.3, house=0)

BA = []
for q in E:                                                    # and pairs of them, waiting for the next check, along the main roads
    if q.cls not in MAJOR or q.deck or q.under or q.L < 50: continue
    for s_ in np.arange(20, q.L - 12, 20):
        P = along(q, s_)[0]
        if rng.random() > .4 or any(math.dist(P[:2], b) < 130 for b in BA): continue
        n = 0
        for t in range(2):
            p = spot(q, s_ + t * 1.9, 1, .8)
            if p and p[3] > 1.6: n += put('barricade' if rng.random() < .7 else 'barricade_slow', p[0], p[1], p[2] - 90 + rng.normal(0, 9), .8, gap=.8, house=0)
        if n: BA.append(tuple(P[:2]))

# ---- 15. offices, stations, lanes: cycle stands, hire docks, cash machines, bollards, shrine, rangoli, washing, bunting, kites ----
def beside(x, z, r, kind, shape, gap, d=1.2, more=(), cls=None, n=1):
    c = 0
    for q in sorted((q for q in RIDX if (cls is None or q.cls in cls) and np.hypot(q.P[:, 0] - x, q.P[:, 1] - z).min() < r), key=lambda q: np.hypot(q.P[:, 0] - x, q.P[:, 1] - z).min())[:8]:
        for s in np.arange(4, q.L - 3, 4):
            p = spot(q, s, 1, shape[1] + d)
            if p and math.dist(p[:2], (x, z)) < r and p[3] > 2 * shape[1] + d and not any(math.dist(p[:2], g[:2]) < g[3] / 2 + 5 for g in GATES) and put(kind, p[0], p[1], p[2] - 90, shape=shape, gap=gap, more=more): c += 1
            if c >= n: return c
    return c
for x, z in rail: beside(x, z, 150, 'bike_dock', (3.3, 1.0), 2.5); beside(x, z, 150, 'cycle_stand', (2.0, .8), 1.8)
for k, g in enumerate(GATES):
    if g[4] and k % 3 == 0: beside(g[0], g[1], 45, 'cycle_stand', (2.0, .8), 1.8)
na = sum(beside(x, z, 45, 'atm', (1.3, 1.2), 1.6, d=.9) for x, z, _ in osm('amenity', 'atm'))
nsh = 0
for q in E:
    if q.cls != 'residential' or q.L < 40 or rng.random() > .02 or nsh > 13: continue
    p = spot(q, q.L * .5, 1, 1.4)
    if p and p[3] > 2.6 and put('shrine', p[0], p[1], p[2] - 90, 1.0, gap=1.6): nsh += 1
PAVED = {SID[k] for k in ('footpath', 'plaza', 'plot', 'path', 'concrete', 'paver', 'tiles', 'shoulder', 'dirt') if k in SID}      # swept ground too, but not 'soil': weeds are drawn on that
RTRY = [(o, d) for o in (.95, 1.4, 1.9, 2.5) for d in (0, 1.5, -1.5, 3, -3, 5, -5)]
def level(x, z, r):
    """Height of the ground where a powder drawing may lie: one hard surface, flat within 5 cm; otherwise None (seen on 24 December: half of one under a strip of grass)."""
    px, pz = np.append(RING[:, 0] * r, 0) + x, np.append(RING[:, 1] * r, 0) + z; s = S(px, pz); y = H.at(px, pz) + RAISE[s]
    return float(y.max()) if len(set(s.tolist())) == 1 and int(s[0]) in PAVED and float(y.max() - y.min()) < .05 else None
nrg = 0
for k in range(len(B)):                                        # rangoli on the ground in front of one house in nine; washing beside some
    if BH[k][1] not in ('residential', 'house', 'apartments', '') and rng.random() > .1: continue
    u = rng.random()
    if u > .2: continue
    c = B[k].centroid; b = nearest_road(c.x, c.y, 30, lambda q: q.cls == 'residential')
    if not b or on_ride(RODE, c.x, c.y, 90): continue           # at doors of houses, not before offices
    P, N, h, _ = along(b[1], b[2]); sd = 1 if (c.x - P[0]) * N[0] + (c.y - P[1]) * N[1] > 0 else -1
    if u < .11:
        for o, d in RTRY:                                      # wherever the ground before the house is hard and flat enough
            if not 0 <= b[2] + d <= b[1].L: continue
            p = spot(b[1], b[2] + d, sd, o)
            if p and p[3] > o + .5 and level(p[0], p[1], .66) is not None and free(p[0], p[1], .7) and not len(BT.query(Point(p[0], p[1]).buffer(.8), 'intersects')): emit(str(rng.choice(['rangoli_a', 'rangoli_b', 'rangoli_c'])), p[0], level(p[0], p[1], .66) + .004, p[1], h + 90); hold(p[0], p[1], .6); nrg += 1; break
    elif u < .135: put('laundry', c.x + (c.x - P[0]) * .9, c.y + (c.y - P[1]) * .9, h, shape=(1.8, .3), gap=1.2, ok=SOFT)
nb = 0
for q in E:
    if q.cls != 'residential' or not 25 < q.L or q.w > 7.5 or rng.random() > .05: continue
    P, N, h, k = along(q, q.L * .5); emit('bunting', P[0], P[2] + 5.4 + rng.random() * .5, P[1], h, 1, None, round((q.w + 2.6) / 6, 3)); nb += 1
W = [t for l in OUT.values() for t in l if t[0] == KIND['wire'] and t[5] > 18 and t[8] >= 3]
for t in rng.permutation(len(W))[:26]: w = W[t]; f = .3 + rng.random() * .4; a = math.radians(w[4]); emit('kite', w[1] + math.sin(a) * w[5] * f, w[2] + w[7] * f - w[5] * .03 * 4 * f * (1 - f) - .02, w[3] - math.cos(a) * w[5] * f, rng.random() * 360, .9)
T('cash machines', na, 'shrines', nsh, 'rangoli', nrg, 'bunting', nb)

# ---- 15b. seen in single photographs (docs/research/street/street-kit.md): painted arch over a lane, the auto drivers' plate, light boxes in the metro median, police boxes, notices ----
WS = [t for l in OUT.values() for t in l if t[0] == KIND['wire']]; WL = [LineString([(t[1], t[3]), (t[1] + math.sin(math.radians(t[4])) * t[5], t[3] - math.cos(math.radians(t[4])) * t[5])]) for t in WS]; WT = STRtree(WL)
def arch(q, s):
    """Both posts beside the lane, 0.35 m and more from its edge, on level ground, no cable through the top (it reaches 8 m) and no tree in the opening."""
    P, N, h, _ = along(q, s); f = max(1., (q.w / 2 + .8) / 3.2); feet = [(float(P[0] + N[0] * 3.2 * f * sd), float(P[1] + N[1] * 3.2 * f * sd)) for sd in (1, -1)]; ys = [float(H.at(*p)) + float(RAISE[S(*p)]) for p in feet]
    if abs(ys[0] - ys[1]) > .4: return no('slope')
    for (x, z), y in zip(feet, ys):
        if ROAD[S(x + RING[:, 0] * .42, z + RING[:, 1] * .42)].any(): return no('road')
        if in_lane(x, z, y, 8, -.3): return no('in a lane')
        if not free(x, z, .5): return no('crowded')
        if len(BT.query(Point(x, z).buffer(.5), 'intersects')): return no('building')
        if cleared('lane_arch', x, z): return no('kept clear for a landmark')
    if len(BT.query(LineString(feet).buffer(1.2), 'intersects')) or not free(float(P[0]), float(P[1]), 1.6): return no('crowded')
    if any(WS[k][2] - min(ys) < 9 for k in WT.query(LineString(feet).buffer(.6), 'intersects')) or len(DT.query(LineString(feet).buffer(1), 'intersects')): return no('cable')
    if not emit('lane_arch', float(P[0]), min(ys) - .02, float(P[1]), h, 1, None, round(f, 3)): return False
    for p in feet: hold(*p, .6)
    return True
def mouths(q):
    """Where a small road leaves a bigger one: metres along it, 3 to 9 m past the bigger road's edge."""
    for n, end in ((q.e['a'], 0), (q.e['b'], 1)):
        w = [o.w for o, _ in INC[n] if o is not q and o.cls in MID and not o.deck and not o.under]
        if w: yield end, [(q.L - v if end else v) for v in np.arange(max(w) / 2 + 3, max(w) / 2 + 9.5, .75) if v < q.L - 2]
SMALL_ = lambda q: q.cls in ('service', 'residential') and 3 < q.w <= 6.5 and not q.deck and not q.under
ARCH = []; x0, z0 = xy(17.442597, 78.387394)                     # photo wc_Hitec_City__12757_ was taken there; guess: which of the lanes round it carries the arch
for q in sorted((q for q in RIDX if SMALL_(q) and np.hypot(q.P[:, 0] - x0, q.P[:, 1] - z0).min() < 45), key=lambda q: np.hypot(q.P[:, 0] - x0, q.P[:, 1] - z0).min()):
    for s in [v for _, l in mouths(q) for v in l] + list(np.arange(4, q.L - 3, 1.5)):
        if not ARCH and arch(q, s): ARCH.append(tuple(map(float, along(q, s)[0][:2])))
print('  arch of the photo', ARCH, 'taken at', (round(x0), round(z0)))
for k in rng.permutation(len(RIDX)):                           # guess: five more at other lanes of houses
    q = RIDX[k]
    if len(ARCH) >= 6: break
    if q.cls != 'residential' or not SMALL_(q) or q.L < 40: continue
    for end, l in mouths(q):
        p = along(q, l[0])[0][:2] if l else None
        if p is None or any(math.dist(p, a) < 650 for a in ARCH) or on_ride(RODE, *p, 60): continue
        if any(arch(q, s) for s in l): ARCH.append(tuple(map(float, p))); break
# The auto drivers' plate names Cyber Towers, so there is one only: photo wc_Hitec_City__Hyderabad__73828_, taken on the road there.
x0, z0 = xy(17.450758, 78.380164); b = nearest_road(x0, z0, 20, lambda q: q.cls in MAJOR); done = False
for ds, o in ((d, o) for o in (.5, .9, 1.5, 2.2) for d in (0, 3, -3, 6, -6, 9, -9, 12, -12, 16, -16)):
    p = spot(b[1], b[2] + ds, 1, o) if b and 0 < b[2] + ds < b[1].L else None
    if p and not done: done = put('auto_stand', p[0], p[1], p[2], .15, gap=.35, house=0)
print('  auto stand', done)
# Old grey board on IKEA's side of the main road, photo kv_4379673_440: about 12 m before the landmark's white arrow board, at the kerb.
b = nearest_road(-717., -88., 14, lambda q: q.cls in MAJOR); done = False
for ds, o in ((d, o) for o in (.45, .7, 1.0) for d in (-12, -13, -11, -14, -10, -16, -8)):
    p = spot(b[1], b[2] + ds, 1, o) if b and 0 < b[2] + ds < b[1].L else None
    if p and not done: done = put('nopark_board', p[0], p[1], p[2] + 8, .25, gap=.3, house=0)
print('  grey board at IKEA', done)
# Light boxes on the median under the metro, between the piers (photo wc_Hitec_City__Hyderabad__26528_ at 17.45,78.3798). guess: one every 50 m or so along the whole line
nbx = 0
for d in DECKS:
    if d.get('kind') != 'metro': continue
    l = LineString([(p[0], p[2]) for p in d['pts']]); last = -40.
    for s in np.arange(20, l.length - 20, 1.):
        if s - last < 47: continue
        a, b = l.interpolate(s), l.interpolate(s + 1); hx, hz = b.x - a.x, b.y - a.y; o = np.arange(-6, 6.1, .25); on = MEDIAN[S(a.x - hz * o, a.y + hx * o)]; k = np.where(on)[0]
        if len(k) < 6: continue
        m = float(o[k[np.argmin(abs(k - k.mean()))]]); x, z = a.x - hz * m, a.y + hx * m
        if np.hypot(PA[:, 0] - x, PA[:, 1] - z).min() < 7 or not MEDIAN[S(x + RING[:, 0] * .75, z + RING[:, 1] * .75)].all(): continue
        if put('median_box', x, z, heading(hx, hz), .3, gap=.75, house=0): last = s; nbx += 1
# Closed police boxes: one near photo kv_846825186, the rest at big junctions that have no booth. guess: which, and how many
KIOSK = []; BOOTH = [(t[1], t[3]) for l in OUT.values() for t in l if t[0] == KIND['police_booth']]
for x, z in [xy(17.435019, 78.402494)] + [b[:2] for b in BIG]:
    if len(KIOSK) > 7 or KIOSK and (any(math.dist((x, z), k) < 500 for k in KIOSK) or any(math.dist((x, z), k) < 80 for k in BOOTH)): continue
    for t in range(120):
        a, d = rng.random() * 6.28, 9 + rng.random() * 34; X, Z = x + d * math.cos(a), z + d * math.sin(a)
        if int(S(X, Z)) in (SID['median_hard'], SID['footpath'], SID['plaza'], SID['shoulder']) and put('police_kiosk', X, Z, heading(X - x, Z - z), 1.05, gap=1.2, tall=True): KIOSK.append((X, Z)); break
# "This land belongs to": beside a road, on ground without a house for 14 m round it. guess: which plots
PLOT = []; BARE = {SID[k] for k in ('plot', 'soil', 'scrub', 'grass', 'dirt')}
for k in rng.permutation(len(RIDX)):
    q = RIDX[k]
    if len(PLOT) >= 34: break
    if q.cls not in ('residential', 'tertiary', 'service') or q.L < 30: continue
    for s in np.arange(8, q.L - 6, 9):
        sd = 1 if q.e['oneway'] or rng.random() < .5 else -1; p = spot(q, s, sd, 2.6); f = 9 * sd
        if not p or p[4] not in BARE or p[3] < 6 or any(math.dist(p[:2], o) < 260 for o in PLOT): continue
        N = q.N[p[5]]; mid = Point(p[0] + N[0] * f, p[1] + N[1] * f)
        if int(S(mid.x, mid.y)) in BARE and not len(BT.query(mid.buffer(12), 'intersects')) and put('plot_notice', p[0], p[1], p[2] - 90 * sd, .55, gap=.5): PLOT.append(p[:2]); break
T('arches', len(ARCH), 'median boxes', nbx, 'police boxes', len(KIOSK), 'plot notices', len(PLOT))

# ---- 16. the lake: rail and benches on the walk, granite where the raster says rock or scrub ----
nl = nbk = 0; LAKE = Polygon([tuple(p) for p in next(w for w in json.load(open(f'{WORLD}/water.json')) if w['name'] == 'Durgam Cheruvu')['rings'][0]]).buffer(0); near_lake = LAKE.buffer(26)
for q in E:
    if q.cls != 'foot' or q.deck or q.under or q.L < 4 or not LineString(q.P[:, :2]).intersects(near_lake): continue
    for s in np.arange(1.2, q.L - 1.2, 2.4):
        P, N, h, k = along(q, s); d0 = LAKE.distance(Point(*P[:2]))
        for sd in (1, -1):
            # the water lies on this side, close by, and the walk runs along it rather than towards it
            if not 0 < d0 < 24 or LAKE.distance(Point(*(P[:2] + sd * N * 3))) > d0 - 1.6: continue
            x, z = P[:2] + sd * N * (q.w / 2 + .35)
            if ROAD[S(x, z)]: continue
            emit('rail_lake', x, float(H.at(x, z)) + float(RAISE[S(x, z)]), z, h - 90 * sd); hold(x, z, .3); nl += 1
            if int(s / 2.4) % 9 == 4: X, Z = P[:2] - sd * N * (q.w / 2 + .6); nbk += put('bench' if rng.random() < .6 else 'bench_stone', X, Z, h - 90 * sd + 180, .6, gap=1)
# Seeds whose paint in src/props/town.ts (hash(seed + 0.37) over five tints) is the palest of the rocks.
tint = lambda n: (lambda s: s - math.floor(s))(math.sin(n * 127.1) * 43758.5453)
PALE = [q for q in range(1000) if int(tint(q + .37) * 5) == 4]
rocks = 0; X = rng.uniform(TX0, TX1, 60000); Z = rng.uniform(TZ0, TZ1, 60000); ids = S(X, Z); lake = LAKE
for x, z, s in zip(X, Z, ids):
    pr = .55 if s == SID['rock'] else .06 if s == SID['scrub'] else .012 if s == SID['soil'] else 0
    if pr and rng.random() < pr * (2.2 if lake.distance(Point(x, z)) < 90 else 1):
        u = rng.random(); kind, r = ('boulder_s', .6) if u < .5 else ('boulder_a', 1.3) if u < .8 else ('boulder_b', 1.5) if u < .93 else ('boulder_c', 2.1); sc = .7 + rng.random() ** 2 * 1.3
        gx, gz = float(H.at(x + 2, z) - H.at(x - 2, z)) / 4, float(H.at(x, z + 2) - H.at(x, z - 2)) / 4      # tops lean to +z of the shape: turn that downhill; the block sits between the
        h = math.degrees(math.atan2(-gx, gz)) + 180 + rng.random() * 70 - 35 if math.hypot(gx, gz) > .07 else rng.random() * 360      # height at its middle and at its lowest edge, never flush
        y = (float(H.at(x, z)) + min(float(H.at(x + dx * r * sc, z + dz * r * sc)) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))) / 2 + float(RAISE[S(x, z)])
        if put(kind, x, z, h, r * sc, scale=sc, gap=r * sc, ok=SOFT, y=y): rocks += 1
# Open plots of bare earth (owner's wish of 25 December 2026: rocks and debris wherever needed): groups of small blocks, now and then a heap of rubble, earth or broken brick, litter between them. The owner's pictures 33, 36, 42
# and 45 show such plots littered all over. guess: each single place, and how many. Own dice, so that nothing else on the map moves.
r2 = np.random.default_rng(20261225); groups = small = heaps = bits = 0
for x, z in zip(r2.uniform(TX0, TX1, 90000), r2.uniform(TZ0, TZ1, 90000)):
    s = S(x, z)
    if s not in (SID['soil'], SID['scrub'], SID['rock']): continue
    u, dry = r2.random(), s == SID['soil']
    if u < (.075 if dry else .03):
        groups += 1; big = r2.random() < .3
        for k in range(int(r2.integers(3, 8))):
            a, d = r2.random() * 6.283, (0 if k == 0 else 1.2 + r2.random() ** .6 * 5); X, Z = x + math.cos(a) * d, z + math.sin(a) * d
            if S(X, Z) not in (SID['soil'], SID['scrub'], SID['rock']): continue
            kind, r = (('boulder_a', 1.3) if r2.random() < .7 else ('boulder_b', 1.5)) if k == 0 and big else ('boulder_s', .6); sc = .35 + r2.random() ** 2 * .9 if kind == 'boulder_s' else .55 + r2.random() * .7
            y = (float(H.at(X, Z)) + min(float(H.at(X + dx * r * sc, Z + dz * r * sc)) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1)))) / 2 + float(RAISE[S(X, Z)])
            if put(kind, X, Z, r2.random() * 360, r * sc, scale=sc, gap=r * sc * .6, ok=SOFT, y=y): small += 1
    elif dry and u < .095 and put(str(r2.choice(['gravel_pile', 'soil_pile', 'soil_pile', 'brick_pile', 'garbage_heap'])), x, z, r2.random() * 360, 1.4, scale=.6 + r2.random() * .6, gap=1.6, ok=SOFT): heaps += 1
    elif dry and u < .15 and free(x, z, .3): emit('litter', x, float(H.at(x, z)) + float(RAISE[s]), z, r2.random() * 360, .7 + r2.random() * .8); bits += 1
T('open plots: groups', groups, 'blocks', small, 'heaps', heaps, 'litter', bits)
# East bank south of the cable bridge: pale round blocks of 1.5 to 4 m along the shore path, half in the earth, some with their feet in the water (drone photos of 21 August 2026, wish of the lake's builder). guess: each single place
nsb = 0; shore = LAKE.exterior.intersection(box(795, 735, 855, 965)); shore = [shore] if shore.geom_type == 'LineString' else list(shore.geoms) if not shore.is_empty else []
for l in shore:
    for s in np.arange(3, l.length, 4.5):
        if rng.random() > .62: continue
        for _ in range(4):
            p = l.interpolate(s + rng.uniform(-2, 2)); a = rng.uniform(0, 2 * math.pi); d = rng.uniform(0, 5.5); x, z = p.x + d * math.cos(a), p.y + d * math.sin(a); in_water = LAKE.contains(Point(x, z))
            if in_water and LAKE.exterior.distance(Point(x, z)) > 1.2: continue
            kind, r = ('boulder_a', 1.25) if rng.random() < .75 else ('boulder_c', 1.95); sc = rng.uniform(.75, 1.6) if kind == 'boulder_a' else rng.uniform(.7, 1.05)
            if ROAD[S(x, z)] and not in_water or not free(x, z, r * sc * .85) or in_lane(x, z, float(H.at(x, z)), 3) or len(BT.query(Point(x, z).buffer(r * sc), 'intersects')): continue
            if emit(kind, x, float(H.at(x, z)) + float(RAISE[S(x, z)]) - .22 * sc, z, rng.random() * 360, sc, int(rng.choice(PALE))): hold(x, z, r * sc * .85); nsb += 1; break
T('lake rail', nl, 'benches', nbk, 'boulders', rocks, 'on the east bank', nsb)

# ---- write ----
out = os.environ.get('HYD_PROPS_OUT') or f'{WORLD}/scatter'      # HYD_PROPS_OUT=<folder>: a dry run that leaves the game alone
os.makedirs(out, exist_ok=True); size = 0; bad = 0
WET = {KIND['boulder_a'], KIND['boulder_c']}      # rocks may stand with their feet in the lake
flat = {KIND[k] for k in ('coil_a', 'coil_b', 'coil_c', 'coil_d', 'manhole', 'manhole_sq', 'drain_grate', 'wire', 'bunting', 'gantry_beam', 'gantry_panel', 'kite', 'pole_banner')}
from scatter_pack import props as pack
TILES = [(i, j, sorted(OUT.get((i, j), []), key=lambda t: (t[0], t[1], t[3]))) for i, j in geo.tiles()]
for i, j, l in TILES:
    for t in l:
        if t[0] not in flat and ROAD[S(t[1], t[3])] and not (S(t[1], t[3]) == SID['water'] and t[0] in WET) and abs(t[2] - float(H.at(t[1], t[3]))) < 1.0: bad += 1; print('  on the road:', t[0], t[1:4])
raw = pack([t for t in TILES if t[2]]); size = len(raw); open(f'{out}/props.bin.tmp', 'wb').write(gzip.compress(raw, 9, mtime=0)); os.replace(f'{out}/props.bin.tmp', f'{out}/props.bin')
# Gates and bus stops for whoever drives through or stops at them. edge: index into roads.json; s: metres along it; dir: 1 with the edge, -1 against it; h: heading of travel.
# gates: one line for each boom; `both`: one arm for both directions, else the arm is for this direction only; id as in gates() of src/props/api.ts. stops: x, z is the shelter (or the pole where there is no room).
json.dump({'gates': BOOMS, 'stops': STOPS}, open(f'{out}/props_places.json', 'w'), ensure_ascii=False, separators=(',', ':')); T('places for traffic:', len(BOOMS), 'booms at', len({(b['edge'], b['s']) for b in BOOMS}), 'gates,', len(STOPS), 'stops')
json.dump({'names': names}, open(f'{out}/props_names.json', 'w'), ensure_ascii=False, separators=(',', ':'))
T('landmarks with their own street:', sorted({c[3] for c in CLEAR})); T(f'{sum(COUNT.values())} things, {size / 1e6:.2f} MB, packed {os.path.getsize(f'{out}/props.bin') / 1e6:.2f} MB; standing on a carriageway: {bad}'); print({k: v for k, v in sorted(COUNT.items(), key=lambda t: -t[1])}); print('turned down:', REJECT)
