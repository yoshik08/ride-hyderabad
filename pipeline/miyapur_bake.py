"""Bake only the Miyapur district locally. See docs/MIYAPUR.md for sources."""
import os
import sys
os.environ['HYD_DISTRICT'] = 'miyapur'

def main():
    from geo import WORLD
    from miyapur import level, surfaces, buildings, streets, plants, maps
    import bake_ground, ground_mesh, ground_paint
    os.makedirs(WORLD, exist_ok=True)
    stages = {'level': level.main, 'surfaces': surfaces.main, 'paint': ground_paint.main,
              'tables': bake_ground.tables, 'mesh': ground_mesh.main, 'buildings': buildings.main,
              'streets': streets.main, 'plants': plants.main, 'maps': maps.maps, 'neighbourhood': maps.neighbourhood,
              'far': maps.far, 'pack': maps.pack}
    for name in sys.argv[1:] or stages:
        print('Miyapur /', name, flush=True)
        stages[name]()

if __name__ == '__main__':
    main()
