"""Fetches what lies round the play area (8 km ring): OSM main roads, water, green land; Overture buildings.
Usage: data/.venv/bin/python src/ground/bake/ring_fetch.py osm|overture      Output: data/raw/ring/"""
import json, os, sys, time, urllib.parse, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = f'{ROOT}/data/raw/ring'; os.makedirs(OUT, exist_ok=True)
S, W, N, E = 17.362, 78.303, 17.514, 78.463
LAT0, LON0 = 17.4380, 78.3830
MIYAPUR = os.environ.get('HYD_DISTRICT') == 'miyapur'
if MIYAPUR:
    sys.path.insert(0, f'{ROOT}/pipeline')
    from geo import LAT0, LON0, RAW
    OUT = f'{RAW}/ring'
    os.makedirs(OUT, exist_ok=True)
    S, W, N, E = LAT0 - .076, LON0 - .080, LAT0 + .076, LON0 + .080
BB = f'{S},{W},{N},{E}'
Q = {
    'roads': f'(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|unclassified|residential)$"]({BB});way["railway"~"^(rail|subway|light_rail)$"]({BB}););out tags geom;',
    'water': f'(way["natural"="water"]({BB});relation["natural"="water"]({BB}););out tags geom;',
    'green': f'(way["landuse"~"^(forest|grass|recreation_ground|cemetery|military)$"]({BB});way["leisure"~"^(park|golf_course|pitch|garden)$"]({BB});way["natural"~"^(wood|scrub|bare_rock|grassland)$"]({BB});relation["natural"~"^(wood|scrub|bare_rock)$"]({BB});relation["leisure"~"^(park|golf_course)$"]({BB}););out tags geom;',
}
MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
def osm():
    for k, q in Q.items():
        f = f'{OUT}/osm_{k}.json'
        if os.path.exists(f) and os.path.getsize(f) > 2000: print(k, 'have'); continue
        for t in range(9):
            u = MIRRORS[t % len(MIRRORS)]; t0 = time.time()
            try:
                r = urllib.request.Request(u, data=('data=' + urllib.parse.quote(f'[out:json][timeout:110];{q}')).encode(), headers={'User-Agent': 'city-ride-build/0.1', 'Content-Type': 'application/x-www-form-urlencoded'})
                s = urllib.request.urlopen(r, timeout=120).read(); n = len(json.loads(s)['elements'])
                if n: open(f, 'wb').write(s); print(k, n, 'elements', round(len(s) / 1e6, 1), 'MB', round(time.time() - t0), 's', flush=True); break
            except Exception as e: print(k, 'retry', type(e).__name__, u, flush=True); time.sleep(2 * (t + 1))
        else: print(k, 'FAILED'); sys.exit(1)
def overture():
    """Boxes only (position, size, height): enough for blocks seen from kilometres away. Borrows the range reader of the building pipeline."""
    import duckdb; sys.path.insert(0, f'{ROOT}/pipeline'); import buildings_fetch_overture as F
    if MIYAPUR:
        c = duckdb.connect()
        c.execute("SET memory_limit='1200MB'; SET threads=4; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2'")
        c.execute(f"""COPY (SELECT (bbox.xmin+bbox.xmax)/2 AS lon, (bbox.ymin+bbox.ymax)/2 AS lat,
          (bbox.xmax-bbox.xmin)*106212 AS w, (bbox.ymax-bbox.ymin)*110668 AS d, height AS h, num_floors AS f
          FROM read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme=buildings/type=building/*', hive_partitioning=1)
          WHERE bbox.xmin < {E} AND bbox.xmax > {W} AND bbox.ymin < {N} AND bbox.ymax > {S})
          TO '{OUT}/ov_boxes_0.parquet' (FORMAT PARQUET)""")
        return
    F.W, F.S, F.E, F.N = W, S, E, N; t0 = time.time(); c = duckdb.connect(); c.execute("SET memory_limit='1500MB'; SET threads=4;"); n = 0
    for i, u in enumerate(F.files('building')):
        f = f'{OUT}/ov_{i}.parquet'; print(u.split('/')[-1], F.sparse(c, u, f), round(time.time() - t0), 's', flush=True)
        c.execute(f"""COPY (SELECT (bbox.xmin+bbox.xmax)/2 AS lon, (bbox.ymin+bbox.ymax)/2 AS lat, (bbox.xmax-bbox.xmin)*106212 AS w, (bbox.ymax-bbox.ymin)*110668 AS d, height AS h, num_floors AS f, class AS k, names.primary AS name
          FROM read_parquet('{f}') WHERE bbox.xmin < {E} AND bbox.xmax > {W} AND bbox.ymin < {N} AND bbox.ymax > {S}) TO '{OUT}/ov_boxes_{i}.parquet' (FORMAT PARQUET)"""); os.remove(f); n += 1
    print(c.execute(f"SELECT count(*), count(h), count(f), max(h), max(f), sum((h>=30)::int), sum((f>=9)::int) FROM read_parquet('{OUT}/ov_boxes_*.parquet')").fetchall(), round(time.time() - t0), 's')
