"""Bakes public/world/buildings/t_<i>_<j>.json (format: docs/CONTRACTS.md, src/build/styles.ts).
Run: node tools/heavy.mjs cpu -- data/.venv/bin/python pipeline/bake_buildings.py
Inputs: data/raw/osm_*.json, ov_building.json, ov_place.json, open_buildings/height_2023.npz, data/dossier/buildings.json,
src/build/styles.json, the road graph and terrain if they exist. How heights and styles are chosen: docs/research/buildings.md."""
import glob, json, math, os, random, re, subprocess, sys, time, zlib
from collections import Counter
import numpy as np
import shapely
from shapely.geometry import LineString, Point
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo, buildings_lib as lib, buildings_trades as trades

OUT = f'{geo.WORLD}/buildings'
T0 = time.time()
def log(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)


def ground():
    f = f'{geo.WORLD}/height'
    if os.path.exists(f + '.bin') and os.path.exists(f + '.json'):
        j = json.load(open(f + '.json'))
        return geo.Grid(np.fromfile(f + '.bin', '<i2').reshape(j['nz'], j['nx']) / 100, j['x0'], j['z0'], j['step']), 'height.bin'
    if os.path.exists(f'{geo.BUILD}/dem.pkl'):
        return geo.Grid(geo.load('dem')['bare']), 'raw DEM (height.bin was missing)'
    return None, 'none'


def landmark_ids():
    """{building id: landmark id} from the OSM ids in docs/research/landmarks/<id>.json ("osm" list and parts)."""
    out = {}
    for f in sorted(glob.glob(f'{geo.ROOT}/docs/research/landmarks/*.json')):
        try: j = json.load(open(f))
        except ValueError: log('unreadable', f); continue
        k = j.get('id') or os.path.basename(f)[:-5]
        # a part marked for the towers agent stands beside the landmark and is not drawn by it
        for o in [*(j.get('osm') or []), *(p.get('osm') for p in j.get('parts') or [] if 'towers agent' not in str(p.get('name')))]:
            for q in o if isinstance(o, list) else [o]:
                t, _, n = str(q or '').partition('/')
                if t in ('way', 'relation') and n.isdigit(): out.setdefault(t[0] + n, k)      # first file wins: knowledge-city-west sorts before knowledge-city
    return out


def areas():
    """Land-use and campus polygons that say something about the buildings on them."""
    out = []
    for name in ('land', 'lines'):
        for e in geo.load_osm(name):
            t = e.get('tags', {})
            k = None
            a, l = t.get('amenity'), t.get('landuse')
            if a in ('school', 'college', 'university', 'kindergarten', 'prep_school') or l == 'education': k = 'school'
            elif a == 'hospital': k = 'hospital'
            elif a == 'place_of_worship' or l == 'religious': k = 'worship'
            elif t.get('tourism') == 'hotel': k = 'hotel'
            elif a == 'fuel': k = 'fuel'
            elif l in ('commercial', 'residential', 'retail', 'construction', 'industrial', 'government'): k = l
            elif t.get('natural') == 'water': k = 'water'
            if not k: continue
            g = lib.shape_of(e)
            g = shapely.make_valid(g) if g is not None else None
            for p in lib.polys(g):
                if p.area > 60: out.append((p, k, t))
    return out


def named_places():
    """Real names from OSM nodes: ([dict(id, x, z, trade, name, te, level)], {node id: why it is not used})."""
    out, why = [], {}
    for e in geo.load_osm('nodes'):
        t = e.get('tags', {})
        if not t.get('name') or not any(k in t for k in ('shop', 'amenity', 'office', 'healthcare', 'tourism', 'leisure', 'craft', 'club')): continue
        x, z = (float(v) for v in geo.ll2xz(e['lat'], e['lon'])); r, no = trades.named(e)
        if r and not (geo.PX0 < x < geo.PX1 and geo.PZ0 < z < geo.PZ1): no = 'outside the map'
        if no: why[e['id']] = no; continue
        out.append(dict(id=e['id'], x=x, z=z, trade=r[0], name=r[1], te=r[2], level=r[3], w=trades.words(r[1])))
    out.sort(key=lambda p: (p['te'] is None, -len(p['name']), p['id'])); keep = []
    for p in out:                                             # the same business mapped twice
        twin = next((q for q in keep if math.hypot(p['x'] - q['x'], p['z'] - q['z']) < 30 and (p['w'] <= q['w'] or q['w'] <= p['w']) and trades.same(p['trade'], q['trade'])), None)
        if twin: why[p['id']] = f"same business within 30 m ({twin['name']})"
        else: keep.append(p)
    return keep, why


def near_places(named=()):
    """[(x, z, trade, kind, confidence)] from OSM nodes and Overture, without names. Places that show their real name come from named_places()."""
    out, done = [], {p['id'] for p in named}
    nt = shapely.STRtree(shapely.points([(p['x'], p['z']) for p in named])) if named else None
    for e in geo.load_osm('nodes'):
        t = e.get('tags', {})
        if e['id'] in done: continue
        x, z = geo.ll2xz(e['lat'], e['lon'])
        tr = trades.of_osm(t)
        kind = {'hotel': 'hotel', 'hospital': 'hospital', 'place_of_worship': 'worship:' + t.get('religion', 'hindu'), 'school': 'school', 'college': 'school', 'fuel': 'fuel'}.get(t.get('amenity') or t.get('tourism'))
        if tr or kind: out.append((float(x), float(z), tr, kind, 1.0))
    f = f'{geo.RAW}/ov_place.json'
    if os.path.exists(f):
        for l in open(f):
            p = json.loads(l)
            if (p.get('confidence') or 0) < .45 or p.get('operating_status') not in (None, 'open'): continue
            lon, lat = p['geom']['coordinates'][:2]
            x, z = geo.ll2xz(lat, lon)
            c = p.get('basic_category') or ''
            kind = {'hotel': 'hotel', 'hospital': 'hospital', 'hindu_place_of_worship': 'worship:hindu', 'muslim_place_of_worship': 'worship:muslim', 'christian_place_of_worship': 'worship:christian',
                    'college_university': 'school', 'high_school': 'school', 'elementary_school': 'school'}.get(c)
            tr = trades.of_overture(p)
            if tr and nt is not None and any(trades.same(tr, named[k]['trade']) for k in nt.query(shapely.Point(x, z), predicate='dwithin', distance=12)): tr = None      # the same shop again, already there with its name
            if tr or kind: out.append((float(x), float(z), tr, kind, float(p['confidence'])))
    return out


