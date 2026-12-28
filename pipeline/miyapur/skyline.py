"""Group footprints mislabelled as single tall buildings.

Measured parcel outlines from OSM. Block counts from the two project
references, positions estimated from the plan and the 2023 height raster.
Each new footprint stays within its parent's parcel. See docs/MIYAPUR.md.
"""
from shapely import box
from shapely.affinity import rotate, translate

VIRAAT = 'w1446745409'
VANAMALI = 'w1446756506'
MAGNUS = 'w1597458063'
# (x, z, width, depth, angle) in local metres. Angles clockwise from east.
BLOCKS = {
    VIRAAT: [(77,-744,41,34,3), (151,-695,41,36,3), (222,-636,42,36,3),
             (339,-605,43,34,3), (78,-689,41,34,3), (150,-646,41,34,3)],
    VANAMALI: [(-330,-537,29,43,8),(-298,-523,31,62,8),(-261,-510,32,84,8),
               (-223,-492,33,104,8)],
    MAGNUS: [(349,-742,26,84,19),(388,-727,28,84,19)],
}


def split(bs):
    out = []
    for b in bs:
        key = b['id']
        if key not in BLOCKS:
            out.append(b)
            continue
        site = b['poly'].buffer(-.85,join_style='mitre')
        for i,(x,z,w,d,a) in enumerate(BLOCKS[key]):
            block = box(-w/2,-d/2,w/2,d/2)
            if key == VIRAAT:
                # Shorter balcony wings on alternating corners around the core.
                block = block.difference(box(-w/2,-d/2,-w/2+8,-d/2+7))
                block = block.difference(box(w/2-8,d/2-7,w/2,d/2))
            else:
                for v in [-.21,.21] if d>59 else [0]:
                    block = block.difference(box(-w/2,-4+v*d,-w/2+3.1,4+v*d))
                    block = block.difference(box(w/2-3.1,-4+v*d,w/2,4+v*d))
            p = translate(rotate(block,a,(0,0)),x,z).intersection(site)
            assert p.geom_type == 'Polygon' and p.area > w*d*.66, (key,i,p.area,w*d)
            out.append(dict(b, id=key+'.'+chr(65+i), poly=p,
                            tags={**b['tags'], 'name':b['tags']['name']+' '+chr(65+i)}))
    return out


def tower(b):
    # An interpretation of the finishes. The two buildings still going
    # up are illustrative, not a dated construction progress survey.
    prefix, _, suffix = b['id'].partition('.')
    if prefix not in BLOCKS or not suffix: return
    t = {k:b[k] for k in ('id','name','p','h','y','dy','lv','use','seed') if k in b}
    warm,cool = {
        VIRAAT: ('#e6e0d4','#705545'),
        VANAMALI: ('#e7e0d5','#36565b'),
        MAGNUS: ('#e0c6b5','#8e5248'),
    }[prefix]
    work = prefix == VIRAAT and suffix in ('C','D')
    system = 'frame' if work else 'balcony'
    side = dict(sys=system, glass='grey', mirror=.34, bay=3.53, col=warm, trim=cool,
                win=[1.62,1.5,.91], ac=.23, wash=.26, hood=.35, grille=.06)
    t['r'] = dict(sides={'all':side}, balcony=dict(every=2, deep=1.2, rail='glass', col=warm),
                  roof=['tank','lift','solar'], crown=dict(type='frame' if work else 'screen', h=2.9,col=cool),
                  ground=dict(face='stilt',h=3.36), night=dict(lit=.03 if work else .263))
    if work:
        t['r'].update(state='construction',clad=.37,net='#247864')
    return t


def pack(rows):
    return dict(v=1,towers=[t for b in rows if (t:=tower(b))])
