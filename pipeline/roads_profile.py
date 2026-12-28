"""Heights: road profiles at grade, terrain carved to them, then decks (flyovers, underpasses, metro, foot bridges). Output BUILD/level.pkl.

1. Every at-grade road follows the bare terrain as a stiff strip with a grade limit; crossing and neighbouring roads pull each other level.
2. The 4 m height grid takes the road heights under and beside the asphalt; elsewhere it relaxes back to the bare terrain
   (cut and fill slopes about 10 m long) and is levelled inside building footprints. Lake cells hold the bed.
3. Decks are solved per connected structure as a linear program: hard grade and curvature limits, clearance over whatever passes below."""
from geo import *
import shapely, shapely.ops, scipy.sparse as sp, scipy.sparse.linalg as sl
from shapely import STRtree, LineString, Point
from scipy.optimize import linprog
from collections import Counter, defaultdict
from PIL import Image, ImageDraw

GRADE = {'trunk': .055, 'primary': .06, 'secondary': .065, 'tertiary': .07, 'link': .07, 'residential': .105, 'service': .11, 'foot': .16}
STIFF = {'trunk': 45, 'primary': 38, 'secondary': 34, 'tertiary': 26, 'link': 22, 'residential': 15, 'service': 12, 'foot': 8}
CLEAR = 5.5
THICK = {'cable': 1.9, 'flyover': 1.7, 'underpass': 0.9, 'metro': 2.1, 'foot': 0.5, 'ramp': 0.9}

APPROACH_W, APPROACH_OUT = 11.5, .5      # the approaches of the cable bridge carry a kerb strip on their outer side (agreed with the decks' modeller)
def deck_width(e, kind):
    """Ribbon width: carriageway plus parapets, plus the footpath on the cable bridge (25.8 m over both carriageways, published)."""
    return 2 * HALF if e.get('stay') else 7.6 if e['name'] == 'Road No. 45 Elevated Corridor' else APPROACH_W if e['name'] == 'Durgam Cheruvu Cable Bridge Approach' else e['w'] + {'foot': .3, 'underpass': .6, 'ramp': .5}.get(kind, .7)
def is_deck(e): return e['bridge'] or e['tunnel'] or e['emb']

def demote(E):
    """Culverts and tiny mapped bridges with nothing to cross are ordinary road."""
    ln = [LineString(e['p']) for e in E]; tr = STRtree(ln); n = 0
    for i, e in enumerate(E):
        if not e['bridge'] or e.get('keep') or e['cls'] in ('trunk', 'primary', 'secondary', 'link') or ln[i].length > 45: continue
        core = shapely.ops.substring(ln[i], 1.5, max(ln[i].length - 1.5, 1.6)) if ln[i].length > 4 else ln[i]
        if not any(j != i and core.intersects(ln[j]) for j in tr.query(core)): 
            if ln[i].length < 14: e['bridge'] = False; e['layer'] = 0; n += 1
    return n

def at_grade(E, nodes, bare, water, c):
    """Heights for all vertices of at-grade edges (least squares, reweighted for grade and water limits)."""
    G = [i for i, e in enumerate(E) if not is_deck(e)]; var = {}; idx = {}; nv = 0
    for i in G:
        e = E[i]; m = len(e['p']); a = np.zeros(m, int)
        for k, n in ((0, e['a']), (-1, e['b'])):
            if n not in var: var[n] = nv; nv += 1
            a[k] = var[n]
        a[1:-1] = nv + np.arange(m - 2); nv += m - 2; idx[i] = a
    XZ = np.zeros((nv, 2)); 
    for i in G: XZ[idx[i]] = E[i]['p']
    b = bare.at(XZ[:, 0], XZ[:, 1]); wd = np.zeros(nv); rows = []; R, C, V, B, W = [], [], [], [], []; nr = 0
    def add(cols, vals, rhs, w):        # each arg: arrays (k rows, m cols)
        nonlocal nr
        k, m = cols.shape; R.append(np.repeat(np.arange(nr, nr + k), m)); C.append(cols.ravel()); V.append((vals).ravel()); B.append(np.broadcast_to(rhs, k)); W.append(np.broadcast_to(w, k)); nr += k
    seg = []; soft = np.ones(nv, bool)
    for i in G:
        e, a = E[i], idx[i]; d = np.hypot(*np.diff(e['p'], axis=0).T); hold = {'trunk': 60, 'primary': 60, 'secondary': 12, 'tertiary': 2}.get(e['cls'], 1); soft[a] &= hold <= 2; np.add.at(wd, a[:-1], d / 2 * hold); np.add.at(wd, a[1:], d / 2 * hold)
        ell = STIFF[e['cls']]
        if len(a) > 2:
            d1, d2 = d[:-1], d[1:]; h = (d1 + d2) / 2
            add(np.stack([a[:-2], a[1:-1], a[2:]], 1), np.stack([1 / d1, -1 / d1 - 1 / d2, 1 / d2], 1) / np.sqrt(h)[:, None], 0., ell ** 4 * hold)      # where a lane climbs a hill off a main road, the lane gives way
        g = GRADE[e['cls']] if not e['steps'] else .5
        seg.append(np.stack([a[:-1], a[1:], d, np.full(len(d), g)], 1))
    # straight-through continuity at nodes
    at = defaultdict(list)
    for i in G: at[E[i]['a']].append((i, 0)); at[E[i]['b']].append((i, 1))
    for n, L in at.items():
        for x in range(len(L)):
            for y in range(x + 1, len(L)):
                (i, u), (j, v) = L[x], L[y]; pi, pj = E[i]['p'], E[j]['p']; q0 = pi[1] if u == 0 else pi[-2]; q1 = pj[1] if v == 0 else pj[-2]; o = pi[0] if u == 0 else pi[-1]
                d0, d1 = q0 - o, q1 - o; l0, l1 = np.hypot(*d0), np.hypot(*d1)
                if l0 < .2 or l1 < .2 or d0 @ d1 / l0 / l1 > -.8: continue
                ell = min(STIFF[E[i]['cls']], STIFF[E[j]['cls']]); a0 = idx[i][1 if u == 0 else -2]; a1 = idx[j][1 if v == 0 else -2]
                add(np.array([[a0, var[n], a1]]), np.array([[1 / l0, -1 / l0 - 1 / l1, 1 / l1]]) / math.sqrt((l0 + l1) / 2), 0., ell ** 4)
    # neighbours: same ground where their verges overlap
    ln = [LineString(E[i]['p']) for i in G]; tr = STRtree(ln); npair = 0; mouth = np.zeros(nv, bool)
    for e in E:
        if is_deck(e) and e['cls'] != 'foot': mouth[[var[n] for n in (e['a'], e['b']) if n in var]] = True
    for x, i in enumerate(G):
        e = E[i]; P = shapely.points(e['p']); s = None
        for y in tr.query(ln[x], predicate='dwithin', distance=e['w'] / 2 + 12):
            if y == x or bool(e.get('own')) != bool(E[G[y]].get('own')): continue      # `own`: lies on another level than the road beside it
            j = G[y]; f = E[j]; D = shapely.distance(P, ln[y]); gap = np.maximum(D - (e['w'] + f['w']) / 2, 0); k = gap < 6.5
            if not k.any(): continue
            t = shapely.line_locate_point(ln[y], P[k]); sc = cum(f['p']); q = np.clip(np.searchsorted(sc, t, 'right') - 1, 0, len(sc) - 2); u = np.clip((t - sc[q]) / np.maximum(sc[q + 1] - sc[q], 1e-6), 0, 1)
            ai, aj = idx[i][k], idx[j]; same = (ai == aj[q]) | (ai == aj[q + 1])
            if same.all(): continue
            z = ~same; add(np.stack([ai[z], aj[q[z]], aj[q[z] + 1]], 1), np.stack([np.ones(z.sum()), -(1 - u[z]), -u[z]], 1), 0., 60 / (1 + (gap[k][z] / 2.0) ** 2) * np.where(mouth[ai[z]], 25, 1)); npair += z.sum()
    # known heights: measured profiles, and laser points on the asphalt
    import ground_kcroad, terrain_laser; KN = ground_kcroad.known(E) + terrain_laser.on_roads(E, bare, is_deck); kv = []
    for i, s, y, w in KN:
        if i not in idx: continue
        a, sc = idx[i], cum(E[i]['p']); q = int(np.clip(np.searchsorted(sc, s, 'right') - 1, 0, len(sc) - 2)); u = float(np.clip((s - sc[q]) / max(sc[q + 1] - sc[q], 1e-6), 0, 1)); kv.append((a[q], a[q + 1], u, y, w))
        add(np.array([[a[q], a[q + 1]]]), np.array([[1 - u, u]]), y, 900. * w if w else 2.5 * STIFF[E[i]['cls']] * {'trunk': 60, 'primary': 60, 'secondary': 12, 'tertiary': 2}.get(E[i]['cls'], 1))
    seg = np.concatenate(seg); s0, s1, sd, sg = seg[:, 0].astype(int), seg[:, 1].astype(int), seg[:, 2], seg[:, 3]
    lb = np.full(nv, -1e9)
    for w in water:
        k = shapely.dwithin(shapely.points(XZ), w['poly'], 9); lb[k] = np.maximum(lb[k], w['y'] + .9)
    A = sp.csr_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), shape=(nr, nv)); wt = np.concatenate(W); H = (A.T @ sp.diags(wt) @ A).tocsc(); hb = A.T @ (wt * np.concatenate(B))
    D = sp.csr_matrix((np.concatenate([-1 / sd, 1 / sd]), (np.tile(np.arange(len(sd)), 2), np.concatenate([s0, s1]))), shape=(len(sd), nv)); wg = np.zeros(len(sd)); tg = np.zeros(len(sd)); wl = np.zeros(nv); h = b.copy(); wh = wd.copy()
    for it in range(26):
        M = H + sp.diags(wh + wl) + D.T @ sp.diags(wg) @ D
        h = sl.splu(M.tocsc(), permc_spec='MMD_AT_PLUS_A', diag_pivot_thresh=0., options=dict(SymmetricMode=True)).solve(hb + wh * b + wl * np.where(lb > -1e8, lb, 0) + D.T @ (wg * tg)); wh = wd * np.where(soft, np.minimum(1, 2 / np.maximum(np.abs(h - b), 2)), 1)      # a small road that has to leave the ground does not drag a big one along
        g = D @ h; over = np.abs(g) > sg * .97; was = wg > 0; tg = np.where(over | was, np.clip(g, -sg * .93, sg * .93), 0); wg = np.where(over, np.minimum(np.maximum(wg * 3, 2e4), 1e8), wg * .9 * was); wl = np.where(h < lb, np.maximum(wl * 3, 50), wl)
        if it > 4 and (np.abs(g) > sg).sum() == 0 and (h > lb - .05).all(): break
    c(f'at grade: {nv} heights, {npair} neighbour ties, {it + 1} rounds, steepest over limit by {max((np.abs(D @ h) - sg).max(), 0):.4f}, moved from bare p50 {np.median(np.abs(h - b)):.2f} p95 {np.percentile(np.abs(h - b), 95):.2f} m')
    if kv: r = np.array([(1 - u) * h[p] + u * h[q] - y for p, q, u, y, w in kv]); m = np.array([w > 0 for *_, w in kv]); c('known heights:', int(m.sum()), 'of measured profiles met within', round(float(np.abs(r[m]).max(initial=0)), 2), 'm;', int((~m).sum()), 'laser points on roads, mean', round(float(np.abs(r[~m]).mean()) if (~m).any() else 0, 2), 'largest', round(float(np.abs(r[~m]).max(initial=0)), 2))
    for i in G: E[i]['y'] = h[idx[i]]
    return {n: h[v] for n, v in var.items()}

