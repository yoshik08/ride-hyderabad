"""Planting based on vegetation cover, park polygons and clear space at street level."""
import math
import re
import numpy as np
from shapely import Point

import geo
from geo import RAW, TX0, TX1, TZ0, TZ1
from scatter_pack import plants
from .streets import Town, OUT, KINDS, sample
from .level import PARK, MAIN
from .surfaces import GARDENS, PLANTERS
from . import park, civic, junction, cinemas, lakes, calvary, depot

K = {m[2]: (int(m[1]), float(m[3])) for m in re.finditer(r"\{ id: (\d+), key: '(\w+)', h: ([\d.]+)", KINDS)}
NARROW = {'ashoka','coconut','royalpalm','foxtail','areca','cypress','datepalm','goldcone'}
TREE = ('neem','neem','gulmohar','copperpod','peepal','pongamia','fig','raintree','alstonia','mantaly')
SMALL = ('ashoka','foxtail','coconut','frangipani','tecoma','areca','conocarpus','bougpink','oleander')
SHRUB = ('oleander','ixora','duranta','lantana','castor','bougpink','bougwhite','areca')


def cover():
    a = np.load(f'{RAW}/sat/s2_2026-12-13.npz')
    red, ir = a['B04'].astype(float), a['B08'].astype(float)
    return geo.Grid((ir-red) / np.maximum(ir+red,1))


