"""Paint of the kerbs: 0 yellow and black (the town's rule), 1 black and white, 2 green and white; and where a footpath kerb is plain concrete.
Every stretch and its source stands in docs/research/street/street-kit.md, "Which kerb colour where". The mesh stage asks these functions;
    python pipeline/ground_kerbs.py patch        writes the classes into tiles that are baked already (published and staged), without a bake."""
import json, os, struct, sys
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from geo import *
from ground_sattva import xz

# Stations of docs/research/corridor-knowledge.md, ride A (its own lane; keep left). Metres from the start: 0 at (-612,-442), one every 50 m.
A_JUNCTION = [(-609, -342), (-607, -292), (-605, -242), (-606, -192), (-617, -144), (-647, -105), (-684, -70), (-720, -36), (-758, -3), (-796, 29), (-834, 61), (-870, 96)]
A_THUB = [(-870, 96), (-857, 132), (-820, 166), (-783, 200), (-746, 234), (-710, 268), (-673, 302), (-636, 335), (-598, 369), (-561, 402), (-527, 439), (-491, 473), (-453, 505), (-414, 537), (-375, 568), (-337, 600), (-298, 632), (-259, 663), (-221, 695), (-182, 726)]
A_LANE = [(-182, 726), (-150, 688), (-117, 650), (-85, 612), (-53, 574), (-20, 536), (12, 498), (45, 460), (77, 422)]
ROTARY = Point(-617, -178)
strip = lambda a0, a1, c0, c1: Polygon([xz(a, c) for a, c in ((a0, c0), (a1, c0), (a1, c1), (a0, c1))])      # frame of ground_sattva: a north-west along the road, c into the campus

def side(line, w): return LineString(line).buffer(-w, single_sided=True)            # the rider's left for w > 0: z points south, so shapely's sides are swapped
def sides(line, left, right): return unary_union([side(line, left), side(line, -right), LineString(line).buffer(min(left, right))])

def zones(_z={}):
    if _z: return _z
    if MIYAPUR:
        # guess: black and white at the station, plain concrete along the colony boundary.
        _z.update(green=Polygon(), white=box(1075, -210, 1260, -132), plain=box(475, 68, 631, 235))
        return _z
    if DISTRICT:                                                                                                  # guess: yellow and black everywhere, the town's rule
        _z.update(green=Polygon(), white=Polygon(), plain=Polygon()); return _z
    from ground_mindspace import park
    # guess: the reach across the road in every strip below; the dossiers give the reach along it.
    ne = Polygon([(-617, -178), (-617, -260), (-520, -260), (-520, -178)])                                        # north-east entry of the rotary: black and yellow (mindspace-junction.md)
    green = [strip(-385, 130, -34, 16), strip(130, 790, -46, 16),                                                  # rides B, C, F; ends where the bridge's yellow and black barrier starts (corridor-bridge.md, 250 m)
             sides(A_JUNCTION, 14, 34).union(ROTARY.buffer(50)).difference(ne), sides(A_THUB, 14, 30), LineString(A_LANE).buffer(10),
             LineString([(-496, 732), (-477, 852), (-468, 907), (-456, 977), (-443, 1056)]).buffer(24),            # Dallas Centre Road at Knowledge Park and Commerzone (knowledge-park.md, commerzone.md)
             LineString([(-182, 726), (-228, 800), (-262, 850), (-231, 887), (-262, 951)]).buffer(16)]             # Knowledge City Road on Commerzone's east side (commerzone.md)
    white = [park(), box(-178, -472, -84, -432)]                                                                   # Mindspace (mindspace.md), the Westin's front (westin.md)
    green.append(LineString([(300, 530), (331, 523), (350, 521), (367, 523), (391, 528), (408, 534)]).buffer(5))      # Inorbit's front, 2020 (kv_3322917_133)
    metro = [LineString([(ax - ux * 30, az - uz * 30), (bx + ux * 30, bz + uz * 30)]).buffer(17, cap_style='flat') for (ax, az), (bx, bz) in (((-20.9, -1265.5), (65.4, -1157.6)), ((464.9, -603.4), (517.2, -474.3)), ((1809.9, 8.8), (1879.8, 127.7))) for L in [np.hypot(bx - ax, bz - az)] for ux, uz in [((bx - ax) / L, (bz - az) / L)]]
    white += metro; green.append(box(-617, -545, -585, -365))                                                     # stations of the Blue Line, and Raidurg's east kerb (metro-stations.md, section 5, 2026)
    plain = [box(-645, -475, -617, -365), strip(-350, -240, 2, 16), side(A_THUB[12:19], 14)]      # under the metro, ITC, the plain footpath of A 1250 to 1550
    _z.update(green=unary_union(green), white=unary_union(white), plain=unary_union(plain))
    import ground_kcroad; g, p = ground_kcroad.zones(); _z['green'], _z['plain'] = _z['green'].union(g), _z['plain'].union(p)      # Knowledge City Road with its measured widths
    for g in _z.values(): shapely.prepare(g)
    return _z

