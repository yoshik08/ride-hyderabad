"""Height field, lakes, graph and Red Line viaduct for the Miyapur district.
All geometry here uses the same local metric coordinates as the engine. Source
and estimate notes are in docs/MIYAPUR.md.
"""
import math
from collections import Counter
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, percentile_filter
import shapely
from shapely import LineString, Point, Polygon, box

from geo import (LAT0, LON0, MX, MZ, NX, NZ, PX0, PX1, PZ0, PZ1, RAW, STEP,
                 TX0, TX1, TZ0, TZ1, Y0_ASL, Clock, Grid, cum, ll2xz, load_osm, save, way_xz)
from . import lakes, calvary, depot
from roads_graph import HW, KMH, fillet, norm_name, num, spaced

EXTENT = box(TX0, TZ0, TX1, TZ1)
SCHOOL = 883215528
PARK = 883215530
DEPO = 230593448
MAIN = ('trunk', 'primary', 'secondary', 'tertiary', 'link')


def smooth(a):
    t = np.clip(a, 0, 1)
    return t * t * (3 - 2 * t)


def dem():
    # Remove the bulk of roofs, crowns and stray radar returns before interpolating.
    # GLO-30 posts are at the north-west corner of the 1/3600 degree cells.
    with Image.open(f'{RAW}/cop30.tif') as im:
        col, row = round((LON0 - 78) * 3600), round((18 - LAT0) * 3600)
        a = np.array(im.crop((col-300, row-300, col+301, row+301)), float) - Y0_ASL
    lo = percentile_filter(a, 24, size=5)
    base = gaussian_filter(.28 * np.clip(a, lo-2, lo+2) + .72 * lo, 1.45)
    def height(x, z):
        u = (LON0 - 78 + x / MX) * 3600 - col + 300
        v = (18 - LAT0 + z / MZ) * 3600 - row + 300
        return map_coordinates(base, [v, u], order=3, mode='nearest')
    return height


def hydro(ways):
    x, z = np.meshgrid(TX0 + STEP * np.arange(NX), TZ0 + STEP * np.arange(NZ))
    h = dem()(x, z)
    # Some OSM shorelines just graze the road centre. Keep the whole lane dry.
    road_banks = []
    for way in ways:
        info = way_info(way)
        if info and info['cls'] != 'foot':
            road_banks.append(LineString(way_xz(way)).buffer(.5 * info['w'] + 2.4, quad_segs=3))
    banks = shapely.STRtree(road_banks)
    water = []
    for w in load_osm('land'):
        if w['type'] != 'way' or w.get('tags', {}).get('natural') != 'water':
            continue
        p = Polygon(way_xz(w)).buffer(0)
        if p.area < 500 or not p.intersects(EXTENT):
            continue
        near = banks.query(p, predicate='intersects')
        if len(near): p = max(shapely.get_parts(p.difference(shapely.union_all(banks.geometries[near]))), key=lambda q: q.area)
        # Keep the entire ring for the lake renderer, even beyond the last playable tile.
        x0, z0, x1, z1 = p.bounds
        m = (x > x0 - 65) & (x < x1 + 65) & (z > z0 - 65) & (z < z1 + 65)
        inside = shapely.contains_xy(p, x[m], z[m])
        if not np.any(inside):
            continue
        d = shapely.distance(shapely.points(x[m], z[m]), p.boundary)
        d[inside] *= -1
        y = round(float(np.percentile(h[m][inside], 30)), 2)
        # Narrow beach, then a smooth transition to the terrain. Roads near a
        # bank sit above the waterline. The height grid holds the lake bed.
        t = smooth((d - 3) / 60)
        bed = np.clip(.135 * d, -2.6, .44)
        h[m] = (y + bed) * (1 - t) + np.maximum(y + .25, h[m]) * t
        water.append(dict(poly=p, name=w['tags'].get('name', ''), osm=w['id'], y=y))
    water.sort(key=lambda w: w['osm'] != 271680421)

    # Campus grading. The galleries stand on a common plinth. Change grade
    # outside the four streets so that crosswalks and the boundary have no steps.
    def level(cx, cz, half_x, half_z, margin):
        area = np.maximum(abs(x - cx) - half_x, abs(z - cz) - half_z)
        mix = smooth(area / margin)
        h[:] = mix * h + (1 - mix) * round(float(np.median(h[area < 0])), 2)
    level(552, 152, 77, 87, 75)
    level(1170, -170, 103, 52, 105)
    # Limit isolated DSM steps without flattening the long climb to the metro.
    for _ in range(14):
        steep = np.hypot(*np.gradient(h)) / STEP
        h = h + smooth((steep - .084) / .04) * (gaussian_filter(h, 1.35) - h)
    lakes.grade(x, z, h)
    calvary.grade(x,z,h)
    depot.grade(x,z,h)
    h = np.rint(h * 100).astype('<i2')
    return h, water


