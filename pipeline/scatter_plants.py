"""Places every tree, shrub, hedge and water plant.  data/.venv/bin/python pipeline/scatter_plants.py [--map out.png] [--patch]

Where trees stand comes from data: crowns and heights are read from the Meta/WRI 1 m canopy height map (CC BY 4.0), plus the trees,
tree rows and woods of OpenStreetMap. Greenness (NDVI) of the Sentinel-2 scene of 13 December 2026 decides what still stands and how
dense scrub and undergrowth are. Species are a guess: drawn from the share table by place in docs/research/street/plants.md, limited by
the measured height and width of each crown. Trees and bare areas in data/dossier/clear/*.json (seen in photos) win over all of this.
Reads public/world (surface raster, heights, decks, water, footprints). Writes public/world/scatter/plants_<i>_<j>.json
([kind, x, y, z, heading, scale, seed]) and plants_all.bin (the same plants packed for the game, see pack())."""
import sys, os, json, math, re, struct, glob
import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo
if '--tiles' in sys.argv:                                                     # a check of a few tiles: --tiles i0,j0,i1,j1 --out folder; never writes into public/world
    if '--out' not in sys.argv: sys.exit('--tiles needs --out <folder>')
    geo.TI0, geo.TJ0, geo.TI1, geo.TJ1 = map(int, sys.argv[sys.argv.index('--tiles') + 1].split(',')); geo.TX0, geo.TX1, geo.TZ0, geo.TZ1 = geo.TI0 * geo.TILE, (geo.TI1 + 1) * geo.TILE, geo.TJ0 * geo.TILE, (geo.TJ1 + 1) * geo.TILE
from geo import WORLD, RAW, ROOT, TILE, TI0, TI1, TJ0, TJ1, TX0, TX1, TZ0, TZ1, load_osm, way_xz, Clock
clk = Clock(); rng = np.random.default_rng(20261224); OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else f'{WORLD}/scatter'; os.makedirs(OUT, exist_ok=True)
K = {m[2]: (int(m[1]), float(m[3]), float(m[4])) for m in re.finditer(r"\{ id: (\d+), key: '(\w+)', h: ([\d.]+), r: ([\d.]+), tree", open(f'{ROOT}/src/core/kinds.ts').read())}
SF = geo.surfaces(); S = {k: v[0] for k, v in SF.items()}; RAISE = np.zeros(256); [RAISE.__setitem__(i, r) for i, r in SF.values()]
Q = 4; NX, NZ = int(TX1 - TX0) * Q, int(TZ1 - TZ0) * Q                        # 0.25 m raster of the whole map
surf = np.zeros((NZ, NX), np.uint8)
for i, j in geo.tiles() if not {'--patch', '--cuts'} & set(sys.argv) else ():
    f = f'{WORLD}/surf/t_{i}_{j}.bin'
    if os.path.exists(f): surf[(j - TJ0) * 1024:(j - TJ0 + 1) * 1024, (i - TI0) * 1024:(i - TI0 + 1) * 1024] = np.fromfile(f, np.uint8).reshape(1024, 1024)
hm = json.load(open(f'{WORLD}/height.json')); H = geo.Grid(np.fromfile(f'{WORLD}/{hm.get("file", "height.bin")}', '<i2').reshape(hm['nz'], hm['nx']) * 0.01, hm['x0'], hm['z0'], hm['step']); clk('surface raster', surf.shape)
# ---- half-metre maps: buildings, decks, roads ----
from PIL import Image, ImageDraw
sat2 = np.load(f'{RAW}/sat/s2_2026-12-13.npz'); b8, b4 = sat2['B08'].astype('f4'), sat2['B04'].astype('f4'); ND = (b8 - b4) / np.maximum(b8 + b4, 1); ndvi = geo.Grid(ND, hm['x0'], hm['z0'], hm['step']); ndtop = geo.Grid(nd.maximum_filter(ND, 3), hm['x0'], hm['z0'], hm['step'])
ramp = lambda v, a, b: np.clip((v - a) / (b - a), 0, 1)
CLEAR, LISTED, PAVED = [], [], []
for f in sorted(glob.glob(f'{ROOT}/data/dossier/clear/*.json')):
    q = json.load(open(f)); CLEAR += q.get('plants', []); LISTED += q.get("trees", []); PAVED += q.get("paved", [])
# Inorbit, from the landmark's own lines (src/landmarks/inorbit): nothing between the west wall and the low wall 16.5 m from it, nor before the north canopy; the island between the
# north lanes and the long planter by the main road are planted by the model itself.
_mall = {n: open(f'{ROOT}/src/landmarks/inorbit/{n}.ts').read() for n in ('site', 'court')}; _p2 = lambda f, n: [[float(v) for v in q] for q in re.findall(r'\[(-?[\d.]+), (-?[\d.]+)\]', re.search(r'const ' + n + r': P2\[\] = \[(.*)\]', _mall[f])[1])]
_nw, _ne = [[float(v) for v in re.search(n + r': P2 = \[(-?[\d.]+), (-?[\d.]+)\]', _mall['site']).groups()] for n in ('NW', 'NE')]; _e = np.subtract(_ne, _nw) / np.hypot(*np.subtract(_ne, _nw)); _front = lambda a, b: [_nw[0] + _e[0] * a + _e[1] * b, _nw[1] + _e[1] * a - _e[0] * b]   # a m along the north face, b m before it
_west = [_nw] + _p2('site', 'WEST'); _lane = _p2('court', 'LANEWALL'); assert len(_west) == 4 and len(_lane) == 6 and len(_p2('court', 'ISLE')) == 8, 'Inorbit: the lines have changed, look again'
CLEAR += [_west + _lane, [_front(10, 0), _front(54, 0), _front(54, 30), _front(10, 30)], _p2('court', 'ISLE'), [[331, 510.2], [369.2, 510.2], [369.2, 515], [331, 515]]]
# Knowledge City, before Elixir's gate 6 at (-59, 556.5) and the big guitar at (-28, 528): no planting of ours. docs/research/corridor-knowledge.md, station 1800, counts seven flat-tiered Terminalia before Elixir;
# guess: their places, a row 3.5 m apart between gate and guitar, 15 m from the lane's middle, and their height
CLEAR += [[[-85.8, 565.5], [-39.2, 510.6], [-19.2, 527.6], [-65.9, 582.4]]]
LISTED += [{'kind': 'mantaly', 'x': round(-64.5 + .643 * q, 1), 'z': round(564.4 - .766 * q, 1), 'h': 7} for q in np.arange(23, 45, 3.5)]
# The peepal by the name pylon, photo inorbit_mall_hyderabad_55908: bearing 52 to 55 degrees from a camera at (325.8, 513.6), found from cylinder and pylon. guess: 7 to 11 m away by the size of its leaves, so +-2 m; height at least 11 m
LISTED += [{'kind': 'peepal', 'x': 333.3, 'z': 509.3, 'h': 11, 'heading': 45}]         # 12 m by the photo; 11 m, turned so, keeps its crown clear of the ramp 8 m away
def stand(a, b, depth, gap, seed, h, kinds):
    """A closed stand of trees on the left of the line a -> b (metres), from its edge to `depth`: rows out of step, no two at the same distance, the tall ones not in a line."""
    g = np.random.default_rng(seed); a, b = np.array(a, float), np.array(b, float); L = np.hypot(*(b - a)); t = (b - a) / L; q = np.array([t[1], -t[0]]); P = []
    for _ in range(int(L * depth / gap ** 2 * 60)):
        u, v = g.random() * L, 1.2 + g.random() * (depth - 1.2); r = gap * (1 + .5 * v / depth)              # looser to the back
        if all(np.hypot(u - c, v - d) > r * (.82 + .3 * g.random()) for c, d in P): P.append((u, v))
    return [{'kind': kinds[int(g.integers(len(kinds)))], 'x': round(float(w[0]), 1), 'z': round(float(w[1]), 1), 'h': round(float(g.uniform(*h)), 1)} for w in (a + t * u + q * v for u, v in P)]
# North-east side of the road from Tech Park to Orion: closed dark canopy between the road and the data centre, a good quarter as high as that (aerial_2026_08_21_full.jpg, footbridge photo of July 2023); the older height map has 5 to 9 m
# there, a row 20 m deep, and lower single trees towards Tech Park. guess: species, single places.
STANDS = stand((105, 372), (176, 424), 20, 6.4, 31, (9.5, 13), ['raintree', 'pongamia', 'neem', 'raintree', 'pongamia']) + stand((68, 344.5), (103, 370), 9, 7, 32, (6.5, 9.5), ['pongamia', 'neem'])
# South-west side before My Home Abhra: the row reaches the third and fourth floor of the tower (same photo). guess: species and single places.
STANDS += [{'kind': k_, 'x': x_, 'z': z_, 'h': h_} for k_, x_, z_, h_ in [('raintree', 87., 419., 14.5), ('pongamia', 94.5, 426.5, 11), ('neem', 101.5, 429., 12), ('raintree', 109., 437.5, 13), ('pongamia', 117.5, 441., 11.5), ('neem', 124., 448., 12.5), ('raintree', 131.5, 452.5, 13), ('pongamia', 139.5, 459.5, 11)]]
def cypresses():
    """Dead brown cypresses in the gap between the two decks of the bridge's east approach, about 14 in one view (kv_3322917_176); their feet hide behind the crash barriers. guess: that the row is 115 m long, 4.3 m apart, 3 to 4 m high."""
    D = {d['id']: np.array(d['pts'], float) for d in json.load(open(f'{WORLD}/decks.json')) if 'approach' in d['id'] and 'cable-bridge' in d['id']}; o = []
    near_ = [p for p in D.values() if p[:, 0].max() > 1100]                                          # the eastern pair
    if len(near_) != 2: print('  cypresses: the two decks of the east approach were not found'); return o
    A, B = (geo.resample(p[:, [0, 2]], 1.) for p in near_); A = A if A[0][0] < A[-1][0] else A[::-1]; ya = near_[0][np.argsort(near_[0][:, 0])]
    for n, s_ in enumerate(np.arange(50, 165, 4.3)):
        q = A[min(int(s_), len(A) - 1)]; b = B[np.argmin(np.hypot(*(B - q).T))]; c = (q + b) / 2; y = float(np.interp(q[0], ya[:, 0], ya[:, 1])) - .9; g_ = float(H.at(np.array([c[0]]), np.array([c[1]]))[0]); o.append({'kind': 'cypress', 'x': round(float(c[0]), 2), 'z': round(float(c[1]), 2), 'h': round(3.4 + .5 * abs(np.sin(n * 2.3)), 2), 'lift': round(max(0., y - g_), 2)})
    return o
def in_ring(p, x, z): return sum((p[i][1] > z) != (p[i - 1][1] > z) and x < (p[i - 1][0] - p[i][0]) * (z - p[i][1]) / (p[i - 1][1] - p[i][1]) + p[i][0] for i in range(len(p))) % 2 == 1
STANDS = [t for t in STANDS if not any(in_ring(p, t['x'], t['z']) for p in CLEAR)]                       # a landmark's own ground is planted by its own list
LISTED += STANDS + (cypresses() if 'cypress' in K else [])
STRICT = len(CLEAR); CLEAR += PAVED                                                           # rings from here on are paved by their landmark: no grass either
# Cyber Towers has no such file: its paved forecourt is taken from the landmark's own code, from the drum to the inner edge of the footpath, headings -75 to 110 (docs/research/landmarks/cyber-towers.md, section 7)
_k = open(f'{ROOT}/src/landmarks/cyber-towers/kit.ts').read(); _s = open(f'{ROOT}/src/landmarks/cyber-towers/site.ts').read(); CT = [float(v) for v in re.search(r"const AT: \[number, number\] = \[([-\d.]+), ([-\d.]+)\]", _s).groups()]
_e = [float(v) for v in re.search(r"const EDGE = \[([^\]]+)\]", _k).group(1).split(',')]; _pt = lambda r, h: [CT[0] + r * math.sin(math.radians(h)), CT[1] - r * math.cos(math.radians(h))]
CLEAR.append([_pt(r + .3, -75 + 5 * i) for i, r in enumerate(_e)] + [_pt(47.5, h) for h in range(115, 286, 6)])
# Mindspace (docs/research/landmarks/mindspace.md, sections 1 and 6): the building sites of 8 and 1 and the pit of Building 18, whose outline is not known. guess: 24 m round
_ways = {e['id']: geo.way_xz(e) for e in json.load(open(f'{RAW}/osm_buildings.json'))['elements'] if e.get('type') == 'way' and e.get('geometry') and e['id'] in (89898428, 89898429, 122449734, 122449736, 68907576, 116078979, 292748904)}
CLEAR += [_ways[i].tolist() for i in (89898428, 89898429, 122449734, 122449736)] + [[[-565 + 24 * math.cos(t / 8 * math.pi), -274 + 24 * math.sin(t / 8 * math.pi)] for t in range(16)]]
CLEAR += [[[float(v) for v in c] for c in re.findall(r"\[(-?[\d.]+), (-?[\d.]+)\]", m)] for m in re.findall(r"paving\(m, top, (\[\[.*?\]\])", open(f'{ROOT}/src/landmarks/cyber-towers/square.ts').read())]
ANY = {'any-round-dark': ['pongamia'], 'any-dense': ['pongamia', 'fig', 'alstonia'], 'any-full': ['raintree'], 'any-small': ['alstonia'], 'any': ['neem', 'pongamia']}
def pack(x, z, y, k, h, s, thin, green, wood, free):
    from scatter_pack import plants
    return plants(K, CLEAR, STRICT, x, z, y, k, h, s, thin, green, wood, free)

