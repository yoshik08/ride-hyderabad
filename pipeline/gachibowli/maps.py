"""The map, the crowd's and the sounds' view of the district, the horizon, and the packing of the finished files."""
import gzip
import json
import os
import struct
import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from shapely import LineString
import geo

WORLD = Path(geo.WORLD); HERE = WORLD.parent
# Names of the parts of town. Telugu: written by us after the sound of the name, not checked by a native reader (docs/GACHIBOWLI.md).
AREAS = [('Gachibowli', 'గచ్చిబౌలి', 520, -150), ('Indira Nagar', 'ఇందిరా నగర్', 1080, 230), ('IIIT', '', -190, -430), ('Sports Village', '', -560, -510), ('ISB', '', -960, 640), ('GPRA Quarters', '', 700, 560), ('DLF', '', 620, -560)]
STREETS = {'Old Bombay Road': 'పాత బొంబాయి రోడ్డు', 'ISB Road': 'ఐఎస్‌బీ రోడ్డు', 'DLF Road': 'డీఎల్ఎఫ్ రోడ్డు'}


def text(path, data):
    Path(path).write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False), encoding='utf8')


def maps():
    level = geo.load('level'); places = json.loads(Path(geo.ROOT, 'src/districts/gachibowli/places.json').read_text(encoding='utf8'))
    for p in places: del p['fact']
    flat = lambda line: np.round(np.asarray(line.simplify(1).coords), 1).ravel().tolist()
    X, Z = lambda lon: (lon - geo.LON0)*geo.MX, lambda lat: -(lat - geo.LAT0)*geo.MZ
    parks = []
    for e in json.loads(Path(geo.RAW, 'osm_land.json').read_text(encoding='utf8'))['elements']:
        if e['type'] == 'way' and len(e.get('geometry', [])) > 3 and e.get('tags', {}).get('leisure') in ('park', 'garden', 'pitch', 'playground'):
            ring = LineString([(X(g['lon']), Z(g['lat'])) for g in e['geometry']])
            if max(abs(v) for v in ring.bounds) < 1300: parks.append(flat(ring))
    text(HERE/'map.json', dict(places=places, areas=[dict(name=n, te=t, x=x, z=z, pull=0) for n, t, x, z in AREAS],
                               water=[flat(w['poly'].exterior) for w in level['water']], parks=parks, metro=[], streets=STREETS))
    outlines = [b['p'] for b in json.loads((WORLD/'buildings/all.json').read_text(encoding='utf8')) if 2 < len(b['p']) < 256]
    buf = bytearray(struct.pack('<H', len(outlines)))
    for p in outlines: buf += struct.pack('<B', len(p)) + np.round(np.asarray(p)*8).astype('<i2').tobytes()
    (HERE/'footprints.bin').write_bytes(gzip.compress(bytes(buf), 9, mtime=0))
    if not (WORLD/'towers.json').exists(): text(WORLD/'towers.json', dict(v=1, towers=[]))
    subprocess.run(['node', 'tools/intro-map.mjs', '--gachibowli'], cwd=geo.ROOT, check=True)
    print(len(places), 'places,', len(parks), 'parks,', len(outlines), 'outlines')


def neighbourhood():
    env = {**os.environ, 'PYTHONUTF8': '1'}
    for cmd in (['node', 'src/people/bake/places.mjs'], [sys.executable, 'tools/assets-audio/places.py']): subprocess.run(cmd, cwd=geo.ROOT, check=True, env=env)


def far():
    subprocess.run([sys.executable, 'src/ground/bake/far_bake.py'], cwd=geo.ROOT, check=True, env={**os.environ, 'PYTHONUTF8': '1'})
    for layer in ('ring', 'overview'):
        with Image.open(WORLD/f'far/{layer}.webp') as img: img.resize((img.width//2, img.height//2), Image.Resampling.LANCZOS).save(WORLD/f'far/{layer}.s.webp', quality=72, method=6)


def pack():
    """The ground worker opens gzip by itself, in the dev server and in the finished build."""
    n = 0
    for k in ('ground', 'paint', 'surf'):
        for p in (WORLD/k).glob('t_*.bin'):
            raw = p.read_bytes()
            if raw[:2] != b'\x1f\x8b': p.write_bytes(gzip.compress(raw, 8, mtime=0)); n += 1
    from bake_ground import manifest
    manifest(); print(n, 'files packed')
