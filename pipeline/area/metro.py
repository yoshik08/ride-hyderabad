"""The viaducts of the Hyderabad Metro through an area, out of the two tracks that OpenStreetMap has. Adds decks to decks.json, so run it after `tables`.
guess: the height. The girder lies at least 9.5 m above the street (as at HITEC City) and 6.5 m above any flyover it crosses, and never climbs by more than 3 in 100."""
import json
import numpy as np
import shapely
from geo import DISTRICT, TX0, TX1, TZ0, TZ1, WORLD, Grid, load_osm, resample, way_xz

STREET, OVER, GRADE, STEP = 9.5, 6.5, .03, 5.0


def main():
    H = json.load(open(f'{WORLD}/height.json')); raw = open(f'{WORLD}/height.bin', 'rb').read()
    if raw[:2] == b'\x1f\x8b':
        import gzip; raw = gzip.decompress(raw)
    G = Grid(np.frombuffer(raw, '<i2').reshape(H['nz'], H['nx']) / 100, H['x0'], H['z0'], H['step'])
    decks = [d for d in json.load(open(f'{WORLD}/decks.json', encoding='utf8')) if d['kind'] != 'metro']; rim = shapely.box(TX0 + 1, TZ0 + 1, TX1 - 1, TZ1 - 1); out = []
    lines = {}
    for e in load_osm('roads'):
        t = e.get('tags', {})
        if t.get('railway') == 'subway' and t.get('bridge') and 'Metro Line' in t.get('name', ''): lines.setdefault(t['name'], []).append(shapely.LineString(way_xz(e)))
    for name, ways in lines.items():
        parts = shapely.line_merge(shapely.MultiLineString(ways)) if len(ways) > 1 else ways[0]; parts = sorted(getattr(parts, 'geoms', [parts]), key=lambda q: -q.length)
        p = resample(np.array(parts[0].coords), STEP); near, d = p.copy(), np.full(len(p), 99.)      # two tracks: the line lies in the middle between them
        for w in ways:
            q = shapely.get_coordinates(shapely.line_interpolate_point(w, shapely.line_locate_point(w, shapely.points(p)))); e = np.hypot(*(q - p).T); on = (e > 1.5) & (e < 9) & (e < d); near[on], d[on] = q[on], e[on]
        two = d < 9; print(' ', name, 'second track beside %.0f %% of it, %.1f m away' % (two.mean() * 100, np.median(d[two]) if two.any() else 0)); off = np.where(two[:, None], (near - p) / 2, 0)
        p = p + np.stack([np.convolve(np.pad(off[:, k], 6, 'edge'), np.ones(13) / 13, 'valid') for k in (0, 1)], 1)
        for piece in getattr(q := shapely.intersection(shapely.LineString(p), rim), 'geoms', [q]):
            if piece.length < 60: continue
            p = resample(np.array(piece.coords), STEP); n = len(p); s = np.arange(n) * piece.length / (n - 1); need = G.at(p[:, 0], p[:, 1]) + STREET
            for d in decks:
                if d['kind'] == 'underpass' or d['level'] < 0: continue
                q = np.array(d['pts']); l = shapely.LineString(q[:, [0, 2]]); D = shapely.distance(shapely.points(p), l); hit = D < d['w'] / 2 + 5
                if hit.any(): need[hit] = np.maximum(need[hit], q[:, 1].max() + OVER if d['kind'] != 'foot' else need[hit])
            y = np.array([(need - GRADE * np.abs(s - a)).max() for a in s]); k = np.exp(-.5 * (np.arange(-16, 17) / 7) ** 2); k /= k.sum(); soft = np.convolve(np.pad(y, 16, 'edge'), k, 'valid'); y = soft + max(0, (need - soft).max() * .5)
            ident = f"{DISTRICT}-{'red' if '(red)' in name else 'blue'}-line-{len(out) + 1}"
            out.append(dict(id=ident, kind='metro', name='Hyderabad Metro ' + ('Red' if '(red)' in name else 'Blue') + ' Line', pts=[[round(float(a), 2), round(float(h), 3), round(float(b), 2)] for (a, b), h in zip(p, y)], w=9.4, thick=2.1, rail='parapet', walk=[0, 0], level=2, surf=20))
            print(' ', ident, round(piece.length), 'm, above the ground', *(round(float(v), 1) for v in np.percentile(y - G.at(p[:, 0], p[:, 1]), [0, 50, 100])))
    json.dump(decks + out, open(f'{WORLD}/decks.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
