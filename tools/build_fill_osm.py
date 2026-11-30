"""Background road / rail / river texture from OpenStreetMap for the parts of a map
the detailed base data doesn't cover, so the whole map reads as one piece.

The Japan base maps (GSI kansai.json, kanto.json) carry faint roads, rail and
rivers only inside their two rectangles; this fills the rest of the view with the
same layers from OSM (fetched with tools/fetch_osm_roads.sh primary|railmain|river).

  python3 tools/build_fill_osm.py <out.json> W,S,E,N [--skip W,S,E,N ...] [--tol 0.0004] [--min 0.002] \\
      road=a.json,b.json rail=c.json river=d.json

Lines are merged, clipped to the view minus the skipped rectangles, simplified
(--tol, degrees; 0.0004 ≈ 40 m, about one pixel at zoom 11), lines shorter than
--min degrees dropped, and rounded to 4 decimals. For a texture seen at zoom 7–9,
--tol 0.0015 --min 0.015 keeps the file small (sidings, yards and creeks drop out).
"""
import json, sys
from shapely.geometry import LineString, MultiLineString, box, mapping
from shapely.ops import linemerge, unary_union

TOL, MIN, DIGITS = 0.0004, 0.002, 4
args = sys.argv[1:]
out, view = args[0], box(*map(float, args[1].split(",")))
skips, layers = [], {}
i = 2
while i < len(args):
    if args[i] == "--skip":
        skips.append(box(*map(float, args[i + 1].split(",")))); i += 2
    elif args[i] in ("--tol", "--min"):
        globals()["TOL" if args[i] == "--tol" else "MIN"] = float(args[i + 1]); i += 2
    else:
        k, v = args[i].split("=", 1); layers[k] = v.split(","); i += 1
area = view.difference(unary_union(skips)) if skips else view


def rnd(o):
    return round(o, DIGITS) if isinstance(o, float) else [rnd(x) for x in o] if isinstance(o, (list, tuple)) else o


data = {}
for layer, files in layers.items():
    lines = []
    for f in files:
        for el in json.load(open(f))["elements"]:
            g = el.get("geometry")
            if el.get("type") == "way" and g and len(g) > 1:
                lines.append(LineString([(p["lon"], p["lat"]) for p in g]))
    merged = linemerge(MultiLineString(lines)) if lines else MultiLineString()
    clipped = merged.intersection(area).simplify(TOL, preserve_topology=False)
    feats = []
    for g in getattr(clipped, "geoms", [clipped]):
        if g.is_empty or g.length < MIN:
            continue
        m = mapping(g)
        m["coordinates"] = rnd(m["coordinates"])
        feats.append({"type": "Feature", "properties": {}, "geometry": m})
    data[layer] = feats
    print(layer, len(feats), "lines")
json.dump(data, open(out, "w"), separators=(",", ":"))
print("wrote", out)
