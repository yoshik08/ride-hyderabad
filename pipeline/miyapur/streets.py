"""Miyapur street furniture, light pools and market stalls.

Road positions come from the graph. Small objects are set dressing, not mapped
inventories. Nothing with a solid footprint may stand in a traffic lane.
"""
from collections import Counter, defaultdict
import gzip
import json
import math
from pathlib import Path
import random
import re

import numpy as np
from shapely import LineString, MultiLineString, Point, Polygon, STRtree, box

import geo
from geo import WORLD, TILE, TX0, TX1, TZ0, TZ1, heading, ll2xz
from scatter_pack import props
from .level import MAIN, PARK, DEPO
from . import park, civic, junction, cinemas, lakes, calvary
from .surfaces import grounds

OUT = Path(WORLD) / 'scatter'
KINDS = Path(geo.ROOT, 'src/core/kinds.ts').read_text()
PROPS = {k: 100+i for i, k in enumerate(re.findall(r"'(\w+)'", KINDS.split('export const PROPS = [')[1].split('] as const')[0]))}
NAMES = [
    ['మాతృశ్రీ నగర్', 'Matrusri Nagar'],
    ['మియాపూర్', 'Miyapur'],
    ['ముంబై రహదారి', 'Mumbai Highway'],
    ['బొల్లారం రోడ్డు', 'Bollaram Road'],
    ['గచ్చిబౌలి - మియాపూర్ రోడ్డు', 'Gachibowli – Miyapur Road'],
    ['మియాపూర్ మెట్రో', 'Miyapur Metro'],
    ['ఆల్విన్ చౌరస్తా', 'Allwyn Cross Roads'],
]
FLAT = {'manhole','manhole_sq','drain_grate','leaf_litter','litter','rangoli_a','rangoli_b','rangoli_c'}


def dump(name, obj):
    (OUT/name).write_text(json.dumps(obj, separators=(',',':'), ensure_ascii=False))


def raw(path):
    data = path.read_bytes()
    return gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data


def sample(line, at, offset=0):
    """Position and compass heading. Positive offset is to the rider's left."""
    a, b = line.interpolate(max(at-.25,0)), line.interpolate(min(at+.25,line.length))
    dx, dz = b.x-a.x, b.y-a.y
    r = offset / max(.001, math.hypot(dx,dz))
    p = line.interpolate(at)
    return p.x+dz*r, p.y-dx*r, heading(dx,dz)