def way_info(w):
    # Internal workshop aisles crossing the sidings do not connect to
    # the public driving network.
    if w['id'] in (822434151,1178119433,1178131293): return None
    t = w['tags']
    hw = t.get('highway')
    if (hw not in HW and hw != 'trunk_link') or t.get('area') == 'yes' or t.get('tunnel') == 'yes':
        return None
    if hw in ('steps', 'path', 'footway') and (t.get('bridge') or t.get('layer') or hw == 'steps'):
        return None  # platforms and stairs are parts of the station model
    if t.get('access') in ('no', 'private') or t.get('service') == 'driveway':
        return None
    cls = HW[hw] if hw != 'trunk_link' else 'link'
    rab = t.get('junction') == 'roundabout'
    one = t.get('oneway') in ('yes', '1', '-1') or rab
    lanes = int(num(t.get('lanes')) or (1 if cls in ('link','service','foot') or one and cls != 'primary' else 2))
    # Width describes a *single* carriageway. An OSM centreline stands in
    # for a pair of opposing lanes only when the way is two-way.
    widths = {'trunk': 10.3, 'primary': 7.6, 'secondary': 7, 'tertiary': 6.6,
              'link': 5.6, 'residential': 5.6, 'service': 4.4, 'foot': 1.8}
    width = num(t.get('width')) or widths[cls]
    if cls == 'trunk' and not one: width = max(width, 12)
    if hw == 'track': width = 3.6
    if w['id'] in (213155348, 213155383): width = 6.6
    name = norm_name(t.get('name'))
    if t.get('ref') == 'NH65' or cls == 'trunk': name = 'Mumbai Highway · NH 65'
    if name.startswith('Gachibowli - Miyapur'): name = 'Gachibowli–Miyapur Road'
    s = t.get('surface', '')
    surf = 'dirt' if hw == 'track' or s in ('ground', 'unpaved', 'dirt') else 'concrete' if s in ('concrete', 'paving_stones', 'concrete:plates') else 'asphalt'
    return dict(cls=cls, name=name, w=round(min(max(width, 1.2), 16), 1),
                oneway=one, lanes=lanes, layer=0, bridge=False, steps=False,
                tunnel=False, emb=False, out=False, surf=surf, rab=rab,
                kmh=int(num(t.get('maxspeed')) or KMH[cls]), ways=[w['id']])