# ---------------------------------------------------------------- use and style
def zone(x, z):
    """Coarse neighbourhoods, read off the map. Only used where nothing better is known."""
    if geo.DISTRICT: return 'madhapur'                     # the plain mix
    if x > 1150 and z > 250: return 'jubilee'
    if -960 < x < 420 and 180 < z < 1150: return 'knowledge'
    if x < -1000 and 1150 < z: return 'campus'            # MANUU, ESCI
    if x > 1050 and -650 < z <= 250: return 'kavuri'
    return 'madhapur'


def of_tags(t, area):
    """(use, style or None) straight from the building's own tags."""
    b, a, s, o, r = t.get('building'), t.get('amenity'), t.get('shop'), t.get('office'), t.get('tourism')
    if b == 'construction': return 'site', 'site_net'
    if t.get('sport') or t.get('leisure') in ('sports_centre', 'sports_hall'): return 'school', 'tin_shed' if area > 500 else 'institute'
    if b == 'water_tower': return 'industrial', 'brick_bare'
    if a == 'fuel' or b == 'roof' or t.get('building:part') == 'roof': return 'shed', 'canopy'
    if a == 'place_of_worship' or b in ('mosque', 'temple', 'church'):
        return 'worship', 'mosque' if b == 'mosque' or t.get('religion') == 'muslim' else 'institute' if t.get('religion') == 'christian' or b == 'church' else 'temple'
    if a in ('hospital', 'clinic') or b == 'hospital' or t.get('building:part') == 'hospital': return 'hospital', 'hospital' if area > 200 else 'office_small'
    if a in ('school', 'college', 'university', 'kindergarten', 'prep_school') or b in ('school', 'college', 'university', 'government_office') or o == 'government': return 'school', 'institute'
    if r == 'hotel' or b == 'hotel': return 'hotel', 'hotel' if area > 350 else 'office_small'
    if r in ('hostel', 'guest_house', 'apartment'): return 'apartments', None
    if s == 'mall' or a in ('cinema', 'conference_centre', 'events_venue') or b == 'sports_centre': return 'mall', 'mall'
    if s == 'car' and area > 250: return 'shop', 'mall' if area > 900 else 'office_small'
    if s or b == 'retail' or a in ('restaurant', 'cafe', 'fast_food', 'bank', 'food_court', 'bar', 'pub'): return 'shop', None
    if b in ('commercial', 'office') or o: return 'office', None
    if b in ('apartments', 'residential'): return 'apartments', None
    if b == 'house': return 'house', None
    if b in ('shed', 'cowshed', 'garage', 'hut'): return 'shed', 'tin_shed'
    if b in ('industrial', 'warehouse'): return 'industrial', 'tin_shed'
    if b == 'parking' or a == 'parking': return 'office', 'it_beige'
    if b == 'train_station': return 'office', 'it_acp_ribbon'
    return None, None


def it_style(b, h, rnd):
    x, z = b['c']
    if b['zone'] == 'knowledge' and h > 45: return 'it_glass_dark' if rnd.random() < .7 else 'it_glass_blue'
    if h > 62: return 'it_glass_dark' if rnd.random() < .45 else 'it_glass_blue'
    if h > 30: return rnd.choices(['it_glass_blue', 'it_acp_ribbon', 'it_beige'], [5, 3, 2])[0]
    return rnd.choices(['it_glass_blue', 'it_acp_ribbon', 'it_beige'], [3, 5, 3])[0]


PLAIN = Counter()                                                                    # tin sheds turned down beside company grounds


def classify(b, rnd):
    t, a, h, k = b['tags'], b['poly'].area, b['h'], b['area']
    use, style = of_tags(t, a)
    if use == 'site' and b['seen'] and b['n'] < BY_2023: use = style = None          # tagged years ago and standing by 2023: finished since
    d = b['dos']
    use, style = d.get('use') or use, d.get('style') or style
    said = style                                                                     # tags or the dossier: not to be overruled below
    lvg = max(1, round(((h or 9) - 1) / 3.05))
    big = a > 700
    busy = b['notch'] and t.get('building') not in ('commercial', 'office') and not t.get('office')    # many notches and wings: flats, not offices
    if use is None:
        if k == 'school': use, style = 'school', 'institute'
        elif k == 'hospital' and a > 150: use, style = 'hospital', 'hospital'
        elif k == 'worship' and lvg <= 4 and a < 900: use, style = 'worship', 'temple'
        elif k == 'hotel' and a > 250 and not busy: use, style = 'hotel', 'hotel'
        elif k == 'fuel': use, style = 'shed', 'canopy'
        elif k == 'construction' and (h or 0) < 12 and a > 300: use, style = 'site', 'site_net'
        elif b['kind'] == 'hotel' and a > 260 and lvg >= 3 and not busy: use, style = 'hotel', 'hotel' if a > 500 else 'office_small'
        elif b['kind'] == 'hospital' and a > 260: use, style = 'hospital', 'hospital'
        elif b['kind'] and b['kind'].startswith('worship') and a < 700 and lvg <= 4: use, style = 'worship', {'hindu': 'temple', 'muslim': 'mosque'}.get(b['kind'][8:], 'institute')
        elif busy and lvg >= 4 and a > 400: use = 'apartments'
        elif a > 700 and lvg <= 2:                         # large and low: halls, workshops, stores, canteens
            use, style = rnd.choices([('industrial', 'tin_shed'), ('school', 'institute'), ('office', 'office_small')], [6, 2, 2])[0]
        elif b['campus'] and (big or (h or 0) > 22) and a > 250: use = 'office'
        elif b['campus'] and not b['basti']: use, style = ('shed', 'tin_shed') if (h or 4) < 7 and rnd.random() < .5 else ('office', 'office_small')
        elif a < 45 and lvg <= 1: use, style = 'shed', 'tin_shed' if rnd.random() < .6 else 'brick_bare'
        elif k in ('commercial', 'retail', 'industrial', 'government') and a > 90 and not b['basti']: use = 'office' if rnd.random() < .7 or a > 500 else 'shop'
        elif (h or 0) > 27 and a > 1300 and k != 'residential': use = 'office'
        elif lvg <= 3 and a < 420: use = 'house'
        elif lvg <= 2: use = 'house'
        elif lvg <= 3 and a > 1500: use, style = ('school', 'institute') if rnd.random() < .5 else ('office', 'it_beige')
        else: use = 'apartments'
    if use == 'office' and style is None and (a > 900 or (h or 0) > 27): use = 'it'
    if use == 'house' and lvg >= 5: use = 'apartments'
    if style is None:
        front = b['front']                                # class of the road it faces
        if use == 'it': style = it_style(b, h or 30, rnd)
        elif use == 'office': style = 'office_small'
        elif use == 'shop': style = 'mall' if a > 1500 else 'mixed_shop' if rnd.random() < .7 else 'office_small'
        elif use == 'apartments':
            if (h or 0) >= 31 and a > 260: style = 'apt_tower'
            elif front == 'main' and lvg >= 2 and k != 'residential': style = 'mixed_shop' if rnd.random() < .72 else 'office_small'
            elif front == 'mid' and rnd.random() < .38: style = 'mixed_shop'
            elif b['basti'] and rnd.random() < .14: style = 'brick_bare'
            else: style = 'apt_balcony'
        elif use == 'house':
            if b['zone'] in ('jubilee',) and a > 110: style = 'villa' if rnd.random() < .72 else 'house'
            elif b['row']: style = 'villa'
            elif front == 'main' and lvg >= 2 and rnd.random() < .6: style = 'mixed_shop'
            elif a < 60 and lvg <= 1 and rnd.random() < .4: style = 'tin_shed'
            elif rnd.random() < (.24 if b['basti'] else .07): style = 'brick_bare'
            else: style = 'house'
        else: style = 'office_small'
    if style == 'apt_balcony' and h is not None and lvg <= 1: use, style = 'house', 'house'
    if style == 'tin_shed' and said != 'tin_shed' and b['corp']:                     # guess: company grounds are kept tidy, their small buildings are plastered
        # 'shed' in the style 'institute' is drawn as a plant room: pale plaster, flat roof, steel door, louvre (src/build/plan.ts)
        use, style = ('house', 'house') if b['basti'] else ('shed', 'institute') if a <= 150 and (h or 4) < 7 else ('office', 'office_small')
        PLAIN[use] += 1; b['plain'] = True
    return use, style


