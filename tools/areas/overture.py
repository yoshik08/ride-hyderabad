"""Fetches one layer of Overture Maps for a box straight from S3, without DuckDB extensions: python tools/areas/overture.py <theme> <type> <west> <south> <east> <north> <out.json>
Needs pyarrow, requests, shapely. The strip: transportation segment 78.36120 17.43140 78.36220 17.45430 and buildings building 78.36130 17.43140 78.36215 17.45360."""
import requests, io, json, sys, concurrent.futures as cf, xml.etree.ElementTree as ET, time
import pyarrow.parquet as pq, pyarrow as pa, shapely
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'; REL='release/2026-12-16.0'; th,ty=sys.argv[1:3]; w,s,e,n=map(float,sys.argv[3:7]); out=sys.argv[7]
S=requests.Session()
def ls(prefix):
    r=[];t=None
    while True:
        p={'list-type':2,'prefix':prefix}; 
        if t:p['continuation-token']=t
        x=ET.fromstring(S.get(B,params=p).content); ns={'a':x.tag.split('}')[0][1:]}
        r+=[(c.find('a:Key',ns).text,int(c.find('a:Size',ns).text)) for c in x.findall('a:Contents',ns)]
        t=x.find('a:NextContinuationToken',ns)
        if t is None:return r
        t=t.text
class F(io.RawIOBase):
    def __init__(s,k,size): s.k,s.size,s.p=k,size,0; s.ses=requests.Session()
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.size+o; return s.p
    def tell(s): return s.p
    def readable(s): return True
    def seekable(s): return True
    def read(s,n=-1):
        if n<0:n=s.size-s.p
        if n==0:return b''
        for t in range(5):
            r=s.ses.get(B+s.k,headers={'Range':f'bytes={s.p}-{s.p+n-1}'})
            if r.status_code==206: break
            time.sleep(1)
        s.p+=len(r.content); return r.content
files=ls(f'{REL}/theme={th}/type={ty}/'); print(len(files),'files',sum(f[1] for f in files)/1e9,'GB')
def look(f):
    pf=pq.ParquetFile(F(*f)); md=pf.metadata; g=[]
    names={md.row_group(0).column(c).path_in_schema:c for c in range(md.num_columns)}
    for i in range(md.num_row_groups):
        r=md.row_group(i); st=lambda k:r.column(names[k]).statistics
        if st('bbox.xmin').min<=e and st('bbox.xmax').max>=w and st('bbox.ymin').min<=n and st('bbox.ymax').max>=s: g.append(i)
    if not g: return []
    t=pf.read_row_groups(g); b=t['bbox'].combine_chunks(); m=pa.compute.and_(pa.compute.and_(pa.compute.less(b.field('xmin'),e),pa.compute.greater(b.field('xmax'),w)),pa.compute.and_(pa.compute.less(b.field('ymin'),n),pa.compute.greater(b.field('ymax'),s)))
    return t.filter(m).to_pylist()
import pyarrow.compute
rows=[]
with cf.ThreadPoolExecutor(12) as ex:
    for r in ex.map(look,files): rows+=r
for r in rows: r['geometry']=json.loads(shapely.to_geojson(shapely.from_wkb(r['geometry'])))
json.dump(rows,open(out,'w'),default=str); print(len(rows),'rows')