# ---- free space over roads: no crown in the 5.5 m over a road deck (3 m over a foot bridge, half a metre more to the sides), none below 4.5 m over a lane. Reach by height from the drawn models (tools/assets-veg/crowns.mjs) ----
_cr = json.load(open(f'{ROOT}/tools/assets-veg/crowns.json')); REACH = np.zeros((256, 9, 30)); [REACH.__setitem__((K[q][0], w, slice(0, len(v))), v) for q, c in _cr['kinds'].items() if q in K for w, v in enumerate(c['r'])]; REACH[:, 8] = REACH[:, :8].max(1); TALL = np.zeros(256); [TALL.__setitem__(v[0], v[1]) for v in K.values()]
LANE_H = (2.5, 3.2, 4.5); LANE_K = {'foot': 0, 'trunk': 2, 'primary': 2, 'secondary': 2, 'link': 2, 'service': 0}                    # guess: buses run on trunk, primary and secondary roads and their links
LOP_E = np.array([.15 + .42 * i + .06 * i * i for i in range(8)])                                    # the same row is in src/veg/material.ts
def road_space():
    """Points along decks and lanes: x, z, half width, least and greatest height of the free space, is it a deck."""
    o = []                                                                    # over lanes: 4.5 m where buses run, 3.2 m on other roads with traffic, 2.5 m on service roads (the lead's limits of 24 December)
    for q in json.load(open(f'{WORLD}/decks.json')):
        p = np.array(q['pts'], float); at_ = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))]; t = np.arange(0, at_[-1], 1.0); t = t[~np.any([(t > a + 2) & (t < b - 2) for a, b in q.get('cover') or []] or [np.zeros(len(t), bool)], axis=0)]
        o.append(np.stack([np.interp(t, at_, p[:, 0]), np.interp(t, at_, p[:, 2]), np.full(len(t), q['w'] / 2 + .5), np.interp(t, at_, p[:, 1]) - q.get('thick', 1), np.interp(t, at_, p[:, 1]) + (3 if q['kind'] == 'foot' else 5.5), np.ones(len(t))], 1))
    for q in json.load(open(f'{WORLD}/roads.json'))['edges']:
        if q['bridge'] or q['tunnel']: continue
        p = np.array(q['pts'], float); at_ = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))]; t = np.arange(0, at_[-1], 1.5); o.append(np.stack([np.interp(t, at_, p[:, 0]), np.interp(t, at_, p[:, 2]), np.full(len(t), q['w'] / 2 - (0 if q['cls'] == 'foot' else .3)), np.interp(t, at_, p[:, 1]) + .4, np.interp(t, at_, p[:, 1]) + LANE_H[LANE_K.get(q['cls'], 1)], np.zeros(len(t))], 1))
    return np.concatenate(o)
SPACE = road_space(); SPACE_T = [cKDTree(SPACE[SPACE[:, 5] == q][:, :2]) for q in (0, 1)]; SPACE_P = [SPACE[SPACE[:, 5] == q] for q in (0, 1)]
def cuts(x, z, y, k, s, h, free, spare=0.0):
    """Which plants reach into the free space: over lanes, over decks. h in degrees; free: the game turns it as it likes, so its widest side counts."""
    out = [np.zeros(len(x), bool), np.zeros(len(x), bool)]; q = np.nonzero(TALL[k] * s > 1.6)[0]; reach = REACH[k, 8].max(1) * s; g = np.arange(30)[None]
    for w in (0, 1):
        D, I = SPACE_T[w].query(np.stack([x[q], z[q]], 1), k=(10, 40)[w], distance_upper_bound=26)            # decks run side by side and over each other: more of them
        for c in range(D.shape[1]):
            m = np.isfinite(D[:, c]); m[m] = D[m, c] - SPACE_P[w][I[m, c], 2] < reach[q[m]]; a, S_ = q[m], SPACE_P[w][I[m, c]]
            if not len(a): continue
            d = np.maximum(D[m, c] - S_[:, 2], 0); side = np.where(free[a], 8, (((np.degrees(np.arctan2(S_[:, 1] - z[a], S_[:, 0] - x[a])) - h[a]) % 360) / 45).astype(int) % 8); u = s[a] * _cr['step']; lo, hi = (S_[:, 3] - y[a]) / u, (S_[:, 4] - y[a]) / u
            out[w][a] |= (np.where((g + 1 > lo[:, None]) & (g < hi[:, None]), REACH[k[a], side], 0).max(1) * s[a]) > d + .1 - spare
    return out
LAST = f'{ROOT}/data/build/veg/listed.json'                                    # trees of the landmark lists as the last run or patch planted them
def lopped(x, z, y, k, s, h, free):
    """Trees whose low branches hang into the free space over a lane: they are drawn lopped on that side, as such trees are there. Returns the end of the file: which plants, and for each two bytes:
    turn of the road from the tree (1/256 of a round), and bits 0-1 clear height (2.5, 3.2, 4.5, 6 m above the foot), 2-4 distance of the lane from the trunk (LOP_E), 5 lanes on both sides (medians)."""
    q = np.nonzero(cuts(x, z, y, k, s, h, free)[0])[0]; D, I = SPACE_T[0].query(np.stack([x[q], z[q]], 1), k=24, distance_upper_bound=26); R = []
    for a, d, i in zip(q, D, I):
        m = np.isfinite(d); d, S_ = d[m], SPACE_P[0][i[m]]; e = d - S_[:, 2]; m = e < REACH[k[a], 8].max() * s[a]; e, S_ = e[m], S_[m]
        if not len(e): continue
        b = int(e.argmin()); u = np.array([S_[b, 0] - x[a], S_[b, 1] - z[a]]); u /= max(1e-6, np.hypot(*u)); side = (S_[:, 0] - x[a]) * u[0] + (S_[:, 1] - z[a]) * u[1]; o = side < -.5 * np.hypot(S_[:, 0] - x[a], S_[:, 1] - z[a]); both = bool(o.any()); E = max(0, min(e.min(), e[o].min() if both else 99)); top = S_[:, 4].max() - y[a]
        R.append((a, int(round(math.atan2(u[1], u[0]) / 2 / math.pi * 256)) % 256, int(np.searchsorted([2.7, 3.5, 4.8], top)) | int(max(0, np.searchsorted(LOP_E, E, 'right') - 1)) << 2 | both << 5))
    return R
def lop_bytes(R):
    a = np.array(R, int).reshape(-1, 3); d = np.diff(a[:, 0], prepend=0); assert (d < 65536).all(); return struct.pack('<4sI', b'LOP1', len(a)) + (d & 255).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes() + a[:, 1].astype(np.uint8).tobytes() + a[:, 2].astype(np.uint8).tobytes()
def unpack():
    b = open(f'{OUT}/plants_all.bin', 'rb').read(); n = struct.unpack_from('<I', b, 4)[0]; nx, nz = int((TX1 - TX0) // 32), int((TZ1 - TZ0) // 32); c = np.frombuffer(b, '<u2', nx * nz, 24).astype(int); o = 24 + 2 * nx * nz; F = [np.frombuffer(b, np.uint8, n, o + q * n).astype(int) for q in range(7)]; green = np.frombuffer(b, np.uint8, 288 * 320, o + 7 * n)
    cell = np.repeat(np.arange(nx * nz), c); x, z = TX0 + cell % nx * 32 + (F[0] + .5) / 8, TZ0 + cell // nx * 32 + (F[1] + .5) / 8; d = F[2] | F[3] << 8; y = np.cumsum(np.where(d & 1, -(d + 1 >> 1), d >> 1)) / 50; k = F[4]; boxes = [K[q][0] for q in ('hedge', 'ixora', 'duranta')]; free = (F[5] == 8) & ~np.isin(k, boxes)
    return n, F, green, x, z, y, k, free
if '--cuts' in sys.argv:                                                      # count only
    n, F, green, x, z, y, k, free = unpack(); a = cuts(x, z, y, k, (F[6] & 127) / 25, F[5] / 256 * 360, free); N_ = {v[0]: q for q, v in K.items()}
    for w, t in enumerate(('over lanes below their clear height', 'over decks')): i = np.nonzero(a[w])[0]; print('  crowns', t, len(i), {N_[q]: int(c) for q, c in zip(*np.unique(k[i], return_counts=True))}, [(N_[k[q]], round(float(x[q]), 1), round(float(z[q]), 1)) for q in i[:3]])
    sys.exit()
STEM = np.zeros(256); [STEM.__setitem__(int(a), float(b)) for a, b in re.findall(r"\{ id: (\d+), key: '\w+', h: [\d.]+, r: ([\d.]+)", open(f'{ROOT}/src/core/kinds.ts').read())]
def in_lane(x, z, k, s, least=.12):                                           # trunks that stand on a carriageway by the width of the road's own line
    d, i = SPACE_T[0].query(np.stack([x, z], 1), k=6); return (STEM[k] > 0) & ((SPACE_P[0][i, 2] + .3 - np.maximum(0, d - (STEM[k] * s)[:, None])).max(1) > least)
def foot_line():
    o = [np.zeros((0, 3))]
    for q in json.load(open(f'{WORLD}/roads.json'))['edges']:
        if q['cls'] == 'foot' and not q['bridge'] and not q['tunnel']: p = np.array(q['pts'], float); at_ = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))]; t = np.arange(0, at_[-1], .5); o.append(np.stack([np.interp(t, at_, p[:, 0]), np.interp(t, at_, p[:, 2]), np.full(len(t), q['w'] / 2 + .3)], 1))
    return np.concatenate(o)
FOOT = foot_line(); FOOT_T = cKDTree(FOOT[:, :2])
def on_foot(x, z, k, s):                                                      # shrubs, hedges and tufts that reach into a mapped footway, which stays free to its width and 0.3 m
    d, i = FOOT_T.query(np.stack([x, z], 1), k=4); return (FOOT[i, 2] + np.where(STEM[k] == 0, REACH[k, 8, :4].max(1) * .8 * s, STEM[k] * s)[:, None] - d).max(1) > 0
