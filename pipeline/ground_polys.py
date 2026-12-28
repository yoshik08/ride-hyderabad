"""Plan partition of the ground: every square metre belongs to exactly one surface. Output BUILD/polys.pkl.

Layers are painted in order of priority on a 1/256 m precision grid; each keeps what the layers above it left free. All outlines
plus the tile lines are then noded once, globally, so neighbouring polygons and neighbouring tiles share exactly the same points."""
from geo import *
import shapely
from shapely import STRtree, LineString, Point, Polygon, box, unary_union
from shapely.ops import substring, polygonize
from collections import defaultdict
Q = 1 / 256
MAJOR = ('trunk', 'primary', 'secondary', 'tertiary', 'link')

def U(g): g = [solid2(x) for x in g if not x.is_empty]; return solid2(shapely.union_all(np.array(g, dtype=object), grid_size=Q)) if len(g) else Polygon()
def polys(g): return [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon' and p.area > 1e-4] if g is not None and not g.is_empty else []
def flat(g):
    out = []
    for q in (g.geoms if hasattr(g, 'geoms') else [g]): out += polys(q) if q.geom_type != 'GeometryCollection' else flat(q)
    return out
def solid2(g):                          # only the areas: overlays can leave stray lines and points behind
    if g.is_empty or g.geom_type in ('Polygon', 'MultiPolygon'): return g
    f = flat(g); return shapely.MultiPolygon(f) if f else Polygon()
def cut(a, b): return solid2(shapely.difference(solid2(a), solid2(b), grid_size=Q))
def cap(a, b): return solid2(shapely.intersection(solid2(a), solid2(b), grid_size=Q))
def add(a, b): return solid2(shapely.union(solid2(a), solid2(b), grid_size=Q))
def opened(g, r): return g.buffer(-r, join_style='mitre').buffer(r, join_style='mitre', mitre_limit=2)
def runs(k):
    k = np.concatenate([[0], np.asarray(k, int), [0]]); d = np.diff(k); return list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1) - 1))

def deck_holes(decks):
    """Adds `fill` to each deck and returns the ground to cut away."""
    H = []; ends = [(tuple(np.round(q['p'][k], 1)), id(q)) for q in decks if q['kind'] not in ('metro', 'foot') for k in (0, -1)]
    joined = lambda d, k: any(i != id(d) and np.hypot(d['p'][k][0] - q[0], d['p'][k][1] - q[1]) < 1 for q, i in ends)      # goes on as another deck
    for d in decks:
        d['fill'] = []
        if d['kind'] in ('metro', 'foot'): continue
        p, s = d['p'], cum(d['p']); ln = LineString(p); L = s[-1]
        if d['kind'] == 'underpass':
            iv = [(0.0, L)]
            for a, b in d['cover']: iv = [(0.0, a), (b, L)]
        else:
            dy = d['y'] - d['gy']; blocked = np.zeros(len(p), bool)
            for k in d.get('cross', []): blocked[max(k - 1, 0):k + 2] = True
            iv = [(s[a], s[b]) for a, b in runs((dy < 4.4) & ~blocked) if s[b] - s[a] > 6]
        for a, b in iv:
            if b - a < .5: continue
            d['fill'].append([round(float(a), 2), round(float(b), 2)]); flush = lambda k: abs(d['y'][k] - d['gy'][k]) < .12 and not joined(d, k)      # at its foot the ribbon overlaps the ground
            if a == 0 and flush(0) and b > 2: a = .45
            if b == L and flush(-1) and b - a > 2: b = L - .45
            H.append(substring(ln, a, b).buffer(d['w'] / 2, cap_style='flat', join_style='mitre'))
    return U(H)

def cover():
    """Vegetation index of the December 2026 satellite scene (Sentinel-2, 10 m) on the height grid."""
    d = np.load(f'{RAW}/sat/s2_2026-12-13.npz'); n, r = d['B08'].astype(float), d['B04'].astype(float); return (n - r) / np.maximum(n + r, 1)

def rough(x, z, s, seed):
    """Smooth value noise 0..1."""
    from ground_mesh import noise
    return noise(x, z, s, seed)

