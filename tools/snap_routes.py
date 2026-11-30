"""Make each day's route follow real roads, like a navigation app would.

Inputs:
  roads.json   OpenStreetMap ways with geometry for the region (Overpass "out geom"),
               e.g. highway=motorway|trunk|primary|secondary|tertiary in a bounding box
  waypoints    JSON {"<day>": [[lat, lon], ...]} — the places passed that day, in order
               (tools/route_from_photos.py --raw)

  python3 tools/snap_routes.py <roads.json[,more.json:1.5]> <waypoints.json> <out.json>

--detour X (default 3) rejects a leg longer than X times the straight distance; use
~1.8 in dense networks (Japan), where a wrong snap otherwise sends the route round a block.
Small loops (the route coming back within 150 m of where it already was) are cut out.

--link KM joins graph nodes closer than KM (e.g. 0.3 for railways: in OSM, different
lines don't share nodes at stations, so without it a train leg can't "change trains").
Each link costs 3x its length + 0.5 km, so the route only switches line when it must.

Several road files can be given, comma-separated; ":1.5" after a file makes its
roads count 1.5x longer, so minor roads (tracks, township roads) are only used
where the main roads don't go.

Everything runs locally; only the region's road network is downloaded, nothing
about the trip is sent anywhere. Between consecutive waypoints it takes the
shortest path on the road graph (A*). A waypoint more than SNAP_KM from any road
is skipped, and a leg with no road connection (or an absurd detour) falls back
to a straight line. Output: {"<day>": {"path": [[lat, lon], ...], "km": n}}.
"""
import heapq, json, math, sys
from collections import defaultdict
from shapely.geometry import LineString

SNAP_KM = 8
DETOUR = 3.0       # a road leg longer than 3x the straight distance is treated as wrong
SIMPLIFY = 0.003   # ~300 m, invisible at the map's max zoom 9
CELL = 0.05


def hav(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


args = sys.argv[1:]
LINK = 0.0
if "--detour" in args:
    i = args.index("--detour"); DETOUR = float(args[i + 1]); del args[i:i + 2]
if "--link" in args:
    i = args.index("--link"); LINK = float(args[i + 1]); del args[i:i + 2]
roads, wp_file, out_file = args[0:3]
adj = defaultdict(list)
real = {}  # true length of each penalised edge, for the km total
for spec in roads.split(","):
    path, _, pen = spec.partition(":")
    pen = float(pen) if pen else 1.0
    for el in json.load(open(path))["elements"]:
        g = el.get("geometry")
        if el.get("type") != "way" or not g:
            continue
        pts = [(round(p["lat"], 5), round(p["lon"], 5)) for p in g]
        for a, b in zip(pts, pts[1:]):
            if a != b:
                d = hav(a, b)
                adj[a].append((b, d * pen))
                adj[b].append((a, d * pen))
grid = defaultdict(list)
for n in adj:
    grid[(int(n[0] / CELL), int(n[1] / CELL))].append(n)
if LINK:
    fine, FC = defaultdict(list), 0.005
    for n in adj:
        fine[(int(n[0] / FC), int(n[1] / FC))].append(n)
    links = 0
    for (ci, cj), ns in list(fine.items()):
        near = [m for i in (ci - 1, ci, ci + 1) for j in (cj - 1, cj, cj + 1) for m in fine.get((i, j), ())]
        for a in ns:
            have = {b for b, _ in adj[a]}
            for b in near:
                if b != a and b not in have:
                    d = hav(a, b)
                    if d <= LINK:
                        adj[a].append((b, d * 3 + 0.5)); links += 1
    print("linked", links, "near-node pairs within", LINK, "km")
print("road graph:", len(adj), "nodes")


def snap(p):
    ci, cj = int(p[0] / CELL), int(p[1] / CELL)
    best, bd = None, 1e9
    r = int(SNAP_KM / 111 / CELL) + 1
    for i in range(ci - r, ci + r + 1):
        for j in range(cj - r, cj + r + 1):
            for n in grid.get((i, j), ()):
                d = hav(p, n)
                if d < bd:
                    best, bd = n, d
    return (best, bd) if bd <= SNAP_KM else (None, bd)


def astar(s, t):
    if s == t:
        return [s], 0.0
    openq = [(hav(s, t), 0.0, s)]
    g = {s: 0.0}
    prev = {}
    while openq:
        _, gs, u = heapq.heappop(openq)
        if u == t:
            path = [t]
            while path[-1] != s:
                path.append(prev[path[-1]])
            return path[::-1], gs
        if gs > g.get(u, 1e18):
            continue
        for v, w in adj[u]:
            nv = gs + w
            if nv < g.get(v, 1e18):
                g[v] = nv
                prev[v] = u
                heapq.heappush(openq, (nv + hav(v, t), nv, v))
    return None, None


def unloop(path, near=0.15):
    """Cut out detours where the path returns within `near` km of an earlier point."""
    out = []
    for p in path:
        cut = None
        for k in range(len(out) - 2, -1, -1):
            if hav(out[k], p) < near:
                cut = k
                break
        if cut is not None:
            del out[cut + 1:]
        out.append(p)
    return out


days = json.load(open(wp_file))
out = {}
for day, pts in sorted(days.items(), key=lambda kv: int(kv[0])):
    snapped = []
    for i, p in enumerate(pts):
        n, d = snap(p)
        if n:
            snapped.append(n)
        elif i in (0, len(pts) - 1):
            snapped.append(tuple(p))  # keep the day's start/end even off-road
        else:
            print("  day %s: skip waypoint %s (%.1f km from a road)" % (day, p, d))
    path, km, fallbacks = [snapped[0]], 0.0, 0
    for a, b in zip(snapped, snapped[1:]):
        seg, dist = (astar(a, b) if a in adj and b in adj else (None, None))
        straight = hav(a, b)
        if seg is None or dist > DETOUR * max(straight, 1):
            seg, dist = [a, b], straight
            fallbacks += 1
            print("  day %s: straight leg %s -> %s (%.0f km)" % (day, a, b, straight))
        path.extend(seg[1:])
        km += sum(hav(x, y) for x, y in zip(seg, seg[1:]))
    path = unloop(path)
    km = sum(hav(x, y) for x, y in zip(path, path[1:]))
    simple = LineString(path).simplify(SIMPLIFY) if len(path) > 2 else LineString(path)
    out[day] = {"path": [[round(a, 3), round(b, 3)] for a, b in simple.coords], "km": round(km)}
    print("day %s: %d waypoints, %d km, %d straight legs, %d points" % (day, len(snapped), km, fallbacks, len(out[day]["path"])))

json.dump(out, open(out_file, "w"))