def heights():
    """Google Open Buildings 2.5D Temporal (2023, CC BY 4.0): building height above ground, here the 4 m overview, on our metres. Needs the reader of the building pipeline."""
    import struct, zlib, numpy as np; from pyproj import Transformer; from concurrent.futures import ThreadPoolExecutor
    sys.path.insert(0, f'{ROOT}/pipeline'); import buildings_fetch_heights as F
    man = json.load(open(F.OUT + '/manifest_2023.json')); to = Transformer.from_crs(4326, 32644, always_xy=True); t0 = time.time(); R, STEP = 8192, 4
    g = np.arange(-R + STEP / 2, R, STEP); cx = np.linspace(-R, R, 65); X, Z = np.meshgrid(cx, cx); lat, lon = LAT0 - Z / 110668.0, LON0 + X / 106212.0; ce, cn = to.transform(lon, lat)
    from scipy.ndimage import map_coordinates; ij = (g + R) / (cx[1] - cx[0]); I, J = np.meshgrid(ij, ij, indexing='ij'); E2, N2 = map_coordinates(ce, [I, J], order=1), map_coordinates(cn, [I, J], order=1)
    out = np.zeros(E2.shape, np.float32); size = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8}
    for s in man['tilesets'][0]['sources']:
        A, W0, H0 = s['affineTransform'], s['dimensions']['width'], s['dimensions']['height']
        if A['translateX'] > E2.max() or A['translateX'] + W0 * .5 < E2.min() or A['translateY'] < N2.min() or A['translateY'] - H0 * .5 > N2.max(): continue
        url = (man['uriPrefix'] + s['uris'][0]).replace('gs://', 'https://storage.googleapis.com/'); o = struct.unpack('<I', F.get(url, 4, 8))[0]; tags = None
        while o:
            b = F.get(url, o, o + 8192); n = struct.unpack('<H', b[:2])[0]; t = {}
            for i in range(n): tag, ty, c = struct.unpack('<HHI', b[2 + i * 12:10 + i * 12]); t[tag] = (ty, c, b[10 + i * 12:14 + i * 12])
            o = struct.unpack('<I', b[2 + n * 12:6 + n * 12])[0]; w = struct.unpack('<I' if t[256][0] == 4 else '<HH', t[256][2])[0]
            if 3000 < w < 3300: tags = t; break
        if tags is None: print('no 4 m level in', url); continue
        def val(k):
            ty, c, raw = tags[k]; m = size[ty] * c
            if m > 4: q = struct.unpack('<I', raw)[0]; raw = F.get(url, q, q + m)
            return np.frombuffer(raw[:m], {3: '<u2', 4: '<u4'}[ty])
        W, H, bw, bh, bits, pred = (int(val(k)[0]) for k in (256, 257, 322, 323, 258, 317)); off, cnt = val(324), val(325); across = -(-W // bw); per = across * -(-H // bh); planar = int(val(284)[0]); assert planar == 2
        px = W0 * .5 / W; col, row = (E2 - A['translateX']) / px, (A['translateY'] - N2) / px; ok = (col >= 0) & (col < W) & (row >= 0) & (row < H); c, r = col[ok].astype(int), row[ok].astype(int); blk = (r // bh) * across + c // bw; need = np.unique(blk)
        with ThreadPoolExecutor(10) as ex: data = dict(zip(need, ex.map(lambda k: F.decode(F.get(url, int(off[per + k]), int(off[per + k]) + int(cnt[per + k])), bw, bits, pred) if cnt[per + k] else np.zeros((bh, bw), np.float32), need)))
        v = np.zeros(c.shape, np.float32)
        for k in need: q = blk == k; v[q] = data[k][r[q] % bh, c[q] % bw]
        out[ok] = v; print(url.split('/')[-1], W, 'blocks', len(need), round(sum(int(cnt[per + k]) for k in need) / 1e6, 1), 'MB', round(time.time() - t0), 's', flush=True)
    out = np.nan_to_num(out, nan=0); out[out < 0] = 0; np.savez_compressed(f'{OUT}/heights_4m.npz', h=out.astype(np.float16), step=STEP, r=R); print('percentiles', np.percentile(out, [50, 90, 99, 99.9, 100]).round(1))
{'osm': osm, 'overture': overture, 'heights': heights}[sys.argv[1]]()
