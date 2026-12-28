"""Public square on the opening ride. The courtyard decoration is original."""
import json
import math
from pathlib import Path

from shapely import box
from shapely.affinity import rotate, translate

from geo import ROOT

SITE = json.loads(Path(ROOT,'src/districts/miyapur/landmarks/mrwa/site.json').read_text())
X, Z = SITE['origin']
C, S = math.cos(math.radians(SITE['angle'])), math.sin(math.radians(SITE['angle']))


def world(u, v):
    return X+C*u-S*v, Z+S*u+C*v


def reserved(x,z):
    # The civic arch, the lane it spans, the community centre and the shrine.
    return (580 < x < 599 and -141 < z < -128) or (598 < x < 656 and -53.3 < z < -5)


def grounds(layer):
    def at(*args):
        return translate(rotate(box(*args), SITE['angle'], (0,0)), X, Z)
    # An offset altar court to the west and a garden along the east walk.
    beds = [(-16,-35,-6,-26),(8,-35,28,-29),(18,-28,26,-14)]
    for rect in beds:
        layer('grass',at(*rect).buffer(.91,quad_segs=4))
    layer('path',at(-18,-38.4,29,-5))
    layer('plaza',at(-18,-5,29,6.5))


def furniture(t):
    for kind,x,z,h,r in [('bench',-11,-24.2,177,1.09),('bench',13,-27.3,177,1.09),
                         ('bench',12,-7.8,357,1.09),('bench',16.3,-21,267,1.09),
                         ('lamp_garden',-6,-25,0,.32),('lamp_garden',7,-34,0,.32),
                         ('lamp_garden',20,-13,0,.32),('bin_pair',4,-31,356,.55),
                         ('flower_stall',-15,-22,87,1.35), ('coconut_cart',-7.1,-13,87,1.38),
                         ('cycle_stand',22,-10.9,357,1.6)]:
        t.add(kind,*world(x,z),h,r,hand=True)
    for kind,x,z,h,r in [('auto_stand',580.2,-139,0,.4),('tea_kiosk',576.2,-135.6,87,2.05),
                         ('stool',578.1,-133.8,19,.22),('stool',578.4,-134.4,19,.22)]:
        t.add(kind,x,z,h,r,hand=True)


def plants(g):
    for k,u,v,s in [('gulmohar',-12,-30,.93),('neem',22,-19,.98),
                    ('peepal',28,-25,.95),('areca',-8,-31,1),('ashoka',18,-32,.89),
                    ('frangipani',10.8,-31,.9),('ashoka',24,-32,.84),('foxtail',26,-31,.93),
                    ('ashoka',-9,-8,.96),('bougpink',8,-8,.88)]:
        g.plant(k,*world(u,v),s,hand=True)
    for x in [*range(-16,-6), *range(8,29)]:
        g.plant('ixora' if x%8<4 else 'duranta', *world(x,-34.7),.82,hand=True)
    for x,z in [(583.4,-135.3),(595.7,-136.7),(583.5,-133),(596,-134.6)]:
        g.plant('potareca',x,z,.94,hand=True)