def storeys(h, s):
    """Storeys that fit a height for a style."""
    return max(1, round((h - s['parapet'] - s['groundH']) / s['floorH']) + 1)


def height_of(lv, s):
    return s['groundH'] + (lv - 1) * s['floorH'] + s['parapet']


def tag_levels(t):
    v = lib.num(t.get('building:levels'))
    return int(v) if v and 1 <= v <= 60 else None


class Survey:
    """Roof heights worked out by the survey agent (data/survey, pipeline/survey_make.py): NASA ICESat-2 laser readings where a
    ground track crosses a roof, elsewhere the open height raster corrected on those laser roofs."""

    def __init__(s):
        s.by, s.free, c = {}, [], [0.66, 0.84, -0.129, 1.773]                    # the correction as published on 2026-12-24, if the files are missing
        d = f'{geo.ROOT}/data/survey/{geo.DISTRICT}'                             # another district has no laser roofs yet: no such files, only the correction above
        if os.path.exists(d + 'building_heights.json'):
            s.by = json.load(open(d + 'building_heights.json'))
            c = s.by.pop('_').get('raster_fix', {}).get('coef', c)
        if os.path.exists(d + 'roofs_unmapped.json'):
            s.free = [r for r in json.load(open(d + 'roofs_unmapped.json'))['roofs'] if (r.get('ob23') or 0) > .5 * r['h'] or r['date'] > '2023-06']
        s.c = c

    def fix(s, v):
        """Raster to true roof height. v = 90th percentile inside the outline."""
        a, b, c, d = s.c
        return a + b * v + c * max(v - 30, 0) + d * max(v - 68, 0)

    def of(s, i, p):
        """(height of the main roof, what it rests on, standard deviation) or None."""
        v = s.by.get(i)
        s.asl = v['laser']['roof_asl'] if v and v.get('src') == 'laser' else None      # the roof level is the sure part of a laser reading, the base is not
        if v and v.get('best'): return v['best'], 'laser' if v['src'] == 'laser' else 'dossier' if v['src'] == 'published' else 'raster' if 'raster' in v['src'] else 'tag', v.get('sd') or 9
        if i[0] == 'g':
            for r in s.free:
                if p.distance(Point(r['x'], r['z'])) < 6: return r['h'], 'laser', 3


BY_2023 = 1_180_000_000                                      # OSM way ids below this were mapped before the height raster was taken


def joined(bs, dos, log):
    """Dossier 'join': several old blocks replaced by one new building. Outline = the box around them, a guess,
    or with 'close' the old outlines with the gaps between them (up to that many metres) filled."""
    by = {b['id']: b for b in bs}
    gone = set()
    for i, d in dos.items():
        if d.get('join') and i in by:
            u = shapely.union_all([by[k]['poly'] for k in [i, *d['join']] if k in by])
            q = lib.tidy(lib.biggest(u.buffer(d['close'] / 2, join_style='mitre').buffer(-d['close'] / 2, join_style='mitre'))) if d.get('close') else u.minimum_rotated_rectangle
            by[i]['poly'] = q
            gone |= set(d['join'])
    for i, d in dos.items():
        if d.get('outline') and i in by: by[i]['poly'] = shapely.Polygon(d['outline'])
    log('joined away', sorted(gone))
    return [b for b in bs if b['id'] not in gone]


def cut(p, c):
    """Slices of a polygon across the line from-to at the given shares, [(id ending, polygon)] in that order."""
    a, e = np.array(c['from'], float), np.array(c['to'], float) - c['from']
    n, at = np.array([-e[1], e[0]]) / np.hypot(*e) * 500, [-5, *c['at'], 6]
    return [(k, lib.biggest(p.intersection(shapely.Polygon([a + e * u - n, a + e * v - n, a + e * v + n, a + e * u + n])))) for k, u, v in zip(c['ids'], at, at[1:])]


