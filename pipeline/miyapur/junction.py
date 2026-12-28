"""X Roads staging area. Keep gantries and the wide approach in view."""
import json
from pathlib import Path

from shapely import Point, Polygon, box
from shapely.affinity import scale

from geo import ROOT

SITE = json.loads(Path(ROOT,'src/districts/miyapur/landmarks/miyapur-x/site.json').read_text())


def reserved(x,z):
    return ((-131<x<-46 and -166<z<-111)
            or (abs(x+158)<6.5 and -181<z<-141)
            or (98<x<106 and -202<z<-161))


def grounds(layer):
    layer('soil',Polygon(SITE['yard']))
    island = scale(Point(*SITE['island']).buffer(1,quad_segs=10),14.3,3.61)
    layer('grass',island)
    layer('path',island.buffer(.592))
    layer('plaza',box(-129,-157,-48,-97))


def furniture(t):
    for x,z,h,k,r in [(-133,-134,3,'tea_stall',1.7),(-137,-133.9,2,'mirchi_cart',1.36),
                      (-142,-133.2,8,'banana_table',1.4),(-141,-131,18,'banana_table',1.31),
                      (-145,-133.44,8,'bin_pair',.45),(-134,-136,19,'stool',.28),
                      (-135,-136,54,'stool',.28),(-137,-135.6,20,'crate',.43),
                      (-147,-138.19,21,'lamp_lane',.36),(-129,-145,357,'lamp_mast',.68),
                      (-60.6,-145,357,'lamp_mast',.76),(-55,-155,12,'barricade_slow',1.34),
                      (-49,-151,79,'barricade',1.26),(-50.4,-147,16,'water_barrier',.78),
                      (-86,-158,0,'sign_sp30',.32),(-90,-157,0,'barricade_slow',1.21),
                      (-95,-157,0,'water_barrier',.81)]:
        t.add(k,x,z,h,r,hand=True)
    for x in range(-116,-98,3):
        t.add('cone',x,-154.6-(x+107)*.21,0,.264,hand=True)


def plants(g):
    for i in range(19):
        g.plant('ixora' if i%5<3 else 'duranta',-78.5+i*1.09,-164.2,.768,hand=True)
    for k,x,z,r in [('bismarck',-80.1,-160.3,.799),('foxtail',-58,-161.7,.85),
                    ('bougpink',-60,-161.7,.97),('oleander',-78.5,-162.4,.83),
                    ('neem',-145,-125,.95),('peepal',-130,-128,.78),
                    ('pongamia',-55,-145,1),('ashoka',-53,-152,.94),
                    ('potareca',-50.6,-159,.86)]:
        g.plant(k,x,z,r,hand=True)