def kerb_class(x, z):
    Z = zones(); x, z = np.asarray(x, float), np.asarray(z, float); return np.where(shapely.contains_xy(Z['green'], x, z), 2, np.where(shapely.contains_xy(Z['white'], x, z), 1, 0))

def kerb_plain(x, z): return shapely.contains_xy(zones()['plain'], np.asarray(x, float), np.asarray(z, float))

def patch_tile(world, i, j):
    """Same result as the mesh stage: a triangle has one class, corners that two classes share are doubled. Returns counts of painted triangles by class."""
    f = f'{world}/ground/t_{i}_{j}.bin'; b = open(f, 'rb').read(); magic, nv, ni, y0, ys = struct.unpack('<4sIIff', b[:20]); dt = np.dtype([('x', '<u2'), ('z', '<u2'), ('y', '<u2'), ('s', 'u1'), ('ao', 'u1'), ('n', '<u2'), ('u', 'u1'), ('w', 'u1')]); assert magic == b'HGR1'
    v = np.frombuffer(b, dt, nv, 20).copy(); it = '<u4' if nv > 65535 else '<u2'; T = np.frombuffer(b, it, ni, 20 + nv * 12).reshape(-1, 3).astype(np.int64)
    K = np.flatnonzero(np.isin(v['s'][T[:, 0]], (9, 10))); n = np.zeros(4, int)
    sf = f'{world}/surf/t_{i}_{j}.bin'; sr = np.fromfile(sf, np.uint8).reshape(1024, 1024); r, c = np.nonzero(sr == 10)
    if len(r):
        p = kerb_plain(i * 256 + (c + .5) / 4, j * 256 + (r + .5) / 4)
        if p.any(): sr[r[p], c[p]] = 7; sr.tofile(sf + '.tmp'); os.replace(sf + '.tmp', sf)
    if not len(K): return n
    t = T[K]; cx, cz = i * 256 + v['x'][t].mean(1) / 65535 * 256, j * 256 + v['z'][t].mean(1) / 65535 * 256
    k = np.where((v['s'][t[:, 0]] == 10) & kerb_plain(cx, cz), 3, kerb_class(cx, cz)); n += np.bincount(k, minlength=4)
    code, inv = np.unique(np.stack([t.ravel(), np.repeat(k, 3)], 1), axis=0, return_inverse=True); inv = inv.ravel(); first = np.r_[True, code[1:, 0] != code[:-1, 0]]
    new = np.where(first, code[:, 0], nv + np.cumsum(~first) - 1); v = np.concatenate([v, v[code[~first, 0]]]); s, w = v['s'], v['w']; kk = code[:, 1]
    s[new] = np.where(kk == 3, 7, s[new]); w[new] = np.where(kk == 3, w[new], (w[new] & 252) | kk); T[K] = new[inv].reshape(-1, 3)
    out = struct.pack('<4sIIff', magic, len(v), ni, y0, ys) + v.tobytes() + T.astype('<u4' if len(v) > 65535 else '<u2').tobytes()
    if out != b:
        with open(f + '.tmp', 'wb') as h: h.write(out)
        os.replace(f + '.tmp', f)
    return n

def patch():
    for world in (f'{ROOT}/data/build/world', f'{ROOT}/public/world'):
        n = sum(patch_tile(world, i, j) for i, j in tiles()); f = f'{world}/decks.json'; D = json.load(open(f))
        for d in D:
            if d['id'] in FLYOVER: d['paint'] = 2
        with open(f, 'w') as h: json.dump(D, h, separators=(',', ':'), ensure_ascii=False)
        print(f'  {world}: kerb triangles yellow and black {n[0]}, black and white {n[1]}, green and white {n[2]}, now plain {n[3]}')

FLYOVER = tuple(f'mindspace-junction-flyover-{k}' for k in (1, 2, 3, 4))      # ride F: green and white chevrons and median from the foot to above the junction; guess: the western ramp too

if __name__ == '__main__' and sys.argv[1:] == ['patch']: patch()
