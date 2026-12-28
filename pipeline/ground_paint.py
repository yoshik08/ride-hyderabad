"""Road paint and speed breakers, as strokes in plan (ground_mesh.py lays them on the mesh). Output BUILD/paint.pkl.

Pattern after IRC:35: lane lines 0.10 m wide, 3 m long every 9 m; edge lines 0.15 m; stop lines 0.30 m; zebra bars 0.5 m wide and
3 m long; arrows 5 m. Where OSM maps no speed breakers (it maps none here) their places are a guess: before a lane meets a main
road, and every 130 m or so along long colony roads. Profiles follow IRC:99 loosely: 3.7 m x 0.10 m, small humps 0.9 m x 0.06 m."""
from geo import *
import shapely
from shapely import STRtree, LineString, Point, Polygon
from ground_sattva import ac
import ground_kcroad
from collections import defaultdict
MAJOR = ('trunk', 'primary', 'secondary', 'tertiary', 'link'); WHITE, YELLOW, BLACK, BUMP = 1, 2, 3, 4

class Strokes:
    def __init__(s): s.q, s.o, s.d, s.c, s.w, s.e = [], [], [], [], [], []
    def add(s, quad, col, wear, edge): 
        s.q.append(np.asarray(quad, float)); d = s.q[-1][1] - s.q[-1][0]; s.o.append(s.q[-1][0]); s.d.append(d / max(np.hypot(*d), 1e-9)); s.c.append(col); s.w.append(wear); s.e.append(edge)

class Line:
    """Fast points on a centre line: at(s, side) with side positive to the right of travel."""
    def __init__(s, p): s.p = p; s.s = cum(p); s.L = s.s[-1]; n = normals(p); s.n = -n              # right-hand normals
    def at(s, t, side=0.):
        t = np.clip(t, 0, s.L); x = np.array([np.interp(t, s.s, s.p[:, 0]), np.interp(t, s.s, s.p[:, 1])]); n = np.array([np.interp(t, s.s, s.n[:, 0]), np.interp(t, s.s, s.n[:, 1])]); return x + n / max(np.hypot(*n), 1e-9) * side
    def quad(s, a, b, l, r): return [s.at(a, l), s.at(b, l), s.at(b, r), s.at(a, r)]

def arrow(kind):
    """Pavement arrow, 5 m long, as convex parts in (along, right) metres."""
    shaft = [(0, -.08), (3.2, -.08), (3.2, .08), (0, .08)]; head = [(3.2, -.42), (5, 0), (3.2, .42)]; out = []
    if 's' in kind: out += [shaft, head]
    for c, k in (('l', -1), ('r', 1)):
        if c in kind: out += [[(1.6 if 's' in kind else 0, -.08), (1.9, -.08), (1.9, .08), (1.6 if 's' in kind else 0, .08)]] if 's' not in kind else []; out += [[(1.6, 0), (2.5, k * .55), (2.7, k * .42), (1.9, 0)], [(2.05, k * .78), (3.15, k * .82), (2.75, k * .1)]]
    return out