def split(bs, dos, R, SV, log):
    """Dossier 'split': a tower and a low part in one outline, cut where the raster steps. 'split' says which part keeps the id;
    the other one becomes <id>.b."""
    out = []
    for b in bs:
        d = dos.get(b['id'], {})
        if d.get('cut'):
            for k, q in cut(b['poly'], d['cut']):
                dos.setdefault(b['id'] + k, {})
                out.append({**b, 'id': b['id'] + k, 'poly': q, 'tags': {t: v for t, v in b['tags'].items() if t not in ('building:levels', 'height', *(('name', 'name:en') if k else ()))}})
            log(f"cut {b['id']}:", [(k, round(q.area)) for k, q in cut(b['poly'], d['cut'])])
            continue
        two = lib.two_levels(R, b['poly']) if d.get('split') else None
        if not two:
            if d.get('split'): log('could not split', b['id'])
            out.append(b); continue
        hi, lo, hh, hl = two
        hh, hl = SV.fix(R.under(hi)[2]), SV.fix(hl * 1.05)
        log(f"split {b['id']}: {hi.area:.0f} m2 at {hh:.0f} m, {lo.area:.0f} m2 at {hl:.0f} m")
        k = b['id'] + '.b'
        dos.setdefault(k, {}).setdefault('lm', d.get('lm'))
        a, c = (hi, lo) if d['split'] == 'high' else (lo, hi)
        t = {q: v for q, v in b['tags'].items() if q not in ('name', 'name:en', 'building:levels', 'height')}
        out += [{**b, 'poly': a, 'tags': {q: v for q, v in b['tags'].items() if q not in ('building:levels', 'height')}}, {**b, 'id': k, 'poly': c, 'tags': t}]
        for q, g, m in ((b['id'], a, hh if a is hi else hl), (k, c, hh if c is hi else hl)): dos[q].setdefault('hr', m)
    return out


