"""Shared constants, projection, caching and small geometry helpers for the ground pipeline. Same numbers as src/core/geo.ts."""
import os, json, math, hashlib, pickle, time
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW, BUILD, WORLD = (os.path.join(ROOT, p) for p in ('data/raw', os.environ.get('HYD_BUILD', 'data/build'), os.environ.get('HYD_WORLD', 'public/world')))      # HYD_BUILD=data/build/next HYD_WORLD=data/build/world bakes aside; bake_ground.py publish copies it over in one go
LAT0, LON0, MX, MZ, Y0_ASL = 17.4380, 78.3830, 106212.0, 110668.0, 560.0
PLAY = (17.416, 78.362, 17.460, 78.404)                    # s, w, n, e
# The optional district is baked in a separate tree. Even the intermediate files never
# share names with the HITEC City bake. Spawned mesh workers inherit this setting.
DISTRICT = os.environ.get('HYD_DISTRICT', '')               # a file in src/districts; empty: HITEC City
MIYAPUR = DISTRICT == 'miyapur'
if DISTRICT:
    with open(f'{ROOT}/src/districts/{DISTRICT}.json') as file:
        region = json.load(file)
    LAT0, LON0 = region['lat'], region['lon']
    bounds = region['bounds']
    PLAY = (LAT0 - bounds['z1'] / MZ, LON0 + bounds['x0'] / MX, LAT0 - bounds['z0'] / MZ, LON0 + bounds['x1'] / MX)
    RAW, BUILD, WORLD = f'{ROOT}/data/raw/{DISTRICT}', f'{ROOT}/data/build/{DISTRICT}', (f'{ROOT}/data/areas/{DISTRICT}/world' if 'shift' in region else f'{ROOT}/public/{DISTRICT}/world')     # an area of the joined city is baked in its own metres; tools/areas/join.mjs puts it into place
PX0, PX1 = (PLAY[1] - LON0) * MX, (PLAY[3] - LON0) * MX     # play area in metres
PZ0, PZ1 = -(PLAY[2] - LAT0) * MZ, -(PLAY[0] - LAT0) * MZ
TILE = 256.0
TI0, TI1 = math.floor(PX0 / TILE), math.floor(PX1 / TILE)   # inclusive tile range
TJ0, TJ1 = math.floor(PZ0 / TILE), math.floor(PZ1 / TILE)
TX0, TX1, TZ0, TZ1 = TI0 * TILE, (TI1 + 1) * TILE, TJ0 * TILE, (TJ1 + 1) * TILE
STEP = 4.0
NX, NZ = int((TX1 - TX0) / STEP) + 1, int((TZ1 - TZ0) / STEP) + 1

def ll2xz(lat, lon): return (np.asarray(lon) - LON0) * MX, -(np.asarray(lat) - LAT0) * MZ
def xz2ll(x, z): return LAT0 - np.asarray(z) / MZ, LON0 + np.asarray(x) / MX
def tiles(): return [(i, j) for j in range(TJ0, TJ1 + 1) for i in range(TI0, TI1 + 1)]
def heading(dx, dz): return math.degrees(math.atan2(dx, -dz)) % 360

def load_osm(name):
    with open(f'{RAW}/osm_{name}.json') as f: return json.load(f)['elements']

def way_xz(e): return np.array([((p['lon'] - LON0) * MX, -(p['lat'] - LAT0) * MZ) for p in e['geometry']])

class Grid:
    """Regular height grid, z outer, sampled bilinearly exactly as the game does."""
    def __init__(s, h, x0=TX0, z0=TZ0, step=STEP): s.h, s.x0, s.z0, s.step = np.asarray(h, np.float64), x0, z0, step
    def at(s, x, z):
        nz, nx = s.h.shape
        u = np.clip((np.asarray(x, float) - s.x0) / s.step, 0, nx - 1 - 1e-9); v = np.clip((np.asarray(z, float) - s.z0) / s.step, 0, nz - 1 - 1e-9)
        i, j = u.astype(int), v.astype(int); fu, fv = u - i, v - j; h = s.h
        return (h[j, i] * (1 - fu) + h[j, i + 1] * fu) * (1 - fv) + (h[j + 1, i] * (1 - fu) + h[j + 1, i + 1] * fu) * fv

def cum(p): return np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))])

def resample(p, step, keep_ends=True):
    """Points about `step` apart along a polyline (ends kept)."""
    s = cum(p); n = max(1, int(round(s[-1] / step))); t = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], 1)

def normals(p):
    """Unit left-hand normals (left of travel seen from above: x east, z south) at each vertex of a polyline."""
    d = np.gradient(p[:, :2], axis=0) if len(p) > 2 else np.repeat(np.diff(p[:, :2], axis=0), 2, 0)
    d /= np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]
    return np.stack([d[:, 1], -d[:, 0]], 1)

def save(name, obj):
    os.makedirs(BUILD, exist_ok=True); tmp = f'{BUILD}/{name}.pkl.{os.getpid()}'
    with open(tmp, 'wb') as f: pickle.dump(obj, f, 5)
    os.replace(tmp, f'{BUILD}/{name}.pkl')

def load(name):
    with open(f'{BUILD}/{name}.pkl', 'rb') as f: return pickle.load(f)

def stale(out, *deps):
    """True when BUILD/out.pkl is missing or older than any dependency (paths, or names of other stages)."""
    o = f'{BUILD}/{out}.pkl'
    if not os.path.exists(o): return True
    t = os.path.getmtime(o)
    for d in deps:
        d = d if os.path.sep in d else f'{BUILD}/{d}.pkl'
        if os.path.exists(d) and os.path.getmtime(d) > t: return True
    return False

class Clock:
    def __init__(s): s.t = time.time()
    def __call__(s, *a): n = time.time(); print(f'  [{n - s.t:6.1f}s]', *a, flush=True); s.t = n

def surfaces():
    """The table in src/core/surfaces.ts: {key: (id, raise)}."""
    import re
    out = {}
    for l in open(f'{ROOT}/src/core/surfaces.ts'):
        m = re.search(r"id: (\d+), key: '(\w+)', raise: ([\d.]+)", l)
        if m: out[m[2]] = (int(m[1]), float(m[3]))
    return out
