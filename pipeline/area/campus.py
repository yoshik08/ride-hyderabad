"""Compound walls of the large grounds: their mapped outline, moved behind the footpath where a public road runs along it, open where any road goes through.
Writes src/districts/gachibowli/landmarks/campus-walls/walls.json. What each wall is made of was read from Google Street View, February to November 2026; where no picture shows it, it is plain plaster (guess)."""
import json
from pathlib import Path
import numpy as np
from shapely import LineString, Polygon, union_all
from shapely.geometry import MultiLineString
from shapely.ops import linemerge
import geo

GROUNDS = {55826824: ('infosys-wall', 'brick'), 31355320: ('iiit-wall', 'slabs'), 118535509: ('tcs-wall', 'plaster'), 116098923: ('dlf-fence', 'rail'), 874004435: ('sports-wall', 'plaster'), 187918702: ('academy-wall', 'plaster'),
           1303451263: ('shanti-wall', 'plaster'), 159299915: ('isb-wall', 'plaster'), 159299918: ('microsoft-wall', 'brick'), 277804473: ('university-wall', 'slabs'), 873970361: ('jnibf-wall', 'painted')}
OUT = Path(geo.ROOT, 'src/districts/gachibowli/landmarks/campus-walls/walls.json')


def main():
    E = json.loads(Path(geo.WORLD, 'roads.json').read_text(encoding='utf8'))['edges']; line = lambda e: LineString([(p[0], p[2]) for p in e['pts']])
    low = [e for e in E if not e['bridge'] and not e['tunnel']]
    public = union_all([line(e).buffer(e['w'] / 2 + 3.7) for e in low if e['cls'] not in ('service', 'foot')]); gates = union_all([line(e).buffer(max(2.2, e['w'] / 2) + 1.4, cap_style='flat') for e in low if e['cls'] != 'foot'] + [line(e).buffer(1.6) for e in low if e['cls'] == 'foot'])
    houses = union_all([Polygon(b['p']).buffer(1.2) for b in json.loads(Path(geo.WORLD, 'buildings/all.json').read_text(encoding='utf8'))]); water = union_all([w['poly'].buffer(1) for w in geo.load('level')['water']])
    from shapely import box
    play = box(-1206, -1206, 1206, 1206); rows = {}
    for n in ('land', 'lines'):
        for e in geo.load_osm(n):
            if e['id'] in GROUNDS and e['type'] == 'way': rows[e['id']] = Polygon(geo.way_xz(e)).buffer(0)
    out, total = [], 0
    for i, (name, kind) in GROUNDS.items():
        if i not in rows: print('  missing', name); continue
        a = rows[i].difference(public); a = max(getattr(a, 'geoms', [a]), key=lambda g: g.area); a = a.buffer(-2).buffer(2).simplify(.6)
        l = a.exterior.intersection(play).difference(union_all([gates, houses, water])); l = linemerge(l) if l.geom_type == 'MultiLineString' else l
        lines = [np.round(np.asarray(g.coords), 1).tolist() for g in getattr(l, 'geoms', [l]) if g.geom_type == 'LineString' and g.length > 4]; total += sum(LineString(q).length for q in lines)
        if lines: out.append(dict(id=name, kind=kind, lines=lines)); print(f'  {name}: {len(lines)} pieces, {sum(LineString(q).length for q in lines):.0f} m')
    OUT.parent.mkdir(parents=True, exist_ok=True); OUT.write_text(json.dumps(out, separators=(',', ':')), encoding='utf8'); print(f'  {total / 1000:.1f} km of walls')
