// Read capture time, GPS and size from photos (HEIC/JPG/AVIF/…) with macOS ImageIO. Read-only.
// Prints one TSV line per file: name, "YYYY:MM:DD HH:MM:SS", UTC offset, lat, lon, altitude, width, height
// (width/height already account for rotation).
//
//   swiftc -O tools/photo_meta.swift -o /tmp/photo_meta        # compile once
//   ls *.HEIC *.JPG | tr '\n' '\0' | xargs -0 /tmp/photo_meta > meta.tsv
//
// The output contains exact locations: keep it in a temporary folder, never in the repo.
import Foundation
import ImageIO

for path in CommandLine.arguments.dropFirst() {
    let url = URL(fileURLWithPath: path) as CFURL
    guard let src = CGImageSourceCreateWithURL(url, nil),
          let p = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [String: Any] else { continue }
    let exif = p["{Exif}"] as? [String: Any] ?? [:]
    let gps = p["{GPS}"] as? [String: Any] ?? [:]
    let date = exif["DateTimeOriginal"] as? String ?? ""
    let off = exif["OffsetTimeOriginal"] as? String ?? ""
    var lat = "", lon = "", alt = ""
    if let la = gps["Latitude"] as? Double, let lo = gps["Longitude"] as? Double {
        lat = String(format: "%.5f", (gps["LatitudeRef"] as? String) == "S" ? -la : la)
        lon = String(format: "%.5f", (gps["LongitudeRef"] as? String) == "W" ? -lo : lo)
    }
    if let a = gps["Altitude"] as? Double { alt = String(format: "%.0f", a) }
    let w = p["PixelWidth"] as? Int ?? 0, h = p["PixelHeight"] as? Int ?? 0
    let o = p["Orientation"] as? Int ?? 1
    let (ww, hh) = (o >= 5 ? (h, w) : (w, h))
    print([(path as NSString).lastPathComponent, date, off, lat, lon, alt, "\(ww)", "\(hh)"].joined(separator: "\t"))
}