def roads(ways, g):
    nodes = load_osm('nodes')
    coords = lambda e: tuple(float(i) for i in ll2xz(e['lat'], e['lon']))
    signals = [coords(w) for w in nodes if w['tags'].get('highway') == 'traffic_signals']
    crossings = [coords(w) for w in nodes if w['tags'].get('highway') == 'crossing']
    # Clip first, retaining junction vertices. Split only at junctions and way
    # ends, not at each bend. Endpoints are keyed on matching map coordinates.
    lines, shared = [], Counter()
    for w in ways:
        info = way_info(w)
        if not info: continue
        p = way_xz(w)
        if w['tags'].get('oneway') == '-1': p = p[::-1]
        shape = LineString(p)
        if not shape.intersects(EXTENT): continue
        clipped = shape if EXTENT.covers(shape) else shape.intersection(EXTENT)
        for piece in shapely.get_parts(clipped):
            if piece.length < .5: continue
            path = shapely.remove_repeated_points(piece, tolerance=.05)
            xy = [tuple(q) for q in np.round(np.asarray(path.coords), 3)]
            lines.append((xy, info))
            shared.update(xy)
    vertices, graph, edges, seen = {}, [], [], set()
    def node(xz):
        if xz not in vertices:
            vertices[xz] = len(graph)
            x,z = map(float, xz)
            flag = 0 if PX0 < x < PX1 and PZ0 < z < PZ1 else 8
            if any(math.hypot(x-a, z-b) < 3.2 for a,b in signals): flag |= 1
            graph.append([x, z, flag])
        return vertices[xz]
    degrees = Counter()
    for path, info in lines:
        if len(path) < 2: continue
        cuts = [0] + [i for i in range(1, len(path)-1) if shared[path[i]] > 1] + [len(path)-1]
        cuts += [(a+b)//2 for a,b in zip(cuts,cuts[1:]) if path[a] == path[b] and b-a > 1]
        cuts.sort()
        for i,j in zip(cuts,cuts[1:]):
            p = np.array(path[i:j+1])
            if np.hypot(*(p[-1]-p[0])) < .25: continue
            a,b = node(path[i]), node(path[j])
            key = (min(a,b), max(a,b), round(cum(p)[-1], 1))
            if key in seen: continue
            seen.add(key)
            p = spaced(fillet(p, 11 if info['cls'] in MAIN else 5, .65), .55, 7)
            edges.append(dict(**info, p=p, y=g.at(*p.T), a=a, b=b))
            degrees.update((a,b))
            if info['rab']: graph[a][2] |= 2; graph[b][2] |= 2
    for i, v in enumerate(graph):
        if degrees[i] == 1: v[2] |= 4

    # Signals are mapped at stop lines rather than at graph junctions.
    for x,z in signals:
        for i, (u,v,_) in enumerate(graph):
            if degrees[i] >= 3 and math.hypot(x-u, z-v) < 23: graph[i][2] |= 1

    # Hand-placed traffic calming on the public sides of MDAV. The chosen
    # positions are level and at least a car length from each junction.
    def nearest(x,z):
        q = Point(x,z)
        index = min(range(len(edges)), key=lambda i: LineString(edges[i]['p']).distance(q))
        l = LineString(edges[index]['p'])
        s = l.project(q)
        assert l.distance(q) < 2 and 5 < s < l.length-5, (x, z, s, l.length)
        return index, s
    school_crossings = [nearest(614.8,142.73), nearest(606.6,158), nearest(609,197), nearest(597,210)]
    school_approaches = [nearest(605,131), nearest(611,236), nearest(577,211)]
    return dict(nodes=graph, edges=edges, crossings=crossings,
                school_crossings=school_crossings, school_approaches=school_approaches)


def rail(ways, g):
    # Average the two tracks into a single viaduct centre. The eastern end
    # continues beyond the tile edge to let a departing train disappear.
    tracks = {w['id']: way_xz(w) for w in ways if w.get('tags',{}).get('railway') == 'subway'}
    west = tracks[436410992][::-1].copy()
    west[:, 1] += 2.16
    east = tracks[1178126883].copy()
    east = east[east[:, 0] < 2200]
    east[:, 1] -= 2.16
    p = spaced(fillet(np.vstack([west,east]), 60, 1), 2, 6)
    # Constant through the station, then ease into each grade. Viaduct rail
    # height is an estimate, with clearance above both carriageways.
    x,z = p.T
    y = gaussian_filter(g.at(x,z), 10) + 13.7
    t = smooth((abs(x-1170)-90)/110)
    y = y*t + (1-t)*(g.at(1170, -170)+13.7)
    return dict(kind='metro', name='Miyapur Red Line', level=2, w=9.4, p=p,
                y=y, fill=[], cover=[], i=None, e=None)


def main():
    clock = Clock()
    ways = load_osm('roads')
    h, water = hydro(ways)
    g = Grid(h / 100)
    clock(f'{len(water)} lakes, relief {h.min()/100} to {h.max()/100} m')
    network = roads(ways,g)
    edges = network['edges']
    km = sum(cum(e['p'])[-1] for e in edges if e['cls'] != 'foot') / 1000
    clock(f"{len(network['nodes'])} nodes, {len(edges)} edges, {km:.1f} road km")
    main_track = rail(ways,g)
    save('level', dict(**network,h=h,water=water,decks=[main_track,depot.fit(ways,g,main_track)]))