def main():
    S = json.load(open(f'{geo.ROOT}/src/build/styles.json'))
    dos = {k: v for k, v in json.load(open(f"{geo.ROOT}/data/dossier/{geo.DISTRICT + '-' if geo.DISTRICT else ''}buildings.json", encoding='utf8')).items() if not k.startswith('_')}
    facts = landmark_ids()
    for i, k in facts.items(): dos.setdefault(i, {}).setdefault('lm', k)       # a different landmark named in the dossier stays
    log('landmark facts files used for', sorted(set(facts.values())))
    for d in list(dos.values()):
        if d.get('like'): d.update({k: v for k, v in dos[d['like']].items() if k not in d})
    keep = {k for k, v in dos.items() if not v.get('drop')}
    bs = [b for b in lib.load(keep, log) if not dos.get(b['id'], {}).get('drop')]
    bs = lib.merge(bs, keep, log)
    R = lib.Raster()
    bs = lib.fragments(R, bs, keep, log)
    bs += [b for b in lib.outlines(R, bs, log) if not dos.get(b['id'], {}).get('drop')]
    SV = Survey()
    log('survey heights', len(SV.by), '| laser roofs without an outline', len(SV.free))
    bs = split(joined(bs, dos, log), dos, R, SV, log)
    box = shapely.box(geo.PX0, geo.PZ0, geo.PX1, geo.PZ1)
    bs = [b for b in bs if box.contains(b['poly'].representative_point()) or (b['src'] == 'osm' and box.intersects(b['poly']) and b['poly'].area > 600 and geo.TX0 < b['poly'].centroid.x < geo.TX1 and geo.TZ0 < b['poly'].centroid.y < geo.TZ1)]
    rd, rsrc = lib.roads()
    bs = lib.off_roads(bs, rd, keep, log)
    log('roads from', rsrc, '| buildings', len(bs))
    ar = areas()
    P = np.array([b['poly'] for b in bs], object)
    C = shapely.centroid(P); cx, cz = shapely.get_x(C), shapely.get_y(C)
    A = shapely.area(P)
    # land use under each building: the smallest polygon that holds its centre, campus = big commercial polygon
    at = shapely.STRtree([a[0] for a in ar])
    I, J = at.query(shapely.point_on_surface(P), predicate='within')
    land = {}
    for i, j in zip(I, J): land.setdefault(int(i), []).append(int(j))
    firms = shapely.STRtree([a[0] for a in ar if a[1] == 'commercial' and a[0].area > 7000])
    corp = set(firms.query(P, predicate='dwithin', distance=30)[0].tolist())         # in or within 30 m of large company grounds
    alive = []
    drop = Counter()
    # surroundings: median footprint within 45 m tells a basti; equal neighbours tell a villa row
    kd = __import__('scipy.spatial', fromlist=['cKDTree']).cKDTree(np.stack([cx, cz], 1))
    for i, b in enumerate(bs):
        ls = [ar[j] for j in sorted(land.get(i, []), key=lambda j: ar[j][0].area)]
        kinds = [l[1] for l in ls]
        r = R.under(b['poly'])
        b['r'] = r
        b['c'] = (float(cx[i]), float(cz[i]))
        ml = b['src'] != 'osm' and b['id'] not in dos
        old = b['src'] == 'osm' and 0 < b['n'] < BY_2023 and b['id'] not in dos
        b['seen'] = r is not None and r[3] > .5 and r[1] > 2.2                  # the raster saw a building here in mid 2023
        b['sv'] = SV.of(b['id'], b['poly']) if not (dos.get(b['id'], {}).get('split') or dos.get(b['id'], {}).get('cut')) else None
        if b['sv'] and b['sv'][1] == 'laser': b['seen'] = True; b['asl'] = SV.asl
        b['low'] = not b['seen'] and r is not None and r[3] > .2 and r[2] < 7   # something low stood on part of it
        b['gone'] = old and not b['seen'] and not b['low'] and (r is None or r[2] < 2.5)
        if b['gone'] and A[i] < 60 and not b['tags'].get('name'): drop['small, mapped earlier, gone by 2023'] += 1; continue
        b['notch'] = len(b['poly'].exterior.coords) > 18 and 4 * math.pi * A[i] / shapely.length(P[i]) ** 2 < .45
        if ml and 'water' in kinds: drop['water'] += 1; continue
        if ml and not b['seen'] and r is not None and (r[3] < .35 or r[1] < 2.2): drop['nothing there in 2023'] += 1; continue
        if ml and b['conf'] < .66 and A[i] < 25: drop['weak'] += 1; continue
        sp = [k for k in kinds if k in ('school', 'hospital', 'worship', 'hotel', 'fuel')]
        b['area'] = sp[0] if sp else kinds[0] if kinds else None
        b['campus'] = any(l[1] in ('commercial', 'government') and l[0].area > 7000 for l in ls)
        nb = kd.query_ball_point([cx[i], cz[i]], 45)
        na = A[nb]
        b['basti'] = len(nb) >= 14 and np.median(na) < 85
        if len(nb) >= 14 and np.median(na) < 150: b['campus'] = False            # a village inside commercial land, not a campus
        b['row'] = b['area'] == 'residential' and len(nb) >= 7 and 90 < A[i] < 330 and (np.abs(na - A[i]) < .2 * A[i]).mean() > .6
        b['corp'] = i in corp
        b['zone'] = zone(*b['c'])
        b['dos'] = dos.get(b['id'], {})
        alive.append(b)
    log('dropped machine-made footprints:', dict(drop), '| left', len(alive))
    bs = alive
    for b in bs: b['poly'] = lib.on_grid(b['poly'])
    P = np.array([b['poly'] for b in bs], object)
    tree = shapely.STRtree(P)
    fronts(bs, tree, rd)
    log('street fronts found')
    names, why = named_places()
    pl = near_places(names)
    attach(bs, tree, pl)
    attach_names(bs, tree, names, why)
    G, gsrc = ground()
    log('ground from', gsrc, '| places', len(pl))
    rows, sheds = [], []
    for b in bs:
        seed = zlib.crc32(b['id'].encode()) & 0xffff
        rnd = random.Random(seed * 7919 + 13)
        t, d, r = b['tags'], b['dos'], b['r']
        lvt, ht = d.get('lv') or tag_levels(t), lib.num(t.get('height'))
        said = 'dossier' if d.get('lv') and d.get('evidence') != 'guess' else 'guess' if d.get('lv') else 'tag'
        seen, a = b['seen'], b['poly'].area
        sv = b['sv']
        roof = d.get('hr') or (sv[0] if sv and (seen or sv[1] in ('laser', 'dossier')) else SV.fix(r[2]) if seen else None)
        base(b, G)
        if b.get('asl') and G is not None and not d.get('hr') and abs(b['asl'] - 560 - b['y'] - b['mid'] - roof) < 8: roof = b['asl'] - 560 - b['y'] - b['mid']
        if d.get('roof') and G is not None: d['h'] = d['roof'] - b['y'] - b['mid']
        how = sv[1] if sv and not d.get('hr') and sv[1] != 'tag' else 'raster'
        hr = (roof + (.9 if roof > 5 else .3) if roof else min(4.5, max(3.0, r[2])) if b['low'] and not (lvt or ht) else None)      # to the top of the parapet
        if ht and hr and a > 500 and not .7 < hr / ht < 1.35: ht = None          # a tag far from the measurement: old, or a round figure
        h = d.get('h') or ht or hr
        b['h'] = h or (lvt * 3.1 + 1 if lvt else None)
        use, sid = classify(b, rnd)
        if b['gone'] and not d and not lvt and a > 150 and use in ('house', 'apartments', 'shop', 'office', 'it') and rnd.random() < .35: use, sid = 'site', 'site_net'    # guess: old house cleared, the new one is going up
        s = S[sid]
        src, lv = 'guess', None
        if d.get('h'): h, lv, src = d['h'], d.get('lv'), {'guess': 'guess', 'raster': 'raster'}.get(d.get('evidence'), 'dossier')
        elif ht: h, lv, src = ht, lvt, 'tag'
        elif b.get('ovh'): h, src = b['ovh'], 'overture'
        elif lvt:
            # storeys are counted, the raster measures: take the measurement where the two agree within reason
            hl = height_of(lvt, s)
            if hr and said != 'tag' and how == 'raster' and sv and sv[2] > 5: k = (sv[2] / (.07 * hl)) ** 2; hr = (hr + hl * k) / (1 + k)    # a counted storey number beats a loose measurement
            q = hr / hl if hr else 0
            if .8 < q < 1.32 or (q and how == 'laser'): h, lv, src = hr, lvt if .75 < q < 1.4 else None, how
            elif q >= 1.32 and (a > 500 or q < 1.7): h, src = hr, how; lv = lvt if said != 'tag' else None    # floors were added, or the tag leaves out parking floors
            else: h, lv, src = hl, lvt, said
        elif hr: h, src = hr, how
        else:
            lv = guess_levels(b, 'shed' if b.get('plain') else use, rnd); h = height_of(lv, S['tin_shed'] if b.get('plain') else s)
        low = b.get('plain') or (use, sid) == ('shed', 'institute')                   # was a shed: the measured height stays, no snapping to the storeys of the new style
        if low:
            if sid == 'institute' and roof and not d.get('h') and not ht: h = roof + .3    # a plant room's edge stands 0.25 m above its flat roof, not 0.9
            lv = 1 if (roof or h) <= 6.5 else lv or max(2, storeys(h, s))
        if sid == 'canopy': h, lv = min(max(h if src == 'dossier' else 5.5, 4.2), 7.5), 1
        elif sid == 'tin_shed': h, lv = min(max(roof if src in ('raster', 'laser') and roof else h, 3.0), 9.0), 1    # the measured roof: a shed has no parapet to add
        elif sid in ('temple', 'mosque') and src != 'dossier': h = min(h, 16); lv = max(1, min(3, storeys(h, s)))
        elif sid == 'site_net' and src in ('raster', 'laser', 'guess'):
            lv = d.get('lv') or max(3, storeys(h, s)); h = height_of(lv, s); src = src if d.get('lv') else 'guess'
        if lv is None: lv = storeys(h, s)
        if src == 'raster' and lv <= 12 and not d.get('h') and not low and sid != 'tin_shed':                      # snap to whole storeys so floors line up; big ones keep their height
            lo = height_of(lv, s); h = lo + max(-.6, min(.9, h - lo))
        h = max(h, 2.6)
        rows.append(emit(b, S, sid, use, seed, rnd, h, lv, src))
        if sid == 'tin_shed' and src == 'raster': sheds.append((b, rows[-1]))
    even_eaves(sheds)
    shops(bs, rows, S, why)
    names_report(names, why)
    write(rows)
    report(rows)


