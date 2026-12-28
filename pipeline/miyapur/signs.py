"""Shape a handful of local signs into the game's 3D station-letter format.

Only needed to edit the sign text. Requires optional packages listed in
docs/MIYAPUR.md. The English, Telugu and Urdu fonts ship with the game.
"""
from io import BytesIO
import json
from pathlib import Path
from functools import lru_cache

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
import uharfbuzz as hb

ROOT = Path(__file__).resolve().parents[2]
FONTS = dict(te='public/assets/props/te.woff2', en='public/assets/props/en.woff2',
             ur='public/assets/props/ur.woff2', hi='data/raw/miyapur/NotoSansDevanagari.ttf')
TEXT = {
    'books_te': 'నందు బుక్స్', 'nivas_te': 'మల్లి నివాస్', 'copies_te': 'కలర్ ప్రింట్స్',
    'station_te': 'మియాపూర్', 'station_en': 'Miyapur',
    'station_hi': 'मियापुर', 'station_ur': 'میاپور',
    'colony_te': 'మాతృశ్రీ నగర్', 'colony_en': 'Matrusri Nagar',
    'hall_te': 'కమ్యూనిటీ హాల్', 'library_te': 'పుస్తకాల అర',
    'cinema_te': 'సినీ టౌన్', 'ranga_te': 'సాయి రంగా',
    'tiffins_te': 'టిఫిన్స్', 'chai_te': 'ఇరానీ చాయ్', 'biriyani_te': 'బిర్యానీ',
    'school_te': 'మాతృశ్రీ డీఏవీ పబ్లిక్ స్కూల్',
    'bollaram_te': 'బొల్లారం', 'allwyn_te': 'ఆల్విన్ చౌరస్తా',
    'kukatpally_te': 'కూకట్‌పల్లి', 'slow_te': 'నెమ్మదిగా వెళ్ళండి',
    'kite_te': 'పతంగి', 'rail_te': 'మొదటి రైలు', 'over_te': 'చివరి బంతి',
    'roads_te': 'మియాపూర్ చౌరస్తా', 'metro_te': 'మియాపూర్ మెట్రో',
    'patel_te': 'పటేల్ చెరువు', 'lake_te': 'మియాపూర్ చెరువు',
}


class Outline(BasePen):
    """Flatten quadratics before reducing each contour in font coordinates."""
    def __init__(self, glyph_set):
        super().__init__(glyph_set)
        self.contours = []

    def _moveTo(self, p):
        self.contours.append([p])

    def _lineTo(self, p):
        self.contours[-1].append(p)

    def _qCurveToOne(self, a, b):
        p = self.contours[-1][-1]
        for i in range(1, 9):
            t = i / 8
            self._lineTo(tuple((1-t)**2*x + 2*t*(1-t)*y + t*t*z for x, y, z in zip(p, a, b)))


@lru_cache
def face(lang):
    t = TTFont(ROOT / FONTS[lang])
    t.flavor = None
    data = BytesIO()
    t.save(data)
    font = hb.Font(hb.Face(data.getvalue()))
    options = {'wght': 680 if lang != 'ur' else 600}
    font.set_variations(options)
    return font, t.getGlyphSet(location=options), t.getGlyphOrder(), t['head'].unitsPerEm


def shape(text, lang):
    font, glyphs, names, units = face(lang)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    buf.language = lang
    hb.shape(font, buf)
    size = 1000 / units
    pieces, cursor = [], 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        if not info.codepoint:
            raise ValueError(f'Missing character in {text}')
        pen = Outline(glyphs)
        glyphs[names[info.codepoint]].draw(pen)
        ink = Polygon()
        for contour in pen.contours:
            if len(contour) < 3:
                continue
            loop = Polygon([((cursor+pos.x_offset+x)*size, (pos.y_offset+y)*size) for x, y in contour])
            ink = ink.symmetric_difference(loop.buffer(0))
        pieces.append(ink)
        cursor += pos.x_advance
    ink = unary_union(pieces).simplify(6.5)
    left, base, right, top = ink.bounds

    def points(loop):
        return [v for x, y in loop.coords[:-1] for v in (round(x-left), round(y-base))]

    groups = []
    for poly in getattr(ink, 'geoms', [ink]):
        poly = orient(poly, sign=-1)
        if poly.area > 4:
            groups.append([points(poly.exterior)] + [points(loop) for loop in poly.interiors])
    return dict(w=round(right-left), h=round(top-base), b=round(-base), g=groups)


def main():
    dest = ROOT / 'src/districts/miyapur/signs.json'
    data = {k: shape(s, k.split('_')[-1]) for k, s in TEXT.items()}
    dest.write_text(json.dumps(data, separators=(',', ':')) + '\n')
    print(len(data), 'words,', dest.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