def main():
    c = Clock(); L = load('level'); E, nodes = L['edges'], L['nodes']; P = load('polys'); rng = np.random.default_rng(11); S = Strokes()
    at = [i for i, e in enumerate(E) if not (e['bridge'] or e['tunnel'] or e['emb']) and e['cls'] != 'foot' and e['surf'] != 'dirt']
    hole = [p for k, p in P['polys'] if k == 'hole']; pave = [LineString(E[i]['p']).buffer(E[i]['w'] / 2, cap_style='flat') for i in at]; pt = STRtree(pave); own = np.array(at); where = {i: k for k, i in enumerate(at)}; big = np.array([E[i]['cls'] in MAJOR for i in at]); lines = {i: Line(E[i]['p']) for i in at}
    inc = defaultdict(list)
    for i in at: inc[E[i]['a']].append((i, 0)); inc[E[i]['b']].append((i, 1))
    def out_dir(i, end): p = E[i]['p']; d = p[1] - p[0] if end == 0 else p[-2] - p[-1]; return d / max(np.hypot(*d), 1e-9)
    # how far each end of an edge lies inside crossing main roads
    trim = {}
    for n, I in inc.items():
        for i, end in I:
            if E[i]['cls'] not in MAJOR: continue
            d = out_dir(i, end); o = [j for j, e2 in I if j != i and E[j]['cls'] in MAJOR and d @ out_dir(j, e2) > -.86]
            if not o: continue
            ln = lines[i]; t = 0.
            S_ = np.arange(0, min(ln.L, 40), .5); q = shapely.points(np.array([ln.at(s if end == 0 else ln.L - s, k * E[i]['w'] / 2) for s in S_ for k in (-.9, 0, .9)])); u = shapely.union_all([pave[where[j]] for j in o]).buffer(.3); shapely.prepare(u); free = np.flatnonzero(~shapely.intersects(u, q).reshape(-1, 3).any(1)); t = float(S_[free[0]]) if len(free) else 40.
            trim[i, end] = t
    c('junction mouths', len(trim))
    sig = {n for n, v in enumerate(nodes) if v[2] & 1}; zebra = stops = 0; blocked = defaultdict(list)       # blocked: stretches of an edge kept free of lane lines
    def cross_walk(i, s0, s1, wear):
        nonlocal zebra
        e, ln = E[i], lines[i]; n = int((e['w'] - .4) // 1.0); off = -(n - .5) / 2
        for k in range(n): S.add(ln.quad(s0, s1, off + k - .25 + .0, off + k + .25), WHITE, wear + rng.integers(0, 50), -1)
        blocked[i].append((min(s0, s1) - .4, max(s0, s1) + .4)); zebra += 1
    for (i, end), t in trim.items():
        e, ln = E[i], lines[i]; n = e['a'] if end == 0 else e['b']
        arms = sum(E[j]['cls'] in ('trunk', 'primary', 'secondary', 'tertiary') for j, _ in inc[n])
        if n not in sig and not (arms >= 3 and t > 1.5 and e['cls'] != 'trunk' and 1310173483 not in e['ways'] and rng.random() < .45): continue      # guess: OSM maps few of them
        if ln.L < t + 16 or e['rab'] or e['cls'] == 'link' or e.get('bend') or (not DISTRICT and ground_kcroad.no_zebra(nodes[n])): continue
        P0 = lambda s: s if end == 0 else ln.L - s
        arriving = end == 1 or not e['oneway']; w = 40 + int(rng.integers(0, 60)); z = t + 1.2
        cross_walk(i, *sorted((P0(z), P0(z + 3.0))), w)
        if arriving:
            hw = e['w'] / 2; lo, hi = (-hw + .2, hw - .2) if e['oneway'] else ((-hw + .2, -.1) if end == 1 else (.1, hw - .2)); a, b = sorted((P0(z + 4.0), P0(z + 4.3))); S.add(ln.quad(a, b, lo, hi), WHITE, w, -1); stops += 1; blocked[i].append((a - .1, b + .1))
            n_ = max(1, e['lanes'] if e['oneway'] else e['lanes'] // 2)
            if ln.L > t + 40:
                for k in range(n_):
                    y = lo + (hi - lo) * (k + .5) / n_; kind = 's' if n_ > 2 and 0 < k < n_ - 1 else 'sl' if k == 0 and n_ > 1 else 'sr' if n_ > 1 else 's'
                    if end == 0: kind = kind.translate(str.maketrans('lr', 'rl'))                   # travelling b -> a: sides swap in edge terms
                    base = P0(z + 19 + 5); sg = 1 if end == 1 else -1
                    if end == 0 and not e['oneway']: kind = kind.translate(str.maketrans('lr', 'rl'))
                    for part in arrow(kind): S.add([ln.at(base + sg * u, y + (v if end == 1 else -v)) for u, v in part], WHITE, w + 20, -1)
    for x, z in L['crossings']:                                                                      # mapped crossings away from signals
        for k in pt.query(Point(x, z), predicate='dwithin', distance=1.0):
            i = int(own[k])
            if E[i]['cls'] not in ('primary', 'secondary', 'tertiary') or E[i]['rab']: continue
            s = LineString(E[i]['p']).project(Point(x, z))
            if any(a - 6 < s < b + 6 for a, b in blocked[i]) or s < 3 or s > lines[i].L - 3: continue
            cross_walk(i, s - 1.5, s + 1.5, 70)
    if MIYAPUR:
        for i, centre in L['school_crossings']:
            cross_walk(i, centre - 1.65, centre + 1.65, 15)
            blocked[i].append((centre - 2, centre + 2))
        for i, s in L['school_approaches']:
            hw = E[i]['w'] / 2
            for k in range(5):
                S.add(lines[i].quad(s + .68 * k, s + .68 * k + .21, -hw + .32, hw - .32), YELLOW if k == 2 else WHITE, 32, -1)
    elif not DISTRICT:
        # six white bars across the south-east-bound lanes before the signal beside Knowledge City (photograph kv3322917_0117; guess: 0.3 m wide, 0.45 m apart)
        i = min((i for i, e in enumerate(E) if 310895560 in e['ways']), key=lambda i: LineString(E[i]['p']).distance(Point(56, 361))); s = LineString(E[i]['p']).project(Point(56, 361)); hw = E[i]['w'] / 2
        for k in range(6): S.add(lines[i].quad(s + .75 * k, s + .75 * k + .3, -hw + .3, hw - .3), WHITE, 60, -1)
        blocked[i].append((s - .6, s + 4.6))
    c('zebra crossings', zebra, 'stop lines', stops)

    # yellow boxes at signals. guess: which junctions have one is not mapped; the pattern (0.2 m frame, 0.15 m diagonals 2 m apart) is IRC:35
    par = {n: n for n in sig}; boxes = 0
    def root(n):
        while par[n] != n: n = par[n]
        return n
    for i in at:
        a, b = E[i]['a'], E[i]['b']
        if a in par and b in par and lines[i].L < 45 and E[i]['cls'] in MAJOR: par[root(a)] = root(b)
    group = defaultdict(set)
    for n in par: group[root(n)].add(n)
    for N in group.values():
        q = []; arms = 0
        for n in N:
            for i, end in inc[n]:
                e, ln = E[i], lines[i]
                if e['cls'] not in MAJOR or (e['b'] if end == 0 else e['a']) in N: continue
                t = min(trim.get((i, end), 0) + .5, ln.L); arms += 1; q += [ln.at(t if end == 0 else ln.L - t, k * (e['w'] / 2 - .3)) for k in (-1, 1)]
        if arms < 3: continue
        hull = shapely.MultiPoint(q).convex_hull; road = shapely.union_all([pave[k] for k in pt.query(hull)]); box_ = shapely.intersection(hull, road).buffer(-.6).buffer(.2)
        if hole: box_ = box_.difference(shapely.union_all([h for h in hole if h.intersects(box_)] or [Polygon()]).buffer(.3))
        g = max(getattr(box_, 'geoms', [box_]), key=lambda v: v.area)
        if g.is_empty or not 50 < g.area < 1800: continue
        g = g.simplify(.4); g = Polygon(g.exterior); boxes += 1; w = 55 + int(rng.integers(0, 40)); r = np.array(g.minimum_rotated_rectangle.exterior.coords); v = r[1] - r[0]; ang = math.atan2(v[1], v[0]); m = np.array(g.centroid.coords[0]); R_ = math.sqrt(g.area) * 2
        def bar(p0, p1, wid):
            L_ = np.hypot(*(p1 - p0)); d = (p1 - p0) / max(L_, 1e-6); s_ = np.array([-d[1], d[0]]) * wid / 2
            for u in np.arange(0, L_ - .05, 5.0): a_, b_ = p0 + d * u, p0 + d * min(u + 5.0, L_); S.add([a_ - s_, b_ - s_, b_ + s_, a_ + s_], YELLOW, w, -1)
        ring = np.array(g.exterior.coords)
        for p0, p1 in zip(ring, ring[1:]): bar(p0, p1, .2)
        for sgn in (1, -1):
            d = np.array([math.cos(ang + sgn * math.pi / 4), math.sin(ang + sgn * math.pi / 4)]); s_ = np.array([-d[1], d[0]])
            for o in np.arange(-R_, R_, 2.0):
                x_ = LineString([m + s_ * o - d * R_, m + s_ * o + d * R_]).intersection(g)
                for l_ in getattr(x_, 'geoms', [x_]):
                    if l_.length > .5: k_ = np.array(l_.coords); bar(k_[0], k_[-1], .15)
    c('yellow boxes', boxes)

    # rumble strips: six bars before a flyover's or underpass's mouth
    foot = {n for e in E if (e['bridge'] or e['tunnel'] or e['emb']) and e['cls'] in MAJOR for n in ((e['a'],) if e['oneway'] else (e['a'], e['b']))}; rumble = 0      # where one begins, not where it lands
    for n in foot:
        for i, end in inc[n]:
            e, ln = E[i], lines[i]
            if end != 1 or not e['oneway'] or e['cls'] not in ('trunk', 'primary', 'secondary') or ln.L < 30 or 1310173483 in e['ways']: continue      # none on the photographs of the start place
            for z in (12.0, 24.0):
                for k in range(6): u = ln.L - z - k * .7; S.add(ln.quad(u, u + .3, -e['w'] / 2 + .45, e['w'] / 2 - .45), YELLOW if z < 20 else WHITE, 60 + int(rng.integers(0, 60)), -1)
                blocked[i].append((ln.L - z - 4, ln.L - z + .5)); rumble += 1
    c('rumble strips', rumble)

    for i in at:
        e, ln = E[i], lines[i]; hw = e['w'] / 2
        if e['cls'] not in MAJOR or ln.L < 5 or e.get('bend'): continue      # no lines in the open junction at T-Works
        base = {'trunk': 30, 'primary': 60, 'secondary': 75, 'tertiary': 110, 'link': 95}[e['cls']]; w = base + int(rng.integers(-20, 40)); free = lambda a, b: not any(a < q and b > p for p, q in blocked[i])
        n = max(e['lanes'], 1); rows = []
        if e.get('park'): rows = [(-hw + e['park'] + (e['w'] - e['park']) * k / n, YELLOW) for k in range(0, n)]; w = min(w + 50, 215)      # Knowledge City Road: worn yellow dashes, the first beside the strip for parked cars
        elif e['oneway']: rows = [(-hw + e['w'] * k / n, WHITE) for k in range(1, n)]
        else:
            rows = [(-hw + e['w'] * k / n, WHITE) for k in range(1, n) if k * 2 != n]; mid = 0.0
            if n >= 4:                                                                                # undivided four lanes: solid yellow centre line
                for a in np.arange(0, ln.L - .5, 6.0):
                    b = min(a + 6, ln.L)
                    if free(a, b): S.add(ln.quad(a, b, -.07, .07), YELLOW, w - 15, i)
            else: rows.append((mid, WHITE))
        if e['rab']: rows = []
        for y, col in rows:
            for a in np.arange(3.0, ln.L - 2, 6.0):      # dash and gap alike (street-kit.md, counted on photo kv_1202985205)
                b = min(a + 3, ln.L)
                if free(a, b): S.add(ln.quad(a, b, y - .05, y + .05), col, w + int(rng.integers(0, 40)), i)
        white = lambda q: not DISTRICT and (lambda v: -230 < v[0] < 130 and abs(v[1] + 6) < 24)(ac(*np.mean(q, 0)))      # in front of Sattva the line at the median is white (dashcam photos)
        if e.get('park') and ground_kcroad.NEAR & set(e['ways']):
            for s0, s1, off in ground_kcroad.SOLID:
                for a in np.arange(0, ln.L - .3, 3.0):
                    b = min(a + 3, ln.L); s_ = float(ground_kcroad.sc(ln.at(a, 0))[0])
                    if s0 <= s_ <= s1 and free(a, b): S.add(ln.quad(a, b, -hw + off - .06, -hw + off + .06), YELLOW, w + int(rng.integers(0, 30)), i + 10 ** 6)
            for s0 in ground_kcroad.RUMBLE:
                d = LineString(e['p']).project(Point(ground_kcroad.xz(s0, 5.)))
                if 3 < d < ln.L - 6:
                    for k in range(6): S.add(ln.quad(d + k * .7, d + k * .7 + .3, -hw + .45, hw - .45), YELLOW, 90 + int(rng.integers(0, 50)), -1)      # guess: colour, number and spacing as on the other bars
        if e['cls'] != 'tertiary' and e['cls'] != 'link':
            for y in (-hw + .3, hw - .3):
                for a in np.arange(0, ln.L - .3, 6.0):
                    b = min(a + 6, ln.L)
                    if free(a, b) and rng.random() > .06: S.add(ln.quad(a, b, y - .07, y + .07), YELLOW if e['oneway'] and y > 0 and not white(ln.quad(a, b, y, y)) else WHITE, w + 25 + int(rng.integers(0, 40)), i + 10 ** 6)
    # drop what runs into a crossing road or over a hole
    G = np.array([shapely.Polygon(q) for q in S.q], dtype=object)
    ed = np.array(S.e); mid = shapely.centroid(G); keep = np.ones(len(G), bool); a, b = pt.query(mid, predicate='intersects'); o = own[b]; self_ = np.where(ed[a] >= 10 ** 6, ed[a] - 10 ** 6, ed[a]); other = (o != self_) & (ed[a] >= 0); isedge = ed[a] >= 10 ** 6; keep[a[other & (big[b] | isedge)]] = False
    ht = STRtree(hole) if hole else None
    if ht is not None: keep[ht.query(G, predicate='intersects')[0]] = False
    c(len(G), 'strokes,', int(keep.sum()), 'kept')

    # speed breakers
    B = []
    def breaker(i, s, wid, h):
        e, ln = E[i], lines[i]; x = ln.at(s); d = ln.at(s + .5) - ln.at(s - .5); q = Point(x)
        if any(abs(b[0] - x[0]) + abs(b[1] - x[1]) < 45 for b in B[-60:]) or (ht is not None and len(ht.query(q, predicate='dwithin', distance=6))): return
        B.append([round(float(x[0]), 2), round(float(x[1]), 2), round(heading(*d), 1), round(e['w'] - .3, 2), wid, h, i])
    for i in at:
        e, ln = E[i], lines[i]
        if e['out'] or e['cls'] in ('trunk', 'primary', 'secondary', 'link') or ln.L < 30: continue
        for end in (0, 1):
            n = e['a'] if end == 0 else e['b']; o = [E[j]['cls'] for j, _ in inc[n] if j != i]
            if e['cls'] in ('residential', 'service') and any(k in ('primary', 'secondary') for k in o) and rng.random() < .55: breaker(i, 11.0 if end == 0 else ln.L - 11.0, .9, .06)
        if e['cls'] == 'tertiary' and ln.L > 150:
            for s in np.arange(90, ln.L - 60, 170): 
                if rng.random() < .6: breaker(i, s + rng.uniform(-20, 20), 3.7, .1)
        elif e['cls'] == 'residential' and ln.L > 170:
            for s in np.arange(80, ln.L - 50, 130):
                if rng.random() < .5: breaker(i, s + rng.uniform(-15, 15), .9, .07)
    if MIYAPUR:
        for i, s in L['school_approaches']:
            breaker(i, s + 4, 2.4, .065)
    c(len(B), 'speed breakers')
    k = np.flatnonzero(keep); geom = G[k]
    save('paint', {'geom': geom, 'tree': STRtree(geom), 'org': np.array(S.o)[k], 'dir': np.array(S.d)[k], 'col': np.array(S.c, np.uint8)[k], 'wear': np.array(S.w, float)[k], 'bumps': [b[:6] for b in B]}); c('saved')

if __name__ == '__main__': main()
