"""The stages of the main city know single places of HITEC City: photographed kerbs, measured pits, the cable bridge. None of
that lies in Gachibowli, and most of it is written in metres from another origin. Here each of these places is switched off, so
that the stages run on what the map alone says. One line each: what is replaced, and by what."""
from pathlib import Path
import numpy as np
import shapely.ops
from shapely import LineString, Point, Polygon, box, union_all

NONE = Polygon()
"""The main city adds a pond of its own to the mapped water; here one far outside the map, taken out again after the stage."""
FAR = dict(name='', y=0., poly=box(1e5, 1e5, 1e5 + 9, 1e5 + 9), bed=box(1e5, 1e5, 1e5 + 9, 1e5 + 9))


def quiet(*names, module, value):
    for n in names: setattr(module, n, value)


# Where a pair of one-way carriageways leaves the map, nobody could come back, and the navigation would shut everything behind the last side road
# (all the restaurants of Indira Nagar). Riders turn round at these ends: (OSM node on the way out, node on the way in).
# Under the Gachibowli flyover that is so in the street too; the other two are ours (guess).
TURNS = [(4733451022, 7732972088, 'Old Bombay Road, under the flyover'), (1692848821, 1692848809, 'DLF Road, east end'), (701231132, 2220898595, 'ISB Road, south end')]


def with_turns(load):
    def osm(name):
        E = load(name)
        if name != 'roads': return E
        at = {n: g for e in E for n, g in zip(e.get('nodes', []), e.get('geometry', []))}
        return E + [dict(type='way', id=-101 - i, nodes=[a, b], geometry=[at[a], at[b]], tags=dict(highway='primary_link', oneway='yes', lanes='1', surface='asphalt')) for i, (a, b, _) in enumerate(TURNS)]
    return osm


def spread(E, pos, c, name='PJR Flyover', wide=9.2, apart=10.0):
    """The two directions of this flyover are drawn 5 to 8 m apart on the map, but each deck was made 10.8 m wide:
    their parapets stood in each other's lanes. Now 9.2 m, three narrow lanes (guess), and moved apart evenly where that is still too close."""
    own = [e for e in E if e['name'] == name]; north = [e for e in own if e['p'][0][1] > e['p'][-1][1]]; south = [e for e in own if e not in north]
    if not north or not south: return
    was = {id(e): e['p'].copy() for e in own}; most = 0.
    for e in own: e['w'] = wide
    for mine, other in ((north, south), (south, north)):
        line = union_all([LineString(was[id(e)]) for e in other])
        for e in mine:
            for k, q in enumerate(was[id(e)]):
                near = line.interpolate(line.project(Point(q))) if line.geom_type == 'LineString' else shapely.ops.nearest_points(line, Point(q))[0]; v = q - np.array([near.x, near.y]); d = np.hypot(*v)
                if .5 < d < apart: e['p'][k] = q + v / d * (apart - d) / 2; most = max(most, (apart - d) / 2)
            pos[e['a']], pos[e['b']] = e['p'][0], e['p'][-1]
    c(name, 'moved apart, at most', round(most, 1), 'm')


def beside(E, c):
    """The slip road that climbs beside the PJR Flyover keeps one lane, clear of the parapet."""
    deck = union_all([LineString(e['p']) for e in E if e['name'] == 'PJR Flyover' and e['bridge']]); n = 0
    for e in E:
        if e['name'] == 'Outer Ring Road' and not e['bridge'] and e['w'] > 5 and 0 < LineString(e['p']).distance(deck) < e['w'] / 2 + 5: e['w'], e['lanes'] = 5.0, 1; n += 1
    c('slip roads narrowed beside the PJR Flyover:', n)


def apply():
    import ground_inorbit as I, ground_kcroad as K, ground_mindspace as M, ground_pits as P, ground_podium as O, ground_sattva as S
    import ground_polys as G, roads_graph as R, roads_local as L, roads_profile as H
    nothing = lambda *a, **k: 0
    # roads_graph
    R.load_osm = with_turns(R.load_osm)
    quiet('stations', module=L, value=nothing); L.SIGNALS = []; L.fix = spread; L.after = beside
    R.podium_lane = nothing
    quiet('mall_lanes', 'carriageways', 'mouth', 'lanes', module=S, value=nothing)
    M.roads = nothing; quiet('roads', 'after', module=K, value=nothing)
    # roads_profile
    S.level = lambda bare: (bare, None); M.circle = M.dig = K.level = lambda bare: bare; O.lower = lambda bare, E: (bare, 0.)
    I.hold = M.hold = K.hold = nothing
    import terrain_laser; K.known = lambda E: []; terrain_laser.on_roads = lambda E, bare, deck: []      # laser tracks of the other district
    M.pond = lambda: dict(FAR)
    H.name_lake_crossing = lambda E, nodes: E; H.survey = lambda: []; I.pins = lambda p: []; H.tube = lambda p: False; H.STATION_BRIDGE = {}
    quiet('station_stairs', 'meet_bridge', 'metro', module=H, value=nothing); P.final = lambda hi, E, is_deck: hi
    # ground_polys, ground_paint
    K.surfaces = lambda: ([], []); I.surfaces = S.surfaces_ = lambda: ([], []); S.mall_ground = lambda: (NONE, NONE)
    G.capitaland = lambda: ([], NONE, NONE); G.capitaland_walk = lambda paved: []
    M.pavement = M.paved = lambda: []; M.park = lambda: NONE; M.PIT = NONE; I.BANK = NONE; I.FRONT_WAY = -1
    K.no_zebra = lambda n: False


def buildings():
    """The whole buildings stage of the main city, with this district's own facts (data/dossier/gachibowli-buildings.json)."""
    import bake_buildings as B, buildings_lib as lib
    B.landmark_ids = lambda: {}               # the facts files say which building a model stands in for; here the dossier does
    lib.outlines = lambda R, bs, log: []      # traced by hand from the height raster, in the other district
    B.main()
    for f in Path(B.OUT).glob('t_*.json'): f.unlink()          # the game reads all.json


def heights():
    """The stage of road and ground heights, without the pond that is not there."""
    import geo, roads_profile
    roads_profile.main(); L = geo.load('level'); L['water'] = [w for w in L['water'] if w['poly'].bounds[0] < 9e4]; geo.save('level', L)