def cells(poly):
    """Boolean mask of height-grid nodes inside a polygon, with its window."""
    x0, z0, x1, z1 = poly.bounds; i0, i1 = max(int((x0 - TX0) / STEP), 0), min(int((x1 - TX0) / STEP) + 2, NX); j0, j1 = max(int((z0 - TZ0) / STEP), 0), min(int((z1 - TZ0) / STEP) + 2, NZ)
    if i1 <= i0 or j1 <= j0: return None
    X, Z = np.meshgrid(TX0 + np.arange(i0, i1) * STEP, TZ0 + np.arange(j0, j1) * STEP); return slice(j0, j1), slice(i0, i1), X, Z

def carve(E, bare, water, c, front=None):
    """Terrain = bare earth pulled to the road heights. Nodes that a pavement interpolates from are held; beyond them the pull fades,
    so cuttings and banks start smoothly instead of following the grid's staircase."""
    num, den = np.zeros((NZ, NX)), np.zeros((NZ, NX)); near = np.full((NZ, NX), 99.0); HOLD, REACH = 5.7, 13.0
    for e in E:
        if is_deck(e) or e['cls'] == 'foot' and e['steps']: continue
        foot = e['cls'] == 'foot'; ln = LineString(e['p']); hw = e['w'] / 2; reach = HOLD if foot else REACH; w = cells(ln.buffer(hw + reach))
        if w is None: continue
        js, is_, X, Z = w; P = shapely.points(X, Z); d = shapely.distance(P, ln); k = d < hw + reach
        if not k.any(): continue
        t = shapely.line_locate_point(ln, P[k]); y = np.interp(t, cum(e['p']), e['y']); o = np.maximum(d[k] - hw, 0); f = 1 / (o + .3) ** 2 * (.15 if foot else 1)
        num[js, is_][k] += f * y; den[js, is_][k] += f; near[js, is_][k] = np.minimum(near[js, is_][k], o)
    # where a ramp or trench lands, the ground is level across its whole width: a deck has no crossfall, so any would be a step
    low = [e for e in E if not is_deck(e) and e['cls'] != 'foot']; lt = STRtree([LineString(e['p']) for e in low])
    at = defaultdict(list); n = 0
    for e in E:
        if not is_deck(e) and e['cls'] != 'foot': at[e['a']].append((e, 1)); at[e['b']].append((e, -1))
    for e in E:
        if not is_deck(e) or e['cls'] == 'foot' or e['steps']: continue
        for node, end in ((e['a'], 1), (e['b'], -1)):
            p = e['p'][::end]; o = p[0] - p[1]; o = o / max(np.hypot(*o), 1e-6); best = None
            for f, k in at.get(node, []):
                q, y = f['p'][::k], f['y'][::k]; u = q[1] - q[0]; al = u @ o / max(np.hypot(*u), 1e-6)
                if al > .7 and (best is None or al * f['w'] > best[0]): sc = cum(q); m = min(8., sc[-1]); best = (al * f['w'], float(y[0]), float((np.interp(m, sc, y) - y[0]) / max(m, 1e-6)))
            if best is None: continue
            half = deck_width(e, 'underpass' if e['tunnel'] else 'flyover') / 2; w = cells(LineString([p[0] - o * 7, p[0] + o * 11]).buffer(half + 5, cap_style='flat'))
            if w is None: continue
            js, is_, X, Z = w; d = np.stack([X, Z], -1) - p[0]; along = d @ o; lat = np.abs(d @ np.array([-o[1], o[0]])); k = (along > -7) & (along < 11) & (lat < half + 5); f = 900 * np.clip((half + 5.5 - lat) / 2, 0, 1) * np.clip((11 - along) / 5, 0, 1) * np.clip((along + 7) / 2, 0, 1); f = np.where(k, f, 0)
            P = shapely.points(X, Z)      # a road beside it that does not meet it here keeps its own height
            for m in lt.query(LineString([p[0] - o * 7, p[0] + o * 11]), predicate='dwithin', distance=half + 14):
                r = low[m]
                if node not in (r['a'], r['b']): f = f * np.clip((shapely.distance(P, LineString(r['p'])) - r['w'] / 2 - .5) / 4, 0, 1)
            num[js, is_] += f * (best[1] + best[2] * along); den[js, is_] += f; near[js, is_] = np.where(f > 60, np.minimum(near[js, is_], 1.), near[js, is_]); n += 1
    c('ground levelled across', n, 'ramp feet')
    on = den > 0; goal = np.where(on, num / np.maximum(den, 1e-9), 0); wr = np.where(near < HOLD, 2e4, 60 * np.exp(-(near - HOLD) / 1.7)) * on
    if front is not None: k = (front > 0) & (near >= HOLD); goal = np.where(k, bare.h, goal); wr = np.where(k, 400 * front, wr)      # levels given for the start place
    import ground_inorbit; ground_inorbit.hold(E, goal, wr, near)
    import ground_kcroad; ground_kcroad.hold(E, goal, wr, near)
    import ground_mindspace; ground_mindspace.hold(goal, wr, near)
    lake = np.zeros((NZ, NX), bool)
    for w in water:                                  # bed: 0.35 m at the shore, down to 3 m (guess: no survey found)
        q = cells(w['bed'].buffer(40))
        if q is None: continue
        js, is_, X, Z = q; P = shapely.points(X, Z); ins = shapely.contains_xy(w['poly'], X, Z); d = shapely.distance(P, w['poly'].boundary); deep = 3.0 if w['poly'].area > 3e4 else 1.4
        held = near[js, is_] < HOLD; k = ins & ~held; g, r = goal[js, is_], wr[js, is_]; g[k] = w['y'] - np.minimum(.25 + .17 * d[k], deep); r[k] = np.where(d[k] < 6, 200, 2e4)
        m = ~ins & ((d < 40) | shapely.contains_xy(w['bed'], X, Z)) & ~held; d = np.minimum(d, 14); lim = w['y'] + .35 + .09 * d[m]; b = bare.h[js, is_][m]; pull = np.where(b < lim, 300, 25 * np.exp(-d[m] / 4)); g[m] = np.where(r[m] > pull, g[m], np.maximum(np.minimum(b, lim + .8), lim)); r[m] = np.maximum(r[m], pull); lake[js, is_] |= k
    I = Image.new('L', (NX, NZ)); D = ImageDraw.Draw(I)      # building footprints want to be level: high conductivity inside
    for b in load_osm('buildings'):
        if b['type'] == 'way' and len(b['geometry']) > 3: D.polygon([((x - TX0) / STEP, (z - TZ0) / STEP) for x, z in way_xz(b)], fill=1, outline=1)
    k = 90. + 2600. * np.asarray(I)                                       # (9.5 m)^2 in the open
    kx, kz = (k[:, 1:] + k[:, :-1]) / 2 / STEP ** 2, (k[1:] + k[:-1]) / 2 / STEP ** 2; diag = 1 + wr
    diag[:, 1:] += kx; diag[:, :-1] += kx; diag[1:] += kz; diag[:-1] += kz
    def A(v):
        u = v.reshape(NZ, NX); r = diag * u; r[:, 1:] -= kx * u[:, :-1]; r[:, :-1] -= kx * u[:, 1:]; r[1:] -= kz * u[:-1]; r[:-1] -= kz * u[1:]; return r.ravel()
    n = NX * NZ; op = sl.LinearOperator((n, n), matvec=A, dtype=float); pre = sl.LinearOperator((n, n), matvec=lambda v: v / diag.ravel(), dtype=float)
    x, info = sl.cg(op, (bare.h + wr * goal).ravel(), x0=np.where(wr > 50, goal, bare.h).ravel(), rtol=1e-7, maxiter=900, M=pre); h = x.reshape(NZ, NX)
    c(f'terrain relaxed (cg info {info}), {(near < HOLD).mean():.0%} of nodes held by roads'); return h, lake

