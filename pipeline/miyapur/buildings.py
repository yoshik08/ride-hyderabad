"""District architecture from open footprints and height observations.

Shares style palettes, front detection, shop placement and size conventions with
the original city. District-specific estimates are made here rather than applying
another neighbourhood's offices and landmark overrides to Matrusri Nagar.
"""
from collections import Counter
import json
import os
import random
import zlib
from miyapur import calvary, depot

import numpy as np
import shapely
from shapely import Polygon, box

import bake_buildings as city
import buildings_lib as lib
from . import cinemas, skyline
from geo import ROOT, WORLD, Grid, load, load_osm, way_xz
from .level import EXTENT, SCHOOL
from .surfaces import grounds

MDAV = 'w355685771'
MRWA = 'w883665247'
BOOTH = 'vf71f50c0ca'


def footprints(roads, water):
    keep = {MDAV, MRWA}
    bs = lib.load(keep, city.log)
    bounds = EXTENT.buffer(45)
    bs = [b for b in bs if bounds.intersects(b['poly']) and (b['src'] == 'osm' or b.get('conf', 1) >= .62)]
    bs.sort(key=lambda b: b['id'])
    parks, plots = grounds()
    # The station kit owns its platform, overhead walkways and exits. The
    # school landmark owns the playground, including the parked school buses.
    restricted = [box(1087,-196,1252,-143), plots['school'][0], *[w['poly'] for w in water]]
    restricted.extend(p for p in parks.values() if p.area > 80)
    restricted = shapely.union_all(restricted)
    shapely.prepare(restricted)
    bs = [b for b in bs if b['id'] in keep or calvary.free(b) and not restricted.contains(b['poly'].representative_point())]
    bs = skyline.split(cinemas.repair(lib.merge(bs, keep, city.log)))
    # Every visible building, including large outlines that straddle lanes,
    # must clear every rideable carriageway. Keep viable pieces on either side.
    corridors = shapely.STRtree([r[0].buffer(r[1] + (.82 if r[2] in ('primary','trunk') else .43), quad_segs=3) for r in roads])
    footprints = []
    for b in bs:
        p = b['poly']
        ix = corridors.query(p, predicate='intersects')
        if len(ix):
            p = p.difference(shapely.union_all(corridors.geometries[ix]))
        parts = sorted(lib.polys(p), key=lambda q: -q.area)
        for n, q in enumerate(parts[:3]):
            if n and q.area < 100: continue
            q = lib.tidy(q, .18)
            if q is None or q.area < 15: continue
            q = lib.on_grid(q)
            if q is None or not q.is_valid: continue
            if q.area < 30 and lib.width(q) < 2.75: continue
            footprints.append(dict(b, poly=q, id=b['id']+('.part'+str(n) if n else ''), dos={}))
    assert sum(b['id'] == MDAV for b in footprints) == 1
    return footprints


def choose(b, rng, h):
    # guess: unmapped uses and colours, based on plot, frontage and height.
    area = b['poly'].area
    t = b['tags']
    kind = b.get('kind')
    use, style = city.of_tags(t, area)
    if style: return use, style
    if kind == 'school': return 'school', 'institute'
    if kind == 'hospital': return 'hospital', 'hospital'
    if kind == 'worship:hindu': return 'worship', 'temple'
    if kind == 'worship:muslim': return 'worship', 'mosque'
    if use == 'industrial' or t.get('building') == 'warehouse': return 'industrial', 'tin_shed'
    if area < 36 and h < 6 and not b['named']: return 'shed', 'tin_shed'
    if use == 'office' or area > 650 and b['front'] == 'main' and use != 'apartments':
        return 'office', 'office_small' if h < 22 else rng.choice(['it_acp_ribbon','it_beige','it_glass_blue'])
    if use == 'apartments' and h > 24: return 'apartments', 'apt_tower'
    if use == 'shop' or b['named'] or b['pl'] or (b['front'] in ('main', 'mid') and rng.random() < .71):
        return 'shop', 'mixed_shop'
    if h > 25 or area > 750 and h > 17: return 'apartments', 'apt_tower'
    if h > 10 or use == 'apartments' or area > 200: return 'apartments', 'apt_balcony'
    if b['front'] == 'lane' and area > 68 and rng.random() < .065:
        return 'shop', 'mixed_shop'
    return 'house', 'villa' if area > 118 and rng.random() < .25 else 'house'