SURF_ = {}
def surf_at(x, z):
    i, j = int(x // TILE), int(z // TILE); f = f'{WORLD}/surf/t_{i}_{j}.bin'
    if (i, j) not in SURF_: SURF_[i, j] = np.fromfile(f, np.uint8).reshape(1024, 1024) if os.path.exists(f) else np.zeros((1024, 1024), np.uint8)
    return int(SURF_[i, j][int((z - j * TILE) * 4), int((x - i * TILE) * 4)])
def off_decks(n, F, x, z, y, k, free, ring, keep, still):
    """Trees whose crown cuts the free space over a deck or whose trunk stands on a lane: the least change that frees it out of a shift of up to 6 m on the same surface, a smaller tree (not under 55 % nor 2.5 m), or no tree. Returns [(index, row or None)]."""
    s, h = (F[6] & 127) / 25, F[5] / 256 * 360; hit = np.nonzero((cuts(x, z, y, k, s, h, free)[1] | in_lane(x, z, k, s)) & still)[0]; mine = [q for q in hit if not keep[q]]; T = cKDTree(np.stack([x, z], 1)[still & (TALL[k] * s > 1.6)]); out = []; B = {}
    for q in hit:
        if keep[q]: print('  over a deck or on a lane, but listed by its landmark, left as it is:', NAME[k[q]], round(float(x[q]), 1), round(float(z[q]), 1))
    def house(a, b):
        i, j = int(a // TILE), int(b // TILE)
        if (i, j) not in B:
            im = Image.new('L', (1024, 1024)); d = ImageDraw.Draw(im)
            for u in (-1, 0, 1):
                for v in (-1, 0, 1):
                    f = f'{WORLD}/buildings/t_{i + u}_{j + v}.json'; [d.polygon([((c - i * TILE) * 4, (e - j * TILE) * 4) for c, e in w['p']], fill=1) for w in (json.load(open(f)) if os.path.exists(f) else [])]
            B[i, j] = nd.distance_transform_edt(~np.asarray(im, bool)) / 4
        return B[i, j][int((b - j * TILE) * 4), int((a - i * TILE) * 4)]
    for q in mine:
        C = sorted([(m * .5 + (1 - f) * 7, m * math.cos(t / 8 * math.pi), m * math.sin(t / 8 * math.pi), f) for m in (0, 1, 2, 3, 4.5, 6) for t in range(16 if m else 1) for f in (1, .85, .7, .55) if TALL[k[q]] * s[q] * f > 2.5]); sf = surf_at(x[q], z[q]); near_ = min(float(np.sort(T.query([x[q], z[q]], k=2)[0])[1]), 2.5); ok = []
        for c in C:
            a, b = x[q] + c[1], z[q] + c[2]
            if c[1] or c[2]:
                if surf_at(a, b) != sf or ring[int((b - TZ0) * 2), int((a - TX0) * 2)] or house(a, b) < min(1.5, house(x[q], z[q])): continue
                u = [w for w in T.query_ball_point([a, b], near_ * .95) if np.hypot(*(T.data[w] - (x[q], z[q]))) > .05]
                if u: continue
            ok.append(c)
        row = None
        if ok:
            a, b, f = (np.array([c[w] for c in ok]) for w in (1, 2, 3)); a, b = x[q] + a, z[q] + b; Y = H.at(a, b) + RAISE[sf]; m = len(ok); bad = cuts(a, b, Y, np.full(m, k[q]), s[q] * f, np.full(m, h[q]), np.full(m, free[q]), .25)[1] | in_lane(a, b, np.full(m, k[q]), s[q] * f, .02)
            if not bad.all(): w = int(np.argmin(bad)); row = [int(k[q]), round(float(a[w]), 2), round(float(Y[w]), 2), round(float(b[w]), 2), int(h[q]), round(float(s[q] * f[w]), 2), int(rng.integers(256)), bool(F[6][q] > 127), bool(free[q])]
        out.append((q, row))
    return out
def clear_footways():
    """Listed shrubs that reach into a mapped footway step back by what is missing, up to 0.7 m; farther in they are left out. Names them for the authors of the lists."""
    t = [q for q in LISTED if q['kind'] in K and STEM[K[q['kind']][0]] == 0]
    if not t: return
    a, b, k, s = np.array([q['x'] for q in t], float), np.array([q['z'] for q in t], float), np.array([K[q['kind']][0] for q in t]), np.array([np.clip(q['h'] / K[q['kind']][1], .35, 2.4) for q in t]); m = np.nonzero(on_foot(a, b, k, s))[0]; w = []
    for q in m:
        d, i = FOOT_T.query([a[q], b[q]], k=6); r = REACH[k[q], 8, :4].max() * .8 * s[q]; c = int((FOOT[i, 2] + r - d).argmax()); need = FOOT[i[c], 2] + r - d[c] + .1; u = np.array([a[q], b[q]]) - FOOT[i[c], :2]; u = u / max(np.hypot(*u), 1e-6) * need; X, Z = a[q] + u[0], b[q] + u[1]; was = (t[q]['kind'], t[q]['x'], t[q]['z'])
        if need > .8 or on_foot(np.array([X]), np.array([Z]), k[q:q + 1], s[q:q + 1])[0]: LISTED.remove(t[q]); w.append((*was, 'left out')); continue
        t[q]['x'], t[q]['z'] = round(float(X), 2), round(float(Z), 2); w.append((*was, 'to', t[q]['x'], t[q]['z']))
    if w: print('  listed shrubs in a mapped footway:', w)
clear_footways()
def lane_edges():
    """Carriageways every 0.5 m: x, z, half width, two lanes or more and 6 m wide."""
    o = []
    for q in json.load(open(f'{WORLD}/roads.json'))['edges']:
        if q['bridge'] or q['tunnel'] or q['cls'] == 'foot': continue
        p = np.array(q['pts'], float); at_ = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, [0, 2]], axis=0).T))]; t = np.r_[np.arange(0, at_[-1], .5), at_[-1]]; o.append(np.stack([np.interp(t, at_, p[:, 0]), np.interp(t, at_, p[:, 2]), np.full(len(t), q['w'] / 2), np.full(len(t), (q.get('lanes') or 0) >= 2 and q['w'] >= 6)], 1))
    return np.concatenate(o)
def trunk_gap(x, z, r):
    """Free metres between a trunk's face and the nearest lane edge less what the place asks for (0.4 m beside a kerb or a road of two lanes and more, 0.15 m on narrow lanes without one), and the nearest point of that road's line. The lead's rule of 24 December."""
    global EDGE_, EDGE_T
    if 'EDGE_' not in globals(): EDGE_ = lane_edges(); EDGE_T = cKDTree(EDGE_[:, :2])
    D, I = EDGE_T.query(np.stack([x, z], 1), k=32, distance_upper_bound=16); g = np.where(np.isfinite(D), D - EDGE_[np.minimum(I, len(EDGE_) - 1), 2], 99.) - r[:, None]; out, foot = np.full(len(x), 99.), np.zeros((len(x), 2)); KERB = (S['kerb'], S['kerb_yb'], S['kerb_bw'])
    for q in np.nonzero(g.min(1) < .4)[0]:
        for c in np.argsort(g[q])[:32]:
            if g[q, c] >= .4 or g[q, c] >= out[q] + .4: break
            e = EDGE_[I[q, c]]; u = np.array([x[q] - e[0], z[q] - e[1]]); L_ = max(np.hypot(*u), 1e-6); u /= L_; k_ = e[3] or any(surf_at(e[0] + u[0] * v, e[1] + u[1] * v) in KERB for v in np.arange(e[2] - .5, e[2] + .8, .2)); f = g[q, c] - (.4 if k_ else .15)
            if f < out[q]: out[q], foot[q] = f, e[:2]
    return out, foot
def off_kerbs(x, z, y, k, s, h, free, thin_, ring, keep, still):
    """Trunks too close to a lane: outwards on the same line, up to 1.5 m, or no tree. Of the lists of landmarks only those are named that stand inside a lane."""
    q = np.nonzero((STEM[k] > 0) & (TALL[k] * s > 2.5) & still)[0]; r = STEM[k] * s; g, foot = trunk_gap(x[q], z[q], r[q]); near_ = [(NAME[k[a]], round(float(x[a]), 1), round(float(z[a]), 1), round(float(b), 2)) for a, b in zip(q, g) if keep[a] and b < -.4]; m = (g < -.03) & ~keep[q]; bad, foot = q[m], foot[m]; out = []; T = cKDTree(np.stack([x[q], z[q]], 1))
    for a, f in zip(bad, foot):
        u = np.array([x[a], z[a]]) - f; u /= max(np.hypot(*u), 1e-6); v = np.arange(.05, 1.51, .05); X, Z = x[a] + u[0] * v, z[a] + u[1] * v; ok = trunk_gap(X, Z, np.full(len(v), r[a]))[0] >= .1; row = None; road_ = (S['asphalt'], S['asphalt_old'], S['concrete'], S['kerb'], S['kerb_yb'], S['kerb_bw'], S['water'])
        if ok.any(): Y = H.at(X, Z) + RAISE[[surf_at(b, c) for b, c in zip(X, Z)]]; ok &= ~cuts(X, Z, Y, np.full(len(v), k[a]), np.full(len(v), s[a]), np.full(len(v), h[a]), np.full(len(v), free[a]))[1] & ~on_foot(X, Z, np.full(len(v), k[a]), np.full(len(v), s[a]))
        for c in np.nonzero(ok)[0]:
            if surf_at(X[c], Z[c]) in road_ or ring[int((Z[c] - TZ0) * 2), int((X[c] - TX0) * 2)] or T.query([X[c], Z[c]], k=2)[0][1] < .8: continue
            row = [int(k[a]), round(float(X[c]), 2), round(float(Y[c]), 2), round(float(Z[c]), 2), int(h[a]), round(float(s[a]), 2), int(rng.integers(256)), bool(thin_[a]), bool(free[a])]; break
        out.append((a, row))
    print('  trunks closer to a lane than 0.4 m (0.15 m on narrow lanes without a kerb):', len(out), 'moved outwards', sum(1 for _, w in out if w), 'left out', sum(1 for _, w in out if not w), {NAME[a]: int(b) for a, b in zip(*np.unique([k[a] for a, w in out if not w], return_counts=True))} if any(not w for _, w in out) else '', '| listed trees inside a lane:', near_)
    return out
