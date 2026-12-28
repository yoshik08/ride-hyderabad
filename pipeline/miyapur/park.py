"""Paths, planted islands and pitch in the open space beside MDAV.

The boundary is from OSM. The garden layout is an original interpretation.
All dimensions in metres, using the same local frame as the 3D furniture.
"""
import math
import json
from pathlib import Path

from shapely import LineString, Point, box
from shapely.affinity import rotate, scale, translate

from geo import ROOT

SITE = json.loads(Path(ROOT,'src/districts/miyapur/landmarks/matrusri-park/site.json').read_text())
CX, CZ = SITE['origin']


def local(p):
    return translate(rotate(p, SITE['angle'], (0,0)), CX, CZ)


def world(u,v):
    a = math.radians(SITE['angle'])
    return CX+u*math.cos(a)-v*math.sin(a), CZ+u*math.sin(a)+v*math.cos(a)


def ellipse(x,z,rx,rz):
    return scale(Point(x,z).buffer(1,quad_segs=14),rx,rz)


def walks():
    a, b = SITE['half']
    # Rounded corners let walkers follow the turn without cutting the lawn.
    loop = box(8-a,8-b,a-8,b-8).buffer(4.5,quad_segs=5).exterior
    x, z = SITE['field']
    rx, rz = SITE['radius']
    track = ellipse(x,z,rx+2.15,rz+2.15).exterior
    return local(loop), local(track)


def grounds(layer):
    loop, track = walks()
    x,z = SITE['field']
    rx,rz = SITE['radius']
    # Two links from the public pavement, the shelter and the open gym.
    for path in [[(a,1.5) for a in [54,26.5]], [(-23,-36),(-23,-20),(-24,-17)],
                 [(-47,9),(-29,9),(-24,9),(-22,6),(-18.9,6)],
                 [(-26,8),(-26,-5),(-26,-13)]]:
        layer('path',local(LineString(path).buffer(1.28,quad_segs=3)))
    layer('path',loop.buffer(1.09,quad_segs=2))
    layer('path',track.buffer(.95,quad_segs=2))
    layer('plaza',local(Point(*SITE['gazebo']).buffer(5.9,quad_segs=8)))
    a,b = SITE['gym']
    layer('soil',local(box(a-5.6,b-4.3,a+5.6,b+4.3).buffer(.9,quad_segs=4)))
    layer('soil',local(box(x-12.08,z-1.74,x+12.08,z+1.74)))
    # A worn strip either side of the wicket. Leave a green outfield.
    layer('grass',local(ellipse(x,z,rx,rz)))


def crowd_paths():
    return [[1.03 if i==0 else .87]+[round(f,2) for xy in p.coords for f in xy]
            for i,p in enumerate(walks())]