def even_eaves(sheds, gap=.35, noise=2.8):
    """Sheds that touch are one row under one roof edge, unless they were measured further apart than the raster scatters (2.8 m)."""
    P = np.array([b['poly'] for b, _ in sheds], object); up = list(range(len(P)))
    def top(i):
        while up[i] != i: i = up[i]
        return i
    for i, j in shapely.STRtree(P).query(P, predicate='dwithin', distance=gap).T.tolist():
        if i < j: up[top(j)] = top(i)
    rows = {}
    for i in range(len(P)): rows.setdefault(top(i), []).append(sheds[i])
    n = Counter()
    for q in rows.values():
        if len(q) < 2: continue
        h, y, a = (np.array(v, float) for v in ([o['h'] for _, o in q], [o['y'] for _, o in q], [b['poly'].area for b, _ in q]))
        n['rows'] += 1; n['sheds in rows'] += len(q)
        if np.ptp(h) >= noise: n['rows left as measured'] += 1; continue
        e = np.average(y + h, weights=a) - y if np.ptp(y) < 1 else np.full(len(q), np.average(h, weights=a))    # one level; where the ground steps by a metre the roofs step with it
        for (_, o), v, w in zip(q, e, h): o['h'] = round(float(max(v, 2.6)), 1); n['moved by more than 0.3 m'] += int(abs(o['h'] - w) > .3)
    log('shed rows with one eaves height:', dict(n))


def guess_levels(b, use, rnd):
    a = b['poly'].area
    if use == 'shed': return 1
    if use == 'house': return rnd.choices([1, 2, 3], [5, 4, 2] if a < 90 else [2, 5, 4])[0]
    if use == 'apartments': return rnd.choices([4, 5, 6], [2, 5, 2])[0] if a < 900 else rnd.choices([5, 9, 14], [5, 3, 2])[0]
    if use == 'it': return rnd.choices([6, 9, 13], [3, 4, 2])[0]
    if use in ('worship', 'mall'): return 1 if a < 300 else 2
    if use == 'site': return rnd.choices([4, 7, 12], [3, 3, 2])[0] if a > 600 else 4
    if use == 'school': return rnd.choices([1, 2, 3, 4], [2, 4, 3, 1])[0]
    return rnd.choices([2, 3, 4, 5], [2, 3, 3, 2])[0]


def base(b, G):
    """Lowest ground along the outline, how much it rises from there, and the mean of that. Rasters and published figures count from the
    middle of a slope, the file counts from its foot: on 200 laser roofs adding the mean takes away 1 to 2 m of error on slopes."""
    b['y'] = b['rise'] = b['mid'] = 0
    if G is not None:
        L = b['poly'].exterior
        q = shapely.line_interpolate_point(L, np.arange(0, L.length, 2.0))
        y = G.at(shapely.get_x(q), shapely.get_y(q))
        b['y'], b['rise'], b['mid'] = float(y.min()), float(y.max() - y.min()), float(y.mean() - y.min())


def emit(b, S, sid, use, seed, rnd, h, lv, src):
    ext = b['ring']
    o = {'id': b['id'], 'p': ext}
    hs = [lib.ring(r.coords[:-1], False) for r in b['poly'].interiors]
    if hs: o['holes'] = hs
    o['y'] = round(b['y'], 2)
    if b['rise'] > .5: o['dy'] = round(b['rise'], 1)
    o.update(h=round(float(h + b['mid']), 1), lv=int(lv), use=use, style=sid, seed=seed, col=b['dos'].get('col', rnd.randrange(len(S[sid]['palettes']))))
    name = b['dos']['name'] if 'name' in b['dos'] else real_name(b['tags'], use)
    if name: o['name'] = name
    if b['dos'].get('lm'): o['lm'] = b['dos']['lm']
    o['src'] = src
    return o


def real_name(t, use):
    """Names of real, public places only: campuses, malls, hotels, hospitals, schools, worship. Shops and people's houses stay unnamed."""
    n = t.get('name:en') or t.get('name')
    if n and (use in ('it', 'mall', 'hotel', 'hospital', 'school', 'worship') or t.get('building') in ('apartments', 'commercial', 'office', 'train_station') or t.get('office') == 'government') and not t.get('shop') in ('car', 'butcher', 'general', 'furniture') and 'nearyouu' not in n.lower():
        return n.strip()


# ---------------------------------------------------------------- streets and shops
def fronts(bs, tree, rd):
    """b['edges'] = [(edge index, length, class, distance)] for footprint edges that look onto a road with nothing in between."""
    use = [r for r in rd if r[2] in ('primary', 'secondary', 'tertiary', 'residential', 'service', 'trunk', 'link') and r[3] <= 0 and not r[4]]
    L = [r[0] for r in use]
    rt = shapely.STRtree(L)
    mids, own = [], []
    for i, b in enumerate(bs):
        c = lib.ring(b['poly'].exterior.coords[:-1]); b['ring'] = c
        n = np.roll(c, -1, 0) - c
        ln = np.hypot(*n.T)
        for k in np.flatnonzero(ln >= 3.2):
            d = n[k] / ln[k]
            nx, nz = -d[1], d[0]                              # counter-clockwise seen from above with z down: outside is to the right of travel
            m = (c[k] + c[(k + 1) % len(c)]) / 2
            mids.append((m[0], m[1], nx, nz)); own.append((i, int(k), float(ln[k])))
    M = np.array(mids)
    pts = shapely.points(M[:, 0] + M[:, 2] * .3, M[:, 1] + M[:, 3] * .3)
    out = shapely.linestrings(np.stack([np.stack([M[:, 0] + M[:, 2] * .3, M[:, 1] + M[:, 3] * .3], 1), np.stack([M[:, 0] + M[:, 2] * 24, M[:, 1] + M[:, 3] * 24], 1)], 1))
    I, J = rt.query(out, predicate='intersects')
    best = {}
    for i, j in zip(I, J):
        g = out[i].intersection(L[j])
        d = pts[i].distance(g) - use[j][1]
        cls = {'primary': 'main', 'secondary': 'main', 'trunk': 'main', 'tertiary': 'mid', 'service': 'lane', 'link': 'main'}.get(use[j][2], 'lane')
        lim = {'main': 20, 'mid': 14, 'lane': 8}[cls]
        if d < lim and (i not in best or d < best[i][0]): best[i] = (max(d, 0), cls, use[j][1])
    ks = sorted(best)
    rays = shapely.linestrings([[(M[i, 0] + M[i, 2] * .3, M[i, 1] + M[i, 3] * .3), (M[i, 0] + M[i, 2] * (best[i][0] + .4), M[i, 1] + M[i, 3] * (best[i][0] + .4))] for i in ks])
    I, J = tree.query(rays, predicate='intersects')
    blocked = {int(i) for i, j in zip(I, J) if j != own[ks[i]][0]}
    for b in bs: b['edges'] = []; b['front'] = None
    order = {'main': 0, 'mid': 1, 'lane': 2}
    for q, i in enumerate(ks):
        if q in blocked: continue
        bi, k, ln = own[i]
        d, cls, _ = best[i]
        b = bs[bi]
        b['edges'].append((k, ln, cls, d))
        if b['front'] is None or order[cls] < order[b['front']]: b['front'] = cls