class Ground2:
    """What lies below a deck: roads at grade (their heights) and finished decks of lower levels."""
    def __init__(s, E): s.items = [(LineString(e['p']), e['p'], e['y'], e['w'], e, 0.0) for e in E if not is_deck(e)]; s.t = None
    def add(s, p, y, w, e): s.items.append((LineString(p), p, y, w, e, 1.0)); s.t = None
    def crossing(s, p, w, skip, ends=(False, False), near=45.):
        """For samples p of a deck of width w: list of (sample, height of what crosses there, edge). Close to an end that lands on
        the ground, only roads whose centre line really crosses count: the others are neighbours of the ramp."""
        sc = cum(p); byend = (ends[0] & (sc < near)) | (ends[1] & (sc > sc[-1] - near))
        if s.t is None: s.t = STRtree([i[0] for i in s.items])
        ln = LineString(p); out = []
        for j in s.t.query(ln.buffer(w / 2)):
            L, q, y, wq, e, dk = s.items[j]
            if id(e) in skip: continue
            x = L.intersection(ln.buffer(w / 2 - .3, cap_style='flat'))
            if x.is_empty or x.length < .5: continue
            P = shapely.points(p); D = shapely.distance(P, x); k = D < wq / 2 + 3
            if not k.any(): k = D == D.min()
            if not L.intersects(ln): k &= ~byend
            if not k.any(): continue
            t = shapely.line_locate_point(L, P[k]); yy = np.interp(t, cum(q), y); out += list(zip(np.flatnonzero(k), yy, [e] * k.sum()))
        return out

def lp(struct, kind, c, name, fixed, couple=()):
    """struct: list of dicts(p samples (n,2), a, b node keys, w, target array or None, tw weight, grade, R)."""
    var, n = {}, 0; idx = []
    for s in struct:
        m = len(s['p']); a = np.zeros(m, int)
        for k, q in ((0, s['a']), (-1, s['b'])):
            if q not in var: var[q] = n; n += 1
            a[k] = var[q]
        a[1:-1] = n + np.arange(m - 2); n += m - 2; idx.append(a)
    rows, cols, vals, ub, cost_t = [], [], [], [], []; slack = []; nr = 0; extra = []
    def le(cs, vs, b, pen=None, tag=None):
        nonlocal nr
        rows.extend([nr] * len(cs)); cols.extend(cs); vals.extend(vs); ub.append(b)
        if pen is not None: slack.append((nr, pen, tag))
        nr += 1
    aux = []                               # |y - target| terms
    for s, a in zip(struct, idx):
        p = s['p']; d = np.hypot(*np.diff(p, axis=0).T); g = np.broadcast_to(s['grade'], len(d))
        for i in range(len(a) - 1): le([a[i + 1], a[i]], [1, -1], g[i] * d[i], 60000 / d[i], ('grade', p[i])); le([a[i + 1], a[i]], [-1, 1], g[i] * d[i], 60000 / d[i], ('grade', p[i]))
        for i in range(1, len(a) - 1):
            k = (d[i - 1] + d[i]) / 2 / s['R']; v = [1 / d[i - 1], -1 / d[i - 1] - 1 / d[i], 1 / d[i]]; le([a[i - 1], a[i], a[i + 1]], v, k, 20000, ('bend', p[i])); le([a[i - 1], a[i], a[i + 1]], [-x for x in v], k, 20000, ('bend', p[i]))
        w = np.zeros(len(a)); w[:-1] += d / 2; w[1:] += d / 2
        for i in range(len(a)):
            if s['tw'][i] > 0: aux.append((a[i], s['target'][i], w[i] * s['tw'][i]))
        for i, yy in s['lo']: le([a[i]], [-1], -yy, 400, ('low', p[i]))
        for i, yy in s['hi']: le([a[i]], [1], yy, 400, ('high', p[i]))
    pins = [((a[k], a[k + 1], u), y, w) for s, a in zip(struct, idx) for k, u, y, w in s.get('pins', [])]
    ends = defaultdict(list)
    for s, a in zip(struct, idx): ends[s['a']].append((s, a, 0)); ends[s['b']].append((s, a, 1))
    for q, L in ends.items():                                     # smooth through joints of the same structure
        for x in range(len(L)):
            for y in range(x + 1, len(L)):
                (s, a, u), (t, b, v) = L[x], L[y]; o = s['p'][0 if u == 0 else -1]; q0 = s['p'][1 if u == 0 else -2]; q1 = t['p'][1 if v == 0 else -2]; d0, d1 = np.hypot(*(q0 - o)), np.hypot(*(q1 - o))
                if (q0 - o) @ (q1 - o) / d0 / d1 > -.7:                 # a corner: both square ends lie on each other, so both are flat there
                    if kind in ('ramp', 'foot') and not (s['e']['steps'] or t['e']['steps']):
                        for r_, w_, end in ((s, a, u), (t, b, v)):
                            sc = cum(r_['p'][::-1] if end else r_['p'])
                            for m in range(1, len(w_)):
                                if m > 1 and sc[m] > max(s['w'], t['w']) / 2 + .8: break
                                z = w_[-1 - m if end else m]; le([z, var[q]], [1, -1], .01, 5000, ('corner', o)); le([z, var[q]], [-1, 1], .01, 5000, ('corner', o))
                    continue
                k = (d0 + d1) / 2 / min(s['R'], t['R']); i0, i1 = a[1 if u == 0 else -2], b[1 if v == 0 else -2]; vv = [1 / d0, -1 / d0 - 1 / d1, 1 / d1]; le([i0, var[q], i1], vv, k, 12000, ('joint', o)); le([i0, var[q], i1], [-z for z in vv], k, 12000, ('joint', o))
    aux += pins; np_ = len(pins); nt = len(aux); aux += [((idx[i][k], idx[j][q], idx[j][q + 1], u), 0.0, w) for i, k, j, q, u, w in couple]; na, ns = len(aux), len(slack); cost = np.zeros(n + na + ns)
    for k, (i, t, w) in enumerate(aux):
        if nt - np_ <= k < nt: a, b0, u = i; le([a, b0, n + k], [1 - u, u, -1], t); le([a, b0, n + k], [u - 1, -u, -1], -t)
        elif k < nt: le([i, n + k], [1, -1], t); le([i, n + k], [-1, -1], -t)
        else: a, b0, b1, u = i; le([a, b0, b1, n + k], [1, u - 1, -u, -1], 0); le([a, b0, b1, n + k], [-1, 1 - u, u, -1], 0)
        cost[n + k] = w
    for k, (r, pen, _) in enumerate(slack): rows.append(r); cols.append(n + na + k); vals.append(-1); cost[n + na + k] = pen
    A = sp.csr_matrix((vals, (rows, cols)), shape=(nr, n + na + ns)); bounds = [(None, None)] * n + [(0, None)] * (na + ns)
    for q, y in fixed.items():
        if q in var: bounds[var[q]] = (y, y)
    r = linprog(cost, A_ub=A, b_ub=ub, bounds=bounds, method='highs')
    if r.x is None: raise RuntimeError(f'{name}: {r.message}')
    sl_ = r.x[n + na:]; bad = sl_[sl_ > 1e-4]; c(f'{name:34s} {kind:9s} {n:4d} heights, slack used {len(bad)} max {bad.max() if len(bad) else 0:.3f}')
    if len(bad) and 'free' not in name and kind != 'foot':
        worst = {}
        for k in np.argsort(-sl_):
            if sl_[k] < .02: break
            t = slack[k][2]; worst.setdefault(t[0], (round(float(sl_[k]), 2), tuple(int(v) for v in t[1])))
        if worst: c('      ', worst)
    return [r.x[a] for a in idx]

def survey():
    """Laser readings of decks (data/survey/deck_levels.csv, ICESat-2): list of (structure, x, z, y, weight)."""
    import csv
    f = f'{ROOT}/data/survey/deck_levels.csv'
    if not os.path.exists(f): return []
    R = [r for r in csv.DictReader(l for l in open(f) if not l.startswith('#')) if not r['what'].startswith('before')]; up = [(float(r['x']), float(r['z']), r['structure']) for r in R if r['what'].startswith('deck')]; out = []
    for r in R:
        x, z, sd, n = float(r['x']), float(r['z']), float(r['sd_m']), int(r['photons'])
        if not r['what'].startswith('deck') and any(abs(x - a) + abs(z - b) < 25 for a, b, _ in up): continue        # the ground seen beside the deck
        out.append((r['structure'], x, z, float(r['level_asl']) - Y0_ASL, 1200 / max(sd, .3) * min(1, n / 8) * (1 if r['what'].startswith('deck') or r['structure'].startswith('Durgam') else .1)))        # `at ground level` may be the road beside the deck: a hint only        # guess: on the metro the highest strip is the parapet, 0.6 m over the slab
    return out

def pin(R, name, p, w):
    """Readings that lie on a ribbon, as (segment, fraction, y, weight)."""
    key = 'Durgam' if 'Cable Bridge' in name or 'Elevated' in name else 'Metro' if 'Metro' in name else name if ' Level ' in name else name.split(' ')[0].split('-')[0] if name else '?'; ln = LineString(p); sc = cum(p); out = []
    for st, x, z, y, wt in R:
        if key not in st.split('(')[0] or ln.distance(Point(x, z)) > w / 2 + 9: continue
        t = ln.project(Point(x, z))
        if not 0 < t < sc[-1]: continue
        k = min(int(np.searchsorted(sc, t, 'right')) - 1, len(sc) - 2); out.append((k, float((t - sc[k]) / (sc[k + 1] - sc[k])), y, wt))
    return out

