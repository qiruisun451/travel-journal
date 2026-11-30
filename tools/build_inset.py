"""Draw a small locator map (SVG) for a chapter map: the country, the region,
neighbouring countries, the trip's route and a frame for the main map's view.

  python3 tools/build_inset.py <ne-folder> <chapter-id> <region-key> <admin1-name[,name2,...]> <out.svg> W S E N [--label 文字]

Several admin-1 names (comma-separated) are all filled, e.g. the prefectures a
trip passed through. The label defaults to the first region's Chinese name;
--label "" leaves it out.

Needs Natural Earth ne_50m_admin_0_countries.geojson and
ne_10m_admin_1_states_provinces.geojson in <ne-folder>. The route and the view
frame come from data/<chapter-id>-map.js. Example (Tibet):

  python3 tools/build_inset.py ~/ne tibet ngari Xizang data/map/tibet-inset.svg 72 19 106 42
"""
import json, math, subprocess, sys
from shapely.geometry import box, shape

argv = sys.argv[1:]
LABEL = None
if "--label" in argv:
    i = argv.index("--label"); LABEL = argv[i + 1]; del argv[i:i + 2]
ne, chap, key, admin1, out = argv[0:5]
W, S, E, N = map(float, argv[5:9])
names = admin1.split(",")
VIEW = box(W, S, E, N)
PX = 220                       # SVG width
K = math.cos(math.radians((S + N) / 2))
H = PX * (N - S) / ((E - W) * K)


def xy(lon, lat):
    return (lon - W) * K / ((E - W) * K) * PX, (N - lat) / (N - S) * H


def path(geom, tol=0.08):
    g = geom.intersection(VIEW).simplify(tol, preserve_topology=True)
    polys = getattr(g, "geoms", [g])
    d = []
    for p in polys:
        if p.is_empty or p.geom_type != "Polygon":
            continue
        for ring in [p.exterior, *p.interiors]:
            pts = [xy(*c) for c in ring.coords]
            d.append("M" + "L".join("%.1f,%.1f" % q for q in pts) + "Z")
    return "".join(d)


countries = json.load(open(f"{ne}/ne_50m_admin_0_countries.geojson"))["features"]
admins = json.load(open(f"{ne}/ne_10m_admin_1_states_provinces.geojson"))["features"]
regions = [next(f for f in admins if f["properties"].get("name") == n) for n in names]
region = regions[0]
home = region["properties"]["admin"]

js = subprocess.run(["node", "-e", f"global.window={{}};require('./data/{chap}-map.js');"
                     "process.stdout.write(JSON.stringify(window.CHAPTER_MAP))"],
                    capture_output=True, text=True, check=True).stdout
r = json.loads(js)["regions"][key]

parts = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PX:.0f} {H:.0f}" width="{PX:.0f}" height="{H:.0f}">',
         f'<rect width="{PX:.0f}" height="{H:.0f}" fill="#f2eee3"/>']
for f in countries:  # neighbours: thin outlines
    g = shape(f["geometry"])
    if g.intersects(VIEW) and f["properties"]["ADMIN"] != home:
        parts.append(f'<path d="{path(g)}" fill="none" stroke="#111" stroke-opacity=".22" stroke-width=".5"/>')
for f in countries:  # the country itself
    if f["properties"]["ADMIN"] == home:
        parts.append(f'<path d="{path(shape(f["geometry"]))}" fill="#e6e1d2" stroke="#111" stroke-opacity=".45" stroke-width=".6"/>')
for rg in regions:
    parts.append(f'<path d="{path(shape(rg["geometry"]), 0.04)}" fill="#c9d256" stroke="#111" stroke-width=".5"/>')
for seg in r["segments"]:
    pts = " ".join("%.1f,%.1f" % xy(lon, lat) for lat, lon in seg["path"][::3] + [seg["path"][-1]])
    parts.append(f'<polyline points="{pts}" fill="none" stroke="#111" stroke-width="1.3" stroke-linejoin="round"/>')
(b0, b1) = r["bounds"]
x0, y0 = xy(b0[1], b1[0]); x1, y1 = xy(b1[1], b0[0])
parts.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" fill="none" stroke="#111" stroke-width=".6" stroke-dasharray="2 2"/>')
text = LABEL if LABEL is not None else region["properties"].get("name_zh", names[0])[:2]
if text:
    lab = shape(region["geometry"]).representative_point()
    lx, ly = xy(lab.x + 4, lab.y - 1.5)  # a little east of the route so it doesn't sit on the line
    parts.append(f'<text x="{lx:.1f}" y="{ly:.1f}" font-family="Songti SC, serif" font-size="9" fill="#111" fill-opacity=".7">{text}</text>')
parts.append("</svg>")
open(out, "w").write("\n".join(parts))
print("wrote", out, "%.0fx%.0f" % (PX, H))