def make(b, styles, raster, g):
    seed = zlib.crc32(b['id'].encode()) & 65535
    rng = random.Random(seed)
    city.base(b,g)
    if b['id'] == MDAV:
        b['dos'] = dict(lm='mdav', name='Matrusri DAV Public School')
        return city.emit(b, styles, 'institute', 'school', seed, rng, 11, 3, 'dossier')
    # Interpreted frontages on the two real footprints framing the first view.
    if b['id'] == 'v746ae49200':
        b['dos'] = dict(lm='school-lane')
        return city.emit(b, styles, 'mixed_shop', 'shop', seed, rng, 4, 1, 'guess')
    if b['id'] == 'v3c6806565e':
        b['dos'] = dict(lm='school-lane')
        return city.emit(b, styles, 'apt_balcony', 'apartments', seed, rng, 15.1, 5, 'raster')
    if b['id'] == 'gCineTown':
        b['dos'] = dict(lm='cine-town', name='Cine Town & Miraj Cinemas')
        return city.emit(b, styles, 'office_small', 'mall', seed, rng, 12, 2, 'raster')
    if b['id'] == 'gCineSouth':
        return city.emit(b, styles, 'mixed_shop', 'shop', seed, rng, 18.5, 5, 'raster')
    if b['id'] == 'w355958976':
        b['dos'] = dict(lm='sai-ranga', name='Sai Ranga')
        return city.emit(b, styles, 'institute', 'mall', seed, rng, 16.4, 3, 'raster')
    if b['id'] in ('w844903211','w844903212'):
        main = b['id']=='w844903211'
        b['dos'] = dict(lm='calvary', name=b['tags']['name'])
        return city.emit(b, styles, 'institute', 'worship', seed, rng, 14 if main else 11.3, 2, 'raster')
    if b['id'] in ('w416973471','w844903210','w416973451'):
        return city.emit(b, styles, 'office_small', 'office', seed, rng, 5.1, 1, 'guess')
    if b['id'] in depot.BUILDINGS:
        b['dos'] = dict(lm='metro-yard', name='Miyapur Metro Rail Depot')
        return city.emit(b, styles, 'tin_shed', 'industrial', seed, rng, 9.82, 1, 'guess')
    if b['id'] == BOOTH:
        # OSM identifies this tiny structure as a traffic police outpost.
        b['dos'] = dict(lm='miyapur-x', name='Miyapur Traffic Police')
        return city.emit(b, styles, 'office_small', 'office', seed, rng, 4.6, 1, 'guess')
    if b['id'] == MRWA:
        # The small place of worship is a separate feature in the courtyard.
        b['dos'] = dict(lm='mrwa', name='MRWA Community Center')
        return city.emit(b, styles, 'institute', 'office', seed, rng, 6.6, 1, 'guess')
    t = b['tags']
    tag = lib.num(t.get('height'))
    lv = city.tag_levels(t)
    reading = raster.under(b['poly'])
    h = 0
    if tag and 2.5 < tag < 180:
        h,src = tag,'tag'
    elif lv:
        h,src = 3.15 * lv + .95,'tag'
    elif b.get('ovh') and b['ovh'] > 2.5:
        h,src = b['ovh'],'overture'
    elif reading and reading[3] > .38 and reading[1] > 2.5:
        h,src = reading[1],'raster'
    else:
        # guess: small houses are one to three floors, large newer blocks
        # four to six. Lower estimates are used in unmapped service yards.
        area = b['poly'].area
        h = rng.choice([4,7,10]) if area < 108 else rng.choice([10,13,16,19])
        src = 'guess'
    use, style = choose(b,rng,h)
    s = styles[style]
    if src == 'tag' and lv and not tag: h = city.height_of(lv, s)
    if style in ('canopy','tin_shed'): h, lv = min(max(h, 3.1), 10.5), 1
    if style == 'temple' and src == 'guess': h = 6.4
    h = max(s['groundH'] + s['parapet'], h)
    lv = lv or city.storeys(h,s)
    return city.emit(b, styles, style, use, seed, rng, h, lv, src)


def main():
    level = load('level')
    g = Grid(level['h']/100)
    roads, _ = lib.roads()
    raster = lib.Raster()
    with open(f'{ROOT}/src/build/styles.json') as f: styles = json.load(f)
    bs = footprints(roads, level['water'])
    tree = shapely.STRtree([b['poly'] for b in bs])
    names, why = city.named_places()
    city.fronts(bs, tree, roads)
    city.attach(bs, tree, city.near_places(names))
    city.attach_names(bs, tree, names, why)
    rows = [make(b, styles, raster, g) for b in bs]
    city.shops(bs, rows, styles, why)
    os.makedirs(f'{WORLD}/buildings', exist_ok=True)
    payload = '[' + ','.join(map(city.fmt, rows)) + ']'
    with open(f'{WORLD}/buildings/all.json', 'w') as f:
        f.write(payload)
    with open(f'{WORLD}/towers.json','w') as f:
        json.dump(skyline.pack(json.loads(payload)),f,separators=(',',':'))
    city.log(len(rows), 'blocks', dict(Counter(r['src'] for r in rows)))
    city.log('styles', dict(Counter(r['style'] for r in rows)))
