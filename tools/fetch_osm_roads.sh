#!/bin/sh
# Download a region's road network from OpenStreetMap (Overpass API) for tools/snap_routes.py.
# Only a bounding box is sent — nothing about the trip. Retries with backoff and a
# second server when the public endpoint is busy.
#
#   tools/fetch_osm_roads.sh <south> <west> <north> <east> <out.json> [major|minor|main|expressway|rail|primary|railmain|river]
#
#   major (default): motorway, trunk, primary, secondary, tertiary (+ links) — do the whole region
#   minor:           unclassified, residential, track, service, road — only for a small box
#                    where a day's route clearly detours (pass it to snap_routes.py with ":1.5")
#   rail:            railway=rail|subway|light_rail|narrow_gauge|monorail|funicular — for train legs
#   main:            motorway, trunk, primary, secondary (+ links) — for dense road networks (Japan)
#   expressway:      motorway, trunk (+ links) — long-distance corridors (e.g. an overnight bus)
#   primary:         motorway, trunk, primary (no links) — background road texture for a base map
#   railmain:        railway=rail only — background rail texture
#   river:           waterway=river — background rivers
#
# Dense countries: fetch small boxes around where the trip went instead of one big box.
#
# The files are large (Tibet major roads ≈ 130 MB): keep them in a temporary folder.
set -e
S=$1 W=$2 N=$3 E=$4 OUT=$5 KIND=${6:-major}
TAG=highway
if [ "$KIND" = minor ]; then
  HW='^(unclassified|residential|track|service|road|secondary_link|tertiary_link)$'
elif [ "$KIND" = primary ]; then
  HW='^(motorway|trunk|primary)$'
elif [ "$KIND" = railmain ]; then
  TAG=railway; HW='^rail$'
elif [ "$KIND" = river ]; then
  TAG=waterway; HW='^river$'
elif [ "$KIND" = expressway ]; then
  HW='^(motorway|trunk|motorway_link|trunk_link)$'
elif [ "$KIND" = main ]; then
  HW='^(motorway|trunk|primary|secondary|motorway_link|trunk_link|primary_link|secondary_link)$'
elif [ "$KIND" = rail ]; then
  TAG=railway; HW='^(rail|subway|light_rail|narrow_gauge|monorail|funicular)$'
else
  HW='^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link)$'
fi
Q="[out:json][timeout:300];way[\"$TAG\"~\"$HW\"]($S,$W,$N,$E);out geom;"
wait=10
for try in 1 2 3 4 5; do
  for EP in https://overpass-api.de/api/interpreter https://overpass.private.coffee/api/interpreter https://overpass.kumi.systems/api/interpreter; do
    curl -sS -m 1800 -A "static-site-map-builder/1.0" -H "Accept: application/json" \
      -o "$OUT" --data-urlencode "data=$Q" "$EP" 2>/dev/null || true
    # 必须整份解析成功才算下完（服务器可能在中途断开，只留下半个文件）
    if python3 -c "import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if 'elements' in d else 1)" "$OUT" 2>/dev/null; then
      echo "ok: $EP -> $OUT ($(du -h "$OUT" | cut -f1))"
      exit 0
    fi
  done
  echo "servers busy, retrying in ${wait}s"; sleep $wait; wait=$((wait * 2))
done
echo "failed: see $OUT for the server's message" >&2
exit 1
