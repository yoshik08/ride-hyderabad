"""Bakes one area of the joined city into data/areas/<name>, in its own metres: data/.venv/Scripts/python pipeline/area_bake.py <name> [stage ...]
What only this area knows stands in data/areas/<name>/area.json, its limits in src/districts/<name>.json. Then: node tools/areas/join.mjs, which puts it into the city."""
import os
import sys
NAME = sys.argv[1]
os.environ['HYD_DISTRICT'] = NAME


def main():
    from geo import BUILD, WORLD
    from area import campus, maps, metro, plain, streets, terrain
    import bake_ground, ground_mesh, ground_paint, ground_polys, roads_graph
    os.makedirs(WORLD, exist_ok=True); os.makedirs(BUILD, exist_ok=True); plain.apply()
    stages = {'terrain': terrain.main, 'graph': roads_graph.main, 'level': plain.heights, 'polys': ground_polys.main, 'paint': ground_paint.main, 'tables': bake_ground.tables, 'metro': metro.main, 'mesh': ground_mesh.main, 'buildings': plain.buildings, **({'campus': campus.main} if NAME == 'gachibowli' else {}), 'streets': streets.main,
              'maps': maps.maps, 'crowd': maps.neighbourhood, 'far': maps.far, 'pack': maps.pack}
    for name in sys.argv[2:] or stages:
        print(NAME, '/', name, flush=True); stages[name]()


if __name__ == '__main__':
    main()
