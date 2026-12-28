"""A public walk facing each of two mapped tanks. Both walks are original
game scenery. The banks, the water and the roads retain their map alignments.
"""
import json
import math
from pathlib import Path

import numpy as np
from shapely import Polygon
from geo import ROOT

SITES = json.loads(Path(ROOT, 'src/districts/miyapur/landmarks/lakes/sites.json').read_text())


def basis(s):
    a = math.radians(s['angle'])
    return math.cos(a), math.sin(a)


def pos(s, u, v):
    c, d = basis(s)
    x, z = s['at']
    return (x + u*c - v*d, z + u*d + v*c)


def grade(x, z, h):
    """Blend the 4 m walk into the existing grade, ending before the water."""
    for site in SITES:
        a, b = site['at']
        c, d = basis(site)
        m = (abs(x-a) < 30) & (abs(z-b) < site['half'] + 8)
        u = (x[m]-a)*c + (z[m]-b)*d
        v = (z[m]-b)*c - (x[m]-a)*d
        dist = np.maximum(abs(u) - site['half'], abs(v + 1.35) - 2.35)
        w = np.clip(dist / 3.6, 0, 1)
        h[m] = h[m]*w + site['grade']*(1-w)


def grounds(layer):
    for site in SITES:
        l = site['half']
        path = [(-l,-3.64),(l,-3.64),(l,.17),(l-.85,1.02),(-l+.85,1.02),(-l,.17)]
        layer('footpath' if site['rise'] else 'plaza', Polygon([pos(site,*p) for p in path]))


def reserved(x, z):
    for site in SITES:
        a,b = site['at']
        if abs(x-a)>24 or abs(z-b)>site['half']+2: continue
        c,d = basis(site)
        if abs((x-a)*c + (z-b)*d) < site['half'] + .6 and -5.3 < (z-b)*c - (x-a)*d < 1.42:
            return True
    return False


def plants(g):
    for site in SITES:
        for i,u in enumerate((-23.7, -12.5, 5.4, 20.4, -35, 35.4)):
            if abs(u) > site['half']: continue
            x, z = pos(site,u,-5.39)
            g.plant('datepalm' if i%2 == 0 else 'foxtail',x,z,.88+i*.045,hand=True)
            for j in [-.8,.83]:
                x,z = pos(site,u+j,-5.02)
                g.plant('ixora',x,z,1.03,hand=True)
    for u in [-22,-14,3,10,22]:
        x,z = pos(SITES[1],u,3.64)
        g.plant('gulmohar' if u==3 else 'foxtail',x,z,.896,hand=True)


def crowd_paths():
    return [[.62]+[round(f,2) for u in (-s['half']+.5,s['half']-.5) for f in pos(s,u,-.1)]
            for s in SITES]