def capitaland_walk(paved):
    """Between CapitaLand's front lane and Inorbit Mall Road, laid before the medians (the lane closes the strip off, so it would count as one):
    bed of bare earth behind the footpath (street view April 2026, the front's modeller), 3 m footpath and kerb along the road."""
    from roads_local import uo; R_ = lambda u0, u1, o0, o1: Polygon([uo(u0, o0), uo(u1, o0), uo(u1, o1), uo(u0, o1)])
    strip = [R_(50, 86, 13.5, 25), R_(99, 180, 13.5, 25)]; road = [g for g in flat(paved.intersection(R_(40, 200, 17.6, 40)))]; road = unary_union([g for g in road if g.area > 200]); out = []
    for s in strip:
        g = [p for p in flat(s.difference(paved)) if p.area > 5]; g = unary_union([p for p in g if p.intersects(R_(50, 180, 14, 17))]); kerb = g.intersection(road.buffer(.15)); walk = g.intersection(road.buffer(3.15)).difference(kerb)
        edge = R_(50, 180, 13.5, 13.68).intersection(g)      # raised edge of the bed towards the front lane
        out += [('kerb_bw', kerb), ('kerb', edge), ('footpath', walk), ('soil', g.difference(unary_union([kerb, walk, edge])))]
    return out

def capitaland():
    """Front of CapitaLand on Inorbit Mall Road, in (u, out) of its dossier (the front's modeller): (drives of exposed aggregate), stretch with a 3 m footpath, low green behind it."""
    from roads_local import uo; R_ = lambda u0, u1, o0, o1: Polygon([uo(u0, o0), uo(u1, o0), uo(u1, o1), uo(u0, o1)])
    return [('concrete', R_(35.5, 50, 0, 20.9)), ('concrete', R_(86, 99, 13.5, 20.9)), ('concrete', R_(180, 192, 13.5, 20.9))], R_(50, 194, 15, 21), R_(61, 174, 13.5, 18)

def steep_cells(g, limit):
    """4 m cells in which the ground is steeper than `limit` somewhere, with rounded outline."""
    h = g.h; dx = np.diff(h, axis=1) / STEP; dz = np.diff(h, axis=0) / STEP; s = np.hypot(np.maximum(np.abs(dx[:-1]), np.abs(dx[1:])), np.maximum(np.abs(dz[:, :-1]), np.abs(dz[:, 1:]))); j, i = np.nonzero(s > limit)
    return unary_union(shapely.box(TX0 + i * STEP, TZ0 + j * STEP, TX0 + (i + 1) * STEP, TZ0 + (j + 1) * STEP).tolist()).buffer(2, quad_segs=3).buffer(-3, quad_segs=3).buffer(1.2, quad_segs=3)

def noses(med):
    """Narrow ends of medians and lane dividers: (tip x, tip z, direction inwards). Trial behind HYD_NOSE=1: the last .6 m slope down to the road. Off until Ground.at gives the wheel the same slope."""
    out = []
    for p in flat(med):
        if p.area < 3: continue
        r = p.exterior; n = int(r.length / .15)
        if n < 60: continue
        q = shapely.get_coordinates(shapely.line_interpolate_point(r, np.arange(n) * r.length / n)); m = int(round(1.5 / (r.length / n))); a, b = np.roll(q, m, 0), np.roll(q, -m, 0); ch = np.hypot(*(a - b).T); mid = (a + b) / 2; ok = np.flatnonzero((ch < 1.9) & (np.hypot(*(mid - q).T) > .5))
        ok = ok[shapely.contains_xy(p, mid[ok])]; got = []
        for i in ok[np.argsort(ch[ok])]:
            if all(np.hypot(*(q[i] - g)) > 2.5 for g in got): got.append(q[i]); d = mid[i] - q[i]; out.append((*q[i], *(d / np.hypot(*d))))
    return np.array(out).reshape(-1, 4)