NAME = {v[0]: q for q, v in K.items()}
TILES = set(map(tuple, geo.tiles()))
# Pitched stone of Durgam Cheruvu, where nothing grows in the water before it (drone photos of 21 August 2026, read by the builder of durgam-lake): north shore, jetty peninsula, east pier, west bank south of the bridge.
STONE = [[(607, 288), (622, 252), (656, 220), (709, 213), (806, 232), (868, 221), (913, 233), (917, 358)]]; STONE_BOX = [(875, 937, 383, 497), (812, 897, 627, 729), (531, 624, 764, 847)]
def off_stone(x, z):
    ok = np.ones(len(x), bool)
    for q in STONE:
        for (a, b), (c, d) in zip(q, q[1:]): t = np.clip(((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2), 0, 1); ok &= np.hypot(x - a - t * (c - a), z - b - t * (d - b)) > 9   # 3 m of water, and the line is read to about 5 m
    for a, b, c, d in STONE_BOX: ok &= ~((x > a - 3) & (x < b + 3) & (z > c - 3) & (z < d + 3))
    return ok
def shore_scrub(x, z, k):
    """East and south shore of Durgam Cheruvu: closed scrub under and between the trees, no bald ground (same photos; critic-bridge L6 and L15). Fills gaps only, so a second run adds nothing. guess: single places and shares of the kinds."""
    g = np.random.default_rng(1908); o = []; tree = STEM[k] > 0; near_ = (x > 800) & (x < 980) & (z > 620) & (z < 1140); T, B = cKDTree(np.stack([x, z], 1)[near_ & tree]), cKDTree(np.stack([x, z], 1)[near_ & ~tree]); P = []
    for a, b in np.stack([g.uniform(815, 965, 9000), g.uniform(635, 1125, 9000)], 1):
        if surf_at(a, b) not in (S['scrub'], S['soil'], S['rock'], S['grass']) or T.query([a, b])[0] < 2.15 or B.query([a, b])[0] < 2.15 or any(np.hypot(a - c, b - d) < 2.2 for c, d in P): continue
        if H.at(np.array([a]), np.array([b]))[0] < -1.2 or any(in_ring(q, a + u, b + v) for q in CLEAR for u in (-.2, .2) for v in (-.2, .2)) or on_floor([a], [b])[0]: continue
        u = g.random(); key = 'prosopis' if u < .42 else 'castor' if u < .7 else 'lantana' if u < .93 else 'neem'; f = g.uniform(3, 5.2) / K[key][1] if key in ('prosopis', 'neem') else g.uniform(.75, 1.4)
        if on_foot(np.array([a]), np.array([b]), np.array([K[key][0]]), np.array([f]))[0]: continue
        P.append((a, b)); o.append([K[key][0], round(a, 2), round(float(H.at(np.array([a]), np.array([b]))[0]), 2), round(b, 2), int(g.integers(360)), round(float(np.clip(f, .35, 2.4)), 2), int(g.integers(256)), False, True])
    print('  scrub on the east and south shore: added', len(o)); return o
def lake_plants():
    """Reeds and water hyacinth, [kind, x, y, z, scale]. Reeds stand with their feet in shallow water or on the wet foot of the bank, never on dry ground: stands of every size, tall in the middle, thin at the rim, with open shore between them.
    Hyacinth: durgam-lake.md, only along the west shore north of the cable bridge. guess: the outline of the stands."""
    g = np.random.default_rng(4711); o = []
    def noise(x, z, c, q):                                                    # smooth noise 0..1
        i, j = np.floor(x / c).astype(int), np.floor(z / c).astype(int); u, v = x / c - i, z / c - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); h = lambda a, b: np.modf(np.abs(np.sin(a * 127.1 + b * 311.7 + q * 74.7) * 43758.5453))[0]; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
    for w in json.load(open(f'{WORLD}/water.json')):
        if w['name'] == 'Mindspace pit': continue
        ring = np.array(w['rings'][0], float); x0, z0 = ring.min(0) - 8; x1, z1 = ring.max(0) + 8; im = Image.new('L', (int((x1 - x0) * 2), int((z1 - z0) * 2))); ImageDraw.Draw(im).polygon([((a - x0) * 2, (b - z0) * 2) for a, b in ring], fill=1); m = np.asarray(im, bool); inn, (sj, si) = nd.distance_transform_edt(m, return_indices=True); inn = inn / 2; out = nd.distance_transform_edt(~m) / 2
        j, i = np.nonzero((inn < 3.2) & (out < 2.2)); q = g.random(len(j)) < .5; x, z = x0 + (i[q] + g.random(q.sum())) / 2, z0 + (j[q] + g.random(q.sum())) / 2; d = np.where(m[j[q], i[q]], inn[j[q], i[q]], -out[j[q], i[q]]); H_ = H.at(x, z); keep_ = off_stone(x, z) if w['name'] == 'Durgam Cheruvu' else np.ones(len(x), bool); x, z, d, H_ = x[keep_], z[keep_], d[keep_], H_[keep_]; stand = noise(x, z, 34., 1) * .6 + noise(x, z, 11., 2) * .3 + noise(x, z, 3.2, 3) * .1 - .56
        ok = (stand > 0) & (H_ < w['y'] + .35) & (H_ > w['y'] - 1.6) & (g.random(len(x)) < .16 + stand * 3.4); x, z, H_, stand = x[ok], z[ok], H_[ok], stand[ok]
        k = np.zeros(len(x), bool); T = cKDTree(np.stack([x, z], 1)) if len(x) else None
        for c in g.permutation(len(x)):
            if not any(k[u] for u in T.query_ball_point([x[c], z[c]], .8 + .9 * g.random())): k[c] = True
        for a, b, y, t in zip(x[k], z[k], H_[k], stand[k]):
            if surf_at(a, b) in (S['asphalt'], S['concrete'], S['footpath']) or on_foot(np.array([a]), np.array([b]), np.array([K['reeds'][0]]), np.array([.8]))[0]: continue
            o.append(['reeds', a, max(y, w['y'] - .55), b, float(np.clip(.4 + t * 2.6 + g.normal(0, .15), .35, 1.12))])
        if w['name'] == 'Durgam Cheruvu':
            j, i = np.nonzero(m & (inn > .5) & (inn < 22)); q = g.random(len(j)) < .1; j, i = j[q], i[q]; x, z, e = x0 + (i + g.random(len(i))) / 2, z0 + (j + g.random(len(j))) / 2, inn[j, i]; west = (x0 + si[j, i] / 2 < x) & (x > 598) & (x < 692) & (z > 300) & (z < 690); v = noise(x, z, 22., 5) * .7 + noise(x, z, 6., 6) * .3 - e * .013
            o += [['hyacinth', a, w['y'], b, float(g.uniform(.7, 1.3))] for a, b in zip(x[west & (v > .46)], z[west & (v > .46)])]
    box_ = [(min(u for u, _ in q), max(u for u, _ in q), min(v for _, v in q), max(v for _, v in q), q) for q in CLEAR]; o = [q for q in o if (int(q[1] // TILE), int(q[3] // TILE)) in TILES and not any(a <= q[1] <= b and c <= q[3] <= d and in_ring(e, q[1], q[3]) for a, b, c, d, e in box_)]; print('  lake plants: reeds', sum(q[0] == 'reeds' for q in o), 'hyacinth', sum(q[0] == 'hyacinth' for q in o)); return o
# No tree of ours within 4 m of these places: photos show none (28923: only a clipped hedge on the west arm of the S circle; mindspace_hyderabad.jpg: free view of the gate's middle pier). Read by the builder of Mindspace.
NO_TREE = np.array([(-344.25, -216.75), (-351.28, -208.81), (-357.92, -215.51), (-362.17, -219.55), (-365.93, -223.88), (-370.58, -228.17), (-375.97, -232.53), (-573.89, -342.77),
    (-41.9, 20.1), (-39.6, 20.9), (-31.3, 20.4), (147.1, 88.4)])                            # photo 26900, taken there: free view of building 12A; a double street lamp in the median before Building 20
# No scrub in these boxes (x from, to, z from, to): the paved forecourt of Building 11 of Mindspace. Read by the builder of Mindspace south.
NO_SCRUB = [(-96, -72, -10, 8)]
# Median before buildings 14 and 20 of Mindspace (photo 98175, camera near (7, 31) looking 119 degrees): a low golden hedge fills the bed, and over it stands one row of one kind of tree, 10 to 12 m, leaves in whorls and thin hanging pods. guess: Alstonia scholaris, and the single places.
GOLDEN = np.concatenate([np.linspace(a, b, 40) for a, b in [((2, 50), (34, 56.3)), ((34, 56.3), (59.5, 61.6)), ((59.5, 61.6), (72, 64.2))]])
def golden(x, z, k, s, h, ours):
    """What becomes something else there: [(index, row)]."""
    q = np.nonzero(~ours & (cKDTree(GOLDEN).query(np.stack([x, z], 1))[0] < 4.5))[0]; o = []; low = [K[c][0] for c in ('hedge', 'ixora', 'goldcone')]
    for a in q:
        if surf_at(x[a], z[a]) != S['median']: continue
        y_ = round(float(H.at(x[a:a + 1], z[a:a + 1])[0] + RAISE[S['median']]), 2); u = abs(math.sin(x[a] * 12.9 + z[a] * 4.1))
        if k[a] in low: o.append((a, [K['duranta'][0], round(float(x[a]), 2), y_, round(float(z[a]), 2), int(h[a]), round(.9 + .12 * u, 2), int(rng.integers(256)), False, False]))
        elif TALL[k[a]] * s[a] > 2.5 and k[a] != K['alstonia'][0]: o.append((a, [K['alstonia'][0], round(float(x[a]), 2), y_, round(float(z[a]), 2), int(h[a]), round((9.8 + 2 * u) / K['alstonia'][1], 2), int(rng.integers(256)), False, True]))
    return o
def patch():
    """--patch: the landmark lists have changed and nothing else has. Clears their rings, takes away trees struck off, adds new ones; every other plant stays where it is. Seconds instead of a quarter of an hour."""
    from collections import defaultdict
    n, F, green, x, z, y, k, free = unpack()
    three = lambda L: np.array([(a, b, c * .4) for a, b, c in L]).reshape(-1, 3)                        # place and height above the ground, which counts less: layers of a hedge stand over one another
    new = three([(t['x'], t['z'], t.get('lift', 0)) for t in LISTED]); old = three([(t[1], t[2], t[3] if len(t) > 3 else 0) for t in json.load(open(LAST))]) if os.path.exists(LAST) else new; near = lambda a, bb: cKDTree(bb).query(a)[0] if len(bb) else np.full(len(a), 99.)
    up = np.zeros(n); q = np.nonzero(cKDTree(np.concatenate([new, old])[:, :2]).query(np.stack([x, z], 1))[0] < .12)[0]; up[q] = y[q] - H.at(x[q], z[q]) - RAISE[[surf_at(a, b) for a, b in zip(x[q], z[q])]]; P = np.stack([x, z, up * .4], 1); ours = near(P, new) < .12
    if len(LISTED): w = cKDTree(new).query(P)[1]; hh = np.array([t['h'] for t in LISTED], float); may = np.zeros((len(LISTED), 256), bool); [may[q].__setitem__([K[c][0] for c in ANY.get(t['kind']) or ([t['kind']] if t['kind'] in K else ANY['any'])], True) for q, t in enumerate(LISTED)]; ours &= may[w, k] & (np.abs(np.clip(hh[w] / np.maximum(TALL[k], .1), .35, 2.4) - (F[6] & 127) / 25) <= .06)  # another height or kind now: planted anew
    im = Image.new('L', (int(TX1 - TX0) * 2, int(TZ1 - TZ0) * 2)); dr = ImageDraw.Draw(im); [dr.polygon([((u - TX0) * 2, (v - TZ0) * 2) for u, v in q], fill=1) for q in CLEAR]; rings_ = np.asarray(im, bool); ring = np.zeros(n, bool)
    for q in CLEAR:                                                           # exact, as the test does it
        q = np.array(q, float); m = np.nonzero((x > q[:, 0].min()) & (x < q[:, 0].max()) & (z > q[:, 1].min()) & (z < q[:, 1].max()))[0]; e = np.roll(q, 1, 0); up = (q[None, :, 1] > z[m, None]) != (e[None, :, 1] > z[m, None]); at_ = (e[None, :, 0] - q[None, :, 0]) * (z[m, None] - q[None, :, 1]) / np.where(e[:, 1] == q[:, 1], 1e-9, e[:, 1] - q[:, 1])[None] + q[None, :, 0]; ring[m] |= (up & (x[m, None] < at_)).sum(1) % 2 == 1
    struck = old[near(old, new) > .12]; tall_ = TALL[k] * (F[6] & 127) / 25 > 2.5; gone = ~ours & (ring | (tall_ & (near(np.stack([x, z, np.zeros(n)], 1), np.array([(t['x'], t['z'], 0.) for t in STANDS])) < 3.6)) | (near(P, struck) < .12) | (cKDTree(new[:, :2]).query(P[:, :2])[0] < .12)); add = [q for q, a in enumerate(near(new, P[ours])) if a > .12]; print('  patch: taken away', int(gone.sum()), 'added', len(add), [(LISTED[q]['kind'], LISTED[q]['x'], LISTED[q]['z']) for q in add][:12])
    rows = defaultdict(list)
    for q in add:
        t = LISTED[q]; a = ANY.get(t['kind']) or ([t['kind']] if t['kind'] in K else ANY['any']); key = a[int(abs(t['x'] * 7 + t['z'] * 3)) % len(a)]; ti, tj = int(t['x'] // TILE), int(t['z'] // TILE); g = np.fromfile(f'{WORLD}/surf/t_{ti}_{tj}.bin', np.uint8).reshape(1024, 1024)[int((t['z'] - tj * TILE) * 4), int((t['x'] - ti * TILE) * 4)]
        rows[ti, tj].append([K[key][0], round(t['x'], 2), round(float(H.at(np.array([t['x']]), np.array([t['z']]))[0] + RAISE[g] + t.get('lift', 0)), 2), round(t['z'], 2), int(round(t.get('heading', rng.random() * 360))) % 360, round(float(np.clip(t['h'] / K[key][1], .35, 2.4)), 2), int(rng.integers(256)), bool(t.get('thin')), 'heading' not in t])
    D = off_decks(n, F, x, z, y, k, free, rings_, ours, ~gone); print('  crowns over decks and trunks on lanes', len(D), 'shifted', sum(1 for q, w in D if w and np.hypot(w[1] - x[q], w[3] - z[q]) > .3), 'only smaller', sum(1 for q, w in D if w and np.hypot(w[1] - x[q], w[3] - z[q]) <= .3), 'left out', sum(1 for q, w in D if not w))
    for q, w in D:
        gone[q] = True
        if w: rows[int(w[1] // TILE), int(w[3] // TILE)].append(w)
    for q, w in off_kerbs(x, z, y, k, (F[6] & 127) / 25, F[5] / 256 * 360, free, F[6] > 127, rings_, ours, ~gone):
        gone[q] = True
        if w: rows[int(w[1] // TILE), int(w[3] // TILE)].append(w)
    gold = golden(x, z, k, (F[6] & 127) / 25, F[5] / 256 * 360, ours | gone); print('  golden median before 14 and 20:', len(gold))
    for q, w in gold: gone[q] = True; rows[int(w[1] // TILE), int(w[3] // TILE)].append(w)
    walk_ = on_foot(x, z, k, (F[6] & 127) / 25); print('  shrubs on mapped footways: taken away', int((walk_ & ~ours & ~gone).sum()), '| of landmark lists, left', int((walk_ & ours & ~gone).sum()), [(NAME[k[q]], round(float(x[q]), 1), round(float(z[q]), 1)) for q in np.nonzero(walk_ & ours & ~gone)[0][:4]]); gone |= walk_ & ~ours
    no_ = (TALL[k] * (F[6] & 127) / 25 > 2.5) & ~ours & ~gone & (cKDTree(NO_TREE).query(np.stack([x, z], 1))[0] < 4); no_ |= np.any([(x > a) & (x < b) & (z > c) & (z < d) for a, b, c, d in NO_SCRUB], axis=0) & np.isin(k, [K[q][0] for q in ('castor', 'prosopis', 'lantana', 'conocarpus', 'oleander', 'tecoma')]) & ~ours & ~gone; print('  trees and scrub where photos show none: taken away', int(no_.sum())); gone |= no_
    # Hedges of medians are clipped at about 0.8 m (critic-start 36, footbridge photo of July 2023). The blocks keep their length, so that the row stays closed; what is too much stands in the soil.
    hd = np.nonzero((k == K['hedge'][0]) & ~ours & ~gone)[0]; hd = np.array([q for q in hd if surf_at(x[q], z[q]) == S['median']], int)
    if len(hd):
        top_ = 1.14 * (F[6][hd] & 127) / 25; foot_ = H.at(x[hd], z[hd]) + RAISE[S['median']]; want = .8 + .05 * np.sin(x[hd] * .21 + z[hd] * .17) + .025 * np.sin(hd * 2.4); m_ = y[hd] + top_ - foot_ > want + .08; hd, want, top_, foot_ = hd[m_], want[m_], top_[m_], foot_[m_]; gone[hd] = True
        for q, w, t, f in zip(hd, want, top_, foot_): rows[int(x[q] // TILE), int(z[q] // TILE)].append([int(k[q]), round(float(x[q]), 2), round(float(f + w - t), 2), round(float(z[q]), 2), int(round(F[5][q] / 256 * 360)) % 360, round(float((F[6][q] & 127) / 25), 2), int(rng.integers(256)), False, False])
    print('  median hedges cut to 0.8 m:', len(hd))
    fl = on_floor(x, z) & (STEM[k] == 0) & ~ours & ~gone; print('  shrubs and weeds on floors that landmarks lay: taken away', int(fl.sum())); gone |= fl
    for q in shore_scrub(x[~gone], z[~gone], k[~gone]): rows[int(q[1] // TILE), int(q[3] // TILE)].append(q)
    if '--lake' in sys.argv:
        gone |= np.isin(k, [K['reeds'][0], K['hyacinth'][0]]) & ~ours
        for key, a, b, c, f in lake_plants(): rows[int(a // TILE), int(c // TILE)].append([K[key][0], round(a, 2), round(b, 2), round(c, 2), 0, round(f, 2), int(rng.integers(256)), False, True])
    A = [q for v in rows.values() for q in v]; g = ~gone; cat = lambda a, q: np.concatenate([a[g], np.array([v[q] for v in A], float)])
    out = pack(cat(x, 1), cat(z, 3), cat(y, 2), cat(k, 0).astype(int), cat(F[5] / 256 * 360, 4), cat((F[6] & 127) / 25, 5), cat(F[6] > 127, 7).astype(bool), green, np.zeros(int(g.sum()) + len(A), bool), cat(free, 8).astype(bool)); open(f'{OUT}/plants_all.tmp', 'wb').write(out); os.replace(f'{OUT}/plants_all.tmp', f'{OUT}/plants_all.bin')
    for ti, tj in sorted({(int(a // TILE), int(b_ // TILE)) for a, b_ in P[gone][:, :2]} | set(rows)):
        f = f'{OUT}/plants_{ti}_{tj}.json'
        if not os.path.exists(f): continue                                    # a corner of the map without a tile
        R = json.load(open(f)); was = len(R); G = P[gone & (x // TILE == ti) & (z // TILE == tj)]; R = [q for q in R if not len(G) or np.hypot(G[:, 0] - q[1], G[:, 1] - q[3]).min() > .1] + [q[:7] for q in rows.get((ti, tj), [])]; open(f + '.tmp', 'w').write(json.dumps(R, separators=(',', ':'))); os.replace(f + '.tmp', f); print('  tile', ti, tj, was, '->', len(R))
    remember(); print('  total', int(g.sum()) + len(A), 'before', n); lop()
PAVED_ = f'{ROOT}/tools/assets-veg/paved.bin'                                   # floors that landmarks lay over the ground, 0.5 m cells in blocks of 8 m, written by tools/assets-veg/paving.ts
def pav_bytes(): b = open(PAVED_, 'rb').read() if os.path.exists(PAVED_) else b''; return struct.pack('<4sI', b'PAV1', len(b) // 36) + b
def on_floor(x, z):
    if not os.path.exists(PAVED_): return np.zeros(len(x), bool)
    q = np.fromfile(PAVED_, np.dtype([('x', '<i2'), ('z', '<i2'), ('r', '<u2', 16)])); at_ = {(int(a), int(b)): n for n, (a, b) in enumerate(zip(q['x'], q['z']))}; i, j = np.floor(np.asarray(x) * 2).astype(int), np.floor(np.asarray(z) * 2).astype(int); n = np.array([at_.get((a, b), -1) for a, b in zip((i >> 4).tolist(), (j >> 4).tolist())], int)
    return (n >= 0) & ((q['r'][n, j & 15] >> (i & 15) & 1) == 1)
def lop():
    """Appends the lopping list, always worked out anew from the finished file."""
    n, F, green, x, z, y, k, free = unpack(); f = f'{OUT}/plants_all.bin'; b = open(f, 'rb').read(); at_ = b.rfind(b'LOP1'); b = b[:at_] if at_ > 0 else b; R = lopped(x, z, y, k, (F[6] & 127) / 25, F[5] / 256 * 360, free); open(f + '.tmp', 'wb').write(b + lop_bytes(R) + pav_bytes()); os.replace(f + '.tmp', f)
    print('  lopped over lanes', len(R), 'by clear height', np.bincount([q[2] & 3 for q in R], minlength=4).tolist(), 'both sides', sum(q[2] >> 5 for q in R), '| trunk too close to clear the lane', sum((q[2] >> 2 & 7) == 0 for q in R))
def remember(): os.makedirs(os.path.dirname(LAST), exist_ok=True); json.dump([[t['kind'], t['x'], t['z'], t.get('lift', 0)] for t in LISTED], open(LAST, 'w'))
if '--patch' in sys.argv: patch(); sys.exit()
M = 2; W2, H2 = int(TX1 - TX0) * M, int(TZ1 - TZ0) * M; px = lambda p: [((x - TX0) * M, (z - TZ0) * M) for x, z in p]
bld = Image.new('L', (W2, H2)); d = ImageDraw.Draw(bld); B = []
for i, j in geo.tiles():
    f = f'{WORLD}/buildings/t_{i}_{j}.json'
    for b in (json.load(open(f)) if os.path.exists(f) else []): d.polygon(px(b['p']), fill=1); B.append(b)
def strips(n, pad, step=1536):                                                # rows [a, b) with room round them
    for a in range(0, n, step): b = min(n, a + step); yield a, b, max(0, a - pad), min(n, b + pad)
def dist(mask, cap, scale):
    """Distance in metres to the nearest False cell, exact up to `cap`, in strips: a transform of the whole city at once takes gigabytes on a 16 GB laptop."""
    out = np.empty(mask.shape, np.float16); pad = int(cap * scale) + 2
    for a, b, u, v in strips(len(mask), pad): m = mask[u:v]; out[a:b] = cap if m.all() else np.minimum(nd.distance_transform_edt(m)[a - u:b - u] / scale, cap)
    return out
bld = np.asarray(bld, bool); dbld = dist(~bld, 8, M)
deck = Image.new('L', (W2, H2)); d = ImageDraw.Draw(deck); viaduct = Image.new('L', (W2, H2)); dv = ImageDraw.Draw(viaduct)
for k in json.load(open(f'{WORLD}/decks.json')):
    p = np.array(k['pts'])[:, [0, 2]]; n = geo.normals(p); w = k['w'] / 2 + 1.8; L, R = p + n * w, p - n * w
    for a in range(len(p) - 1): (dv if k['kind'] == 'metro' else d).polygon(px([L[a], L[a + 1], R[a + 1], R[a]]), fill=1)
viaduct = np.asarray(viaduct, bool); low_deck = np.asarray(deck, bool); deck = low_deck | viaduct; keepout = Image.new('L', (W2, H2)); d = ImageDraw.Draw(keepout); [d.polygon(px(c), fill=1) for c in CLEAR]; keepout = np.asarray(keepout, bool); low_deck = low_deck | keepout; deck = deck | keepout; s2 = surf[1::2, 1::2]; clk('buildings', len(B), 'decks')
road = np.isin(s2, [S[k] for k in ('asphalt', 'asphalt_old', 'concrete', 'kerb', 'kerb_yb', 'kerb_bw')]) ; droad = dist(~road, 70, M)
hard = np.isin(s2, [S[k] for k in ('asphalt', 'asphalt_old', 'concrete', 'dirt', 'kerb', 'kerb_yb', 'kerb_bw', 'median_hard', 'path', 'water', 'ballast', 'hole', 'none') if k in S])
at = lambda a, x, z: a[np.clip(((np.asarray(z) - TZ0) * M).astype(int), 0, H2 - 1), np.clip(((np.asarray(x) - TX0) * M).astype(int), 0, W2 - 1)]
sat = lambda x, z: surf[np.clip(((np.asarray(z) - TZ0) * Q).astype(int), 0, NZ - 1), np.clip(((np.asarray(x) - TX0) * Q).astype(int), 0, NX - 1)]
# Trunks may stand here: open soil, green, plots, medians, footpaths; not on roads, in water, in houses or under bridges.
okay = ~hard & (dbld > 0.9) & ~deck; big = okay & (dbld > 1.7); clk('masks')
plants = []                                                                  # key, x, z, heading, scale, seed
FREE = set()                                                                 # any way round: the game draws the heading, which saves half a byte
def put(key, x, z, hd, sc):
    if key not in K: raise KeyError(key)
    if hd is None: FREE.add(len(plants)); hd = rng.random() * 360
    plants.append((key, float(x), float(z), float(hd) % 360, float(np.clip(sc, 0.35, 2.4)), int(rng.integers(256))))
# ---- where are we: named greens from OSM ----
zone = Image.new('L', (W2 // 4, H2 // 4)); d = ImageDraw.Draw(zone); ZID = {'residential': 1, 'commercial': 2, 'park': 3, 'wood': 4, 'scrub': 5, 'golf': 6}
def rings(e):
    if 'geometry' in e: return [way_xz(e)]
    return [way_xz(m) for m in e.get('members', []) if m.get('role') == 'outer' and 'geometry' in m]
land = load_osm('land'); rank = [('residential', lambda t: t.get('landuse') == 'residential'), ('commercial', lambda t: t.get('landuse') in ('commercial', 'retail', 'education', 'government', 'industrial')), ('scrub', lambda t: t.get('natural') in ('scrub', 'heath', 'grassland') or t.get('landuse') in ('meadow', 'brownfield', 'landfill')), ('wood', lambda t: t.get('natural') == 'wood' or t.get('landuse') == 'forest' or t.get('leisure') == 'nature_reserve'), ('park', lambda t: t.get('leisure') in ('park', 'garden', 'playground', 'dog_park') or t.get('landuse') == 'grass')]
for name, f in rank:
    for e in land:
        if f(e.get('tags', {})):
            for r in rings(e):
                if len(r) > 2: d.polygon([((x - TX0) / 2, (z - TZ0) / 2) for x, z in r], fill=ZID[name])
zone = np.asarray(zone); zat = lambda x, z: zone[np.clip(((np.asarray(z) - TZ0) / 2).astype(int), 0, zone.shape[0] - 1), np.clip(((np.asarray(x) - TX0) / 2).astype(int), 0, zone.shape[1] - 1)]
# ---- crowns from the canopy height map ----
c = np.load(f'{RAW}/chm/chm_v2.npz'); ch, cx, cz = c['h'], c['x'], c['z']; sm = nd.gaussian_filter(ch, 0.8); pk = (sm == nd.maximum_filter(sm, 3)) & (ch > 2.2); J, I = np.nonzero(pk); o = np.argsort(-sm[J, I]); J, I = J[o], I[o]; hh = np.maximum(ch[J, I], sm[J, I]); xx, zz = cx[I], cz[J]; clk('local crowns', len(J))
# The canopy map smears the edges of towers into "trees" of 18 to 25 m (seen from the air at My Home Bhooja). Within 40 m of a building over 35 m a crown is therefore 12 m at most: guess, by what stands beside such towers in the photos.
_tall = [np.linspace(q, r, 12) for f_ in glob.glob(f'{WORLD}/buildings/t_*.json') for w in json.load(open(f_)) if w['h'] >= 35 for q, r in zip(w['p'], w['p'][1:] + w['p'][:1])]
_by = cKDTree(np.concatenate(_tall)[:, :2]).query(np.c_[xx, zz], distance_upper_bound=40)[0] < 40 if _tall else np.zeros(len(xx), bool); print('  crowns beside towers brought down to 12 m:', int((_by & (hh > 12)).sum())); hh = np.where(_by, np.minimum(hh, 12), hh)
ringm = nd.minimum_filter(sm, footprint=np.hypot(*np.mgrid[-2:3, -2:3]) > 1.7)[J, I] / np.maximum(hh, 0.1)      # how fast the crown falls away 2 m out: narrow plants
tx = np.clip(((xx - TX0) * M).astype(int), 0, W2 - 1); tz = np.clip(((zz - TZ0) * M).astype(int), 0, H2 - 1); inside = (xx > TX0 + 4) & (xx < TX1 - 4) & (zz > TZ0 + 4) & (zz < TZ1 - 4)
nz, nx, move = np.zeros(len(tz), int), np.zeros(len(tz), int), np.full(len(tz), 99.)
for a, b, u, v in strips(H2, 14):                                             # nearest cell with room for a trunk, up to 6 m
    q = np.nonzero((tz >= a) & (tz < b))[0]
    if len(q) and big[u:v].any(): d, (iz, ix) = nd.distance_transform_edt(~big[u:v], return_indices=True); d = d[tz[q] - u, tx[q]] / M; nz[q], nx[q] = iz[tz[q] - u, tx[q]] + u, ix[tz[q] - u, tx[q]]; move[q] = np.where(d > 6, 99, d)
reach = np.clip(hh * 0.33, 1.5, 4.5); nvt = ndtop.at(xx, zz); alive = nvt > np.where(hh > 6, 0.13, 0.17); print('  crowns of the height map without any green in December 2026:', int((~alive & inside).sum()), 'of', int(inside.sum())); keep = alive & inside & (move < reach) & ~(bld[tz, tx] & (move > 1.6)) & ~(at(deck, xx, zz)); X = np.where(move > 0, TX0 + (nx + 0.5) / M, xx); Z = np.where(move > 0, TZ0 + (nz + 0.5) / M, zz)
cells = {}; sel = []
for t in LISTED:
    if t['kind'] in K and K[t['kind']][1] < 3.3 and t['kind'] != 'frangipani': continue                      # hedges and bushes push no tree away
    cells.setdefault((int(t['x'] // 6), int(t['z'] // 6)), []).append((t['x'], t['z'], 4.5))
for k in np.nonzero(keep)[0]:                                                # tallest first, each keeps smaller ones at a distance
    r = min(5.5, 1.1 + 0.30 * hh[k]) * (0.72 if ringm[k] < 0.35 else 1); gx, gz = int(X[k] // 6), int(Z[k] // 6)
    if any((X[k] - a) ** 2 + (Z[k] - b) ** 2 < max(r, q) ** 2 * 0.8 for u in range(gx - 1, gx + 2) for v in range(gz - 1, gz + 2) for a, b, q in cells.get((u, v), ())): continue
    cells.setdefault((gx, gz), []).append((X[k], Z[k], r)); sel.append(k)
sel = np.array(sel); clk('trees kept', len(sel))
# ---- roads: what stands along each ----
RJ = json.load(open(f'{WORLD}/roads.json')); seg, sid = [], []
for n, e in enumerate(RJ['edges']):
    if e['cls'] in ('foot',) or e['bridge'] or e['tunnel']: continue
    p = geo.resample(np.array(e['pts'])[:, [0, 2]], 6); seg.append(p); sid += [n] * len(p)
seg = np.concatenate(seg); sid = np.array(sid); RT = cKDTree(seg); ename = [e['name'] for e in RJ['edges']]; MAIN = {'trunk', 'primary', 'secondary', 'tertiary'}
# Share by place, % of trees: docs/research/street/plants.md. Order: medians, avenues, campuses, lakefront, Jubilee and Kavuri Hills, Madhapur lanes, empty plots and slopes.
SHARE = {'copperpod': (6, 28, 10, 8, 18, 8, 1), 'raintree': (1, 10, 8, 8, 12, 3, 1), 'pongamia': (5, 14, 9, 10, 14, 15, 2), 'neem': (1, 6, 5, 10, 10, 22, 10), 'gulmohar': (3, 8, 5, 6, 8, 5, 1), 'peepal': (0, 1.6, 2, 3, 3, 6, 1.5), 'banyan': (0, .4, 1, 2, 1, 1, .5), 'fig': (10, 6, 5, 2, 4, 3, 0), 'mantaly': (22, 6, 12, 5, 3, 2, 0), 'alstonia': (5, 7, 7, 3, 4, 3, 0), 'royalpalm': (9, 1, 11, 4, 5, 1, 0), 'bismarck': (14, 0, 4, 1, 1, 0, 0), 'foxtail': (3, .3, 6, 2, 2.5, 3, 0), 'coconut': (1, .7, 4, 4, 4.5, 9, 2), 'conocarpus': (8, 5, 2, 1, 1, 2, 0), 'ashoka': (1, 2, 5, 1, 4, 6, 0), 'frangipani': (6, 1.5, 3, 4, 3, 2, 0), 'tecoma': (5, 1.5, 1, 2, 1, 1, 1), 'prosopis': (0, 1, 0, 24, 1, 8, 80)}
MEDIAN, STREET, CAMPUS, LAKE, HILLS, LANES, WILD = range(7)
FIT = {'neem': (4, 15), 'copperpod': (4.5, 15), 'raintree': (7, 20), 'pongamia': (3.5, 11), 'gulmohar': (4, 11), 'peepal': (6, 20), 'banyan': (7, 20), 'fig': (3.5, 12), 'mantaly': (3, 10), 'alstonia': (3.5, 14), 'royalpalm': (6, 16), 'bismarck': (3, 7.5), 'foxtail': (3, 9), 'coconut': (6, 17), 'conocarpus': (2, 8), 'ashoka': (3, 13), 'frangipani': (0, 5), 'tecoma': (0, 4), 'prosopis': (0, 8)} # metres: least and greatest height in these streets
SLIM = {'ashoka': 8, 'royalpalm': 3, 'coconut': 3, 'foxtail': 3, 'conocarpus': 2}
def table(place, h=None, slim=False):
    t = [(k, v[place] * (1 if h is None else max(0.0, 1 - max(0, FIT[k][0] - h, h - FIT[k][1]) / 1.5)) * (SLIM.get(k, .3) if slim else .25 if k == 'ashoka' and h else 1)) for k, v in SHARE.items()]; t = [q for q in t if q[1] > 0]; return t or [('raintree' if h and h > 8 else 'frangipani', 1)]
AVENUE = table(STREET)
def pick(tab, u):
    t = sum(w for _, w in tab); u *= t
    for k, w in tab:
        u -= w
        if u <= 0: return k
    return tab[-1][0]
hsh = lambda *a: (lambda v: v - math.floor(v))(math.sin(sum(q * (12.9898 + 65.17 * i) for i, q in enumerate(a)) + 3.1) * 43758.5453)
lake = next(w for w in json.load(open(f'{WORLD}/water.json')) if w['name'] == 'Durgam Cheruvu'); LT = cKDTree(geo.resample(np.array(lake['rings'][0] + lake['rings'][0][:1]), 8))
campus = nd.uniform_filter((s2[::4, ::4] == S['plaza']).astype('f4'), 41) > .18                 # much paving round here: offices, malls, hotels (2 m cells)
def place_of(x, z, sf, zn, edge, dist, lk):
    e = RJ['edges'][edge]
    if sf == S['median']: return MEDIAN
    if dist < 9 and e['cls'] in MAIN: return STREET
    if lk < 130: return LAKE
    if zn == 2 or sf == S['plaza'] or campus[min(campus.shape[0] - 1, int((z - TZ0) / 2)), min(campus.shape[1] - 1, int((x - TX0) / 2))]: return CAMPUS
    if sf in (S['scrub'], S['rock']) or zn in (4, 5): return WILD
    if x > 900: return HILLS                                                  # guess: east of the lake is Jubilee Hills and Kavuri Hills
    return WILD if sf == S['soil'] else LANES
def species(x, z, h, narrow, pl, edge):
    t = table(pl, h, narrow < 0.32 and h > 5); name = ename[edge]
    # Streets are planted in stretches of one kind: seven in ten trees follow the stretch.
    if pl in (MEDIAN, STREET) and rng.random() < .7: return pick(t, hsh(len(name) * 3.7 + sum(map(ord, name)), int(z // 240) + int(x // 240)))
    return pick(t, rng.random())
rd, ri = RT.query(np.stack([X[sel], Z[sel]], 1)); sf = sat(X[sel], Z[sel]); zn = zat(X[sel], Z[sel]); lk = LT.query(np.stack([X[sel], Z[sel]], 1))[0]; count = np.zeros(7, int)
def facing(x, z, i, d, wild=360): # models lean along their x axis: street trees lean towards the road and the light
    return math.degrees(math.atan2(seg[i][1] - z, seg[i][0] - x)) + rng.normal(0, 28) if d < 12 else rng.random() * wild
THIN, BARE = set(), ('neem', 'copperpod', 'gulmohar', 'peepal', 'raintree', 'prosopis', 'fig')
for q, k in enumerate(sel):
    pl = place_of(X[k], Z[k], sf[q], zn[q], sid[ri[q]], rd[q], lk[q]); count[pl] += 1; key = species(X[k], Z[k], hh[k], ringm[k], pl, sid[ri[q]])
    if math.hypot(X[k] - CT[0], Z[k] - CT[1]) < 120 and X[k] < CT[0] + 40 and Z[k] > CT[1] - 20 and hh[k] > 4 and rng.random() < .8: key = 'copperpod' # thick copper-pods on the SW side (same dossier)
    put(key, X[k], Z[k], facing(X[k], Z[k], ri[q], rd[q]), (hh[k] + 0.6) / K[key][1] * rng.uniform(.93, 1.08))
    if key in BARE and nvt[k] < .21 and hsh(int(X[k] * 3), int(Z[k] * 3), 5) < .35: THIN.add(len(plants) - 1)      # guess: a crown that shows little green in December 2026 is a half bare tree in one case of three
clk('crowns placed', len(plants), dict(zip(('median', 'street', 'campus', 'lake', 'hills', 'lanes', 'wild'), count.tolist())))
# ---- trees seen in photos of the landmarks ----
FORCED, LIFTS = set(), {}                                                    # lift: metres above the baked ground, for plants in raised soil and upper layers of a hedge
for q, t in enumerate(LISTED):
    a = ANY.get(t['kind']) or ([t['kind']] if t['kind'] in K else ANY['any']); key = a[q % len(a)]; put(key, t['x'], t['z'], t.get('heading'), t['h'] / K[key][1]); FORCED.add(len(plants) - 1); LIFTS[len(plants) - 1] = t.get('lift', 0)
    if t.get('thin'): THIN.add(len(plants) - 1)
clk('trees from landmark files', len(LISTED))
# ---- mapped trees that the height map missed ----
T = cKDTree(np.array([(p[1], p[2]) for p in plants])); extra = [(geo.ll2xz(e['lat'], e['lon'])) for e in load_osm('nodes') if e.get('tags', {}).get('natural') == 'tree']
for e in land:
    if e.get('tags', {}).get('natural') == 'tree_row' and 'geometry' in e: extra += [tuple(p) for p in geo.resample(way_xz(e), 7)]
n0 = len(plants)
for x, z in extra:
    if TX0 < x < TX1 and TZ0 < z < TZ1 and T.query((x, z))[0] > 2.6 and at(okay, x, z) and ndtop.at(x, z) > .15: put(pick(AVENUE, hsh(int(x // 120), int(z // 120))), x, z, None, rng.uniform(.65, .95))
clk('OSM trees added', len(plants) - n0)
trees = np.array([(p[1], p[2]) for p in plants]); T = cKDTree(trees)
# ---- medians: a planting scheme for each stretch, along its middle line ----
ridge, kerbside = [], []
for a, b, u, v in strips(NZ, 60, 1024):
    m = surf[u:v] == S['median']
    if not m[a - u:b - u].any(): continue
    md = nd.distance_transform_edt(m).astype('f4') / Q; t = np.zeros_like(m); t[a - u:b - u] = True
    y, x = np.nonzero(m & t & (md >= nd.maximum_filter(md, 3) - 0.04) & (md > 0.32)); ridge.append((y + u, x, md[y, x])); y, x = np.nonzero(m & t & (np.abs(md - .66) < .13) & (nd.maximum_filter(md, 13) > 1.15)); kerbside.append((y + u, x))
lab, nl = nd.label(nd.binary_dilation(surf[::4, ::4] == S['median'], iterations=2)); j, i, hw = [np.concatenate(q) for q in zip(*ridge)]; o = rng.permutation(len(j)); j, i, hw = j[o], i[o], hw[o]; x, z = TX0 + (i + .5) / Q, TZ0 + (j + .5) / Q; L = lab[np.minimum(j // 4, lab.shape[0] - 1), np.minimum(i // 4, lab.shape[1] - 1)]; ok = ~at(low_deck, x, z); j, i, x, z, hw, L = [a[ok] for a in (j, i, x, z, hw, L)]; metro = at(viaduct, x, z); R = np.stack([x, z], 1); RK = cKDTree(R); clk('median middle cells', len(R), 'stretches', nl)
def along(sp, mask, R=R, RK=RK):                                             # points of a line of cells at least sp apart, with its direction
    out = []; done = {}
    for k in np.nonzero(mask)[0]:
        a, b = R[k]; g = (int(a // sp), int(b // sp))
        if any((a - u) ** 2 + (b - v) ** 2 < sp * sp for m in (-1, 0, 1) for n in (-1, 0, 1) for u, v in done.get((g[0] + m, g[1] + n), ())): continue
        done.setdefault(g, []).append((a, b)); q = R[RK.query_ball_point((a, b), 2.5)]; q = q - q.mean(0); w, v = np.linalg.eigh(q.T @ q); out.append((k, a, b, math.degrees(math.atan2(v[1, 1], v[0, 1]))))
    return out                                                                # angle of the line in the plants' own sense: model x axis turned to (cos, sin)
# Designed medians (docs/research/street/plants.md, photos kv_2556495001, kv_2556496409, kv_588794930, kv_2623729279, kv_2556494537): clipped hedge along the kerbs,
# one row of trees 5 to 9 m apart, golden cones between palms. guess: which stretch has which planting, except where a photo shows it.
size = np.bincount(L, minlength=nl + 1); n0 = len(plants); far_names = re.compile('Old Bombay|Khajaguda|Gachibowli|Dallas'); big_names = re.compile('HITEC City Main|Cyber Towers|Kondapur Main')
near = sid[RT.query(R)[1]]; LN = {}
for k in range(0, len(R), 7): LN.setdefault(L[k], []).append(ename[near[k]])
LN = {k: max(set(v), key=v.count) for k, v in LN.items()}; piece = np.array([hsh(int(a // 230), int(b // 230), 7) for a, b in R])
campus_road = np.array([-560 < min(p[0] for p in e['pts']) and max(p[0] for p in e['pts']) < 440 and -460 < min(p[2] for p in e['pts']) and max(p[2] for p in e['pts']) < 260 and e['cls'] == 'tertiary' and e['w'] == 7.2 and e['oneway'] and e['name'] in ('', 'Mindspace–Madhapur Road') for e in RJ['edges']])
mind = campus_road[near] & (R[:, 0] > -545) & (R[:, 0] < 425) & (R[:, 1] > -450) & (R[:, 1] < 245)                                                # medians of the Mindspace campus
def scheme(k):
    if mind[k]: return 'mantaly'                                               # one row of flat-tiered Terminalia, 8 to 10 m (mindspace.md, section 6; the species is an estimate there)
    nm = LN.get(L[k], ''); t = dict(table(MEDIAN)); t.pop('tecoma', 0); t.pop('coconut', 0)
    if far_names.search(nm): t['bismarck'] = t.get('bismarck', 0) * 4
    if big_names.search(nm): t['mantaly'] = t.get('mantaly', 0) * 2; t['fig'] = t.get('fig', 0) * 2
    return pick(list(t.items()), piece[k])
kinds = np.array([hsh(int(a // 95), int(b // 95), 3) for a, b in R]); hedge_of = lambda u: 'hedge' if u < .6 else 'ixora' if u < .74 else 'duranta' if u < .86 else ''
kc = (np.abs(R[:, 0]) < 700) & (R[:, 1] > 150) & (R[:, 1] < 900)               # ixora at the Knowledge City junctions is seen in a photo
campus_hedge = lambda a, b: 'duranta' if hsh(int(a // 14), int(b // 14), 4) < .5 else 'hedge'   # Mindspace: golden and green
for k, a, b, an in along(.98, (hw > .4) & (hw < 1.15) & (size[L] > 40)):
    h = campus_hedge(a, b) if mind[k] else 'ixora' if kc[k] and kinds[k] < .5 else hedge_of(kinds[k])
    if h and rng.random() > .04: put(h, a, b, an, (min(1.2, max(.8, hw[k] / .52)) if h != 'hedge' else min(1.12, max(.82, hw[k] / .55))) * rng.uniform(.95, 1.05))
# wide ones have a row along each kerb
jj, ii = [np.concatenate(q) for q in zip(*kerbside)]; o = rng.permutation(len(jj)); jj, ii = jj[o], ii[o]; E2 = np.stack([TX0 + (ii + .5) / Q, TZ0 + (jj + .5) / Q], 1); E2 = E2[~at(low_deck, E2[:, 0], E2[:, 1])]; EK = cKDTree(E2)
for k, a, b, an in along(.98, np.ones(len(E2), bool), E2, EK):
    h = hedge_of(hsh(int(a // 95), int(b // 95), 3)); h = 'ixora' if abs(a) < 700 and 150 < b < 900 and hsh(int(a // 95), int(b // 95), 3) < .5 else h
    if mind[RK.query((a, b))[1]]: h = campus_hedge(a, b)
    if h and rng.random() > .05: put(h, a, b, an, rng.uniform(.86, 1.0))
clk('median hedges', len(plants) - n0); n0 = len(plants)
green = ndtop.at(R[:, 0], R[:, 1]); step_of = {'bismarck': 7.5, 'royalpalm': 7.5, 'foxtail': 6, 'mantaly': 6.5, 'conocarpus': 4.5, 'frangipani': 5}; first = len(plants)
for k, a, b, an in along(4.6, (hw > .55) & (size[L] > 120) & ~metro & (green > .13)):
    t = scheme(k); gap = step_of.get(t, 7); dn, near_i = T.query((a, b))
    if dn < gap * .72 or rng.random() < .25: continue
    q = plants[first:]
    if any((a - p[1]) ** 2 + (b - p[2]) ** 2 < gap * gap * .8 for p in q[-400:]): continue
    lo, hi = FIT[t]; put(t, a + rng.normal(0, .1), b + rng.normal(0, .1), facing(a, b, 0, 99), (rng.uniform(8, 10) if mind[k] else np.clip(rng.normal({'bismarck': 5.9, 'mantaly': 6.2, 'royalpalm': 9.5, 'conocarpus': 4.2, 'frangipani': 3.3, 'foxtail': 5.8}.get(t, 6.6), .7), lo, hi)) / K[t][1])
# ---- Mindspace: rows along the inner road that the photos show ----
def row(ring, reach, spacing, choice, off=(2.0, 5.5), where=lambda x, z: True):
    """Trees beside the campus road on the side of a building, where its outline is nearer than `reach`; `choice`: [(kind, share, least, greatest height)]."""
    B = cKDTree(geo.resample(np.vstack([ring, ring[:1]]), 2)); m = 0; put_at = []; old = [q for q, p in enumerate(plants) if q not in FORCED and K[p[0]][1] > 3.3]; OT = cKDTree(np.array([plants[q][1:3] for q in old]))
    for e in np.nonzero(campus_road)[0]:
        E = RJ['edges'][e]; L = geo.resample(np.array([(p[0], p[2]) for p in E['pts']]), 1.0)
        for i in range(len(L) - 1):
            d = L[i + 1] - L[i]; d = d / max(1e-6, np.hypot(*d)); g, j = B.query(L[i])
            if g > reach: continue
            n = np.array([d[1], -d[0]]); n = n if n @ (B.data[j] - L[i]) > 0 else -n
            for w in np.arange(E['w'] / 2 + off[0], E['w'] / 2 + off[1], .5):
                x, z = L[i] + n * w
                if not at(okay, x, z) or not where(x, z): continue
                if any((x - a) ** 2 + (z - b) ** 2 < spacing ** 2 for a, b in put_at): break
                put_at.append((x, z)); k, _, lo, hi = choice[int(np.searchsorted(np.cumsum([c[1] for c in choice]), rng.random() * .999))]
                GONE.update(old[q] for q in OT.query_ball_point((x, z), spacing * .55))
                put(k, x, z, math.degrees(math.atan2(-n[1], -n[0])) + rng.normal(0, 25), rng.uniform(lo, hi) / K[k][1]); m += 1; break
    return m
GONE = set()
# mindspace.md: tall old trees over the footpath at 10 and 11 and tall trees that hide 9 are seen; guess: their kinds (the usual avenue mix, big ones only) and heights
big_mix = [(k, SHARE[k][STREET], 12, min(15, FIT[k][1])) for k in ('copperpod', 'raintree', 'neem', 'peepal', 'alstonia')]; _t = sum(c[1] for c in big_mix); big_mix = [(k, w / _t, a, b) for k, w, a, b in big_mix]
print('  Mindspace rows: 10 and 11', [row(_ways[i], 60, 9.5, big_mix) for i in (116078979, 292748904)], 'W and SW of 9', row(_ways[68907576], 75, 6.5, big_mix, where=lambda x, z: x < -255 and sat(x, z) != S['median']), 'older trees replaced', len(GONE))
# The wooded slope right of the road from the S circle to the crossing, only where the satellite sees green. guess: 5.5 m apart
A0, A1 = np.array([-385., -238.]), np.array([-285., -122.]); ax = (A1 - A0) / np.hypot(*(A1 - A0)); nr = np.array([-ax[1], ax[0]]); TT = cKDTree(np.array([(p[1], p[2]) for p in plants if K[p[0]][1] > 3.3])); wood = []
for u, v in rng.uniform([12, 11], [np.hypot(*(A1 - A0)) - 6, 38], (900, 2)):
    x, z = A0 + ax * u + nr * v
    if at(big, x, z) and ndtop.at(x, z) > .24 and TT.query((x, z))[0] > 4.5 and all((x - a) ** 2 + (z - b) ** 2 > 30 for a, b in wood): wood.append((x, z)); k = pick([('neem', 3), ('pongamia', 3), ('copperpod', 2), ('prosopis', 2)], rng.random()); put(k, x, z, None, rng.uniform(.8, 1.1))
print('  Mindspace wooded slope: trees added', len(wood))
clk('median trees', len(plants) - n0); n0 = len(plants); T = cKDTree(np.array([(p[1], p[2]) for p in plants if K[p[0]][1] > 3.3]))
for k, a, b, an in along(6.2, (hw > .5) & (size[L] > 60)):
    dn = T.query((a, b))[0]; u = hsh(L[k], 11); v = rng.random()
    if dn < 1.7 or v < .3: continue
    put('goldcone' if scheme(k) in ('bismarck', 'royalpalm') and v < .75 else 'bougpink' if u < .5 else 'bougwhite' if u < .66 else 'tecoma' if u < .76 and not metro[k] else 'oleander' if u < .86 else 'goldcone', a + rng.normal(0, .15), b + rng.normal(0, .15), None, rng.uniform(.62, .95))
clk('median shrubs', len(plants) - n0)
# ---- hedges and beds inside campuses: along the edge of lawns next to paving ----
g2 = s2 == S['grass']; dg = dist(g2, 4, M); edge = g2 & (dg > .4) & (dg < .95) & nd.binary_dilation(np.isin(s2, [S['plaza'], S['footpath'], S['path']]), iterations=3) & (dbld > .9) & ~deck; j, i = np.nonzero(edge); zz2 = zat(TX0 + i / M, TZ0 + j / M); m = np.isin(zz2, (2, 3)); j, i = j[m], i[m]; o = rng.permutation(len(j)); done = {}; n0 = len(plants)
slope = lambda a, b: (sum(float(dg[min(H2 - 1, a + 2), min(W2 - 1, max(0, b + t))]) - float(dg[max(0, a - 2), min(W2 - 1, max(0, b + t))]) for t in (-1, 0, 1)), sum(float(dg[min(H2 - 1, max(0, a + t)), min(W2 - 1, b + 2)]) - float(dg[min(H2 - 1, max(0, a + t)), max(0, b - 2)]) for t in (-1, 0, 1)))   # towards the middle of the lawn
for q in o:
    a, b = TX0 + (i[q] + .5) / M, TZ0 + (j[q] + .5) / M; v = hsh(int(a // 34), int(b // 34), 5)
    if v > .42: continue
    g = (int(a), int(b))
    if any((a - u) ** 2 + (b - w) ** 2 < .94 for m_ in (-1, 0, 1) for n_ in (-1, 0, 1) for u, w in done.get((g[0] + m_, g[1] + n_), ())): continue
    done.setdefault(g, []).append((a, b)); put('ixora' if v < .13 else 'duranta' if v < .22 else 'hedge', a, b, math.degrees(math.atan2(*slope(j[q], i[q]))) + 90, rng.uniform(.9, 1.1))
clk('campus hedges', len(plants) - n0)
# ---- shrubs: under trees and by walls in gardens, scrub on open ground ----
def sprinkle(mask, per100, clump, kinds, lo, hi, gap=1.2, only=None):
    """per100: plants per 100 m2 at full density; clump: metres of the noise that gathers them."""
    j, i = np.nonzero(mask); p = per100 / 100 / M / M * 2; m = rng.random(len(j)) < p; j, i = j[m], i[m]; x, z = TX0 + (i + rng.random(len(i))) / M, TZ0 + (j + rng.random(len(j))) / M; f = nd.zoom(rng.random((int((TZ1 - TZ0) / clump) + 3, int((TX1 - TX0) / clump) + 3)), 4, order=1); v = f[((z - TZ0) / clump * 4).astype(int), ((x - TX0) / clump * 4).astype(int)]; m = (v > .5) & (rng.random(len(x)) < ramp(ndvi.at(x, z), .12, .5)); n = 0
    if only is not None: m &= only(x, z)
    for a, b, w in zip(x[m], z[m], v[m]):
        if T.query((a, b))[0] < gap: continue
        k = pick(kinds, rng.random()); put(k, a, b, None, rng.uniform(lo, hi)); n += 1
    return n
# ---- closed woodland: round Durgam Cheruvu and on the hills the crowns touch (photos aerial_view_of_durgam_cheruvu_*, durgam_cheruvu_97127), while the canopy map sees only half of them.
# Where the satellite is dense green in December 2026, or the canopy map has a crown, trees are added until the crowns overlap. Height: the canopy map; guess: 4 to 6.4 m where it shows nothing (by eye from the photos), and the kinds. ----
HALF = {}; [HALF.setdefault(q['key'], q['box'][0] * .82) for q in json.load(open(f'{ROOT}/public/assets/veg/veg.json'))['plants']]                       # crown radius at scale 1
walk = np.isin(s2, [S[k] for k in ('path', 'footpath') if k in S]); dpath = dist(~np.isin(s2, [S['path']]), 16, M); dwood = np.minimum(dist(~walk, 50, M), droad); dwalk = np.minimum(dwood, 16); wm = np.isin(s2, [S[k] for k in ('scrub', 'rock', 'soil', 'grass')]) & okay & (dwalk > 1.8)
WOOD = set()                                                                 # packs in about half the bytes: 1 m grid, coarse scales
def woodland():
    j, i = np.nonzero(wm & (rng.random(wm.shape, 'f4') < .05)); x, z = TX0 + (i + rng.random(len(i))) / M, TZ0 + (j + rng.random(len(j))) / M; g = ndvi.at(x, z); u, v = np.searchsorted(cx, x), np.searchsorted(cz, z); h = np.zeros(len(x))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1): h = np.maximum(h, ch[np.clip(v + a, 0, len(cz) - 1), np.clip(u + b, 0, len(cx) - 1)])
    crown = h > 2; prob = np.where(crown & (g > .3), .97, ramp(g, .45, .62) * .95 * (s2[j, i] != S['grass'])); m = rng.random(len(x)) < prob; x, z, h, crown, deep = x[m], z[m], h[m], crown[m], dwood[j[m], i[m]] > 45; h = np.where(crown, np.maximum(3.6, h * rng.uniform(.9, 1.1, len(h))), rng.uniform(4, 6.4, len(h)) * np.where(deep, 1.22, 1)); grid = {}; n = 0; o = np.argsort(-h)
    for k, a, b, _, sc, _ in plants:
        if K[k][1] > 3.3: grid.setdefault((int(a // 8), int(b // 8)), []).append((a, b, HALF.get(k, 2) * sc))
    low_, mid_, tall_ = [('prosopis', .64), ('pongamia', .19), ('neem', .17)], [('prosopis', .4), ('neem', .2), ('pongamia', .2), ('raintree', .13), ('copperpod', .07)], [('neem', .3), ('pongamia', .25), ('raintree', .22), ('copperpod', .15), ('peepal', .08)]
    for a, b, t, f in zip(x[o], z[o], h[o], np.where(deep[o], .68, .59)):      # deep inside a wood, seen only from afar, fewer and wider crowns do
        k = pick(low_ if t < 4.5 else mid_ if t < 8 else tall_, rng.random()); sc = float(np.clip(t / K[k][1], .35, 1.9)); sc = max(9, round(sc * 25 / 4) * 4 + 1) / 25; a, b = round(a), round(b); w = HALF[k] * sc; gx, gz = int(a // 8), int(b // 8)
        if any((a - c_) ** 2 + (b - d_) ** 2 < (f * (w + e_)) ** 2 for q in (-1, 0, 1) for f_ in (-1, 0, 1) for c_, d_, e_ in grid.get((gx + q, gz + f_), ())): continue
        grid.setdefault((gx, gz), []).append((a, b, w)); WOOD.add(len(plants)); put(k, a, b, None, sc); n += 1
    return n
clk('closed woodland', woodland(), 'trees')
n5 = sprinkle(np.isin(s2, (S['scrub'], S['rock'], S['soil'])) & okay & (dwalk > .9) & (dpath < 9), 9, 9, [('lantana', .5), ('castor', .3), ('prosopis', .2)], .7, 1.3, .9, lambda x, z: ndvi.at(x, z) > .42); print('  undergrowth beside paths', n5)   # photo 97127: castor and lantana, a closed edge
far = droad
wild = np.isin(s2, (S['scrub'], S['rock'])) & okay; n1 = sprinkle(wild & (far < 60), 1.1, 14, [('lantana', .5), ('prosopis', .4), ('castor', .1)], .55, 1.25, 1.2, lambda x, z: (ndvi.at(x, z) < .5) | (at(dwalk, x, z) < 14)); n1 += sprinkle(wild & (far >= 60), .33, 22, [('prosopis', .7), ('lantana', .3)], .6, 1.25, 2, lambda x, z: ndvi.at(x, z) < .5)
n2 = sprinkle((s2 == S['soil']) & okay & (droad > 1.2), 1.0, 12, [('lantana', .55), ('prosopis', .25), ('castor', .2)], .5, 1.05)
gard = np.isin(s2, (S['plot'],)) & okay & (dbld < 3.4) & (droad > 1.6); n3 = sprinkle(gard, 2.2, 11, [('areca', .3), ('bougpink', .2), ('bougwhite', .07), ('oleander', .12), ('tecoma', .08), ('ixora', .12), ('frangipani', .11)], .6, 1.05)
n4 = sprinkle((s2 == S['grass']) & okay, .85, 13, [('oleander', .25), ('areca', .25), ('bougpink', .2), ('bougwhite', .1), ('frangipani', .12), ('tecoma', .08)], .6, 1.05); clk('scrub', n1, 'soil', n2, 'gardens', n3, 'lawns', n4)
# ---- pots by the fronts of offices, hotels, malls and flats ----
n0 = len(plants)
for b in B:
    if b['use'] not in ('office', 'it', 'hotel', 'mall', 'apartments', 'shop') or hsh(b['seed'], 2) > .4: continue
    p = np.array(b['p']); q = np.roll(p, -1, 0); L_ = np.hypot(*(q - p).T); mid = (p + q) / 2; e = np.argmin(at(droad, mid[:, 0], mid[:, 1]) - L_ * .05)
    if L_[e] < 5: continue
    t = (q[e] - p[e]) / L_[e]; nrm = np.array([t[1], -t[0]]); nrm = nrm if at(bld, *(mid[e] - nrm * 1)) else -nrm; kind = 'potareca' if hsh(b['seed'], 4) < .5 else 'potcroton'
    for s in np.arange(1.2, min(L_[e] - 1, 26), 2.7 + 2 * hsh(b['seed'], 6)):
        a = p[e] + t * s + nrm * .55
        if rng.random() < .6 and sat(*a) in (S['plaza'], S['plot'], S['footpath']) and at(droad, *a) > 1 and not at(bld, *a): put(kind, *a, None, rng.uniform(.8, 1.1))
clk('pots', len(plants) - n0)
# ---- lakes ----
n0 = len(plants)
LAKE = {}
for a_, x_, y_, z_, f_ in lake_plants(): put(a_, x_, z_, None, f_); LAKE[len(plants) - 1] = y_
clk('lake plants', len(plants) - n0)
# ---- checks, then write ----
key = np.array([K[p[0]][0] for p in plants]); P = np.array([p[1:5] for p in plants]); seed = np.array([p[5] for p in plants]); rad = np.array([K[p[0]][2] for p in plants]) * P[:, 3]; low = np.isin(key, [K['reeds'][0], K['hyacinth'][0]])
s = sat(P[:, 0], P[:, 1]); CAR = [S[k] for k in ('asphalt', 'asphalt_old', 'concrete', 'dirt', 'hole')]; bad = np.isin(s, CAR) & ~low
for a in np.arange(0, 6.28, .785): bad |= np.isin(sat(P[:, 0] + np.cos(a) * rad, P[:, 1] + np.sin(a) * rad), CAR) & (rad > 0)
bad |= at(bld, P[:, 0], P[:, 1]) | (P[:, 0] < TX0 + 1) | (P[:, 0] > TX1 - 1) | (P[:, 1] < TZ0 + 1) | (P[:, 1] > TZ1 - 1) | (at(low_deck, P[:, 0], P[:, 1]) & ~low) | (at(viaduct, P[:, 0], P[:, 1]) & (rad > 0)); forced = np.zeros(len(P), bool); forced[list(FORCED)] = True; gone = np.zeros(len(P), bool); gone[list(GONE)] = True; bad |= gone; onroad = forced & np.isin(s, [S['asphalt'], S['concrete']]); print('  listed plants of landmarks standing on a road:', int(onroad.sum()), 'of', len(FORCED), [(round(float(a), 1), round(float(b), 1)) for a, b in P[onroad][:8, :2]]); bad &= ~forced | (onroad & (np.array([0] + [v[1] for v in sorted(K.values())])[key] < 3.3)); print('  dropped', int(bad.sum())); thin = np.zeros(len(P), bool); thin[list(THIN)] = True; g = ~bad; thin = thin[g]; wood = np.zeros(len(P), bool); wood[list(WOOD)] = True; wood = wood[g]; free = np.zeros(len(P), bool); free[list(FREE)] = True; free = free[g]; lift = np.zeros(len(g)); lift[list(LIFTS)] = list(LIFTS.values()); lift = lift[g]; feet = np.full(len(g), np.nan); feet[list(LAKE)] = list(LAKE.values()); feet = feet[g]; print('  half bare trees', int(thin.sum())); key, P, seed, s, low = key[g], P[g], seed[g], s[g], low[g]
wy = np.full(len(P), np.nan)
for w in json.load(open(f'{WORLD}/water.json')):
    im = Image.new('L', (W2 // 2, H2 // 2)); d = ImageDraw.Draw(im); [d.polygon([((x - TX0), (z - TZ0)) for x, z in r], fill=1) for r in w['rings'][:1]]; m = np.asarray(im, bool)[np.clip((P[:, 1] - TZ0).astype(int), 0, H2 // 2 - 1), np.clip((P[:, 0] - TX0).astype(int), 0, W2 // 2 - 1)]; wy[m] = w['y']
y = H.at(P[:, 0], P[:, 1]) + RAISE[s]; wet = (s == S['water']) & ~np.isnan(wy); y = np.where(wet, np.where(key == K['hyacinth'][0], wy, np.maximum(y, wy - .9)), y) + lift; y = np.where(np.isnan(feet), y, feet)
G16 = (ramp(ND[:1280, :1152].reshape(320, 4, 288, 4).mean((1, 3)), -.1, .9) * 15.99).astype(np.uint8) * 17                                                      # greenness on 16 m cells, 288 x 320, for the grass
open(f'{OUT}/plants_all.tmp', 'wb').write(pack(P[:, 0], P[:, 1], y, key, P[:, 2], P[:, 3], thin, G16, wood, free)); os.replace(f'{OUT}/plants_all.tmp', f'{OUT}/plants_all.bin')
ti, tj = (P[:, 0] // TILE).astype(int), (P[:, 1] // TILE).astype(int); tot = 0
for i, j in geo.tiles():
    m = (ti == i) & (tj == j); rows = [[int(k), round(a, 2), round(c_, 2), round(b, 2), int(round(h)) % 360, round(sc_, 2), int(q)] for k, (a, b, h, sc_), c_, q in zip(key[m], P[m], y[m], seed[m])]; t = json.dumps(rows, separators=(',', ':')); tot += len(t); open(f'{OUT}/plants_{i}_{j}.json', 'w').write(t)
if '--out' not in sys.argv: remember()
names = {v[0]: k for k, v in K.items()}; print('  total', len(key), {names[k]: int(n) for k, n in zip(*np.unique(key, return_counts=True))}); clk('written', os.path.getsize(f'{OUT}/plants_all.bin'), 'bytes; json', tot); import resource; print('  most memory used: %.1f GB' % (resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1e9))
if '--map' in sys.argv:
    LUT = np.full((256, 3), 60, np.uint8); [LUT.__setitem__(S[k], v) for k, v in {'asphalt': (90, 90, 95), 'asphalt_old': (110, 108, 105), 'concrete': (120, 118, 112), 'footpath': (170, 160, 150), 'median': (120, 140, 60), 'plot': (150, 135, 115), 'plaza': (165, 158, 150), 'grass': (100, 130, 70), 'scrub': (95, 105, 65), 'soil': (150, 105, 80), 'rock': (140, 125, 115), 'water': (60, 90, 120), 'shoulder': (160, 140, 115)}.items()]
    im = LUT[surf[2::4, 2::4]]; im[bld[1::2, 1::2]] = (200, 190, 185); I = Image.fromarray(im); d = ImageDraw.Draw(I); COL = {'neem': '#2f7d1f', 'gulmohar': '#a33', 'raintree': '#0a4d14', 'copperpod': '#d8b020', 'prosopis': '#8a9a50', 'ashoka': '#20c060', 'royalpalm': '#0ff', 'coconut': '#0af', 'bougpink': '#f0a', 'bougwhite': '#fff', 'ixora': '#f40', 'duranta': '#cf0', 'lantana': '#f90', 'reeds': '#9f9', 'hyacinth': '#b8f'}
    for k, (a, b, _, sc_) in zip(key, P): r = max(.5, K[names[k]][1] * sc_ * .32) if K[names[k]][1] > 3 else .6; d.ellipse([a - TX0 - r, b - TZ0 - r, a - TX0 + r, b - TZ0 + r], fill=COL.get(names[k], '#5a5'))
    I.save(sys.argv[sys.argv.index('--map') + 1])
if '--out' not in sys.argv: patch()                                            # crowns over decks: last, on the finished files