def attach(bs, tree, pl):
    """Hands every place to the building it stands in, or the nearest one within 14 m."""
    pts = shapely.points([(p[0], p[1]) for p in pl])
    I, J = tree.query_nearest(pts, max_distance=14, all_matches=False)
    for b in bs: b['pl'] = []; b['kind'] = None
    for i, j in zip(I, J):
        x, z, tr, kind, conf = pl[i]
        b = bs[j]
        if kind and conf >= .6 and not b['kind']: b['kind'] = kind
        if tr: b['pl'].append((x, z, tr, conf))


def attach_names(bs, tree, names, why):
    """b['named'] = [(place, metres from the nearest wall that looks onto a road, (edge, length, metres along it) or None)]."""
    for b in bs: b['named'] = []
    I, J = tree.query_nearest(shapely.points([(p['x'], p['z']) for p in names]), max_distance=14, all_matches=False)
    got = dict(zip(I.tolist(), J.tolist()))
    for i, p in enumerate(names):
        if i not in got: why[p['id']] = 'no building within 14 m'; continue
        b = bs[got[i]]; c = b['ring']; best = None
        for k, L, cls, d in b['edges']:
            p0, p1 = c[k], c[(k + 1) % len(c)]
            u = float(np.clip(((p['x'] - p0[0]) * (p1[0] - p0[0]) + (p['z'] - p0[1]) * (p1[1] - p0[1])) / L, 0, L))
            q = math.hypot(p['x'] - p0[0] - (p1[0] - p0[0]) * u / L, p['z'] - p0[1] - (p1[1] - p0[1]) * u / L)
            if best is None or q < best[0]: best = (q, (k, L, u))
        b['named'].append((p, *(best or (None, None))))


DEEP = 9.0          # guess: a shop is at most this deep, so a node further from the street wall is not a shop on it
NOFRONT = {'temple', 'mosque', 'site_net', 'canopy'}


UNIT = {'supermarket': 11, 'furniture': 11, 'cars': 14, 'restaurant': 7.5, 'biryani': 6.5, 'bank': 7, 'gym': 8, 'clothes': 6, 'saree': 7, 'electronics': 7, 'tiles': 8, 'atm': 2.4, 'tea': 2.8, 'garage': 6, 'hostel': 3.2, 'clinic': 5, 'cafe': 5.5, 'bar': 7, 'jewellery': 5.5}
NOSHOP = {'house', 'villa', 'temple', 'mosque', 'institute', 'site_net', 'canopy', 'tin_shed', 'it_glass_blue', 'it_glass_dark', 'it_acp_ribbon', 'it_beige', 'hotel', 'hospital', 'apt_tower', 'mall'}