def main():
    c = Clock(); L = load('level'); E, nodes, decks = L['edges'], L['nodes'], L['decks']; area = box(TX0, TZ0, TX1, TZ1); trial = os.environ.get('HYD_CUT')      # HYD_CUT=x0,z0,x1,z1: only this cut-out, for tests
    if trial: area = box(*map(float, trial.split(',')))
    at = lambda e: not (e['bridge'] or e['tunnel'] or e['emb'])
    ln = [LineString(e['p']) for e in E]; R = [i for i, e in enumerate(E) if at(e) and e['cls'] != 'foot']; RF = R + [i for i, e in enumerate(E) if at(e) and e['cls'] == 'foot' and not e['steps']]; etree = STRtree([ln[i] for i in RF])
    for d in decks:                                       # samples of a deck with a road straight below
        if d['kind'] in ('flyover', 'cable', 'ramp'):
            P = shapely.points(d['p']); w = d['w']; dl = LineString(d['p']); rib = dl.buffer(w / 2 - .4, cap_style='flat'); X = set()      # anything that passes under the ribbon keeps its way free
            for j in etree.query(rib, predicate='intersects'):
                i = RF[j]; x = ln[i].intersection(rib)
                if x.length < 1.0: continue
                D = shapely.distance(P, x); q = np.flatnonzero(D < E[i]['w'] / 2 + 2); h = d['y'][q] - d['gy'][q]; X |= set(q[h > (2.0 if E[i]['cls'] == 'foot' else 2.5)].tolist())
            d['cross'] = sorted(X)
    hole = deck_holes(decks); c('holes for ramps and trenches', round(hole.area), 'm2')

    # asphalt
    kind = lambda e: 'dirt' if e['surf'] == 'dirt' else 'concrete' if e['surf'] == 'concrete' else 'asphalt' if e['cls'] in MAJOR else 'asphalt_old'
    parts = defaultdict(list); inc = defaultdict(list)
    for i in R:
        e = E[i]; parts[kind(e)].append(ln[i].buffer(e['w'] / 2, cap_style='flat', quad_segs=3)); inc[e['a']].append((i, 0)); inc[e['b']].append((i, 1))
    order = ('asphalt', 'concrete', 'asphalt_old', 'dirt')
    for n, I in inc.items():
        if len(I) < 2: continue
        hw = sorted((E[i]['w'] / 2 for i, _ in I), reverse=True); o = Point(nodes[n][:2]); k = min((kind(E[i]) for i, _ in I), key=order.index)
        kc = any('park' in E[i] for i, _ in I)      # Knowledge City Road is concrete, the roads it meets are not: each pavement keeps to its own arms
        if kc:
            for q in {kind(E[i]) for i, _ in I}:
                own = sorted((E[i]['w'] / 2 for i, _ in I if kind(E[i]) == q), reverse=True)
                if len(own) > 1: parts[q].append(o.buffer(own[1], quad_segs=4))
            k = 'concrete'
        else: parts[k].append(o.buffer(hw[1], quad_segs=4))
        if len(I) < 3: continue
        big = sorted(E[i]['cls'] in MAJOR for i, _ in I)[-3:]; r = 6.5 if sum(big) >= 3 else 4.5 if any(big) else 2.8
        stub = []
        for i, end in I:
            s = min(ln[i].length, hw[0] + 3.2 * r); stub.append((substring(ln[i], 0, s) if end == 0 else substring(ln[i], ln[i].length - s, ln[i].length)).buffer(E[i]['w'] / 2, cap_style='flat', quad_segs=2))
        u = unary_union(stub); f = u.buffer(r, quad_segs=5).buffer(-r, quad_segs=5).difference(u.buffer(-.05))
        f = f.intersection(o.buffer(hw[0] + 2.4 * r)); parts[k] += [p for p in polys(f) if p.area > .3]
    # where a ramp lands, the road starts as wide as the ramp and narrows over 20 m
    mouths = 0
    for d in decks:
        if d['kind'] in ('metro', 'foot') or d['e'] is None: continue
        for key, k, m in (('a', 0, 1), ('b', -1, -2)):
            if abs(d['y'][k] - d['gy'][k]) > .15: continue
            o = d['p'][k] - d['p'][m]; o /= max(np.hypot(*o), 1e-6); best = None
            for i, end in inc.get(d['e'][key], []):
                q = E[i]['p'] if end == 0 else E[i]['p'][::-1]; u = q[1] - q[0]; al = u @ o / max(np.hypot(*u), 1e-6)
                if al > .7 and (best is None or E[i]['w'] * al > best[0]): best = (E[i]['w'] * al, i, q)
            if best is None: continue
            _, i, q = best; sc = cum(q); L_ = min(20., sc[-1]); hw = E[i]['w'] / 2; nr = normals(q); st = np.concatenate([[0], np.linspace(min(3., L_ / 2), L_, 5)]); wd = np.maximum(np.interp(st, [0, min(3., L_ / 2), max(L_, .1)], [d['w'] / 2, d['w'] / 2, hw if L_ > 15 else d['w'] / 2]), hw)
            c_ = np.stack([np.interp(st, sc, q[:, 0]), np.interp(st, sc, q[:, 1])], 1); n_ = np.stack([np.interp(st, sc, nr[:, 0]), np.interp(st, sc, nr[:, 1])], 1); n0 = np.array([o[1], -o[0]]); n0 = n0 if n0 @ n_[0] > 0 else -n0; back = d['p'][k] - o * .9
            g = Polygon([back + n0 * d['w'] / 2, d['p'][k] + n0 * d['w'] / 2, *(c_ + n_ * wd[:, None])[1:], *(c_ - n_ * wd[:, None])[1:][::-1], d['p'][k] - n0 * d['w'] / 2, back - n0 * d['w'] / 2]); parts[kind(E[i])].append(g if g.is_valid else g.buffer(0)); mouths += 1
    c('ramp mouths widened', mouths)
    import ground_kcroad; KC = ground_kcroad.surfaces()
    for k, g in KC[0]: parts[k].append(g)
    done = hole; out = []
    def layer(key, g, minw=.06, simp=0):
        """Adds g minus everything above; slivers thinner than minw go back to the layers below."""
        nonlocal done
        if g is None or g.is_empty: return Polygon()
        if simp: g = g.simplify(simp)
        g = cut(cap(g, area), done)
        if minw: g = cap(opened(g, minw), g)
        g = unary_union(flat(g)); 
        if g.is_empty: return g
        out.append((key, g)); done = add(done, g); return g
    A = {}
    for k in order: A[k] = layer(k, U(parts[k]).simplify(.03), .1)
    # places whose surfaces come from photographs: (paved with the roads), (solids beside them)
    import ground_inorbit, ground_mindspace, ground_kerbs; from ground_sattva import surfaces_, mall_ground; FR = [a + b + k for a, b, k in zip(surfaces_(), ground_inorbit.surfaces(), ([], KC[1]))]; FR[1] += capitaland()[0] + ground_mindspace.pavement() + ground_mindspace.paved()
    for k, g in FR[0]: g = layer(k, g); A[k] = add(A[k], g)
    Aall = U([a for a in A.values() if not a.is_empty]); FR[1] += capitaland_walk(Aall); solid = add(add(Aall, hole), U([g for _, g in FR[1]])); c('asphalt', {k: round(a.area) for k, a in A.items()})

    for k, g in FR[1]: layer(k, g, .04)

    # medians: ground right of one carriageway and right of the opposite one (keep left -> the median is on the right)
    one = [i for i in R if E[i]['oneway'] and E[i]['cls'] in MAJOR and ln[i].length > 6] + [i for i, e in enumerate(E) if e['oneway'] and (e['bridge'] or e['emb']) and e['cls'] in MAJOR and ln[i].length > 6 and e['layer'] <= 1]
    right = [ln[i].buffer(26, single_sided=True) for i in one]; t1 = STRtree([ln[i] for i in one]); M = []
    for x, i in enumerate(one):
        if not at(E[i]): continue
        for y in t1.query(ln[i], predicate='dwithin', distance=26):
            j = one[y]
            if (y <= x and at(E[j])) or not right[x].intersects(ln[j]): continue
            m = ln[j].interpolate(ln[j].project(ln[i].interpolate(.5, normalized=True))); t = ln[j].project(m)
            u = np.subtract(ln[i].interpolate(ln[i].length / 2 + 1).coords[0], ln[i].interpolate(ln[i].length / 2 - 1).coords[0]); v = np.subtract(ln[j].interpolate(min(t + 1, ln[j].length)).coords[0], ln[j].interpolate(max(t - 1, 0)).coords[0])      # a distance below 0 would count from the far end
            if u @ v < 0: M.append(right[x].intersection(right[y]))
    fence = [Polygon(r) for p in polys(solid) for r in p.interiors if Polygon(r).area < 1400]; bt = [Polygon(way_xz(b)) for b in load_osm('buildings') if b['type'] == 'way' and len(b['geometry']) > 3]; bt = [b if b.is_valid else b.buffer(0) for b in bt]; bt = [b for b in bt if b.intersects(area)] if trial else bt; btree = STRtree(bt)
    fence = [f for f in fence if not any(bt[j].intersection(f).area > 25 for j in btree.query(f))]
    major = unary_union([ln[i].buffer(E[i]['w'] / 2 + .5) for i in R if E[i]['cls'] in MAJOR]); fence = [f for f in fence if f.boundary.intersection(major).length > .75 * f.boundary.length]
    gaps = cut(solid.buffer(1.1, quad_segs=2).buffer(-1.1, quad_segs=2), solid); gaps = unary_union([g for g in flat(gaps) if g.area > .8 and g.distance(major) < .1])
    ring = [Polygon(p.exterior) for p in polygonize(unary_union([ln[i] for i in R if E[i]['rab']]))]; ring = [r for r in ring if 30 < r.area < 9000 and not any(bt[j].intersection(r).area > 25 for j in btree.query(r))]
    med = cut(U([m for q in M for m in flat(q)] + fence + flat(gaps) + ring), solid)
    # pockets left between a median and the asphalt around it belong to the median; hairline slits are closed
    both = add(solid, med); pocket = [Polygon(r) for p in polys(both) for r in p.interiors if Polygon(r).area < 700]; pocket = [f for f in pocket if f.distance(major) < .5 and not any(bt[j].intersection(f).area > 4 for j in btree.query(f))]
    med = cut(U([med] + pocket), solid); med = cut(med.buffer(.35, join_style='mitre').buffer(-.35, join_style='mitre'), solid); med = opened(med, .14)
    # a median has road along its sides; pieces that touch it only with an end are left over from bends
    beside = solid.buffer(.45, quad_segs=2); shapely.prepare(beside); parts_ = [m for m in flat(med) if m.area > 1.0]; keep_ = [m.boundary.intersection(beside).length > .4 * m.length for m in parts_]; c('left-over pieces of median dropped', len(parts_) - sum(keep_), [tuple(round(v) for v in m.centroid.coords[0]) for m, k in zip(parts_, keep_) if not k and m.area > 12][:12])
    med = unary_union([m for m, k in zip(parts_, keep_) if k]).simplify(.04); wide = opened(med, .8); narrow = cut(med, wide)
    wide = unary_union([w for w in flat(wide) if w.area > 5]); core = wide.buffer(-.2, join_style='mitre')
    med_all = layer('median', core, .1); layer('median_hard', cut(narrow.buffer(-.15, join_style='mitre'), core), .1); layer('kerb_yb', med, .04); c('medians and islands', round(med.area), 'm2')

    PARK = ground_mindspace.park(); KNOWN = [(capitaland()[1], 3.0)]      # footpaths seen without a break, and their width
    # footpaths on the left kerb, broken on lesser roads
    FW = {'primary': 2.4, 'secondary': 2.2, 'tertiary': 1.8, 'link': 1.8}; MISS = {'primary': .06, 'secondary': .12, 'tertiary': .34, 'link': .1}; F = {'kerb_bw': [], 'kerb': []}; rng = np.random.default_rng(7)
    for i in R:
        e = E[i]
        if e['cls'] not in FW or ln[i].length < 4 or e['rab']: continue
        for side in ((-1,) if e['oneway'] else (-1, 1)):
            n = max(1, round(ln[i].length / 38)); keep = rng.random(n) > MISS[e['cls']]; wide_ = np.full(n, FW[e['cls']])
            for q in range(n):
                s = ln[i].length * (q + .5) / n; a, b = np.array(ln[i].interpolate(max(s - .5, 0)).coords[0]), np.array(ln[i].interpolate(s + .5).coords[0]); u = (b - a) / max(np.hypot(*(b - a)), 1e-6); m = Point((a + b) / 2 - side * (e['w'] / 2 + 1) * np.array([u[1], -u[0]]))
                w = 2.0 if ground_inorbit.FRONT_WAY in e['ways'] else next((w for g, w in KNOWN if g.contains(m)), 0)
                if w: keep[q], wide_[q] = True, w
            for a, b in [r for w in np.unique(wide_) for r in runs(keep & (wide_ == w))]:
                s = substring(ln[i], ln[i].length * a / n, ln[i].length * (b + 1) / n); F['kerb' if e['cls'] == 'tertiary' and not PARK.contains(ln[i].interpolate(.5, normalized=True)) else 'kerb_bw'].append(s.buffer(side * (e['w'] / 2 + wide_[a]), single_sided=True, quad_segs=3))
    blds = unary_union([b.buffer(.4, join_style='mitre') for b in bt]); near = Aall.buffer(.15, quad_segs=2)
    for k in ('kerb_bw', 'kerb'):
        f = cut(cut(U(F[k]), done), blds); f = opened(f, .4).simplify(.03); f = unary_union([g for g in flat(f) if g.area > 5])
        layer('footpath', cut(f, near), .25); layer(k, f, .04)
    layer('grass', cut(unary_union([ground_inorbit.BANK, capitaland()[2]]), blds), .2)
    c('footpaths', round(sum(g.area for k, g in out if k == 'footpath')), 'm2')

    SH = {'residential': .8, 'service': .5}
    sh = U([ln[i].buffer(E[i]['w'] / 2 + SH.get(E[i]['cls'], 1.5), cap_style='flat', quad_segs=2) for i in R if E[i]['surf'] != 'dirt'])
    layer('shoulder', sh.simplify(.06), .15)
    layer('path', U([ln[i].buffer(e['w'] / 2, quad_segs=2) for i, e in enumerate(E) if e['cls'] == 'foot' and at(e)]).simplify(.05), .15)
    layer('rock', ground_mindspace.PIT.buffer(1.5), .1)
    layer('concrete', mall_ground()[1], .1)
    # Knowledge City Road: trodden earth of the lay-by (photo Knowledge_City_2) and the rock mass behind it, outlines from the modeller of that front
    if not DISTRICT: layer('rock', Polygon([(-150, 800), (-330, 660), (-357, 695), (-257, 763), (-181, 839)]).buffer(0), .1); layer('soil', Polygon([(-155, 794), (-240, 728), (-247, 714), (-239, 699), (-141, 778)]).buffer(0), .1)
    wat = U([w['poly'] for w in L['water']]); layer('water', wat, .3, .35); c('shoulders, paths, water')

    land = defaultdict(list)
    KEY = {('leisure', 'park'): 'grass', ('leisure', 'garden'): 'grass', ('leisure', 'pitch'): 'grass', ('leisure', 'playground'): 'grass', ('landuse', 'grass'): 'grass', ('natural', 'grassland'): 'grass', ('leisure', 'golf_course'): 'grass', ('leisure', 'dog_park'): 'grass', ('landuse', 'meadow'): 'grass',
           ('natural', 'scrub'): 'scrub', ('natural', 'wood'): 'scrub', ('landuse', 'forest'): 'scrub', ('natural', 'heath'): 'scrub', ('natural', 'wetland'): 'scrub', ('natural', 'tree_row'): 'scrub', ('landuse', 'construction'): 'soil', ('landuse', 'brownfield'): 'soil', ('landuse', 'railway'): 'ballast',
           ('landuse', 'commercial'): 'plaza', ('landuse', 'retail'): 'plaza', ('landuse', 'residential'): 'plot', ('landuse', 'education'): 'plaza', ('landuse', 'industrial'): 'plaza', ('landuse', 'government'): 'plot'}
    for e in load_osm('land'):
        k = next((KEY[q] for q in e.get('tags', {}).items() if q in KEY), None)
        if not k or (e['tags'].get('natural') == 'water'): continue
        rings = [way_xz(e)] if e['type'] == 'way' else [way_xz(m) for m in e['members'] if m.get('role') == 'outer' and 'geometry' in m]
        for r in rings:
            if len(r) > 3 and np.hypot(*(r[0] - r[-1])) < 1:
                g = Polygon(r); g = g if g.is_valid else g.buffer(0)
                if not trial or g.intersects(area): land[k].append((g, e['tags']))
    small = lambda k: U([g for g, t in land[k] if g.area < 2.5e5])
    from terrain_dem import contour
    nd = cover(); gx, gz = np.meshgrid(TX0 + np.arange(NX) * STEP, TZ0 + np.arange(NZ) * STEP); h = Grid(L['h'] / 100.0); sl_ = np.hypot(h.at(gx + 6, gz) - h.at(gx - 6, gz), h.at(gx, gz + 6) - h.at(gx, gz - 6)) / 12
    patch = lambda f, lv, amin, sm=.8: U([p.buffer(1.5, quad_segs=1).buffer(-3, quad_segs=1).buffer(1.5, quad_segs=1).simplify(.9) for p in contour(f, lv, sm) if p.area > amin])
    layer('grass', small('grass'), .3, .25)
    layer('ballast', small('ballast'), .3, .3)
    bfar = unary_union([b.buffer(5, quad_segs=2) for b in bt]); town = unary_union([b.buffer(9, quad_segs=1) for b in bt]).buffer(-3, quad_segs=1); com = small('plaza'); lots = unary_union([add(small('plot'), town), com])
    # rock: nobody has mapped the outcrops. guess: steep wild ground, more of it on the granite around Durgam Cheruvu, in patches
    lake = next((w['poly'] for w in L['water'] if w['name'] == 'Durgam Cheruvu'), box(1e5, 1e5, 1e5 + 1, 1e5 + 1)); wild = cut(area, U([lots, bfar, small('grass')])); ld = shapely.distance(shapely.points(gx, gz), lake)
    score = sl_ / .30 + .9 * (rough(gx, gz, 46, 31) - .5) + .7 * (rough(gx, gz, 15, 32) - .5) + .22 * np.exp(-ld / 220) - .5 * np.clip(nd - .45, 0, 1)
    layer('rock', cap(patch(score, 1.02, 60, .6), wild), .6)
    layer('scrub', cut(small('scrub'), bfar), 1, .4)
    green = patch(nd, .50, 350); layer('grass', cut(cap(green, lots), unary_union([b.buffer(1.5, join_style='mitre') for b in bt])), .8, .5)      # planted yards and lawns
    # nobody paves a slope: where a compound's ground falls more than 1 in 3.3 it is a planted bank (guess: planted; real ones may be walls)
    bank = cap(steep_cells(h, .30), com); layer('grass', opened(cut(bank, bfar.buffer(-4.5)), .5), .5); c('planted banks instead of paving', round(bank.area), 'm2')
    layer('plaza', cut(com, small('soil')), .5, .4); layer('soil', small('soil'), .5, .4)
    layer('plot', add(small('plot'), town), .5, .6)
    layer('scrub', patch(nd, .30, 250), .8, .5)
    rest = cut(area, done); out.append(('soil', unary_union(flat(rest)))); c('land', {k: round(g.area) for k, g in out[-6:]})

    P = [('hole', p) for p in flat(cap(hole, area))] + [(k, p) for k, g in out for p in flat(g)]
    tot = sum(p.area for _, p in P); c(f'{len(P)} polygons, area {tot:.1f} of {area.area:.1f} m2, difference {tot - area.area:+.2f}')
    nose = noses(med) if os.environ.get('HYD_NOSE') else np.zeros((0, 4)); cuts = [g for x, z, dx, dz in nose for g in shapely.get_parts(LineString([(x + dx * .6 - dz * 1.2, z + dz * .6 + dx * 1.2), (x + dx * .6 + dz * 1.2, z + dz * .6 - dx * 1.2)]).intersection(med)) if g.length > .05]; c('median ends sloped down:', len(nose))
    save_network(P, decks, nose, cuts, c)

