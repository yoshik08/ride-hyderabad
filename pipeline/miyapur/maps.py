"""Navigation cartography and distribution files for this district only."""
import gzip
import json
from pathlib import Path
import struct
import subprocess
import sys
import numpy as np
from PIL import Image
from shapely import LineString

import geo
from .surfaces import grounds
from . import park, lakes

WORLD = Path(geo.WORLD)
HERE = WORLD.parent


def maps():
    level = geo.load('level')
    places = json.loads(Path(geo.ROOT,'src/districts/miyapur/places.json').read_text())
    # The park and arch have no errand of their own. Include them on
    # the map and in search without adding them to the job schedule.
    for p in places:
        del p['fact']
        if p['id'] in ('miyapur-stop','x-stop'):
            p['kind'] = 'bus'
    places += [
        dict(id='matrusri-park', name='Matrusri Nagar Colony Park', te='కాలనీ పార్క్',
             kind='park', x=596, z=111, r=33, src='w883215530', keywords='cricket batting gully cricket క్రికెట్'),
        dict(id='matrusri-gate', name='Matrusri Nagar Arch', te='మాతృశ్రీ నగర్',
             kind='arch', x=590, z=-136, r=19, src='n11221794477')
    ]
    parks,_ = grounds()
    def flat(line):
        return np.round(np.asarray(line.simplify(1).coords),1).ravel().tolist()
    areas = [
        ('Matrusri Nagar','మాతృశ్రీ నగర్',480,140),
        ('Miyapur','మియాపూర్',-256,-312),
        ('Allwyn Colony','ఆల్విన్ కాలనీ',-1220,491),
        ('FCI Colony','ఎఫ్‌సీఐ కాలనీ',-890,-416),
        ('Mayuri Nagar','మయూరి నగర్',-937,-770),
        ('Madinaguda','మదీనాగూడ',-1600,225),
        ('Hafeezpet','హఫీజ్‌పేట్',-450,820),
        ('Janapriya','జనప్రియ',1030,612),
        ('Metro depot','మెట్రో డిపో',1030,-634)
    ]
    data = dict(places=places, areas=[dict(name=k,te=t,x=x,z=z,pull=0) for k,t,x,z in areas],
                water=[flat(w['poly'].exterior) for w in level['water']],
                parks=[flat(p.exterior) for p in parks.values() if p.geom_type=='Polygon'],
                metro=[flat(LineString(d['p'])) for d in level['decks']],
                streets={'Mumbai Highway · NH 65':'ముంబై రహదారి','Bollaram Road':'బొల్లారం రోడ్డు',
                         'Gachibowli–Miyapur Road':'గచ్చిబౌలి – మియాపూర్ రోడ్డు'})
    (HERE/'map.json').write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
    houses = json.loads((WORLD/'buildings/all.json').read_text())
    outlines = [b['p'] for b in houses if 2<len(b['p'])<256]
    buf = bytearray(struct.pack('<H',len(outlines)))
    for p in outlines:
        buf.extend(struct.pack('<B',len(p)))
        buf.extend(np.round(np.asarray(p)*8).astype('<i2').tobytes())
    (HERE/'footprints.bin').write_bytes(gzip.compress(buf,9,mtime=0))
    subprocess.run(['node','tools/intro-map.mjs','--miyapur'], cwd=geo.ROOT, check=True, stdout=subprocess.DEVNULL)
    print(len(places),'map locations,',len(outlines),'outlines')


def neighbourhood():
    """Place density for pedestrians and the engine's local ambience grid."""
    for cmd in [['node', 'src/people/bake/places.mjs'], [sys.executable, 'tools/assets-audio/places.py']]:
        subprocess.run(cmd, cwd=geo.ROOT, check=True)
    path = HERE/'crowd.json'
    data = json.loads(path.read_text())
    data['paths'] = park.crowd_paths() + lakes.crowd_paths()
    path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))


def far():
    subprocess.run([sys.executable, 'src/ground/bake/far_bake.py'],cwd=geo.ROOT,check=True)
    small()


def small():
    for layer in ['ring','overview']:
        with Image.open(WORLD/f'far/{layer}.webp') as img:
            im = img.resize((img.width//2,img.height//2), Image.Resampling.LANCZOS)
            im.save(WORLD/f'far/{layer}.s.webp', quality=72,method=6)


def pack():
    # The ground worker transparently inflates gzip in both dev and dist.
    # Heights, foliage and tables retain their ordinary format for other readers.
    for k in ('ground','paint','surf'):
        for p in (WORLD/k).glob('t_*.bin'):
            raw = p.read_bytes()
            if raw[:2] != b'\x1f\x8b':
                p.write_bytes(gzip.compress(raw, 8, mtime=0))
    from bake_ground import manifest
    manifest()
