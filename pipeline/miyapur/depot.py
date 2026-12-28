"""Miyapur depot. Fit the public OSM yard lead, keep a clear crossing
under the elevated portion and simplify the ground tracks for the game.
"""
import json
import math
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d
from shapely import LineString, Point, Polygon
from geo import ROOT, way_xz, cum
from roads_graph import fillet, spaced

DIR = Path(ROOT,'src/districts/miyapur/landmarks/metro-yard')
SITE = json.loads((DIR/'site.json').read_text())
X,Z = SITE['at']
C,D = math.cos(math.radians(SITE['angle'])),math.sin(math.radians(SITE['angle']))
BUILDINGS = {'w1178108643','w1178108644','w1178115894','w1178115969'}


def grade(x,z,h):
    # A single rail datum through the long workshop bays.
    mask=(abs(x-X)<375)&(abs(z-Z)<266)
    along=(x[mask]-X)*C+(z[mask]-Z)*D
    side=(z[mask]-Z)*C-(x[mask]-X)*D
    dist = np.maximum(abs(along-23)-175,abs(side+14)-87)
    q=np.clip(dist/117,0,1)
    q=q*q*(3-2*q)
    h[mask]=q*h[mask]+(1-q)*SITE['grade']


def pos(u,v):
    return X+u*C-v*D, Z+u*D+v*C


BEDS = [(-227,-90,-33,-23),(-151,190,-86,-79),(-207,108,-122,-116),
        (150,260,-62,-57),(-95,194,56.4,60.5)]


def grounds(layer):
    for u,w,v,d in BEDS:
        layer('grass',Polygon([pos(u,v),pos(w,v),pos(w,d),pos(u,d)]))
    path = [pos(-214,46),pos(-164,46),pos(-164,-98),pos(138,-98),pos(247,-76),pos(318,-18)]
    layer('concrete',LineString(path).buffer(3.42,quad_segs=3))


def plants(g):
    for k,(u,w,v,d) in enumerate(BEDS):
        for i,s in enumerate(np.arange(u+5,w-4,8.7)):
            x,z=pos(s,(v+d)/2)
            g.plant('ashoka' if k%2 else 'conocarpus' if i%2 else 'neem',x,z,.83,hand=True)


def resample(p,n):
    s = cum(p)
    t = np.linspace(0,s[-1],n)
    return np.array([np.interp(t,s,v) for v in p.T]).T


def fit(ways,g,main):
    track={w['id']:way_xz(w) for w in ways if w.get('tags',{}).get('railway')=='subway'}
    a=np.vstack([track[436410994],track[436410991][1:]])
    b=track[1178128901][::-1]
    run=LineString(a)
    s=cum(a)
    # The west turnout shares its footprint with the main line until
    # the two elevated structures separate.
    p=resample(a[s>=run.project(LineString(b).interpolate(0))-3],216)
    p=(p+resample(b,216))/2
    parent=LineString(main['p'])
    start=next(i for i,q in enumerate(p) if parent.distance(Point(q))>=9.4)
    p=spaced(fillet(p[start:],38,.74),2,5)
    t=cum(p)
    y0=np.interp(p[0,0],main['p'][:,0],main['y'])
    y=gaussian_filter1d(np.interp(t,[0,176,291,t[-1]],[y0,49.76,49.19,41.42]),4)
    lo=g.at(p[:,0],p[:,1])
    assert np.min(y-lo)>2.4
    a,b=track[436410993],track[1178109302][::-1]
    # The grade returns to earth on the way around the long bend. Use
    # the inside track to the shed, including a short stop beside the bay.
    u=LineString(a)
    p0=[]
    r=LineString(b)
    for d in np.linspace(0,u.length,86):
        q=u.interpolate(d)
        v=r.interpolate(r.project(q))
        p0.append([(q.x+v.x)/2,(q.y+v.y)/2] if q.distance(v)<14 else [q.x,q.y])
    p0=np.asarray(p0)
    p0[0]=p[-1]
    gp=g.at(p0[:,0],p0[:,1])
    dist=cum(p0)
    ramp=np.maximum(gp+.199,np.interp(dist,[0,191,355],[41.42,35.2,32.39]))
    yy=gaussian_filter1d(ramp,1.6)
    yy[0]=y[-1]
    curve=np.stack([p0[:,0],yy,p0[:,1]],axis=1).round(3).tolist()
    (DIR/'curve.json').write_text('[\n  '+',\n  '.join(json.dumps(r,separators=(',',':')) for r in curve)+'\n]\n')
    return dict(kind='metro',name='Miyapur depot lead',level=2,w=9.4,p=p,y=y,fill=[],cover=[],i=None,e=None)