def save_network(P, decks, nose, cuts, c):
    """Node all surface boundaries together at tile edges before triangulation."""
    grid = cuts + [LineString([(TX0 + i * TILE, TZ0), (TX0 + i * TILE, TZ1)]) for i in range(int((TX1 - TX0) / TILE) + 1)] + [LineString([(TX0, TZ0 + j * TILE), (TX1, TZ0 + j * TILE)]) for j in range(int((TZ1 - TZ0) / TILE) + 1)]
    net = shapely.union_all(np.array([p.boundary for _, p in P] + grid, dtype=object), grid_size=Q)
    xy, idx = shapely.get_coordinates(net.geoms if hasattr(net, 'geoms') else [net], return_index=True); same = idx[1:] == idx[:-1]; seg = np.hstack([xy[:-1][same], xy[1:][same]]); k = np.round((seg - [TX0, TZ0, TX0, TZ0]) / Q).astype(np.int64)
    k = k[(k[:, 0] != k[:, 2]) | (k[:, 1] != k[:, 3])]; sw = (k[:, 0] > k[:, 2]) | ((k[:, 0] == k[:, 2]) & (k[:, 1] > k[:, 3])); k[sw] = k[sw][:, [2, 3, 0, 1]]; k = np.unique(k, axis=0)
    c(f'{len(k)} noded segments'); save('polys', {'polys': P, 'seg': k, 'decks': decks, 'nose': nose}); c('saved')

if __name__ == '__main__': main()