def twins(st, w):
    """Pairs of points abreast on parallel ribbons of one structure: they want the same height."""
    out = []
    for i, s in enumerate(st):
        P = shapely.points(s['p']); d = np.gradient(s['p'], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        for j, t in enumerate(st):
            if j <= i or s['e']['cls'] in ('foot', 'link') or t['e']['cls'] == 'link' or not (s['e']['oneway'] and t['e']['oneway']) or s['e']['layer'] != t['e']['layer']: continue
            ln = LineString(t['p']); D = shapely.distance(P, ln); q = shapely.line_locate_point(ln, P); sc = cum(t['p']); k = np.clip(np.searchsorted(sc, q, 'right') - 1, 0, len(sc) - 2); e = t['p'][k + 1] - t['p'][k]; e /= np.maximum(np.hypot(*e.T), 1e-9)[:, None]
            ok = (D < 17) & (q > .5) & (q < sc[-1] - .5) & ((e * d).sum(1) < -.94)
            for a in np.flatnonzero(ok): out.append((i, int(a), j, int(k[a]), float((q[a] - sc[k[a]]) / max(sc[k[a] + 1] - sc[k[a]], 1e-9)), w * 4))
    return out

BRIDGE_X, BRIDGE_Y = (538, 603, 829, 886, 950), (21.32, 21.87, 22.45, 22.6, 22.3)      # road of the stayed bridge: ICESat-2 on four dates, 23.5 to 24 m above the water. guess: the last point
PYLON = np.array([[632.3, 724.1], [858.9, 666.4]])      # west and east pylon, docs/research/landmarks/cable-bridge.md
STAY = (-96.0, 330.0)    # the stayed part along the pylon axis, metres from the west pylon: 96 + 233.85 + 96 (stations 492 to 918 of docs/research/corridor-bridge.md)
HALF, ROAD_OFF = 6.45, 6.05     # from the axis: middle of each half of the deck (published 25.8 m), middle of its 9.4 m carriageway (2.7 m median)

def name_lake_crossing(E, nodes):
    """OSM calls 2.4 km `Durgam Cheruvu Bridge`. Cut it into the stayed bridge (two parallel halves about the pylon axis), its approaches
    (3 lanes each way, 3 m median) and, past the Madhapur slip roads, the elevated road along Road No. 45 (2 lanes each way, one barrier)."""
    from scipy.ndimage import gaussian_filter1d
    B = 'Durgam Cheruvu Cable Bridge'; u = PYLON[1] - PYLON[0]; u = u / np.hypot(*u); n = np.array([-u[1], u[0]]); st = lambda p: ((np.asarray(p, float) - PYLON[0]) @ u, (np.asarray(p, float) - PYLON[0]) @ n)      # n points south
    xy = lambda k: np.array(nodes[k][:2], float); out, moved = [], {}; ways = {'up': [], 'down': []}
    for e in E:
        if e['name'] != B: out.append(e); continue
        if not e['bridge']: e['name'] = B + ' Approach'; e['fix'] = e['emb']; out.append(e); continue
        ways['up' if e['p'][-1][0] > e['p'][0][0] else 'down'].append(e)
    ways['up'].sort(key=lambda e: e['p'][0][0]); ways['down'].sort(key=lambda e: e['p'][-1][0])      # both from west to east
    line = {}
    for w, L in ways.items(): q = np.vstack([(e['p'] if w == 'up' else e['p'][::-1])[k:] for k, e in enumerate(L) for k in [1 if k else 0]]); q = resample(q, 2.0); line[w] = q[st(q)[0] > STAY[1] - 30]
    # middle of the two carriageways east of the lake
    dl = LineString(line['down']); U = line['up']; mid = np.array([(p + np.array(dl.interpolate(dl.project(Point(p))).coords[0])) / 2 for p in U]); s0 = st(mid)[0]; join = PYLON[0] + u * STAY[1]; mid = mid[s0 > STAY[1] + 24]
    mid = resample(np.vstack([np.array([PYLON[0] + u * v for v in np.arange(STAY[1] - 60, STAY[1] + 1, 2.0)]), mid]), 2.0); mid = resample(np.stack([gaussian_filter1d(mid[:, k], 6, mode='nearest') for k in (0, 1)], 1), 2.0); ml = LineString(mid); sc = cum(mid); nl = normals(mid)
    base = ml.project(Point(join)); slip = [np.mean([ml.project(Point(e['p'][0 if w == 'up' else -1])) for w in ways for e in ways[w][1:2]])][0]; off = np.interp(sc, [base, base + 40, slip, slip + 70], [ROAD_OFF, 6.3, 6.3, 3.8])
    def side(w, a, b):                                                    # points of one carriageway between two stations of the middle line
        q = np.linspace(a, b, max(2, int(abs(b - a) / 6) + 1)); k = lambda v: np.interp(q, sc, v); g = np.stack([k(nl[:, 0]), k(nl[:, 1])], 1); g /= np.hypot(*g.T)[:, None]; return np.stack([k(mid[:, 0]), k(mid[:, 1])], 1) + g * (k(off) * (1 if w == 'up' else -1))[:, None]
    for w, L in ways.items():
        sg = -1 if w == 'up' else 1
        for i, e in enumerate(L):
            west, east = (e['a'], e['b']) if w == 'up' else (e['b'], e['a']); put = lambda f, q, a, b: out.append({**e, **f, 'p': q if w == 'up' else q[::-1], 'a': a if w == 'up' else b, 'b': b if w == 'up' else a})
            if i == 0:
                q = np.array([PYLON[0] + u * v + n * sg * ROAD_OFF for v in np.linspace(*STAY, 72)]); nodes.append([*q[-1], 0, ('lake', w)]); k = len(nodes) - 1; moved[west] = q[0] - xy(west); nodes[west][0], nodes[west][1] = q[0]
                put({'stay': True, 'lanes': 3, 'w': 9.4}, q, west, k); a, west = base, k; f = dict(name=B + ' Approach', lanes=3, w=9.6)
            else: a = at; f = dict(name='Road No. 45 Elevated Corridor', lanes=2, w=7.0)
            at = min(ml.project(Point(e['p'][-1 if w == 'up' else 0])), sc[-1]); q = side(w, a, at)
            if i == 0: q[0] = nodes[west][:2]
            moved[east] = q[-1] - xy(east); nodes[east][0], nodes[east][1] = q[-1]; put(f, q, west, east)
    done = {id(f) for f in out if f['bridge'] and (f.get('stay') or 'Elevated Corridor' in f['name'] or f['name'] == B + ' Approach')}
    for f in out:                                                       # the roads that meet it bend over by a metre or two within 45 m
        if id(f) in done or not (f['a'] in moved or f['b'] in moved): continue
        p = resample(f['p'], 3.0); l = cum(p); ease = lambda d: np.clip(1 - d / min(45.0, l[-1]), 0, 1) ** 2 * (1 + 2 * np.clip(d / min(45.0, l[-1]), 0, 1))
        if f['a'] in moved: p = p + ease(l)[:, None] * moved[f['a']]
        if f['b'] in moved: p = p + ease(l[-1] - l)[:, None] * moved[f['b']]
        f['p'] = p
    return out

def add_stairs(E, nodes, decks, g, c):
    """Foot bridges whose stairs are not mapped get a flight at each open end, laid where no road or building is in the way (guess)."""
    roads = STRtree([LineString(e['p']).buffer(e['w'] / 2 + .4) for e in E if not is_deck(e) and e['cls'] != 'foot']); bl = STRtree([shapely.Polygon(way_xz(b)).buffer(.2) for b in load_osm('buildings') if b['type'] == 'way' and len(b['geometry']) > 3]); n = 0
    used = defaultdict(int)
    for e in E: used[e['a']] += 1; used[e['b']] += 1
    for d in [d for d in decks if d['kind'] == 'foot' and not d['e']['steps']]:
        for q, r in ((0, 1), (-1, -2)):
            if used[d['e']['a' if q == 0 else 'b']] > 1 and not d.get('lift'): continue
            o = d['p'][q]; u = o - d['p'][r]; u = u / np.hypot(*u); h = float(d['y'][q] - g.at(*o)); best = None
            if h < 1: continue
            if tube(d['p']): tube_stair(E, nodes, decks, d, q, g); n += 1; continue
            for turn in ((0, 90, -90, 75, -75, 105, -105, 60, -60, 45, -45, 35, -35, 20, -20, 120, -120, 135, -135)):
                a = math.radians(turn); v = np.array([u[0] * math.cos(a) - u[1] * math.sin(a), u[0] * math.sin(a) + u[1] * math.cos(a)])
                p0 = o + v * (.2 if turn == 0 else d['w'] * .5); L = h / .58; f = LineString([p0, p0 + v * L]).buffer(1.0, cap_style='flat'); bad = sum(roads.geometries[k].intersection(f).area for k in roads.query(f)) + 2 * sum(bl.geometries[k].intersection(f).area for k in bl.query(f))
                if best is None or bad + abs(turn) * .002 < best[0]: best = (bad + abs(turn) * .002, v, p0, L)
            _, v, p0, L = best; p = np.array([p0 + v * t for t in np.linspace(0, L, max(3, int(L / 2)) + 1)]); y1 = float(g.at(*p[-1]))
            for _ in range(4): L = max((d['y'][q] - y1) / .58, 1.5); p = np.array([p0 + v * t for t in np.linspace(0, L, max(3, int(L / 2)) + 1)]); y1 = float(g.at(*p[-1]))
            y = np.linspace(d['y'][q], y1, len(p)); nodes.append([*p[-1], 4, ('stair', len(nodes))]); i = d['i']
            e = {**E[i], 'a': d['e']['a'] if q == 0 else d['e']['b'], 'b': len(nodes) - 1, 'p': p, 'y': y, 'steps': True, 'hw': 'steps', 'w': 1.8, 'name': '', 'ways': []}; E.append(e); n += 1
            decks.append(dict(kind='foot', name=d['name'], e=e, i=len(E) - 1, p=p, y=y, gy=g.at(p[:, 0], p[:, 1]), w=2.0, cover=[], level=d['level'], lift=False, draw=d.get('draw', True)))
    c('stairs added', n)

TUBE = np.array([185.0, 467.0])     # blue lattice foot bridge west of the Inorbit junction: a model of its own stands there (docs/research/corridor-bridge.md)
def approach(p):
    """1 at the joint with the stayed bridge, 0 at the other end, over the last 20 m."""
    u = PYLON[1] - PYLON[0]; u = u / np.hypot(*u); J = [PYLON[0] + u * s for s in STAY]; far = lambda q: min(np.hypot(*(q - j)) for j in J); sc = cum(p); d = sc if far(p[0]) > far(p[-1]) else sc[-1] - sc; t = np.clip(d / 20, 0, 1); return t * t * (3 - 2 * t)

def tube_stair(E, nodes, decks, d, q, g):
    """One stair of the tube bridge, along the mapped way to the node where the footway begins (roads_local.TUBE_FEET). Course from the deck line (tube-bridge.md, estimated
    from the slopes of the tube and the steps at the mouth): level to 1.5 m, down to 32.0 at 10.5 m, level to 12 m, on the ground at 18.5 m."""
    import roads_local; o = d['p'][q]; f0 = min((np.array(v[2]) for v in roads_local.TUBE_FEET), key=lambda v: np.hypot(*(v - o))); k = min((k for e in E if not is_deck(e) and e['cls'] == 'foot' for k in (e['a'], e['b'])), key=lambda k: np.hypot(*(np.asarray(nodes[k][:2], float) - f0)))
    f = np.asarray(nodes[k][:2], float); L = float(np.hypot(*(f - o))); assert 17 < L < 21, f'the footway at the tube bridge ends {L:.1f} m from the deck'; v = (f - o) / L; y0 = float(d['y'][q])
    t = np.unique(np.concatenate([np.arange(1.5, 18.5, 1.5), [10.5, 12., 18.5]])); p = o + v * t[:, None]; y = np.interp(t, (1.5, 10.5, 12., 18.5), (y0, 32.0, 32.0, float(g.at(*(o + v * 18.5)))))
    ep, ey = (p, y) if L < 18.6 else (np.vstack([p, f]), np.append(y, float(g.at(*f))))
    e = {**E[d['i']], 'a': d['e']['a'] if q == 0 else d['e']['b'], 'b': k, 'p': ep, 'y': ey, 'steps': True, 'hw': 'steps', 'w': 1.8, 'name': '', 'ways': [], 'foot_y': True}; E.append(e)
    decks.append(dict(kind='foot', name=d['name'], e=e, i=len(E) - 1, p=p, y=y, gy=g.at(p[:, 0], p[:, 1]), w=2.0, cover=[], level=d['level'], lift=False, draw=d.get('draw', True)))

# top step and lowest step of the stairs at Raidurg's foot bridges: metro-stations.json, stations.raidurg.arms (estimated +-2 m; NE and SE are its builder's guesses)
ARMS = [((-602.2, -541.6), (-600.7, -550.9), (-600.9, -562.4)), ((-638.2, -541.6), (-638.0, -549.8), (-638.2, -561.8)), ((-635.6, -389.8), (-635.4, -393.6), (-635.6, -410.5)), ((-594.6, -372.4), (-594.6, -372.4), (-569.7, -353.5))]
def station_stairs(decks, g, c):
    n = 0
    for b, top, foot in ARMS:
        for d in decks:
            if d['kind'] != 'foot': continue
            k = [np.hypot(*(d['p'][q] - b)) < 1.5 for q in (0, -1)]; ln = LineString(d['p'])
            if k[0] == k[1] or not d['e']['steps'] and b != (-594.6, -372.4) or ln.distance(Point(foot)) > 3: continue
            s0, s1 = ln.project(Point(top)), ln.project(Point(foot)); L = ln.length
            if k[1]: s0, s1 = L - s0, L - s1                    # measured from the bridge
            if s1 - s0 < 5: continue
            y0 = 42.7; pt = lambda s: np.array(ln.interpolate(s if k[0] else L - s).coords[0]); s1 = min(max(s1, s0 + (y0 - float(g.at(*pt(s1)))) / .6), L); s = np.unique(np.concatenate([[0, s0, s1, L], np.arange(0, L, .5)])); p = np.array([pt(v) for v in s]); gy = g.at(p[:, 0], p[:, 1])
            y = np.where(s <= s0, y0, np.where(s >= s1, gy, y0 + (float(g.at(*pt(s1))) - y0) * (s - s0) / (s1 - s0)))
            if k[1]: p, y, gy = p[::-1], y[::-1], gy[::-1]
            d['p'], d['y'], d['gy'] = p, y, gy; d['e']['p'], d['e']['y'] = p, y; n += 1; break
    c('stairs at Raidurg laid as measured:', n)

def meet_bridge(decks, c):
    """The approaches were moved half a metre sideways: their ends go back onto the end faces of the stayed bridge (2 cm overlap), or a slit is left that a wheel falls through."""
    C = [(k['p'][q], (k['p'][q] - k['p'][r]) / np.hypot(*(k['p'][q] - k['p'][r]))) for k in decks if k['kind'] == 'cable' for q, r in ((0, 1), (-1, -2))]; out = []
    for d in decks:
        if d['name'] != 'Durgam Cheruvu Cable Bridge Approach': continue
        for q in (0, -1):
            o, u = min(C, key=lambda k: np.hypot(*(k[0] - d['p'][q])))
            if np.hypot(*(o - d['p'][q])) < 1.5: gap = float((d['p'][q] - o) @ u); d['p'] = d['p'].copy(); d['p'][q] = d['p'][q] - u * (gap + .02); out.append(round(gap, 2))
    c('gaps closed at the stayed bridge, m:', out)

STATION_BRIDGE = {1095373406: 42.7, 1095373407: None, 1095373410: None, -1: 42.7, -2: None}     # the station's foot bridge and stairs at Raidurg: floor level measured by the station's modeller, whose model draws them
def tube(p): return LineString(p).distance(Point(TUBE)) < 8

def plain_banks(E):
    """An embankment with ordinary roads joined at both ends is an ordinary road."""
    n = 0
    while True:
        g = {k for e in E if not is_deck(e) and e['cls'] != 'foot' for k in (e['a'], e['b'])}; hit = [e for e in E if e['emb'] and not e['bridge'] and not e['tunnel'] and e['a'] in g and e['b'] in g]
        if not hit: return n
        for e in hit: e['emb'] = False; e['layer'] = 0; n += 1

def joints(decks):
    return Counter(tuple(np.round(d['p'][k], 0)) for d in decks if d['kind'] not in ('metro', 'foot') for k in (0, -1))

def trim_under(h, decks, c):
    """Where a deck runs at or just below the ground beside it, the ground gives way (1:2 slopes)."""
    n = 0; at = joints(decks)
    for d in decks:
        if d['kind'] in ('metro', 'foot', 'underpass'): continue
        low = d['y'] - d['gy'] < 1.0; on = [at[tuple(np.round(d['p'][k], 0))] > 1 for k in (0, -1)]      # where it joins another deck, the ground gives way up to the joint
        if not low.any(): continue
        ln = LineString(d['p']); w = cells(ln.buffer(d['w'] / 2 + 12))
        if w is None: continue
        js, is_, X, Z = w; P = shapely.points(X, Z); D = shapely.distance(P, ln); t = shapely.line_locate_point(ln, P); sc = cum(d['p']); y = np.interp(t, sc, d['y']); inside = ((t > 5) | on[0]) & ((t < sc[-1] - 5) | on[1]); rim = np.where(on[0] & (t < 8) | on[1] & (t > sc[-1] - 8), 4.2, 1.5); lim = y - .05 + np.maximum(D - d['w'] / 2 - rim, 0) * .5; k = inside & (D < d['w'] / 2 + 12) & (h[js, is_] > lim) & np.interp(t, sc, low.astype(float)).astype(bool); h[js, is_][k] = lim[k]; n += int(k.sum())
    c('ground cut beside low decks:', n, 'height nodes')

def pair_feet(h, decks, c):
    """Two carriageways of one flyover that land side by side: one asphalt, one height. Each gives half, eased in over 40 m."""
    g = Grid(h); at = joints(decks); F = []; n = 0
    for d in decks:
        if d['kind'] in ('metro', 'foot'): continue
        for k, m in ((0, 1), (-1, -2)):
            if at[tuple(np.round(d['p'][k], 0))] > 1 or abs(d['y'][k] - g.at(*d['p'][k])) > .4: continue
            o = d['p'][k] - d['p'][m]; F.append((d, k, o / max(np.hypot(*o), 1e-6)))
    for i in range(len(F)):
        for j in range(i + 1, len(F)):
            (a, ka, oa), (b, kb, ob) = F[i], F[j]; v = b['p'][kb] - a['p'][ka]; dy = float(b['y'][kb] - a['y'][ka])
            if abs(oa @ ob) < .9 or abs(v @ oa) > 3 or abs(v @ np.array([-oa[1], oa[0]])) > (a['w'] + b['w']) / 2 + 2.5 or not .01 < abs(dy) < .6: continue
            for d, k, u in ((a, ka, dy / 2), (b, kb, -dy / 2)): s = cum(d['p']); s = s if k == 0 else s[-1] - s; t = np.clip(1 - s / 40, 0, 1); d['y'] = d['y'] + u * t * t * (3 - 2 * t); d['e']['y'] = d['y'] if len(d['e']['p']) == len(d['y']) else d['e']['y']
            n += 1
    c('feet side by side brought to one height:', n)

def flat_ends(h, decks, E, c):
    """Where a deck lands, the ground keeps the road's own profile lengthwise but lies level across the deck's whole width for the first 3 m; the crossfall returns over 12 m."""
    low = [e for e in E if not is_deck(e) and e['cls'] != 'foot']; lt = STRtree([LineString(e['p']) for e in low]); at = joints(decks)
    n = 0; most = 0.; g = Grid(h); g0 = Grid(h.copy()); S = lambda t: (lambda t: t * t * (3 - 2 * t))(np.clip(t, 0, 1))
    for d in decks:
        if d['kind'] in ('metro', 'foot'): continue
        for k, m in ((0, 1), (-1, -2)):
            o = d['p'][k] - d['p'][m]; o = o / max(np.hypot(*o), 1e-6); y = float(d['y'][k])
            if abs(y - g.at(*d['p'][k])) > .4 or at[tuple(np.round(d['p'][k], 0))] > 1: continue
            half = d['w'] / 2; node = d['e']['a' if k == 0 else 'b'] if d['e'] else None; nxt = [q for q in ((r['p'] if r['a'] == node else r['p'][::-1]) for r in low if node is not None and node in (r['a'], r['b'])) if (q[1] - q[0]) @ o > .7 * np.hypot(*(q[1] - q[0]))]
            q = max(nxt, key=lambda q: cum(q)[-1]) if nxt else np.array([d['p'][k], d['p'][k] + o * 18]); c_ = cum(q); q = np.array([[np.interp(t, c_, q[:, 0]), np.interp(t, c_, q[:, 1])] for t in np.arange(0, min(c_[-1], 18) + .01, 1.)])
            if len(q) < 3: q = np.array([d['p'][k] + o * t for t in range(19)])
            sd = cum(d['p']); sd = sd if k == 0 else sd[-1] - sd; back = float(np.interp(9, sd if k == 0 else sd[::-1], d['y'] if k == 0 else d['y'][::-1])) if d['kind'] != 'underpass' else y; road = LineString(np.vstack([d['p'][k] - o * 9, q])); w = cells(road.buffer(half + 8, cap_style='flat'))
            if w is None: continue
            js, is_, X, Z = w; P = shapely.points(X, Z); a = shapely.line_locate_point(road, P) - 9; b = shapely.distance(road, P); end = road.length - 9; f = S((a + 9) / 9) * S((min(16, end) - a) / min(12, end)) * S((half + 7 - b) / 4)
            for m_ in lt.query(road, predicate='dwithin', distance=half + 14):      # a road beside it that does not meet it here keeps its own height
                r = low[m_]; L_ = LineString(r['p']); s_ = L_.project(Point(d['p'][k])); u_ = np.subtract(L_.interpolate(s_ + 1).coords[0], L_.interpolate(max(s_ - 1, 0)).coords[0])
                beside = abs(u_ @ o) > .9 * np.hypot(*u_) and abs(float(g0.at(*L_.interpolate(s_).coords[0])) - y) < .8 and L_.distance(Point(d['p'][k])) < half + r['w'] / 2 + 1.5      # one asphalt with the deck's foot: lies level with it
                if node not in (r['a'], r['b']) and not beside: f = f * np.clip((shapely.distance(P, LineString(r['p'])) - r['w'] / 2 - 1) / 4, 0, 1)
            t = np.append(-9., np.arange(len(q)) * 1.); ya = np.append(back, g0.at(q[:, 0], q[:, 1]) + (y - g0.at(*d['p'][k])) * np.clip(1 - np.arange(len(q)) / 12, 0, 1)); want = np.interp(a, t, ya)
            v = want - h[js, is_]; v = np.where(np.abs(v) > 1.2, 0, np.clip(v, -.6, .6)) * f      # more is another level beside it, not a tilt
            h[js, is_] += v; most = max(most, float(np.abs(v).max())); n += 1
    c('ground laid level at', n, 'deck ends, by up to', round(most, 2), 'm')

def fit_feet(h, decks, E, c):
    """Last touch: the height nodes round each foot take the smallest change that puts the ground exactly on the deck's edge, over its whole width."""
    left = []; at = joints(decks); low = [e for e in E if not is_deck(e) and e['cls'] != 'foot']; lt = STRtree([LineString(e['p']) for e in low]); sides = 0
    for d in decks * 3:                                           # feet side by side share nodes: three rounds settle them
        if d['kind'] == 'metro': continue
        for k, m in ((0, 1), (-1, -2)):
            o = d['p'][k] - d['p'][m]; o = o / max(np.hypot(*o), 1e-6); y = float(d['y'][k]); g = Grid(h)
            if at[tuple(np.round(d['p'][k], 0))] > 1 or abs(y - g.at(*d['p'][k])) > .4: continue
            hw = d['w'] / 2; n_ = np.array([-o[1], o[0]]); lat = np.linspace(-hw, hw, 2 * int(np.ceil(d['w'] / 1.5)) + 1); c0 = d['p'][k] + o * .15; sl = float(np.clip((g.at(*(c0 + o * 3)) - g.at(*c0)) / 3, -.2, .2)); Q_ = np.vstack([c0 + n_ * t + o * a for a in (0., .8) for t in lat]); want = np.repeat([y, y + sl * .8], len(lat))
            r = want - g.at(Q_[:, 0], Q_[:, 1])
            # a road that leaves the deck over its side, near the foot, must find the ground at the deck's height there
            sd = cum(d['p']); s_ = np.arange(.5, min(45., sd[-1]), 1.); s_ = s_ if k == 0 else sd[-1] - s_; ax = np.stack([np.interp(s_, sd, d['p'][:, 0]), np.interp(s_, sd, d['p'][:, 1])], 1); nn = normals(d['p']); nx = np.stack([np.interp(s_, sd, nn[:, 0]), np.interp(s_, sd, nn[:, 1])], 1); yy = np.interp(s_, sd, d['y']); B_, wb = [], []
            for m_ in lt.query(LineString(ax), predicate='dwithin', distance=hw + 8) if len(ax) > 1 and d['kind'] != 'foot' else []:
                e = low[m_]; L_ = LineString(e['p'])
                for sg in (-1, 1):
                    q = ax + nx * (hw + .12) * sg; X_ = LineString(q).intersection(L_)      # only where its middle line really crosses the side
                    if X_.is_empty: continue
                    ok = shapely.distance(shapely.points(q), X_) < e['w'] / 2 + .4; ok &= np.abs(yy - g.at(q[:, 0], q[:, 1])) < .5; B_.append(q[ok]); wb.append(yy[ok])
            if B_: B_, wb = np.vstack(B_), np.concatenate(wb); r = np.append(r, wb - g.at(B_[:, 0], B_[:, 1])); Q_ = np.vstack([Q_, B_]); sides += len(wb)
            soft = np.where(np.arange(len(r)) < len(want), 1e-4, 3e-3)      # the foot itself counts for more than the side
            if np.abs(r).max() < .008: continue
            if np.abs(r).max() > 1.5: left.append((d['name'], *d['p'][k].round().tolist(), round(float(np.abs(r).max()), 2))); continue
            fx, fz = np.clip((Q_[:, 0] - TX0) / STEP, 0, NX - 1.001), np.clip((Q_[:, 1] - TZ0) / STEP, 0, NZ - 1.001)      # a foot may lie beyond the edge of the map
            i0, j0 = np.floor(fx).astype(int), np.floor(fz).astype(int); u, v = fx - i0, fz - j0; ix = np.stack([j0 * NX + i0, j0 * NX + i0 + 1, (j0 + 1) * NX + i0, (j0 + 1) * NX + i0 + 1], 1); we = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], 1)
            uq, inv = np.unique(ix.ravel(), return_inverse=True); A = np.zeros((len(Q_), len(uq))); np.add.at(A, (np.repeat(np.arange(len(Q_)), 4), inv.ravel()), we.ravel()); h.ravel()[uq] += A.T @ np.linalg.solve(A @ A.T + np.diag(soft), r)
    c('road over the side of a foot, points held:', sides // 3); c('deck feet that do not meet the ground across their width:', sorted(set(left)))

def below_joints(h, decks, c):
    """Where decks join, ground that sticks out of a deck by a few centimetres goes down to its level (smallest change of the nodes round it).
    Larger excess lies in the hole of a ramp beside it, where the ground does not exist: left alone."""
    at = joints(decks); n = 0
    for d in decks * 3:
        if d['kind'] in ('metro', 'foot', 'underpass'): continue
        s = cum(d['p']); nn = normals(d['p'])
        for k in (0, 1):
            if at[tuple(np.round(d['p'][-k], 0))] < 2: continue
            a = np.arange(.25, min(5, s[-1]), .5); a = s[-1] - a if k else a; lat = np.linspace(-d['w'] / 2, d['w'] / 2, 2 * int(np.ceil(d['w'] / 1.5)) + 1); f = lambda v: np.interp(a, s, v)
            Q = (np.stack([f(d['p'][:, 0]), f(d['p'][:, 1])], 1)[:, None] + np.stack([f(nn[:, 0]), f(nn[:, 1])], 1)[:, None] * lat[None, :, None]).reshape(-1, 2); r = np.repeat(f(d['y']), len(lat)) - Grid(h).at(Q[:, 0], Q[:, 1]); m = (r < -.005) & (r > -.15)
            if not m.any(): continue
            Q, r = Q[m], r[m] - .005; fx, fz = (Q[:, 0] - TX0) / STEP, (Q[:, 1] - TZ0) / STEP; i0, j0 = np.floor(fx).astype(int), np.floor(fz).astype(int); u, v = fx - i0, fz - j0
            ix = np.stack([j0 * NX + i0, j0 * NX + i0 + 1, (j0 + 1) * NX + i0, (j0 + 1) * NX + i0 + 1], 1); we = np.stack([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v], 1)
            uq, inv = np.unique(ix.ravel(), return_inverse=True); A = np.zeros((len(Q), len(uq))); np.add.at(A, (np.repeat(np.arange(len(Q)), 4), inv.ravel()), we.ravel()); h.ravel()[uq] += A.T @ np.linalg.solve(A @ A.T + 1e-2 * np.eye(len(Q)), r); n += int(m.sum())
    c('ground taken down at joints of decks, points:', n)

def hug(under, p, w, own, grounded):
    """Where a ramp comes down, roads beside it often share its asphalt: until they part, the ramp keeps to their height."""
    out = []; P = shapely.points(p); sc = cum(p); items = [t for t in under.items if t[5] == 0 and t[4]['cls'] != 'foot' and id(t[4]) not in own]; tr = STRtree([t[0] for t in items]); near = [items[k] for k in tr.query(LineString(p).buffer(w / 2 + .5))]
    if not near: return out
    D = np.array([shapely.distance(P, t[0]) for t in near])
    for q in (0, 1):
        if not grounded[q]: continue
        order = range(len(p)) if q == 0 else range(len(p) - 1, -1, -1)
        for k in order:
            if D[:, k].min() > w / 2 + .6 or abs(sc[k] - sc[0 if q == 0 else -1]) > 80: break
            t = near[int(D[:, k].argmin())]; y = float(np.interp(shapely.line_locate_point(t[0], P[k]), cum(t[1]), t[2])); a = min(k, len(p) - 2); out.append((a, float(k - a), y, 6000.))
    return out

def merging(st):
    """Two decks of one structure that part at a common node stay level with each other while their ribbons overlap."""
    out = []
    for i, s in enumerate(st):
        for j, t in enumerate(st):
            if j == i or s['e']['cls'] == 'foot': continue
            for n, q in ((s['a'], 0), (s['b'], 1)):
                if n not in (t['a'], t['b']): continue
                ln = LineString(t['p']); sc = cum(t['p']); m = len(s['p']); order = range(1, m - 1) if q == 0 else range(m - 2, 0, -1); r = (deck_width(s['e'], 'flyover') + deck_width(t['e'], 'flyover')) / 2 - .1
                for a in order:
                    P = Point(s['p'][a]); d = ln.distance(P); u = ln.project(P)
                    if d > r or u < .2 or u > sc[-1] - .2: break
                    k = int(np.clip(np.searchsorted(sc, u, 'right') - 1, 0, len(sc) - 2)); out.append((i, a, j, k, float((u - sc[k]) / max(sc[k + 1] - sc[k], 1e-9)), 3000.))
    return out

def split_trenches(E, nodes, S, Y):
    """Cuts underpass edges where the road leaves the ground, so that `tunnel` edges are exactly the sunken stretches."""
    new, drop = [], set()
    for i, (p, y, gy) in zip(S, Y):
        dep = gy - y; k = np.flatnonzero(dep > .25); e = E[i]; drop.add(i)
        if dep.max() < .6: new.append({**e, 'tunnel': False, 'layer': 0}); continue      # a dip, not a trench
        a, b = k[0], k[-1]
        while a > 0 and dep[a] > .015: a -= 1
        while b < len(p) - 1 and dep[b] > .015: b += 1
        a, b = max(a - 2, 0), min(b + 2, len(p) - 1); sc = cum(p); cuts = [q for q in (a, b) if sc[q] > 6 and sc[-1] - sc[q] > 6]; at = [0] + cuts + [len(p) - 1]; ids = [e['a']]
        for q in cuts: nodes.append([p[q][0], p[q][1], 0, ('cut', i, int(q))]); ids.append(len(nodes) - 1)
        ids.append(e['b'])
        for u, v, n0, n1 in zip(at, at[1:], ids, ids[1:]):
            deep = dep[u:v + 1].max() > .6; new.append({**e, 'a': n0, 'b': n1, 'p': p[u:v + 1].copy(), 'tunnel': bool(deep), 'layer': -1 if deep else 0, 'bridge': False})
    return [e for i, e in enumerate(E) if i not in drop] + new

def main():
    c = Clock(); G = load('graph'); E, nodes = G['edges'], G['nodes']; T = load('dem'); import ground_sattva; T['bare'], FRONT = ground_sattva.level(T['bare']); import ground_inorbit; import ground_mindspace; T['bare'] = ground_mindspace.circle(T['bare']); import ground_podium; T['bare'], pod = ground_podium.lower(T['bare'], E); import ground_mindspace; T['bare'] = ground_mindspace.dig(T['bare']); import ground_kcroad; T['bare'] = ground_kcroad.level(T['bare']); bare = Grid(T['bare']); water = T['water'] + [ground_mindspace.pond()]
    c(f'Cyber Towers podium site at {pod:.2f} m')
    c('tiny bridges turned into road:', demote(E))
    c('embankments that are plain road:', plain_banks(E)); E = name_lake_crossing(E, nodes)
    SV = survey()
    for trial in (0, 1):                                                  # first round finds where the trenches start, second solves everything
        at_grade(E, nodes, bare, water, c); h, lake = carve(E, bare, water, c, FRONT); hi = np.rint(h * 100).clip(-32000, 32000).astype(np.int16); g = Grid(hi / 100.0); ny = {}
        for e in E:
            if is_deck(e): continue
            e['y'] = g.at(e['p'][:, 0], e['p'][:, 1]); ny[e['a']], ny[e['b']] = e['y'][0], e['y'][-1]
        under = Ground2(E); decks = []; par = {}
        def find(n):
            while par.get(n, n) != n: n = par[n]
            return n
        S = [i for i, e in enumerate(E) if is_deck(e)]
        if trial == 0:                                                   # at-grade neighbours named after an underpass may dip as well
            names = {E[i]['name'] for i in S if E[i]['tunnel'] and E[i]['name']}; S = [i for i in S if E[i]['tunnel']] + [i for i, e in enumerate(E) if not is_deck(e) and e['name'] in names and e['oneway']]
        for i in S:
            a, b = find(E[i]['a']), find(E[i]['b'])
            if a != b: par[a] = b
        fam = {}                                                         # carriageways of one structure are solved together
        for i in S:
            e = E[i]; k = 'cable' if 'Cable Bridge' in e['name'] or 'Elevated Corridor' in e['name'] else (e['name'], e['tunnel']) if e['name'] and e['cls'] != 'foot' else None
            if k is None: continue
            if k in fam and find(fam[k]) != find(e['a']): par[find(fam[k])] = find(e['a'])
            fam.setdefault(k, e['a'])
        comp = defaultdict(list)
        for i in S: comp[find(E[i]['a'])].append(i)
        indeck = set(S); grade_nodes = {n for i, e in enumerate(E) if i not in indeck for n in (e['a'], e['b'])}; cutS, cutY = [], []
        order = sorted(comp.values(), key=lambda L: (-1 if any(E[i]['tunnel'] for i in L) else max(E[i]['layer'] for i in L), -len(L)))
        for L in order:
            if not any(E[i]['bridge'] or E[i]['tunnel'] for i in L):      # an embankment alone: a road on a bank, follow the ground
                for i in L: E[i]['y'] = g.at(E[i]['p'][:, 0], E[i]['p'][:, 1]); E[i]['emb'] = False; E[i]['layer'] = 0
                continue
            tun = any(E[i]['tunnel'] for i in L); foot = all(E[i]['cls'] == 'foot' for i in L); small = all(E[i]['cls'] in ('service', 'residential') for i in L)
            kind = 'underpass' if tun else 'foot' if foot else 'ramp' if small else 'cable' if any('Cable Bridge' in E[i]['name'] for i in L) else 'flyover'; th = THICK[kind]
            name = max((E[i]['name'] for i in L), key=len) or ('foot bridge' if foot else 'ramp'); st = []
            loop = small and any(len(ground_inorbit.pins(E[i]['p'])) for i in L); touch = {n for i in L for n in (E[i]['a'], E[i]['b'])}; skip = {id(E[i]) for i in L} | {id(e) for e in E if e['a'] in touch or e['b'] in touch}
            for i in L:
                e = E[i]; p = resample(e['p'], 2.0 if foot else 4.0); gy = g.at(p[:, 0], p[:, 1]); lv = max(e['layer'], 1); minor = kind == 'flyover' and not any(E[k]['name'] for k in L)
                if tun: tgt, tw, gr, R = gy, np.full(len(p), 1.0), (.052 if 'Mindspace' in name else .062), 450.
                elif foot: hall = next((STATION_BRIDGE[k] for k in e['ways'] if STATION_BRIDGE.get(k)), None); tgt, tw, gr, R = np.full(len(p), hall) if hall else gy + (6.5 if tube(p) else 6.0), np.full(len(p), 40.0 if hall else 1.0), (.62 if e['steps'] else .08), (.3 if e['steps'] else 20.)
                elif small: tgt, tw, gr, R = gy, np.full(len(p), .3), .20 if loop else .10, 60. if loop else 120.        # guess: Inorbit's ramp has to lose 10 m in 55 m
                elif minor: tgt, tw, gr, R = gy, np.full(len(p), .3), .07, 350.                # short unnamed bridge: no higher than it must be
                elif not e['bridge']: tgt, tw, gr, R = gy + (1.0 if e['emb'] else 0), np.full(len(p), .2), .055, 600.
                else: tgt, tw, gr, R = gy + {1: 7.6, 2: 14.8, 3: 20.5}.get(lv, 7.6), np.full(len(p), 1.0), .052, 900.
                if kind == 'cable':                                     # measured
                    if e.get('stay'): tgt, tw = np.interp(p[:, 0], BRIDGE_X, BRIDGE_Y), np.full(len(p), 6.0)
                    elif 'Approach' in e['name']: tgt, tw = (np.interp(p[:, 0], (950, 1054, 1144), (22.3, 18.07, 14.88)) if p[:, 0].max() > 900 else np.interp(p[:, 0], (p[:, 0].min(), 538), (float(g.at(*p[p[:, 0].argmin()])), 21.32))), np.full(len(p), .5)
                X = under.crossing(p, deck_width(e, kind), skip, tuple(n in ny and n in grade_nodes for n in (e['a'], e['b'])))
                lo, hi_ = [], []
                if tun: hi_ = [(k, y - CLEAR - th) for k, y, f in X if f['cls'] != 'foot']
                else: lo = [(k, y + (3.0 if f['cls'] == 'foot' else 2.9 if small else 3.6 if minor and f['cls'] in ('residential', 'service') else CLEAR) + (.5 if small else 1.1 if minor else th)) for k, y, f in X if f['cls'] != 'foot' or not (foot or small)]   # guess: low headroom under car ramps (2.9 m) and over colony lanes (3.6 m) + [(k, gy[k]) for k in range(len(p))]
                st.append(dict(p=p, a=e['a'], b=e['b'], w=e['w'], target=tgt, tw=tw, grade=gr, R=R, lo=lo, hi=hi_, e=e, i=i, X=X, gy=gy, pins=[] if e.get('stay') or foot else hug(under, p, deck_width(e, kind), {id(E[k]) for k in L}, tuple(n in ny and n in grade_nodes for n in (e['a'], e['b']))) if tun else ground_inorbit.pins(p) + pin(SV, e['name'], p, deck_width(e, kind)) + hug(under, p, deck_width(e, kind), {id(E[k]) for k in L}, tuple(n in ny and n in grade_nodes for n in (e['a'], e['b'])))))
            for s in st:
                held = {k for a, f, _, w in s['pins'] if w == 6000. for k in (a, a + 1)}; s['lo'] = [v for v in s['lo'] if v[0] not in held]
            fixed = {n: ny[n] for s in st for n in (s['a'], s['b']) if n in ny and n in grade_nodes}; cp = twins(st, 40. if kind == 'cable' else 4.) + (merging(st) if not tun and not foot else [])
            Y = lp(st, kind, c, name, fixed, cp)
            if trial == 0: cutS += L; cutY += [(s['p'], y, s['gy']) for s, y in zip(st, Y)]; continue
            lift = False
            if foot and any(y[k] < v - .3 for s, y in zip(st, Y) for k, v in s['lo']):     # too short to climb: stairs or lifts at the ends are not mapped
                Y = lp(st, kind, c, name + ' (free ends)', {}, cp); lift = True
            for s, y in zip(st, Y):
                e = s['e']; e['p'], e['y'] = s['p'], y; under.add(s['p'], y, e['w'], e)
                if lift:
                    for k, q in (('a', 0), ('b', -1)): nodes.append([*s['p'][q], 4, ('lift', s['i'], k)]); e[k] = len(nodes) - 1
                sc = cum(s['p']); cover = []
                if tun:
                    cr = sorted(k for k, yy, f in s['X'] if f['cls'] != 'foot' or yy - y[k] > 5.0)
                    if cr: a, b = cr[0], cr[-1]; cover = [[float(sc[a]), float(sc[b])]]
                if e.get('stay'): s['p'] = s['p'] + normals(s['p']) * (HALF - ROAD_OFF)      # the ribbon also carries footpath and half the median
                elif e['name'] == 'Durgam Cheruvu Cable Bridge Approach': s['p'] = s['p'] + normals(s['p']) * (APPROACH_OUT * approach(s['p']))[:, None]
                decks.append(dict(kind='flyover' if kind == 'cable' and not e.get('stay') else kind, name=name if kind != 'cable' else e['name'], e=e, i=s['i'], p=s['p'], y=y, gy=s['gy'], w=deck_width(e, kind), cover=cover, level=-1 if tun else max(e['layer'], 1), lift=lift, draw=not (foot and (tube(s['p']) or any(k in STATION_BRIDGE for k in e['ways'])))))
                if foot and tube(s['p']): decks[-1]['w'] = 3.0
        if trial == 0: E = split_trenches(E, nodes, cutS, cutY); c('trenches cut out of', len(cutS), 'edges')
    add_stairs(E, nodes, decks, g, c); station_stairs(decks, g, c); metro(g, under, decks, c); meet_bridge(decks, c)
    pair_feet(h, decks, c); trim_under(h, decks, c); flat_ends(h, decks, E, c); trim_under(h, decks, c); fit_feet(h, decks, E, c); below_joints(h, decks, c); hi = np.rint(h * 100).clip(-32000, 32000).astype(np.int16); g2 = Grid(hi / 100.0)
    for e in E:
        if not is_deck(e) and 'y' in e: e['y'] = g2.at(e['p'][:, 0], e['p'][:, 1])
        if e.get('foot_y'): e['y'] = np.append(e['y'][:-1], g2.at(*e['p'][-1]))      # the last step lies on the finished ground, where the footway begins
    for d in decks:
        if d['kind'] != 'foot' and abs(d['y'][0] - g2.at(*d['p'][0])) < .06: d['y'][0] = g2.at(*d['p'][0])
        if d['kind'] != 'foot' and abs(d['y'][-1] - g2.at(*d['p'][-1])) < .06: d['y'][-1] = g2.at(*d['p'][-1])
    for e in E:
        if 'y' not in e: e['y'] = g.at(e['p'][:, 0], e['p'][:, 1])
    for st_, x, z, yy, wt in SV:                                          # how well the readings are met
        best = min(((LineString(d['p']).distance(Point(x, z)) + (0 if pin([(st_, x, z, 0, 0)], 'Hyderabad Metro' if d['kind'] == 'metro' else d['name'], d['p'], d['w']) else 50), d) for d in decks if d['kind'] not in ('foot', 'underpass')), key=lambda t: t[0])
        if best[0] < 12: d = best[1]; print(f"    reading {st_[:34]:34s} ({x:.0f},{z:.0f}) laser {yy:6.2f}  deck {np.interp(LineString(d['p']).project(Point(x, z)), cum(d['p']), d['y']):6.2f}  weight {wt:.0f}  {d['name'][:30]}")
    import ground_pits; hi = ground_pits.final(hi, E, is_deck)      # pits and rock faces, too sheer to be relaxed
    save('level', {'h': hi, 'edges': E, 'nodes': nodes, 'decks': decks, 'lake': lake, 'water': water, 'signals': G['signals'], 'crossings': G['crossings']}); c(len(decks), 'decks saved')

RAIL = .32      # top of rail above the deck
def metro(g, under, decks, c):
    from shapely.ops import linemerge, unary_union
    ways = [LineString(way_xz(e)) for e in load_osm('roads') if e['tags'].get('railway') == 'subway']; m = linemerge(ways); ch = sorted(getattr(m, 'geoms', [m]), key=lambda l: -l.length); print('    metro chains', [round(x.length) for x in ch])
    a = max(ch, key=lambda l: l.length); others = [w for w in ways if not a.buffer(.5).contains(w)]; o = unary_union(others) if others else None
    box = shapely.box(TX0 - 30, TZ0 - 30, TX1 + 30, TZ1 + 30); a = a.intersection(box); a = max(getattr(a, 'geoms', [a]), key=lambda l: l.length)
    s = np.arange(0, a.length, 5.0); p = shapely.get_coordinates(shapely.line_interpolate_point(a, np.append(s, a.length)))
    if o is not None:                         # middle between the two tracks
        P = shapely.points(p); q = shapely.get_coordinates(shapely.shortest_line(P, o))[1::2]; d = np.hypot(*(q - p).T); off = np.where((d < 7)[:, None], (q - p) / 2, np.nan)
        for k in range(2):
            v = off[:, k]; ok = ~np.isnan(v); off[:, k] = np.interp(np.arange(len(v)), np.flatnonzero(ok), v[ok]) if ok.any() else 0
        ker = np.ones(9) / 9; off = np.stack([np.convolve(np.pad(off[:, k], 4, 'edge'), ker, 'valid') for k in range(2)], 1); p = p + off
    for _ in range(3): p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    ST = [(np.array(v['axis'][0], float), np.array(v['axis'][1], float), v['railY'] - RAIL) for v in json.load(open(f'{ROOT}/docs/research/landmarks/metro-stations.json'))['stations'].values()]
    for a_, b_, _ in ST:                      # straight through each station, bent only over the 40 m outside it
        L = np.hypot(*(b_ - a_)); u = (b_ - a_) / L; s = (p - a_) @ u; d = np.abs((p - a_) @ np.array([-u[1], u[0]])); last = 60 if a_[0] < -600 else 0; t = np.clip(1 - np.maximum(np.maximum(-s, s - L - last), 0) / 40, 0, 1) * (d < 20); t = (t * t * (3 - 2 * t))[:, None]; p = p * (1 - t) + (a_ + u * s[:, None]) * t
    k = 0 if p[0, 0] < p[-1, 0] else len(p); p = np.insert(p, k, [-616.0, -356.1], 0)      # the viaduct ends 9 m behind OSM's last node, 41 m behind Raidurg's box (+-1.5 m, stations' modeller: aerial view 19 with a solved camera)
    p = resample(p, 5.0); gy = g.at(p[:, 0], p[:, 1]); X = under.crossing(p, 9.0, set()); tgt = gy + 15.0; tw = np.full(len(p), 1.0); grade = np.full(len(p) - 1, .03); m = (p[1:] + p[:-1]) / 2      # 15 m: rail 14.7 to 16.3 m above the street at the four stations. guess: between them as well
    for a_, b_, y_ in ST:                     # level over the station and 6 m beyond; the solved height is good to 1.2 to 1.5 m, so a laser reading beside it wins
        L = np.hypot(*(b_ - a_)); u = (b_ - a_) / L; near = lambda q: ((q - a_) @ u > -6) & ((q - a_) @ u < L + (80 if a_[0] < -600 else 6)) & (np.abs((q - a_) @ np.array([-u[1], u[0]])) < 15); k = near(p); tgt[k], tw[k] = y_, 12.0; grade[near(m)] = .0002
    k = int(np.hypot(*(p - [-71.4, -1328.8]).T).argmin()); tgt[k], tw[k] = 37.28, 60.0      # pier C1789, 150 m north-west of HITEC City's middle, +-1 m (metro-stations.md, section 9)
    # 3 m over the station's own foot bridges, as under other decks: with 5.5 m the line at Raidurg rose 1.7 m above the measured rail
    st = [dict(p=p, a='m0', b='m1', w=9.0, target=tgt, tw=tw, grade=grade, R=2200., lo=[(k, y + (3.0 if f['cls'] == 'foot' and is_deck(f) else CLEAR) + THICK['metro']) for k, y, f in X] + [(k, gy[k] + 7.2) for k in range(len(p))], hi=[], pins=pin(survey(), 'Hyderabad Metro', p, 9.0))]
    y = lp(st, 'metro', c, 'Hyderabad Metro Blue Line', {})[0]
    decks.append(dict(kind='metro', name='Hyderabad Metro Blue Line', e=None, i=-1, p=p, y=y, gy=gy, w=9.0, cover=[], level=2))

if __name__ == '__main__': main()
