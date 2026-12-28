"""Partition road, kerb, compound, park and lake surfaces before triangulation."""
from collections import defaultdict
import numpy as np
from shapely import LineString, Polygon, box

from geo import Clock, load, load_osm, way_xz
from ground_polys import U, add, cap, cut, flat, save_network
from .level import EXTENT, SCHOOL, PARK, DEPO, MAIN
from . import park, civic, junction, cinemas, lakes, calvary, depot


# Kept in one place so the planted rows follow the gaps in the paving.
GARDENS = [(1083,1089),(1105,1135),(1153,1163),(1177,1193),(1208,1237),(1251,1259)]
PLANTERS = [(float(x),z) for z,x0,x1,step in [(-212.1,1071,1253,8.25),(-129.1,1110,1247,9.4)]
            for x in np.arange(x0,x1,step)]


def road_key(e):
    if e['cls'] == 'foot': return 'path'
    if e['surf'] in ('dirt', 'concrete'): return e['surf']
    return 'asphalt' if e['cls'] in MAIN else 'asphalt_old'


def grounds():
    parks, plots = {}, defaultdict(list)
    for w in load_osm('land') + load_osm('lines'):
        if w['type'] != 'way' or len(w.get('geometry', [])) < 4:
            continue
        t = w.get('tags', {})
        p = Polygon(way_xz(w)).buffer(0)
        if not p.intersects(EXTENT) or p.area < 5: continue
        if w['id'] == SCHOOL:
            plots['school'].append(p)
        elif w['id'] == DEPO: plots['ballast'].append(p)
        elif t.get('leisure') in ('park', 'garden', 'pitch', 'playground') or t.get('landuse') in ('grass', 'recreation_ground', 'plant_nursery'):
            parks[w['id']] = p
        elif t.get('landuse') in ('retail', 'commercial', 'industrial') or t.get('amenity') in ('parking', 'school', 'college', 'hospital', 'place_of_worship'):
            plots['plaza'].append(p)
        elif t.get('natural') in ('grassland', 'wood', 'scrub'):
            plots['scrub'].append(p)
        elif t.get('landuse') == 'construction': plots['soil'].append(p)
    return parks, plots


def main():
    c = Clock()
    l = load('level')
    paved = defaultdict(list)
    footpaths, dividers = [], []
    for e in l['edges']:
        line, half = LineString(e['p']), e['w'] / 2
        paved[road_key(e)].append(line.buffer(half, quad_segs=3))
        # Opposing one-way roads in left-hand traffic share their right side.
        if e['oneway'] and e['cls'] in ('trunk', 'primary', 'secondary'):
            dividers.append(line.buffer(half + 10, single_sided=True, quad_segs=3))
        if e['cls'] in MAIN or e['ways'][0] in (213155348,213155383,213155654,213156330):
            footpaths.append(line.buffer(half + (2.15 if e['cls'] in MAIN else 1.35), quad_segs=3))

    out, done = [], Polygon()
    def layer(key, geom):
        nonlocal done
        if geom.is_empty: return
        area = cut(cap(geom, EXTENT), done)
        if area.is_empty: return
        out.extend((key, p) for p in flat(area))
        done = add(done, area)
    for k in ('asphalt','asphalt_old','concrete','dirt','path'):
        layer(k, U(paved[k]))
    roads = done
    c('carriageways and colony lanes', round(done.area), 'm²')

    # Limit raised islands to the gap BETWEEN two opposing carriageways. A
    # single-sided buffer alone could leave a wall across a side-street mouth.
    major = U(paved['asphalt'])
    envelope = major.buffer(5.1, quad_segs=3).buffer(-5.1, quad_segs=3)
    islands = cut(cap(envelope, U(dividers)), roads)
    islands = islands.buffer(-.34, quad_segs=2).buffer(.34, quad_segs=2)
    islands = U(p for p in flat(islands) if p.area > 5)
    layer('median', islands.buffer(-.24, quad_segs=2))
    layer('kerb_yb', islands)
    paths = cut(U(footpaths), done)
    layer('kerb_bw', cap(paths, roads.buffer(.18, quad_segs=2)))
    beds = [box(a,z-.68,b,z+.68) for a,b in GARDENS for z in [-193.36,-153.31]]
    pits = [box(x-.8,z-.8,x+.8,z+.8) for x,z in PLANTERS]
    green = U(beds+pits)
    layer('grass', green)
    layer('path', green.buffer(.16,join_style='mitre'))
    layer('footpath', paths)
    c('medians, kerbs and walks')

    parks, plots = grounds()
    campus = plots['school'][0]
    layer('path', campus.difference(campus.buffer(-2.3,join_style='mitre')))
    # Pale paving under the galleries and the aprons, red earth in the playground.
    outline = next(Polygon(way_xz(w)) for w in load_osm('buildings') if w['id'] == 355685771)
    layer('plaza', cap(campus, outline.buffer(1.95, join_style='mitre')))
    layer('soil', campus)
    water = U(w['poly'] for w in l['water'])
    layer('water', water)
    lakes.grounds(layer)
    calvary.grounds(layer)
    depot.grounds(layer)
    layer('soil', water.buffer(2.1, quad_segs=3))
    layer('scrub', water.buffer(7.8, quad_segs=3))
    park.grounds(layer)
    civic.grounds(layer)
    junction.grounds(layer)
    cinemas.grounds(layer)
    for wid, p in parks.items():
        if wid == PARK: continue
        if 650 < p.area < 24000 and p.buffer(-6).area > 200:
            ring = p.buffer(-2.7, quad_segs=3)
            plots['path'].append(ring.boundary.buffer(1.05, quad_segs=3))
    layer('path', U(plots['path']))
    layer('grass', U(parks.values()))
    layer('shoulder', roads.buffer(1.1, quad_segs=2))
    for key in ('ballast','plaza','soil','scrub'):
        layer(key, U(plots[key]))
    # Paved metro forecourt and the colony's main shopping strip.
    layer('plaza', U([box(1070, -255, 1257, -115), box(-140,-167,385,-118)]))
    out.extend(('plot', p) for p in flat(cut(EXTENT, done)))
    error = sum(p.area for _,p in out) - EXTENT.area
    c(f'{len(out)} polygons, net overlap {error:.2f} m²')
    if abs(error) > 10: raise ValueError('Overlapping or missing surfaces')
    save_network(out, l['decks'], np.empty((0,4)), [], c)
