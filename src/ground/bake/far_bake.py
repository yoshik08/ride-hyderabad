"""Bakes what the far view needs into src/ground/far/ (run after the ground bake, and after ring_fetch.py osm, overture, heights):
  overview.webp  play area seen from above, 2 m a pixel: average colour of each surface (src/ground/looks.ts) over the surface raster
  ring.webp      16.4 km square round the origin, 8 m a pixel, alpha = land (0 = water)
  ring.bin       ground heights of that square, 128 m apart, Int16 centimetres
  blocks.bin     buildings outside the play area as boxes: Int16 x z y (decimetres... see below)
Sources: Copernicus GLO-30 (heights), OpenStreetMap (roads, water, parks), Overture (building boxes), Google Open Buildings 2.5D (building heights).
Usage: node tools/heavy.mjs cpu -- data/.venv/bin/python src/ground/bake/far_bake.py [overview] [ring] [blocks]"""
import json, math, os, subprocess, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter, uniform_filter, label, find_objects, zoom
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
RAW, WORLD, OUT = f'{ROOT}/data/raw', f'{ROOT}/public/world', f'{ROOT}/src/ground/far'; os.makedirs(OUT, exist_ok=True)
LAT0, LON0, MX, MZ, Y0 = 17.4380, 78.3830, 106212.0, 110668.0, 560.0
R, TX, TZ = 8192, 2304, 2560                                  # ring half size; the tiles cover +-TX, +-TZ
if os.environ.get('HYD_DISTRICT') == 'miyapur':
    sys.path.insert(0, f'{ROOT}/pipeline')
    from geo import LAT0, LON0, RAW, WORLD, TX1, TZ1
    TX, TZ = int(TX1), int(TZ1)
    OUT = f'{WORLD}/far'
    os.makedirs(OUT, exist_ok=True)
X = lambda lon: (np.asarray(lon) - LON0) * MX
Z = lambda lat: -(np.asarray(lat) - LAT0) * MZ
srgb = lambda v: np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - .055)
lin = lambda h: np.array([((c / 255 + .055) / 1.055) ** 2.4 if c / 255 > .04045 else c / 255 / 12.92 for c in (int(h[i:i + 2], 16) for i in (1, 3, 5))])
def noise(n, cells, seed, octaves=4):
    r = np.random.default_rng(seed); o = np.zeros((n, n)); a = 1.
    for _ in range(octaves): g = r.random((cells + 3, cells + 3)); o += a * zoom(g, (n + 2 * n / cells) / (cells + 3) * 1.02, order=3)[:n, :n]; a *= .55; cells *= 2
    return (o - o.mean()) / o.std()
def heightgrid():
    m = json.load(open(f'{WORLD}/height.json')); return m, np.fromfile(f'{WORLD}/height.bin', '<i2').reshape(m['nz'], m['nx']) / 100.
