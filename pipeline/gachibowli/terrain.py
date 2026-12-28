"""Bare ground of Gachibowli from Copernicus GLO-30, with the sheet of terrain_dem.py: a smooth surface pulled up a tenth as
hard by roofs, crowns and bridge decks as it is pulled down by streets. No laser tracks have been fetched here, so the
heights are those of the radar model alone (its own error: 2 to 4 m, less between neighbours)."""
import math
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sl
import shapely
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates

import terrain_dem as T
from geo import (LAT0, LON0, MX, MZ, NX, NZ, RAW, STEP, TX0, TX1, TZ0, TZ1, Y0_ASL, Clock, Grid, load_osm, save, way_xz)

M, S = T.M, T.S


def radar():
    """The 1 degree tile, sampled on the solver's 16 m grid. Posts lie at the north-west corner of cells of 1/3600 degree."""
    Image.MAX_IMAGE_PIXELS = None
    nx, nz = int((TX1 - TX0 + 2 * M) / S) + 1, int((TZ1 - TZ0 + 2 * M) / S) + 1
    X, Z = np.meshgrid(TX0 - M + np.arange(nx) * S, TZ0 - M + np.arange(nz) * S)
    with Image.open(f'{RAW}/cop30.tif') as im: a = np.asarray(im, np.float32)
    r, c = (18 - (LAT0 - Z / MZ)) * 3600, (LON0 + X / MX - 78) * 3600
    return X, Z, map_coordinates(a, [r, c], order=1) - Y0_ASL


def main():
    c = Clock(); X, Z, z = radar(); nz, nx = z.shape
    to = lambda p: [((a - TX0 + M) / S * 4 + 2, (b - TZ0 + M) / S * 4 + 2) for a, b in p]
    im = Image.new('L', (nx * 4, nz * 4)); D = ImageDraw.Draw(im)
    for e in load_osm('buildings'):
        for g in ([e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e['members'] if m.get('role') == 'outer' and 'geometry' in m]):
            if len(g) > 2: D.polygon(to(way_xz({'geometry': g})), fill=255)
    for e in load_osm('roads'):
        if e['tags'].get('bridge') and e['tags'].get('highway'): D.line(to(way_xz(e)), fill=255, width=6)
    built = gaussian_filter(np.asarray(im).reshape(nz, 4, nx, 4).mean((1, 3)) / 255, 1.0)
    W = T.water_bodies(); wat = Image.new('L', (nx, nz)); D = ImageDraw.Draw(wat)
    for _, g in W:
        for p in getattr(g, 'geoms', [g]): D.polygon([((a - TX0 + M) / S, (b - TZ0 + M) / S) for a, b in p.exterior.coords], fill=1)
    w0 = np.clip(1 - 1.6 * built, .03, 1) * np.where(np.asarray(wat) > 0, .2, 1)
    eye = lambda m: sp.identity(m, format='csr'); d1 = lambda m: sp.diags([-1., 1.], [0, 1], shape=(m - 1, m)); d2 = lambda m: sp.diags([1., -2., 1.], [0, 1, 2], shape=(m - 2, m))
    dens = np.clip(gaussian_filter(built, 3.0) / .22, 0, 1); q = ((13 + 27 * dens * dens * (3 - 2 * dens)) / S) ** 2
    A = [sp.kron(eye(nz), d2(nx)), sp.kron(d2(nz), eye(nx)), math.sqrt(2) * sp.kron(d1(nz), d1(nx))]; w = [q[:, 1:-1], q[1:-1], (q[1:, 1:] + q[:-1, :-1]) / 2]
    L = sp.vstack([sp.diags(v.ravel()) @ a for v, a in zip(w, A)]).tocsr(); Q = (L.T @ L).tocsc(); h = z.copy()
    for _ in range(9):
        r = z - h; k = w0 * np.where(r > 0, 1 / (1 + (r / 1.2) ** 2) * .5 + .05, 1.0); h = sl.spsolve((sp.diags(k.ravel()) + Q).tocsc(), (k * z).ravel()).reshape(nz, nx)
    c(f'sheet fitted, radar minus ground p50 {np.median(z - h):.1f} p95 {np.percentile(z - h, 95):.1f} m, relief {h.min():.0f} to {h.max():.0f}')
    gx, gz = np.meshgrid(TX0 + np.arange(NX) * STEP, TZ0 + np.arange(NZ) * STEP); bare = map_coordinates(h, [(gz - TZ0 + M) / S, (gx - TX0 + M) / S], order=3)
    fine, raw, levels = Grid(h, TX0 - M, TZ0 - M, S), Grid(z, TX0 - M, TZ0 - M, S), []
    for name, g in W:
        rim = np.array([p for q_ in getattr(g, 'geoms', [g]) for p in q_.exterior.segmentize(8).coords])
        if not ((rim[:, 0] > TX0) & (rim[:, 0] < TX1) & (rim[:, 1] > TZ0) & (rim[:, 1] < TZ1)).any(): continue
        x0, z0, x1, z1 = g.bounds; a, b = np.meshgrid(np.arange(x0, x1, 6), np.arange(z0, z1, 6)); k = shapely.contains_xy(g, a, b)
        if not k.any(): continue
        lv, bank = float(np.percentile(raw.at(a[k], b[k]), 25)), float(np.percentile(fine.at(rim[:, 0], rim[:, 1]), 15)); now = T.seen_water(name, g)
        print(f'    {name:26s} area {g.area:8.0f}  water now {now.area / g.area:4.0%}  raw {lv:6.2f}  bank {bank:6.2f}'); levels.append(dict(name=name, y=round(min(lv, bank), 2), raw=lv, bank=bank, poly=now, bed=g))
    water = [v for v in levels if v['poly'].area > 300]
    save('dem', dict(dry=[{**v, 'gone': True} for v in levels if v['poly'].area <= 300], bare=bare.astype(np.float32), sheet=bare.astype(np.float32), raw=raw.at(gx, gz).astype(np.float32), water=water, src='Copernicus GLO-30')); c('saved dem')
