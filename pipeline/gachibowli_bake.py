"""Bakes Gachibowli into data/areas/gachibowli, in its own metres. Then: node tools/areas/join.mjs, which writes public/gachibowli and the seam. Sources and steps: docs/GACHIBOWLI.md.
  data/.venv/Scripts/python pipeline/gachibowli_bake.py [stage ...]      all stages, or only these"""
import os
import sys
os.environ['HYD_DISTRICT'] = 'gachibowli'


def main():
    from geo import BUILD, WORLD
    from gachibowli import campus, maps, plain, streets, terrain
    import bake_ground, ground_mesh, ground_paint, ground_polys, roads_graph
    os.makedirs(WORLD, exist_ok=True); os.makedirs(BUILD, exist_ok=True); plain.apply()
    stages = {'terrain': terrain.main, 'graph': roads_graph.main, 'level': plain.heights, 'polys': ground_polys.main, 'paint': ground_paint.main, 'tables': bake_ground.tables, 'mesh': ground_mesh.main, 'buildings': plain.buildings, 'campus': campus.main, 'streets': streets.main,
              'maps': maps.maps, 'crowd': maps.neighbourhood, 'far': maps.far, 'pack': maps.pack}
    for name in sys.argv[1:] or stages:
        print('Gachibowli /', name, flush=True); stages[name]()


if __name__ == '__main__':
    main()