class Town:
    def __init__(self, seed):
        self.rng = random.Random(seed)
        self.level = geo.load('level')
        self.ground = geo.Grid(self.level['h'] / 100)
        self.edges = json.loads(Path(WORLD, 'roads.json').read_text())['edges']
        self.lines = [LineString([(x,z) for x,y,z in e['pts']]) for e in self.edges]
        self.tree = STRtree(self.lines)
        self.lanes = STRtree([p.buffer(e['w']/2, quad_segs=4) for p,e in zip(self.lines,self.edges)])
        houses = json.loads(Path(WORLD, 'buildings/all.json').read_text())
        self.houses = STRtree([Polygon(b['p']) for b in houses])
        self.parks, plots = grounds()
        self.campus = plots['school'][0].union(self.parks[PARK])
        self.station = box(1080,-212,1260,-130)
        self.rail = MultiLineString([d['p'] for d in self.level['decks']])
        self.depot = next(Polygon(geo.way_xz(w)) for w in geo.load_osm('land') if w['id']==DEPO)
        self.taken = defaultdict(list)
        self.items = defaultdict(list)
        self.count = Counter()
        self.stops = []
        self.zones = []
        self.raised = np.zeros(256)
        for k,r in geo.surfaces().values(): self.raised[k] = r
        self.grid = {}
        for i,j in geo.tiles():
            data = raw(Path(WORLD, f'surf/t_{i}_{j}.bin'))
            self.grid[i,j] = np.frombuffer(data, dtype=np.uint8).reshape(1024,1024)

    def surface(self, x, z):
        i,j = int(x // TILE), int(z // TILE)
        a = self.grid.get((i,j))
        return 0 if a is None else int(a[int((z-j*TILE)*4), int((x-i*TILE)*4)])

    def height(self,x,z):
        return float(self.ground.at(x,z)) + self.raised[self.surface(x,z)]

    def reserve(self,x,z,r):
        # A small hash avoids checking every earlier roadside placement.
        self.taken[int(x//8), int(z//8)].append((x,z,r))

    def free(self,x,z,r):
        i,j = int(x//8),int(z//8)
        return all((px-x)**2 + (pz-z)**2 > (r+pr)**2
                   for a in range(i-1,i+2) for b in range(j-1,j+2)
                   for px,pz,pr in self.taken.get((a,b), ()))

    def add(self,kind,x,z,h=0,r=.32,scale=1,extra=(),y=None,hand=False):
        if not (TX0+.1<x<TX1-.1 and TZ0+.1<z<TZ1-.1): return False
        surf = self.surface(x,z)
        if kind != 'wire':
            p = Point(x,z)
            if not hand and (611<x<636 and 126<z<155 or self.campus.distance(p)<.2 or self.station.contains(p) or self.depot.contains(p) or civic.reserved(x,z) or cinemas.reserved(x,z) or lakes.reserved(x,z) or calvary.reserved(x,z) or junction.reserved(x,z) and kind not in ('signal_arm', 'bus_shelter', 'bus_pole')): return False
            if surf in (0,19,21): return False
            if kind not in FLAT:
                if not self.free(x,z,r): return False
                if surf in (1,2,3,4) or len(self.lanes.query(p, predicate='dwithin', distance=max(.15,r-.07))): return False
                if len(self.houses.query(p, predicate='dwithin', distance=r+.1)): return False
                if self.rail.distance(p) < (6 if kind.startswith(('lamp_','pole_')) else 1.9): return False
                self.reserve(x,z,r)
        if y is None: y = self.height(x,z)
        row = [PROPS[kind],x,y,z,h%360,scale,self.rng.randrange(65536),*extra]
        self.items[int(x//TILE),int(z//TILE)].append(row)
        self.count[kind] += 1
        return True

    def wire(self, a, b, high, n=1):
        x,z,h = a
        u,v,_ = b
        length = math.hypot(x-u,z-v)
        if not 4 < length < 43 or self.rail.distance(LineString([(x,z),(u,v)])) < 6: return
        y = self.height(x,z) + high
        self.add('wire',x,z,heading(u-x,v-z),scale=length,extra=(self.height(u,v)+high-y,n),y=y)

    def school_street(self):
        # The road next to the school runs S by E. Face warnings towards
        # arriving traffic. Leave space around the gate, its zebra and the park.
        for x,z,h,k in [(606.8,102,177,'sign_school'),(607.6,116,177,'sign_sp30'),
                        (615.5,246,177,'sign_hump'),(607.2,249,357,'sign_school'),
                        (605.9,227,357,'sign_sp30'),(567,207.4,87,'sign_school'),
                        (611.2,165,177,'sign_pedx'),(604.8,200,357,'sign_pedx'),
                        (591,205.8,87,'sign_pedx'),(603,160,357,'sign_nopark')]:
            self.add(k,x,z,h,r=.25,hand=True)
        for x,z,h in [(610.6,148.5,267),(498,78.6,87),(600.3,61.4,177)]:
            self.add('name_board',x,z,h,.76,extra=(0,0),hand=True)
        for x,z in [(600.2,123),(613.1,194),(585.8,214.9),(522.5,218.1)]:
            self.add('lamp_lane',x,z,357 if x<608 and z<207 else 177 if x>=608 else 267,.34,hand=True)
        # The park and its opening remain pedestrian space.
        for x,z,h in [(-37,-25.2,0),(-10,-23,0),(8,-19.3,0),(29,-24,0),
                      (-43,13,-90),(-39,25.1,180),(-5,19,180),(9,19,180),
                      (43,-12,90),(43,14,90),(26.9,24,180),(28,6,90),(28,-5,90)]:
            self.add('bench',*park.world(x,z),h+park.SITE['angle'],1.14,hand=True)
        for x,z in [(-43,-21),(-43,20),(-26,-21),(-5,-24),(16,-23),(39,-25),
                    (44,-6),(44,9),(38,24),(16,22),(-3,22),(-23,24),(-43,-2)]:
            self.add('lamp_garden',*park.world(x,z),0,.26,hand=True)
        for x,z in [(-26.9,-26.5),(44,5)]:
            self.add('bin_pair',*park.world(x,z),0,.53,hand=True)
        for kind,x,z,h,r in [('bin_pair',601.2,136,89,.59), ('cycle_stand',614.5,130.5,87,1.8),
                             ('flower_stall',615.3,148.4,357,1.57),('stool',613.5,148.9,357,.29),
                             ('lamp_lane',619.3,147.2,176,.38),('bench',612.2,135.98,178,1.14),
                             ('tea_kiosk',619,120,87,2.05),('stool',616.6,118,87,.3),
                             ('tiffin_cart',617,111.4,87,1.55),('idli_bike',618.3,107,87,1.3),
                             ('flower_stall',555.3,68.2,176,1.55),('coconut_cart',481,162,267,1.6)]:
            self.add(kind,x,z,h,r,hand=True)

    def forecourt(self):
        # Photographs show a generous pedestrian forecourt and rows of palms.
        # These positions are estimates clear of the four covered stair arms.
        for x,z,h,k,r in [
            (1154,-151,180,'tea_stall',1.65),(1158.3,-150.85,179,'idli_bike',1.38),
            (1188,-151,179,'fruit_cart',1.55),(1192.5,-151,180,'coconut_cart',1.56),
            (1143,-192,0,'flower_stall',1.56),(1182,-190,0,'juice_stand',1.63),
            (1149.7,-152,174,'bin_pair',.6),(1184.2,-150.8,178,'bin_pair',.6),
            (1163,-151.35,178,'bench',1.1),(1174.8,-151.35,181,'bench',1.1),
            (1172.8,-188.4,1,'bench',1.14),(1162.2,-188.4,358,'bench',1.14),
            (1089,-151,266,'cycle_stand',2.31),(1254,-152,89,'cycle_stand',2.1),
            (1094.1,-195.1,267,'cycle_stand',2.25),(1246,-194.9,92,'cycle_stand',2.22),
        ]:
            self.add(k,x,z,h,r,hand=True)
        for x,z,h in [(1095.3,-153.6,267),(1250,-152.1,87),(1090,-194,266),(1245,-191,86)]:
            self.add('name_board',x,z,h,.69,extra=(0,5),hand=True)
        for z in [-152.7,-194.4]:
            for x in [1098,1128,1151,1180,1214,1242]:
                self.add('lamp_garden',x,z,0,.28,hand=True)

    def transit(self):
        for n in geo.load_osm('nodes'):
            t = n.get('tags',{})
            if t.get('highway') != 'bus_stop': continue
            p = Point(*ll2xz(n['lat'], n['lon']))
            # Only stop on the carriageway whose left verge holds the pole.
            choices = []
            for i in self.tree.query(p, predicate='dwithin', distance=24):
                line,e = self.lines[i],self.edges[i]
                if e['cls'] not in MAIN: continue
                s = line.project(p)
                x,z,h = sample(line,s,e['w']/2+1.7)
                choices.append((p.distance(Point(x,z)),int(i),s))
            for _,i,s in sorted(choices)[:2]:
                line,e = self.lines[i],self.edges[i]
                for ds in [0,5,-5,10,-10,16,-16,21,-21]:
                    if not 4 < s+ds < line.length-4: continue
                    x,z,h = sample(line,s+ds,e['w']/2+2.7)
                    if self.add('bus_shelter',x,z,h-90,2.42):
                        self.stops.append(dict(name=t.get('name',''),kind='bus_shelter',x=round(x,2),z=round(z,2),h=round(h,1),edge=i,s=round(s+ds,1),dir=1))
                        xx,zz,_ = sample(line,s+ds+3.5,e['w']/2+.55)
                        self.add('bus_pole',xx,zz,h,.21)
                        break
                else: continue
                break
        for i,e in enumerate(self.edges):
            if e['cls'] not in MAIN: continue
            line = self.lines[i]
            for n,direction in [(e['b'],1),(e['a'],-1)]:
                if not self.level['nodes'][n][2]&1 or direction < 0 and e['oneway'] or line.length < 20: continue
                for move in [9,13,18,6]:
                    x,z,h = sample(line, line.length-move if direction==1 else move, direction*(e['w']/2+.72))
                    if self.add('signal_arm',x,z,h if direction==1 else h+180,.45,extra=(n,i)): break

    def market(self,x,z,h):
        rng = self.rng
        choice = rng.choice(['tea_stall','tiffin_cart','fruit_cart','coconut_cart','pan_shop',
                             'juice_stand','flower_stall','chaat_cart','mirchi_cart','idli_bike','banana_table'])
        if not self.add(choice,x,z,h,1.65): return
        c,s = math.cos(math.radians(h)), math.sin(math.radians(h))
        for side in [-1,1]:
            if rng.random() < .8:
                k = rng.choice(['stool','crate','bottle_crate','water_can','basket','sack'])
                self.add(k,x+2.12*c*side,z+2.12*s*side,h+rng.uniform(-13,13),.36)
        self.zones.append([round(x,1),round(z,1),round(h,1),choice])

    def lights(self):
        rng = self.rng
        # Masts at the large junctions. Stations have their own lamps.
        for x,z in [(-57,-202),(-1160,85),(1060,-204),(-83,-160)]:
            self.add('lamp_mast',x,z,0,.92)
        for i,e in enumerate(self.edges):
            line,cls = self.lines[i],e['cls']
            length = line.length
            major = cls in MAIN
            if cls in ('foot','service') or length < 15: continue
            hw = e['w']/2
            # Market frontage, fixed directions and traffic signs.
            side = 1 if e['oneway'] or rng.random() < .5 else -1
            if length>37 and (major or rng.random()<.08):
                x,z,h = sample(line, 9 if side==1 else length-9, side*(hw+.8))
                idx = 2 if cls=='trunk' else 3 if 'Bollaram' in e['name'] else 4 if 'Gachibowli' in e['name'] else 0 if 100<x<990 and -150<z<475 else 1
                if 1050<x<1280 and z<0: idx=5
                if math.hypot(x+1150, z-102)<120: idx=6
                self.add('name_board',x,z,h+(0 if side==1 else 180),.64,extra=(0,idx))
            if major and length > 48:
                x,z,h = sample(line,18,hw+.7)
                k = rng.choice(['sign_sp60' if cls=='trunk' else 'sign_sp40','sign_nopark','sign_pedwarn','sign_hump'])
                self.add(k,x,z,h,.28)
            if length > 24 and rng.random() < (.52 if major else .076):
                for at in np.arange(15, length-7, rng.uniform(33,66)):
                    sd = 1 if e['oneway'] or rng.random()<.5 else -1
                    x,z,h = sample(line,at,sd*(hw+2.4))
                    if not (475 < x < 645 and 68 < z < 235): self.market(x,z,h-90*sd)
            for at in np.arange(rng.uniform(7,22),length-5,29 if major else 36):
                x,z,h = sample(line,at,side*(hw+.75))
                self.add('lamp_single' if major else 'lamp_lane',x,z,h+(0 if side==1 else 180),.38)
                if major and e['oneway']:
                    u,v,_ = sample(line,at,-(hw+1.45))
                    gantry = (-176<u<-154 or 94<u<121) and -204<v<-133
                    if self.surface(u,v) in (8,9,11) and not gantry:
                        self.add('lamp_bow2',u,v,h,.57)
            # Concrete posts with drooping pairs of wires. Space them on the
            # less busy side, and end each run before a crossing.
            if not major and length>44 and rng.random()<.62:
                prev = None
                for at in np.arange(8,length-5,28):
                    x,z,h = sample(line,at,-side*(hw+.89))
                    if 476<x<640 and 68<z<234: prev=None; continue
                    if self.add('pole_psc',x,z,h,.32):
                        if prev:
                            self.wire(prev,(x,z,h),7.95,2)
                            self.wire(prev,(x,z,h),6.1,4)
                        prev = (x,z,h)
                    else: prev=None
            for at in np.arange(11,length-7,23):
                sd = 1 if rng.random()>.5 else -1
                x,z,h = sample(line,at,sd*(hw+.77))
                if rng.random() < .3:
                    obj = rng.choice(['bin_wet','bin_dry','bin_pair','feeder_box','telecom_box','post_red','letter_box'])
                    self.add(obj,x,z,h-90*sd,.45)
                if rng.random() < .45:
                    x,z,h = sample(line,at,sd*(hw-.46))
                    self.add(rng.choice(['manhole','manhole_sq','drain_grate']),x,z,h)
                if rng.random() < .36:
                    x,z,h = sample(line,at+4,sd*(hw+1.06))
                    self.add(rng.choice(['rangoli_a','rangoli_c','leaf_litter','leaf_litter']),x,z,h-90*sd)

    def parkland(self):
        for p in self.parks.values():
            if not 350 < p.area < 45000 or p.contains(Point(548,105)): continue
            line = p.buffer(-5.4).boundary
            if line.is_empty: continue
            for s in np.arange(4,line.length,14):
                x,z,h = sample(line,s)
                kind = self.rng.choice(['lamp_garden','bench_stone','bench','lamp_garden','bin_pair'])
                self.add(kind,x,z,h+90,.82)
        for lake in self.level['water']:
            path = lake['poly'].exterior
            for s in np.arange(2,path.length,8):
                x,z,h = sample(path,s,self.rng.choice([-1,1])*3.25)
                if self.surface(x,z) not in (15,17): continue
                # Reserve the outer radius of the whole cluster, including
                # off-centre collision circles, on the narrow waterside lanes.
                kind = self.rng.choice(['boulder_a','boulder_b','boulder_c','boulder_s'])
                scale = self.rng.uniform(.6,1.18)
                r = {'boulder_a':1.3,'boulder_b':1.62,'boulder_c':2.43,'boulder_s':.97}[kind]
                self.add(kind,x,z,h,r*scale+.12,scale)

    def write(self):
        rows = [(i,j,sorted(self.items[i,j], key=lambda v:(v[0],v[1],v[3]))) for i,j in sorted(self.items)]
        (OUT/'props.bin').write_bytes(gzip.compress(props(rows), 9, mtime=0))
        dump('props_places.json',dict(gates=[],stops=self.stops))
        dump('props_names.json',dict(names=NAMES))
        geo.save('market',self.zones)
        geo.save('taken',dict(self.taken))
        print(f'{sum(self.count.values())} props, {len(self.count)} kinds, {len(self.stops)} stops, {len(self.zones)} stalls, {self.count["signal_arm"]} signals',flush=True)


def main():
    OUT.mkdir(exist_ok=True)
    t = Town(493611)
    t.school_street()
    t.transit()
    t.lights()
    t.parkland()
    t.forecourt()
    civic.furniture(t)
    junction.furniture(t)
    cinemas.furniture(t)
    t.write()