class Garden(Town):
    def __init__(self):
        super().__init__(176490)
        self.taken.update(geo.load('taken'))
        self.nd = cover()
        self.rows = []

    def plant(self, name,x,z,k=1,h=None,hand=False):
        surf = self.surface(x,z)
        if surf in (0,1,2,3,4,7,9,10,12,19,20,21): return
        idx, size = K[name]
        tall = size*k > 3.6
        narrow = name in NARROW
        r = (1.2 if narrow else 2.2) * k if tall else (.51 if size>1.2 else .31)
        if not self.free(x,z,r): return
        if not hand and (611<x<636 and 126<z<162 or 487<x<615 and 69<z<221 or 1070<x<1260 and -229<z<-102 or civic.reserved(x,z) or junction.reserved(x,z) or cinemas.reserved(x,z) or lakes.reserved(x,z) or calvary.reserved(x,z)):
            return
        q = Point(x,z)
        if len(self.houses.query(q, predicate='dwithin', distance=r+.45)): return
        if len(self.lanes.query(q, predicate='dwithin', distance=(1.7 if tall and not narrow else .72) if size>1.1 else .3)): return
        if not hand and x>683 and z< -211 and self.depot.contains(q): return
        if tall and self.rail.distance(q) < 7.4: return
        self.reserve(x,z,r)
        self.rows.append((x,z,idx,0 if h is None else h,k,h is None))

    def school(self):
        # Boundary trees visible in the school's own view across the courtyard.
        # The gap between 570.9 and 581 leaves room for the science fair
        # and both cameras. A canopy at 574 clipped the exhibition at high detail.
        rng = self.rng
        for x in (505,511,516,522,528,534,539,544,551,561,568,570.9,581,587):
            z = 151.45 - (x-499)*.064
            self.plant(rng.choice(['conocarpus','conocarpus','ashoka','frangipani']), x,z,rng.uniform(.76,1.09),hand=True)
        for x in (502.6,526.2,541,560.4,578.3,590.6):
            z = 207.1 - (x-501)*.056
            self.plant(rng.choice(['ashoka','goldcone','areca']),x,z,1,hand=True)
        for x,z,t,s in [(498,150,'goldcone',.81),(546,218,'ashoka',.84),
                         (616,157,'ashoka',.85),(614.5,170,'frangipani',1.02),(613.14,132.5,'neem',1.01),
                         (620.4,150,'bougpink',.95),(619.0,151.5,'frangipani',1.15),
                         (629.4,133.1,'areca',.91),(630.7,133.7,'bougpink',.94),
                         (612.9,151.3,'ashoka',1.06),(612.4,153.5,'areca',.81),
                         (621.25,147.42,'potareca',.79),(618.01,147.32,'potcroton',.84),
                         (616.0,137.03,'potareca',1.05),(627.7,136.32,'potcroton',1.04),
                         (602,185,'areca',.86),(601.1,165.6,'goldcone',.8),(600.5,156.4,'areca',.81)]:
            self.plant(t,x,z,s,hand=True)
        # Pink and white bougainvillea, low clipped borders and planted pots.
        for z in np.arange(155,199,2.3):
            self.plant('bougpink' if z<168 else 'oleander',503+(z-155)*.036,z,rng.uniform(.66,.91),hand=True)
        for x in np.arange(521,586,2.25):
            z = 191.38-(x-519)*.067
            if 536<x<549 or 559<x<570 or 520<x<528: continue
            self.plant(rng.choice(['potareca','potcroton']),x,z,.86,hand=True)

    def colony_park(self):
        rng = self.rng
        def put(name,u,v,scale):
            self.plant(name,*park.world(u,v),scale,hand=True)
        # Canopy at both ends. Preserve a view across the oval to the school.
        for x,z,t,s in [(-40,-6,'raintree',.92),(-39,5,'peepal',.86),(-32,21,'neem',1.1),
                        (-18,-24,'gulmohar',1.04),(-21,17,'pongamia',.91),(-36,-20,'fig',.94),
                        (33,-10,'gulmohar',1.07),(26,-19,'copperpod',1),(35,15,'neem',1.04),
                        (43,20,'frangipani',1.05),(42,-20,'bismarck',.91),(35,-23,'ashoka',.91),
                        (22,21,'datepalm',1),(32,7,'foxtail',1.02),(32,-4,'foxtail',1.14),
                        (8,-23,'copperpod',.92),(-32,-24,'areca',1.15),(32,21,'frangipani',1.12),
                        (-10,22,'frangipani',1.03),(-24,-5,'frangipani',1.16),(-41,16,'areca',1.16)]:
            put(t,x,z,s)
        for x in np.arange(-48,49,.81):
            put('ixora' if (x//9)%2 else 'duranta',x,30.1,.86)
            if abs(x+23)>2.1: put('duranta' if (x//9)%2 else 'ixora',x,-30,.91)
        for z in np.arange(-28,29,2.1):
            if abs(z-1.5)>4.25: put(rng.choice(['bougpink','oleander','bougwhite']),48.96,z,rng.uniform(.64,.92))
            put('hedge',-49,z,.83)
        for x in np.arange(27,45,1.04):
            for z in (-.61,3.63):
                put('ixora' if x%3<2 else 'duranta',x,z,1.07)
        for u,v,r in [(36.8,-14.3,4.1),(37.5,12.9,3.87),(-29.7,9,6.9)]:
            for a in np.arange(.3,2*math.pi-.2,.98/r):
                if abs(math.sin(a)) < .24: continue
                put('ixora' if math.sin(a*4)>0 else 'duranta',u+r*math.cos(a),v+r*math.sin(a),.89)

    def station_gardens(self):
        # Maintained beds and palm trees in the two forecourts. Each gap
        # lines up with an entrance, auto pickup or public path.
        for z in [-193.36,-153.31]:
            for lo, hi in GARDENS:
                for i,x in enumerate(np.arange(lo+1.5,hi,5.86)):
                    self.plant('foxtail' if i%3 else 'areca',x,z,.9 if i%3 else 1.22,hand=True)
                for i,x in enumerate(np.arange(lo,hi,.75)):
                    self.plant('ixora' if i%7<4 else 'duranta',x,z+.22,.87,hand=True)
        for x in np.arange(1095.2,1249,3.6):
            self.plant('oleander' if x%11<5.5 else 'tecoma',x,-170+(x-1170)*.0076,.68,hand=True)
        for x,z in PLANTERS:
            north = z < -170
            self.plant('foxtail' if north else 'areca',x,z,.84 if north else 1.08,hand=True)

    def curbs(self):
        rng = self.rng
        for line,e in zip(self.lines,self.edges):
            if e['cls'] in ('foot','service'): continue
            main = e['cls'] in MAIN
            for side in (1,-1):
                median = side==-1 and e['oneway'] and main
                for s in np.arange(rng.uniform(6,11),line.length-6,4 if median else 8):
                    x,z,h = sample(line,s,side*(e['w']/2 + (1.3 if median else rng.uniform(1.15,3.8))))
                    if median:
                        if self.surface(x,z) == 8:
                            self.plant(rng.choice(['oleander','tecoma','duranta','bougpink']),x,z,rng.uniform(.74,1.12))
                            for q in (1.4,2.55):
                                a,b,_ = sample(line,s+q,side*(e['w']/2+1.3))
                                if self.surface(a,b) == 8: self.plant('ixora',a,b,1.2,h+90)
                        continue
                    if rng.random() < (.55 if main else .32):
                        name = rng.choice(TREE if rng.random() < .58 else SMALL)
                        self.plant(name,x,z,rng.uniform(.73,1.12))
                    if rng.random()<.28:
                        name = rng.choice(SHRUB)
                        for q in (0,1.35,2.7):
                            a,b,_ = sample(line,s+q,side*(e['w']/2+1.7))
                            self.plant(name,a,b,rng.uniform(.65,1.1))
        for wid,p in self.parks.items():
            if wid==PARK or p.area<180: continue
            line = p.buffer(-1.35).boundary
            if line.is_empty: continue
            for s in np.arange(0,line.length,5.7):
                x,z,_ = sample(line,s)
                self.plant(rng.choice(TREE if rng.random()>.4 else SMALL),x,z,rng.uniform(.8,1.12))
        for w in self.level['water']:
            p = w['poly']
            line = p.buffer(1.8).exterior
            for s in np.arange(.2,line.length,1.8):
                x,z,_ = sample(line,s,rng.uniform(-1.1,1.1))
                if self.surface(x,z) in (15,17): self.plant('reeds',x,z,rng.uniform(.6,1.08))
            line = p.buffer(6).exterior
            for s in np.arange(0,line.length,5.4):
                x,z,_ = sample(line,s,rng.uniform(-2.3,2.3))
                self.plant(rng.choice(('prosopis','neem','datepalm','lantana','castor')),x,z,rng.uniform(.68,1.11))

    def wild(self):
        # Sentinel-2 cover sets probabilities. It cannot locate individual
        # trees. Those are jittered within free spaces on the ground grid.
        rng = np.random.default_rng(20261213)
        x,z = np.meshgrid(np.arange(TX0+2,TX1,4), np.arange(TZ0+2,TZ1,4))
        x += rng.uniform(-1.8,1.8,x.shape)
        z += rng.uniform(-1.8,1.8,z.shape)
        cover = np.clip((self.nd.at(x,z)-.2)/.44,0,1)
        r = rng.random(x.shape)
        for u,v,d,q in zip(x.ravel(),z.ravel(),cover.ravel(),r.ravel()):
            if q > .06 + .67*d: continue
            sf = self.surface(u,v)
            if sf not in (14,15,16,17) or q > .015 + .35*d and sf not in (16,17): continue
            bank = sf in (17,15)
            broad = self.rng.random() < min(.65,.18+d*.56)
            name = self.rng.choice(TREE if broad else ('prosopis','lantana','castor','banyan','neem') if bank else (*SMALL,*SHRUB))
            self.plant(name,u,v,self.rng.uniform(.72,1.23))

    def write(self):
        x,z,k,h,s,free = np.array(self.rows).T
        k = k.astype(int)
        y = self.ground.at(x,z) + self.raised[[self.surface(u,v) for u,v in zip(x,z)]]
        # Grass uses the engine's fixed 16 m lookup. A clear ring keeps weeds
        # and ground tufts outside MDAV's compound.
        u,v = np.meshgrid(np.arange(288)*16-2296, np.arange(320)*16-2552)
        green = np.clip(self.nd.at(u,v)*255,0,255).astype(np.uint8)
        clear = [list(self.campus.exterior.coords[:-1])]
        thin = np.random.default_rng(8367).random(len(k)) < .057
        data = plants(K,clear,0,x,z,y,k,h,s,thin,green,False,free.astype(bool))
        (OUT/'plants_all.bin').write_bytes(data)
        print(len(k),'plants,',len(set(k)),'species,',len(data),'bytes',flush=True)


def main():
    g = Garden()
    g.school()
    g.curbs()
    g.wild()
    g.station_gardens()
    g.colony_park()
    civic.plants(g)
    junction.plants(g)
    cinemas.plants(g)
    lakes.plants(g)
    calvary.plants(g)
    depot.plants(g)
    g.write()
