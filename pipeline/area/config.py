"""What only one area knows (its names, its made-up turning points, places without trees): data/areas/<name>/area.json."""
import json
from pathlib import Path
import geo
HOME = Path(geo.ROOT, 'data/areas', geo.DISTRICT)
A = json.loads((HOME / 'area.json').read_text(encoding='utf8'))
