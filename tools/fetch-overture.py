"""Extracts Overture Maps layers for the play area. Usage: data/.venv/bin/python tools/fetch-overture.py <building|building_part|place|segment|land_cover>"""
import duckdb, sys, time, json, os
T = {'building': 'buildings', 'building_part': 'buildings', 'place': 'places', 'infrastructure': 'base', 'land_cover': 'base', 'water': 'base'}
k = sys.argv[1]; t0 = time.time()
c = duckdb.connect(); c.execute("SET memory_limit='1200MB'; SET threads=6; INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';")
w, s, e, n = 78.362, 17.416, 78.404, 17.460
raw = 'data/raw'
district = next((a[2:] for a in sys.argv if a.startswith('--')), os.environ.get('HYD_DISTRICT', ''))
if district:
    s, w, n, e = json.load(open(f'src/districts/{district}.json'))['fetch']
    raw += '/' + district
os.makedirs(raw, exist_ok=True)
src = f"read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme={T[k]}/type={k}/*', hive_partitioning=1)"
c.execute(f"""COPY (SELECT * EXCLUDE (geometry, bbox), ST_AsGeoJSON(geometry) AS geom FROM {src}
 WHERE bbox.xmin < {e} AND bbox.xmax > {w} AND bbox.ymin < {n} AND bbox.ymax > {s}) TO '{raw}/ov_{k}.json' (FORMAT JSON)""")
print(k, c.execute(f"SELECT count(*) FROM read_json_auto('{raw}/ov_{k}.json', maximum_object_size=50000000)").fetchone()[0], 'rows', round(time.time() - t0, 1), 's')
