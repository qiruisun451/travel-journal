# Map base data

Base geometry (water, coastline, rail, motorway-class roads, rivers) was
extracted from the Geospatial Information Authority of Japan (GSI) experimental
vector tiles:

`https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/{z}/{x}/{y}.pbf`

- Zoom 11, Kansai and Kanto bounding boxes.
- Extracted and simplified with `shapely`; stored as two local GeoJSON files so
  the site does not depend on a runtime tile service.
- Then slimmed with `tools/slim_basemap.py` (line merge, 0.00015° simplify,
  5-decimal coordinates): ~5.3 MB → ~2.3 MB, no visible change up to zoom 12.
- `kansai.json`: Kansai bbox, 134.9–136.1 E / 34.25–35.25 N.
- `kanto.json`: Kanto bbox, 138.55–140.05 E / 34.8–35.85 N.

Attribution: 地図データ © 国土地理院 (Geospatial Information Authority of Japan).
The route lines and distances are drawn from the author's Timeline records and
are illustrative, not navigation-grade tracks.

## japan-fill-lines.json（两块之外的道路 / 铁路 / 河流）

From OpenStreetMap via `tools/build_fill_osm.py`. 2026.12.05 thinned to match the
GSI rectangles, so the two boxes no longer stand out ("像两个方框，割裂"):
lines with a straight segment longer than 0.09° dropped (fan-shaped bad data near
Lake Biwa), then only roads ≥ 0.05°, rail ≥ 0.03°, rivers ≥ 0.16° long kept,
simplified 0.0008°. Density (line length per square degree, land windows) is now
road ~20 / rail ~25 / river ~2, against GSI Kansai road 27 / rail 30 / river 1.
1.57 MB → 0.38 MB. Attribution: © OpenStreetMap contributors.

## City and regional maps

- Bristol, London, Paris (`france.json`) and Rome use simplified local layers from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL. The city layers include water and public features. Photo markers are separate from base geometry.
- Iberia and northern Italy use [Natural Earth](https://www.naturalearthdata.com/). Altay and Iceland combine Natural Earth and OpenStreetMap. Both Iceland chapters share a base layer and keep separate routes.
- Lines for Altay and Iceland are estimates along public roads from OpenStreetMap. Gaps are intentional. See the chapter map data for attribution and coverage.
- Scotland (`britain.json`), Switzerland and Germany use Natural Earth. Wells and Bath (`england.json`), Wales, Barcelona and Tromsø (`norway.json`) use simplified layers from [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL.
- The Scottish road and Swiss rail estimates use partial tracks matched to OpenStreetMap. Distances cover displayed segments only. Unverified travel between markers is omitted.
