"""Turn photo locations into one route line per day (for data/<chapter>-map.js).

Input: a TSV made by reading the photos' metadata, columns
  name, "YYYY:MM:DD HH:MM:SS", offset, lat, lon, ...
Only area-level precision is kept: coordinates are rounded to 0.02° (~2 km)
and the line is simplified, so no lodging or exact spot can be read from it.

  python3 tools/route_from_photos.py <meta.tsv> <first-day YYYY-MM-DD> <last-day> [end-lat,end-lon] [--raw]

--raw keeps every waypoint (rounded to 0.01°, ~1 km) without simplifying, as input
for tools/snap_routes.py, which then follows real roads between them.

Prints JSON: {"<day>": [[lat, lon], ...], ...}. Each day starts where the
previous day ended; the optional end point closes the last day (e.g. the
drive back to Lhasa that has no photos).
"""
import datetime as dt
import json, math, sys
from shapely.geometry import LineString

RAW = "--raw" in sys.argv
argv = [a for a in sys.argv if a != "--raw"]
meta, first, last = argv[1], argv[2], argv[3]
end = [float(x) for x in argv[4].split(",")] if len(argv) > 4 else None
STEP = 0.01 if RAW else 0.02
d0 = dt.date.fromisoformat(first)
d1 = dt.date.fromisoformat(last)

pts = []
for line in open(meta):
    r = line.rstrip("\n").split("\t")
    if len(r) < 5 or not r[3] or not r[1]:
        continue
    day = dt.date.fromisoformat(r[1][:10].replace(":", "-"))
    if d0 <= day <= d1:
        pts.append((r[1], (day - d0).days + 1, round(float(r[3]) / STEP) * STEP, round(float(r[4]) / STEP) * STEP))
pts.sort()


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))


days = {}
prev_end = None
for n in range(1, (d1 - d0).days + 2):
    seq = [prev_end] if prev_end else []
    for _, d, la, lo in pts:
        if d == n and (not seq or km(seq[-1], (la, lo)) > 3):
            seq.append((la, lo))
    if n == (d1 - d0).days + 1 and end:
        seq.append(tuple(end))
    if len(seq) >= 2 and RAW:
        days[n] = [[round(a, 2), round(b, 2)] for a, b in seq]
    elif len(seq) >= 2:
        simple = LineString(seq).simplify(0.02)
        days[n] = [[round(a, 2), round(b, 2)] for a, b in simple.coords]
    if seq:
        prev_end = seq[-1]

print(json.dumps(days))
