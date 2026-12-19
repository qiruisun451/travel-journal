"""Build a local base map (data/map/<name>.json) from Natural Earth 1:10m GeoJSON.

Used for regions outside Japan (the Japan maps use GSI data, see data/map/README.md).
Download the layers once from
https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2/geojson
into a folder, then:

  python3 tools/build_basemap_ne.py <ne-folder> <out.json> <west> <south> <east> <north>

Output layers: water (lakes), glacier, river, road, border — the same
{layer: [Feature, ...]} shape js/chapter.js reads.
"""
import json, sys
from shapely.geometry import box, mapping, shape

src, out = sys.argv[1], sys.argv[2]
W, S, E, N = map(float, sys.argv[3:7])
BB = box(W, S, E, N)
TOL, DIGITS = 0.002, 4  # ~1 px at zoom 9, the Tibet map's max zoom

LAYERS = {
    "water": "ne_10m_lakes",
    "glacier": "ne_10m_glaciated_areas",
    "river": "ne_10m_rivers_lake_centerlines",
    "road": "ne_10m_roads",
    "border": "ne_10m_admin_0_boundary_lines_land",
}


def rnd(o):
    if isinstance(o, float):
        return round(o, DIGITS)
    if isinstance(o, (list, tuple)):
        return [rnd(x) for x in o]
    return o


data = {}
for layer, name in LAYERS.items():
    feats = []
    for f in json.load(open(f"{src}/{name}.geojson"))["features"]:
        g = shape(f["geometry"])
        if not g.intersects(BB):
            continue
        g = g.intersection(BB).simplify(TOL, preserve_topology=True)
        if g.is_empty:
            continue
        geom = mapping(g)
        geom["coordinates"] = rnd(geom["coordinates"])
        feats.append({"type": "Feature", "properties": {}, "geometry": geom})
    data[layer] = feats
    print(layer, len(feats))

with open(out, "w") as fh:
    json.dump(data, fh, separators=(",", ":"))
print("wrote", out)
