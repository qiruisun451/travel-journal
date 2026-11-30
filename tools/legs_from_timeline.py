"""Turn a Google Maps Timeline export (Timeline.json, iOS/new format) into travel legs
for tools/snap_routes.py — trains on the railway graph, buses/cars on the road graph.

  python3 tools/legs_from_timeline.py Timeline.json <first-day YYYY-MM-DD> <last-day> <out-folder> [min-km] [--fine]

--fine keeps 4 decimals (~10 m) and one point per 3 km. Use it in dense networks
(Japan): coarse points get snapped onto parallel lines and the route zigzags.
The fine points never reach the site — only the snapped rail/road shape does.

Writes to <out-folder> (keep it in a temporary folder — it holds trip coordinates):
  rail.json, road.json   {"<leg id>": [[lat, lon], ...]}  waypoints: start, the recorded
                         track points during the leg, end (rounded to 0.01°, ~1 km)
  legs.json              [{"id", "day", "mode": "rail"|"road", "type", "km", "start", "end"}]

Walking and flights are skipped, as are legs shorter than min-km (default 2).
When two legs on the same day are more than 2 km apart (a walk, or a stretch the
phone didn't record), a "bridge" leg in the next leg's mode joins them, so the
day's line on the map doesn't break.
"""
import datetime as dt
import json, os, sys

argv = [a for a in sys.argv if a != "--fine"]
FINE = "--fine" in sys.argv
src, first, last, out = argv[1:5]
MIN_KM = float(argv[5]) if len(argv) > 5 else 2
d0, d1 = dt.date.fromisoformat(first), dt.date.fromisoformat(last)
RAIL = {"in train", "in subway", "in tram"}
ROAD = {"in bus", "in passenger vehicle", "in taxi", "motorcycling"}


def geo(s):
    a, b = s.replace("geo:", "").split(",")
    return float(a), float(b)


def r2(p):
    n = 4 if FINE else 2
    return [round(p[0], n), round(p[1], n)]


def far(a, b, km):
    import math
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0]))) >= km


segs = json.load(open(src))
track = []  # (time, lat, lon) from timelinePath
for s in segs:
    if "timelinePath" in s:
        t0 = dt.datetime.fromisoformat(s["startTime"])
        for p in s["timelinePath"]:
            track.append((t0 + dt.timedelta(minutes=float(p["durationMinutesOffsetFromStartTime"])), *geo(p["point"])))
track.sort()

rail, road, legs = {}, {}, []
for s in segs:
    a = s.get("activity")
    if not a:
        continue
    t0, t1 = dt.datetime.fromisoformat(s["startTime"]), dt.datetime.fromisoformat(s["endTime"])
    if not d0 <= t0.date() <= d1:
        continue
    typ = a["topCandidate"]["type"]
    km = float(a.get("distanceMeters", 0)) / 1000
    mode = "rail" if typ in RAIL else "road" if typ in ROAD else None
    if not mode or km < MIN_KM:
        continue
    lid = str(len(legs) + 1)
    pts = [geo(a["start"])] + [(la, lo) for t, la, lo in track if t0 < t < t1] + [geo(a["end"])]
    wp = []
    for i, p in enumerate(pts):
        q = r2(p)
        last_pt = i == len(pts) - 1
        if not wp or (q != wp[-1] and (not FINE or last_pt or far(wp[-1], q, 3))):
            wp.append(q)
    if len(wp) < 2:
        wp.append(wp[0])
    (rail if mode == "rail" else road)[lid] = wp
    legs.append({"id": lid, "day": (t0.date() - d0).days + 1, "mode": mode, "type": typ,
                 "km": round(km, 1), "start": t0.isoformat(), "end": t1.isoformat()})

# bridge gaps between consecutive legs of the same day
import math
def km_(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))
wps = {**rail, **road}
bridged = []
for i, l in enumerate(legs):
    if i and legs[i - 1]["day"] == l["day"]:
        a, b = wps[legs[i - 1]["id"]][-1], wps[l["id"]][0]
        if km_(a, b) > 2:
            bid = "%d" % (1000 + len(bridged) + 1)
            (rail if l["mode"] == "rail" else road)[bid] = [a, b]
            bridged.append({"id": bid, "day": l["day"], "mode": l["mode"], "type": "bridge",
                            "km": round(km_(a, b), 1), "start": l["start"], "end": l["start"]})
    bridged.append(l)
legs = bridged

os.makedirs(out, exist_ok=True)
json.dump(rail, open(os.path.join(out, "rail.json"), "w"))
json.dump(road, open(os.path.join(out, "road.json"), "w"))
json.dump(legs, open(os.path.join(out, "legs.json"), "w"), indent=1)
print(len(legs), "legs:", sum(l["mode"] == "rail" for l in legs), "rail,", sum(l["mode"] == "road" for l in legs), "road")
