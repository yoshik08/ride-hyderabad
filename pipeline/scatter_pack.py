"""Column encoders shared by the city and regional bakes. No data is loaded here."""
import struct
import numpy as np
from geo import TILE, TX0, TX1, TZ0, TZ1


def plants(K, CLEAR, STRICT, x, z, y, k, h, s, thin, green, wood, free):
    """PLT3, for the game: plants by 32 m cell, tallest first; position inside the cell in 1/256 of it, height as difference to the plant before (2 cm), one plane per byte so that it packs well."""
    y = np.where(wood, np.floor(y * 6.25) / 6.25, y)                          # woodland trees on steps of 16 cm, never above the ground: packs better
    nx, nz = int(round((TX1 - TX0) / 32)), int(round((TZ1 - TZ0) / 32)); i, j = ((x - TX0) // 32).astype(int).clip(0, nx - 1), ((z - TZ0) // 32).astype(int).clip(0, nz - 1); o = np.lexsort((x + z, -np.array([0] + [v[1] for v in sorted(K.values())])[k] * s, j * nx + i)); x, z, y, k, h, s, i, j, thin, free = [a[o] for a in (x, z, y, k, h, s, i, j, thin, free)]
    local = lambda v, a: ((v - a) * 8).astype(int).clip(0, 255).astype(np.uint8); d = np.diff(np.rint(y * 50).astype(int), prepend=0); d = np.where(d < 0, -2 * d - 1, 2 * d).astype(np.uint32)
    turn = np.rint(h / 360 * 256).astype(int) % 256; turn = np.where(np.isin(k, [K[n][0] for n in ('hedge', 'ixora', 'duranta')]), turn, turn & 0xF0); turn = np.where(free & ~np.isin(k, [K[n][0] for n in ('hedge', 'ixora', 'duranta')]), 8, turn)          # only hedge blocks need their exact heading; 8 on any other: the game draws one
    return struct.pack('<4sI4f', b'PLT3', len(x), TX0, TZ0, TX1 - TX0, TZ1 - TZ0) + np.bincount(j * nx + i, minlength=nx * nz).astype('<u2').tobytes() + b''.join(a.astype(np.uint8).tobytes() for a in (local(x, TX0 + i * 32), local(z, TZ0 + j * 32), d & 255, d >> 8, k, turn, np.rint(s * 25).clip(1, 127).astype(int) | thin.astype(int) << 7)) + green.tobytes() + struct.pack('<H', len(CLEAR)) + b''.join(struct.pack('<HH', len(c), n >= STRICT) + np.array(c, '<f4').tobytes() for n, c in enumerate(CLEAR))


def props(tiles):
    """PRP1, for the game: src/props/pack.ts tells the layout and reads it."""
    rows = [(i, j, t) for i, j, l in tiles for t in l]; n = len(rows); get = lambda k, d=0: np.array([t[k] if len(t) > k else d for _, _, t in rows], float); ti, tj = np.array([r[0] for r in rows]), np.array([r[1] for r in rows]); kind = get(0)
    fit = lambda v, t: np.round(v).astype(np.int64); u16 = lambda v: (lambda q: (_ for _ in ()).throw(ValueError('out of range')) if q.min() < 0 or q.max() > 65535 else q.astype('<u2').tobytes())(fit(v, 0)); b = get(8, -32768); assert abs(get(2)).max() < 327 and b.max() < 32768 and (b == np.round(b)).all()
    head = b'PRP1' + np.array([n, len(tiles)], '<u4').tobytes() + b''.join(np.array([i, j], '<i2').tobytes() + np.array([len(l)], '<u4').tobytes() for i, j, l in tiles)
    return head + get(7).astype('<f4').tobytes() + u16(kind) + u16((get(1) / TILE - ti) * 65535) + u16((get(3) / TILE - tj) * 65535) + fit(get(2) * 100, 0).astype('<i2').tobytes() + u16(np.round(get(4) / 360 * 65536) % 65536) + u16(get(5) * np.where(kind == 100, 100, 1000)) + u16(get(6) % 65536) + b.astype('<i2').tobytes()
