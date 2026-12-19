"""Fill the parts of a map that the detailed base data doesn't cover, using Natural Earth.

The Japan base maps (data/map/kansai.json, kanto.json, from GSI) cover only two
rectangles; a map spanning both needs sea and lakes in between. This writes the
sea (map box minus land) and lakes, clipped to the map box minus the detailed
rectangles, as a small extra layer file that js/chapter.js loads alongside the others.

  python3 tools/build_fill_ne.py <ne-folder> <out.json> W,S,E,N  [W,S,E,N ...detailed boxes to leave out] [--tol 0.02]

--tol sets the simplification (degrees; default 0.002). For an overview of a whole
country a coarser 0.02 keeps the file small.

Needs ne_10m_land.geojson and ne_10m_lakes.geojson in <ne-folder>.
"""
import json, sys
from shapely.geometry import box, mapping, shape
from shapely.ops import unary_union

argv = sys.argv[1:]
TOL, DIGITS = 0.002, 4
if "--tol" in argv:
    i = argv.index("--tol"); TOL = float(argv[i + 1]); del argv[i:i + 2]
ne, out, view = argv[0], argv[1], box(*map(float, argv[2].split(",")))
skip = unary_union([box(*map(float, b.split(","))) for b in argv[3:]]) if len(argv) > 3 else None
area = view.difference(skip) if skip else view


def load(name):
    return [shape(f["geometry"]) for f in json.load(open(f"{ne}/{name}.geojson"))["features"]]


land = unary_union([g for g in load("ne_10m_land") if g.intersects(view)])
lakes = unary_union([g for g in load("ne_10m_lakes") if g.intersects(view)])
water = view.difference(land).union(lakes).intersection(area).simplify(TOL, preserve_topology=True)


def rnd(o):
    return round(o, DIGITS) if isinstance(o, float) else [rnd(x) for x in o] if isinstance(o, (list, tuple)) else o


feats = []
for g in getattr(water, "geoms", [water]):
    if not g.is_empty:
        m = mapping(g)
        m["coordinates"] = rnd(m["coordinates"])
        feats.append({"type": "Feature", "properties": {}, "geometry": m})
json.dump({"water": feats}, open(out, "w"), separators=(",", ":"))
print("wrote", out, len(feats), "water polygons")