def overview():
    pal = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', f"import('{ROOT}/src/ground/looks.ts').then(m => console.log(JSON.stringify(Array.from({{length: 32}}, (_, i) => m.meanColour(i)))))"])); P = np.array(pal, np.float32)
    ti, tj = range(-TX//256, TX//256), range(-TZ//256, TZ//256); W, H = len(ti) * 128, len(tj) * 128; img = np.zeros((H, W, 3), np.float32) + P[15]
    for a, i in enumerate(ti):
        for b, j in enumerate(tj):
            f = f'{WORLD}/surf/t_{i}_{j}.bin'
            if not os.path.exists(f): continue
            import gzip
            with open(f,'rb') as tile: buf = tile.read()
            s = np.frombuffer(gzip.decompress(buf) if buf[:2] == b'\x1f\x8b' else buf, np.uint8).reshape(1024, 1024); s = np.where(s == 21, 1, s); s = np.where(s == 0, 15, s); img[b * 128:b * 128 + 128, a * 128:a * 128 + 128] = P[s].reshape(128, 8, 128, 8, 3).mean((1, 3))
    Image.fromarray((srgb(img) * 255).round().clip(0, 255).astype(np.uint8)).save(f'{OUT}/overview.webp', quality=78, method=6); print('overview', W, H, os.path.getsize(f'{OUT}/overview.webp') // 1024, 'kB')
def ground():
    """Bare ground of the ring on a 128 m lattice, joined to the play area's own heights at its rim."""
    if os.environ.get('HYD_DISTRICT') == 'miyapur':
        with Image.open(f'{RAW}/cop30.tif') as im:
            d = dict(z=np.asarray(im), lat0=18., lon0=78., dlat=-1/3600, dlon=1/3600)
    else:
        d = np.load(f'{RAW}/dem_cop30.npz')
    z = d['z'].astype(float); g = np.arange(-R, R + 1, 32); GX, GZ = np.meshgrid(g, g); lat, lon = LAT0 - GZ / MZ, LON0 + GX / MX
    e = map_coordinates(z, [(lat - d['lat0']) / d['dlat'], (lon - d['lon0']) / d['dlon']], order=1, mode='nearest') - Y0; low = gaussian_filter(minimum_filter(e, 5), 2.2); e = np.minimum(low + 1.2, gaussian_filter(e, 1.5))
    m, h = heightgrid(); cx, cz = GX.clip(-TX, TX), GZ.clip(-TZ, TZ); rim = map_coordinates(h, [(cz - m['z0']) / 4, (cx - m['x0']) / 4], order=1, mode='nearest'); near = np.hypot(GX - cx, GZ - cz); own = map_coordinates(e, [(cz + R) / 32, (cx + R) / 32], order=1)
    return g, e + (rim - own) * np.exp(-near / 420.)
def rings(name):
    out = []
    for e in json.load(open(f'{RAW}/ring/osm_{name}.json'))['elements']:
        if 'geometry' in e: out.append((e.get('tags', {}), [np.stack([X([p['lon'] for p in e['geometry']]), Z([p['lat'] for p in e['geometry']])], 1)]))
        elif 'members' in e: # join the outer ways end to end
            w = [np.stack([X([p['lon'] for p in q['geometry']]), Z([p['lat'] for p in q['geometry']])], 1) for q in e['members'] if q.get('role') != 'inner' and 'geometry' in q]; parts = []
            while w:
                a = w.pop(0); go = True
                while go and np.hypot(*(a[0] - a[-1])) > 1:
                    go = False
                    for i, b in enumerate(w):
                        if np.hypot(*(a[-1] - b[0])) < 1: a = np.vstack([a, b[1:]]); w.pop(i); go = True; break
                        if np.hypot(*(a[-1] - b[-1])) < 1: a = np.vstack([a, b[::-1][1:]]); w.pop(i); go = True; break
                parts.append(a)
            out.append((e.get('tags', {}), parts))
    return out
def boxes():
    import duckdb; q = duckdb.connect().execute(f"SELECT lon, lat, w, d, coalesce(h, 0), coalesce(f, 0) FROM read_parquet('{RAW}/ring/ov_boxes_*.parquet')").fetchnumpy(); k = list(q); return np.stack([X(q[k[0]]), Z(q[k[1]]), q[k[2]], q[k[3]], q[k[4]], q[k[5]]], 1).astype(np.float32)
def ring():
    S = 4; N = 2 * R // S; px = lambda p: [((a + R) / S, (b + R) / S) for a, b in p]; t = time.time(); rng = np.random.default_rng(3)
    B = boxes(); H = np.load(f'{RAW}/ring/heights_4m.npz')['h'].astype(np.float32); built = H > 2.4
    dens = gaussian_filter(built.astype(np.float32), 22); n1, n2, n3 = (zoom(noise(1024, c, s), N / 1024, order=1)[:N, :N] for c, s in ((18, 1), (60, 2), (170, 5)))
    soil, scrub, tree, roof, road = lin('#9c8a70'), lin('#7e7c54'), lin('#4f5d37'), lin('#b4aea3'), lin('#726e67')
    s1 = np.clip(.5 + .5 * n1 - dens * 1.2, 0, 1)[..., None]; img = (soil * (1 - s1) + scrub * s1).astype(np.float32); tr = np.clip((n2 * .6 + n3 * .7 - .25) * 1.6, 0, 1)[..., None] * (.75 - .35 * np.clip(dens * 2, 0, 1))[..., None]; img = img * (1 - tr) + tree * tr
    I = Image.new('L', (N, N)); D = ImageDraw.Draw(I)
    for tg, ps in rings('green'):
        v = 130 if tg.get('leisure') in ('golf_course', 'pitch') or tg.get('landuse') in ('grass', 'recreation_ground') else 220 if tg.get('natural') in ('wood',) or tg.get('landuse') == 'forest' or tg.get('leisure') == 'park' else 90
        for p in ps:
            if len(p) > 2: D.polygon(px(p), fill=v)
    g = np.asarray(I, np.float32) / 255; gm = (g > 0)[..., None] * .8; img = img * (1 - gm) + (lin('#7b8048') * (1 - g[..., None]) + lin('#48572f') * g[..., None]) * gm * np.clip(1 + .16 * n3[..., None], .5, 1.5)
    I = Image.new('L', (N, N)); D = ImageDraw.Draw(I); wd = {'motorway': 30, 'trunk': 26, 'primary': 22, 'secondary': 16, 'tertiary': 11, 'residential': 6, 'unclassified': 7}
    for e in sorted(json.load(open(f'{RAW}/ring/osm_roads.json'))['elements'], key=lambda e: wd.get(e.get('tags', {}).get('highway'), 6)):
        if 'geometry' in e: D.line(px(zip(X([p['lon'] for p in e['geometry']]), Z([p['lat'] for p in e['geometry']]))), fill=255 if wd.get(e['tags'].get('highway'), 6) > 9 else 190, width=max(1, round(wd.get(e['tags'].get('highway'), 6) / S)))
    r = np.asarray(I, np.float32)[..., None] / 255; img = img * (1 - r) + road * r
    # Roofs, each with its own tone, a dark side to the north-west where its shadow falls. Boxes from Overture, holes in the raster from the height model.
    T = np.zeros((N, N, 3), np.float32); M = Image.new('I', (N, N)); D = ImageDraw.Draw(M)
    for k, b in enumerate(B): D.rectangle([(b[0] - b[2] * .42 + R) / S, (b[1] - b[3] * .42 + R) / S, (b[0] + b[2] * .42 + R) / S, (b[1] + b[3] * .42 + R) / S], fill=k + 1)
    id_ = np.asarray(M); has = (id_ > 0) | built; tone = np.concatenate([[.95], rng.normal(1, .24, len(B)).clip(.4, 1.6)])[id_]; kind = np.concatenate([[0], rng.random(len(B))])[id_]
    T[:] = roof; T[kind > .93] = lin('#8f5a45'); T[(kind > .89) & (kind <= .93)] = lin('#6d8296'); T *= tone[..., None]; hs = has[..., None].astype(np.float32); sh = np.roll(np.roll(has, 1, 0), 1, 1) & ~has; img = img * (1 - hs) + T * hs; img[sh] *= .55
    I = Image.new('L', (N, N)); D = ImageDraw.Draw(I)
    for tg, ps in rings('water'):
        for p in ps:
            if len(p) > 2: D.polygon(px(p), fill=255)
    w = np.asarray(I, np.float32) / 255; img = img * (1 - w[..., None]) + np.array([.022, .034, .03]) * w[..., None]
    q = lambda a: a.reshape(N // 2, 2, N // 2, 2, -1).mean((1, 3)); rgba = np.dstack([srgb(q(img)), 1 - q(w[..., None])[..., 0]]); Image.fromarray((rgba * 255).round().clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/ring.webp', quality=66, alpha_quality=60, method=6)
    g, e = ground(); e[::4, ::4].__mul__(100).round().clip(-32768, 32767).astype('<i2').tofile(f'{OUT}/ring.bin'); print('ring', N // 2, os.path.getsize(f'{OUT}/ring.webp') // 1024, 'kB', round(time.time() - t), 's; heights', e.min().round(), e.max().round())
def blocks(keep=9000):
    """Int16 x 6 a box: x, z in metres, y of its foot and height in decimetres, width and depth in decimetres; then a byte pair: tone, kind."""
    B = boxes(); H = np.load(f'{RAW}/ring/heights_4m.npz')['h'].astype(np.float32); out = (np.abs(B[:, 0]) > TX + B[:, 2] / 2 + 6) | (np.abs(B[:, 1]) > TZ + B[:, 3] / 2 + 6); B = B[out & (np.abs(B[:, 0]) < R - 60) & (np.abs(B[:, 1]) < R - 60)]
    at = lambda x, z: H[((z + R) / 4).astype(int).clip(0, 4095), ((x + R) / 4).astype(int).clip(0, 4095)]
    s = np.stack([at(B[:, 0] + dx * B[:, 2], B[:, 1] + dz * B[:, 3]) for dx, dz in ((0, 0), (.25, .25), (-.25, .25), (.25, -.25), (-.25, -.25), (.12, 0), (-.12, 0))]); h = np.percentile(s, 75, axis=0); fill = (s > 3).mean(0)
    tag = np.maximum(B[:, 4], B[:, 5] * 3.3); h = np.where(tag > 3, tag, h); h = np.where((h < 3) & (fill == 0), 4.5, np.maximum(h, 4.)); w, d = B[:, 2] * (.62 + .3 * fill), B[:, 3] * (.62 + .3 * fill)
    # Towers the maps do not have yet: islands of the height raster over 24 m with no box on them.
    M = Image.new('1', (4096, 4096)); D = ImageDraw.Draw(M)
    for b in B: D.rectangle([(b[0] - b[2] / 2 + R) / 4 - 1, (b[1] - b[3] / 2 + R) / 4 - 1, (b[0] + b[2] / 2 + R) / 4 + 1, (b[1] + b[3] / 2 + R) / 4 + 1], fill=1)
    L, n = label((H > 24) & ~np.asarray(M)); add = []
    for k, sl in enumerate(find_objects(L)):
        zz, xx = sl; a = (L[sl] == k + 1); 
        if a.sum() < 14: continue
        # cut big islands into about 40 m pieces, so that a cluster of towers does not become one slab
        for z0 in range(zz.start, zz.stop, 11):
            for x0 in range(xx.start, xx.stop, 11):
                q = L[z0:min(z0 + 11, zz.stop), x0:min(x0 + 11, xx.stop)] == k + 1
                if q.sum() < 12: continue
                c = np.argwhere(q); lo, hi = c.min(0), c.max(0) + 1; hh = np.percentile(H[z0:min(z0 + 11, zz.stop), x0:min(x0 + 11, xx.stop)][q], 80); add.append((-R + (x0 + (lo[1] + hi[1]) / 2) * 4, -R + (z0 + (lo[0] + hi[0]) / 2) * 4, (hi[1] - lo[1]) * 4 * .8, (hi[0] - lo[0]) * 4 * .8, hh))
    A = np.array(add, np.float32).reshape(-1, 5); A = A[(np.abs(A[:, 0]) > TX + 20) | (np.abs(A[:, 1]) > TZ + 20)]; x, z, w, d, h = (np.concatenate([p, q]) for p, q in zip((B[:, 0], B[:, 1], w, d, h), A.T)); h = np.where(h > 30, h * 1.12, h)     # the model flattens tall towers
    dist = np.hypot(np.maximum(np.abs(x) - TX, 0), np.maximum(np.abs(z) - TZ, 0)); score = (h - 2.5) ** 1.35 * np.sqrt(np.minimum(np.maximum(w, d), 90.)) / (dist + 160); o = np.argsort(-score)[:keep]
    g, e = ground(); y = map_coordinates(e, [(z[o] + R) / 32, (x[o] + R) / 32], order=1); r = np.random.default_rng(9); a = np.zeros(len(o), np.dtype([('p', '<i2', 6), ('c', 'u1', 2)])); a['p'] = np.stack([x[o], z[o], (y - 1.5) * 10, (h[o] + 1.5) * 10, w[o].clip(5, 160) * 10, d[o].clip(5, 160) * 10], 1).round().clip(-32768, 32767); a['c'][:, 0] = r.integers(0, 256, len(o)); a['c'][:, 1] = (h[o] > 32) * 1 + (w[o] * d[o] > 1800) * 2
    sec = ((np.arctan2(z[o], x[o]) / (2 * np.pi) + .5) * 16).astype(int).clip(0, 15); s = np.argsort(sec, kind='stable'); open(f'{OUT}/blocks.bin', 'wb').write(np.bincount(sec, minlength=16).astype('<i4').tobytes() + a[s].tobytes())
    print('blocks', len(o), 'from', len(x), 'unmapped towers', len(A), 'over 30 m', int((h[o] > 30).sum()), 'reach', int(dist[o].max()), 'm; size', os.path.getsize(f'{OUT}/blocks.bin') // 1024, 'kB; near edge (400 m)', int((dist[o] < 400).sum()))
if __name__ == '__main__':
    for k in sys.argv[1:] or ['overview', 'ring', 'blocks']: {'overview': overview, 'ring': ring, 'blocks': blocks}[k]()