def shops(bs, rows, S, why):
    n = Counter()
    for b, o in zip(bs, rows):
        rnd = random.Random(o['seed'] * 104729 + 5)
        if b['named']:
            no = 'in a landmark, drawn by its own model' if o.get('lm') else 'no wall looks onto a road' if not b['edges'] else 'temple, canopy or building site' if o['style'] in NOFRONT else None
            if no:
                for p, _, _ in b['named']: why[p['id']] = no
                b['named'] = []
        if o.get('lm') or not b['edges']: continue
        named, boards = [], []
        for p, q, at in b['named']:
            up = [v for v in re.findall(r'-?\d+', p['level'] or '')]
            if q > DEEP or (up and '0' not in up) or (p['trade'] in trades.UPSTAIRS and up != ['0']): boards.append((q, p))
            else: named.append((q, p, at))
        real = [p for p in b['pl'] if p[2] not in trades.STREET] + [p for p in b['pl'] if p[2] in trades.STREET]
        fill = o['style'] in ('mixed_shop', 'office_small') and b['front'] in ('main', 'mid') or o['style'] == 'mixed_shop'
        if not real and not fill and not named and not boards: continue
        if o['style'] in NOSHOP and (not real or o['style'] not in ('house', 'mall', 'tin_shed')): real, fill = [], False
        if o['style'] == 'apt_balcony' and b['front'] == 'lane' and len(real) < 1: fill = False
        c = b['ring']
        order = {'main': 0, 'mid': 1, 'lane': 2}
        E = sorted(b['edges'], key=lambda e: (order[e[2]], -e[1]))
        E = [e for e in E if order[e[2]] <= order[E[0][2]] + (1 if real else 0)][:3]
        free = {e[0]: [(0.4, e[1] - .4)] for e in b['edges']}
        spans = []

        def place(k, L, at, w, tr, p=None):
            for q, (lo, hi) in enumerate(free[k]):
                if hi - lo < 2.2: continue
                ww = min(w, hi - lo)
                a = min(max(at - ww / 2, lo), hi - ww)
                if a > hi or a + ww < lo or (at < lo - 6 or at > hi + 6): continue
                if a - lo < 2.2: a = lo
                e = a + ww
                if hi - e < 2.2: e = hi
                if e - a > w * 1.9: e = a + w
                free[k][q:q + 1] = [(lo, a), (e, hi)]
                spans.append((k, a / L, e / L, tr, p)); return True
            return False
        for q, p, (k, L, at) in sorted(named, key=lambda v: (v[0], v[1]['id'])):      # real names first, each on the wall nearest to its node, nowhere else
            if place(k, L, at, UNIT.get(p['trade'], 4.2), p['trade'], p): n['real name'] += 1; why[p['id']] = 'front'
            else: boards.append((q, p))
        cap = max(12, len(spans) + 4)
        for x, z, tr, conf in sorted(real, key=lambda p: (p[2] in trades.STREET, -p[3])):
            if len(spans) >= cap: break
            best = None
            for k, L, cls, d in E:
                p0, p1 = c[k], c[(k + 1) % len(c)]
                u = float(np.clip(((x - p0[0]) * (p1[0] - p0[0]) + (z - p0[1]) * (p1[1] - p0[1])) / L, 0, L))
                q = math.hypot(x - p0[0] - (p1[0] - p0[0]) * u / L, z - p0[1] - (p1[1] - p0[1]) * u / L)
                if best is None or q < best[0]: best = (q, k, L, u)
            w = UNIT.get(tr, 4.2) * rnd.uniform(.85, 1.15)
            done = place(best[1], best[2], best[3], w, tr) or any(place(k, L, L / 2, w, tr) for k, L, _, _ in E)
            n['mapped' if done else 'no room'] += 1
        if fill:
            W = trades.MAIN if b['front'] in ('main', 'mid') else trades.LANE
            keys, wt = list(W), list(W.values())
            for k, L, cls, d in E[:2]:
                if cls == 'lane' and b['front'] != 'lane': continue
                for lo, hi in list(free[k]):
                    m = int((hi - lo) // 3.4)
                    if m < 1: continue
                    m = max(1, round((hi - lo) / rnd.uniform(3.4, 5.2)))
                    for q in range(m):
                        if len(spans) >= cap: break
                        a, e = lo + (hi - lo) * q / m, lo + (hi - lo) * (q + 1) / m
                        tr = rnd.choices(keys, wt)[0]
                        spans.append((k, a / L, e / L, tr, None)); n['invented'] += 1
        if spans:
            o['shop'] = [{'side': k, 'from': round(a, 3), 'to': round(e, 3), 'trade': tr, **label(p)} for k, a, e, tr, p in sorted(spans, key=lambda s: s[:4])]
            n['buildings'] += 1
        if boards:                                            # one tenant board, on the main street wall; where the entrance is, nobody mapped (guess)
            k, L = E[0][0], E[0][1]; gap = max(free[k], key=lambda g: g[1] - g[0], default=(0, L)); at = round((gap[0] + gap[1]) / 2 / L, 3)
            for i, (q, p) in enumerate(sorted(boards, key=lambda v: (v[0], v[1]['id']))):
                why[p['id']] = 'board' if i < 8 else 'more than 8 names on one tenant board'
                if i < 8: o.setdefault('boards', []).append({'side': k, 'at': at, 'trade': p['trade'], **label(p)}); n['board'] += 1
    log('shops', dict(n))


def label(p): return {} if p is None else {'name': p['name'], **({'te': p['te']} if p['te'] else {})}


def names_report(names, why):
    by = {e['id']: e for e in geo.load_osm('nodes')}
    c = Counter(re.sub(r' \(.*', '', v) for v in why.values()); log('real names', sum(c.values()), dict(c.most_common()))
    with open(f'{geo.BUILD}/shop_names.json', 'w') as w: w.write('{\n' + ',\n'.join(f'"n{i}": {json.dumps([by[i]["tags"]["name"], v], ensure_ascii=False)}' for i, v in sorted(why.items(), key=lambda t: (t[1], t[0]))) + '\n}\n')


# ---------------------------------------------------------------- output
def fmt(o):
    o = dict(o)
    pt = lambda r: '[' + ','.join('[%s,%s]' % tuple(('%.1f' % v).rstrip('0').rstrip('.').replace('-0', '-0') if v % 1 else str(int(v)) for v in p) for p in r) + ']'
    p, hs = pt(o.pop('p')), o.pop('holes', None)
    head = '{"id":%s,"p":%s' % (json.dumps(o.pop('id')), p)
    if hs: head += ',"holes":[' + ','.join(pt(h) for h in hs) + ']'
    return head + ',' + json.dumps(o, ensure_ascii=False, separators=(',', ':'))[1:]


def write(rows):
    os.makedirs(OUT, exist_ok=True)
    tiles = {}
    for o in rows:
        c = shapely.Polygon(o['p']).centroid
        tiles.setdefault((math.floor(c.x / geo.TILE), math.floor(c.y / geo.TILE)), []).append(o)
    names = set()
    for (i, j), L in tiles.items():
        L.sort(key=lambda o: o['id'])
        f = f'{OUT}/t_{i}_{j}.json'
        names.add(f)
        text = '[' + ',\n'.join(fmt(o) for o in L) + ']\n'
        if not os.path.exists(f) or open(f, encoding='utf8').read() != text:
            with open(f + '.tmp', 'w', encoding='utf8') as w: w.write(text)
            os.replace(f + '.tmp', f)
    keep_files = {os.path.basename(f) for f in names}
    for f in glob.glob(f'{OUT}/t_*.json'):
        if os.path.basename(f) not in keep_files: os.remove(f)          # by name: on Windows glob writes the path with other strokes
    log('tiles', len(tiles))
    # The game reads all.json when it is there, so it must be packed anew with every bake.
    if os.path.realpath(geo.WORLD) == os.path.realpath(f'{geo.ROOT}/public/world'):
        log('packed', subprocess.run(['node', f'{geo.ROOT}/src/build/pack.mjs'], cwd=geo.ROOT, check=True, capture_output=True, text=True).stdout.strip())
    else:                                                     # a test bake aside (HYD_WORLD): pack.mjs reads public/world only
        with open(f'{OUT}/all.json', 'w') as w: json.dump([o for f in sorted(glob.glob(f'{OUT}/t_*.json')) for o in json.load(open(f))], w, ensure_ascii=False, separators=(',', ':'))


def report(rows):
    log('buildings', len(rows), '| height from', dict(Counter(o['src'] for o in rows)))
    log('use', dict(Counter(o['use'] for o in rows).most_common()))
    log('style', dict(Counter(o['style'] for o in rows).most_common()))
    log('no tin shed beside company grounds, instead:', dict(PLAIN), sum(PLAIN.values()))
    log('landmarks', dict(Counter(o['lm'] for o in rows if 'lm' in o)))


if __name__ == '__main__':
    main()
