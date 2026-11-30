// Export a chapter's route (data/<id>-map.js) to plain GeoJSON in data/routes/<id>.geojson.
// One shared format for every chapter, so a combined map can be built later.
//   node tools/export_routes.mjs japan tibet
import fs from "node:fs";
import vm from "node:vm";

for (const id of process.argv.slice(2)) {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(`data/${id}-map.js`, "utf8"), ctx);
  const M = ctx.window.CHAPTER_MAP;
  const features = [];
  for (const [region, r] of Object.entries(M.regions)) {
    for (const s of r.stops) {
      features.push({
        type: "Feature",
        properties: { chapter: id, region, kind: "stop", name_zh: s.n, name_en: s.e || "", label: s.d, days: s.days },
        geometry: { type: "Point", coordinates: [s.lon, s.lat] },
      });
    }
    for (const g of r.segments) {
      features.push({
        type: "Feature",
        properties: { chapter: id, region, kind: "segment", days: g.days, mode: g.bus ? "bus" : "default", caption: r.captions[g.days[0]] || "" },
        geometry: { type: "LineString", coordinates: g.path.map(([lat, lon]) => [lon, lat]) },
      });
    }
  }
  fs.mkdirSync("data/routes", { recursive: true });
  const out = { type: "FeatureCollection", properties: { chapter: id, credit: M.credit }, features };
  fs.writeFileSync(`data/routes/${id}.geojson`, JSON.stringify(out, null, 1));
  console.log(id, features.length, "features");
}
