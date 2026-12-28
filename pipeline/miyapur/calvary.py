"""Calvary's two main halls, book centres and forecourt.

The small unlabelled Overture polygons in the garden and motor court
don't match the same-date height field. Keep the OSM book centres.
"""
import json
import math
from pathlib import Path
import numpy as np
from shapely import Polygon, LineString, Point

from geo import ROOT, load_osm, way_xz

SITE = json.loads(Path(ROOT,'src/districts/miyapur/landmarks/calvary/site.json').read_text())
A = SITE['angle']*math.pi/180
C,D = math.cos(A), math.sin(A)
X,Z = SITE['at']


def world(u,v):
    return X + u*C - v*D, Z + u*D + v*C


def local(x,z):
    return (x-X)*C+(z-Z)*D,(z-Z)*C-(x-X)*D


def grade(x,z,h):
    m = (abs(x-X)<170) & (abs(z-Z)<165)
    u,v = local(x[m],z[m])
    dist = np.maximum(abs(u)-60,abs(v+15)-56)
    q = np.clip(dist/44,0,1)
    h[m] = q*h[m] + (1-q)*25.48


def reserved(x,z):
    if abs(x-X)>130 or abs(z-Z)>120: return False
    u,v = local(x,z)
    return -73.1<u<72.95 and -79.5<v<66.57


def free(b):
    if b['src']=='osm': return True
    p=b['poly'].representative_point()
    return not reserved(p.x,p.y)


def grounds(layer):
    garden = Polygon([world(*q) for q in SITE['garden']])
    cross = LineString([world(*q) for q in SITE['cross']]+[world(*SITE['cross'][0])])
    layer('path', cross.buffer(.883).union(Point(world(0,24.54)).buffer(3.3)))
    layer('grass',garden)
    for w in load_osm('land'):
        if w['id'] in (844903766,844903767,844903768,844903769,844903770,844903772):
            layer('grass',Polygon(way_xz(w)).buffer(0))
    layer('plaza',Polygon([world(*q) for q in SITE['rail']]+[world(-58,85.9)]))


def plants(g):
    for d in [-1,1]:
        for i in range(5):
            x,z = world(d*(26+i*6),15.79)
            g.plant('foxtail',x,z,.85,hand=True)
        for u,v in [(14.64,9.26),(19.38,7.25),(11.91,17.28),(12.41,31.65)]:
            x,z = world(d*u,v)
            g.plant('royalpalm',x,z,.85,hand=True)
        for i in range(6):
            x,z = world(d*9.628,18.73+i*2.634)
            g.plant('ixora',x,z,.94,hand=True)
        for i in range(8):
            x,z = world(d*(26.22+i*4),27.13)
            g.plant('tecoma' if i%2 else 'ixora',x,z,.75,hand=True)
    for i in range(14):
        x,z=world(69.58,-68.44+i*8.89)
        g.plant('ashoka' if i%3 else 'foxtail',x,z,.867,hand=True)
