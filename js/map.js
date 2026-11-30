/* 章节交互地图：本地矢量底图 + 路线。配置在 data/<章节>-map.js 的 window.CHAPTER_MAP，
   由 site.js 调用 window.renderChapterMaps(host)。本文件只负责画，不放任何章节专属内容。 */
(function () {

  function smooth(pts, steps) {
    if (pts.length < 3) return pts;
    var out = [pts[0]];
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      for (var t = 1; t <= steps; t++) {
        var u = t / steps, u2 = u * u, u3 = u2 * u;
        var lat = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
        var lon = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
        out.push([lat, lon]);
      }
    }
    return out;
  }

  async function buildRegion(key, cfg) {
    var holder = document.getElementById(cfg.el);
    if (!holder || holder._leaflet_id) return null;  // 已经建过（或容器不在）就不再建
    var still = !!cfg.static;  // 总览条、放大镜框：不能拖动缩放，只用来看
    var map = L.map(cfg.el, {
      zoomControl: !still,
      attributionControl: !still,
      dragging: !still, touchZoom: !still, doubleClickZoom: !still, boxZoom: !still, keyboard: !still,
      scrollWheelZoom: false,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      minZoom: cfg.minZoom || 8,
      maxZoom: cfg.maxZoom || 12,
      maxBounds: [[cfg.bounds[0][0] - 0.15, cfg.bounds[0][1] - 0.15], [cfg.bounds[1][0] + 0.15, cfg.bounds[1][1] + 0.15]],
      maxBoundsViscosity: 0.7
    });
    if (!still) {
      map.attributionControl.setPrefix(false);
      map.attributionControl.addAttribution(window.CHAPTER_MAP.attribution || "");
    }

    map.createPane("geo"); map.getPane("geo").style.zIndex = 440; map.getPane("geo").style.pointerEvents = "none";
    map.createPane("route"); map.getPane("route").style.zIndex = 450;
    map.createPane("badge"); map.getPane("badge").style.zIndex = 620;
    map.createPane("stop"); map.getPane("stop").style.zIndex = 630;

    var baseRenderer = L.canvas({ padding: 0.5 });
    // data 可以是一个文件，也可以是几个文件（例如日本：关西 + 关东的细节底图 + 中间的补白），按图层合并
    var files = Array.isArray(cfg.data) ? cfg.data : [cfg.data];
    var parts = await Promise.all(files.map(async function (f) {
      var res = await fetch(f);
      if (!res.ok) throw new Error("HTTP " + res.status + " " + f);
      return res.json();
    }));
    var json = {};
    parts.forEach(function (p) {
      Object.keys(p).forEach(function (k) { json[k] = (json[k] || []).concat(p[k]); });
    });

    /* 陆地留纸色，水面是酸黄，冰川是更白的纸；河流/道路/铁路只做很浅的印刷底纹，国界用虚线 */
    var BASE = [
      ["water", { color: "#111", weight: 0.7, opacity: 0.9, fillColor: "#c9d256", fillOpacity: 1, lineJoin: "round" }],
      ["glacier", { color: "#111", weight: 0.3, opacity: 0.22, fillColor: "#ffffff", fillOpacity: 0.6 }],
      ["river", { color: "#111", weight: 0.4, opacity: 0.26, fill: false }],
      ["road", { color: "#111", weight: 0.28, opacity: 0.10, fill: false }],
      ["rail", { color: "#111", weight: 0.34, opacity: 0.16, fill: false }],
      ["border", { color: "#111", weight: 0.8, opacity: 0.4, dashArray: "5 4", fill: false }]
    ];
    BASE.forEach(function (b) {
      if (!json[b[0]]) return;
      var style = Object.assign({}, b[1], (cfg.baseStyle || {})[b[0]] || {});
      L.geoJSON(json[b[0]], { renderer: baseRenderer, interactive: false, style: style }).addTo(map);
    });

    /* 周边的地区名：很淡，只用来告诉读者这片地方在哪里 */
    (cfg.labels || []).forEach(function (g) {
      L.marker([g.lat, g.lon], {
        pane: "geo", interactive: false, keyboard: false,
        icon: L.divIcon({ className: "geo-icon", html: '<span class="geo-label ' + (g.cls || "") + '"><b>' + g.zh + "</b>" + (g.en ? "<i>" + g.en + "</i>" : "") + "</span>", iconSize: [0, 0], iconAnchor: [0, 0] })
      }).addTo(map);
    });

    /* 左下角的小位置图：整个国家里这条路线在哪 */
    if (cfg.inset) {
      var Inset = L.Control.extend({
        options: { position: cfg.inset.position || "bottomleft" },
        onAdd: function () {
          var d = L.DomUtil.create("div", "route-inset");
          if (cfg.inset.width) d.style.setProperty("--inset-w", cfg.inset.width + "px");
          d.innerHTML = '<img src="' + cfg.inset.src + '" alt="' + (cfg.inset.alt || "") + '">';
          return d;
        }
      });
      new Inset().addTo(map);
    }

    var segs = [];
    for (var si = 0; si < cfg.segments.length; si++) {
      var s = cfg.segments[si];
      var pts = smooth(s.path, 12);
      var W = cfg.lineWeight || 2.4;
      // transit：长途转场（如夜巴），只画细的浅虚线，不加底色，免得抢主路线的风头
      var casing = s.transit ? null : L.polyline(pts, { pane: "route", interactive: false, color: "#c9d256", weight: W + 4.6, opacity: 1, lineCap: "round", lineJoin: "round" }).addTo(map);
      var line = L.polyline(pts, {
        pane: "route", interactive: false, color: "#111", lineCap: "round", lineJoin: "round",
        weight: s.transit ? 1.2 : W, opacity: s.transit ? 0.45 : 1,
        dashArray: s.transit ? "3 5" : s.bus ? "2 5" : null
      }).addTo(map);
      segs.push({ cfg: s, casing: casing, line: line });
    }

    /* 总览条上的方框：标出下面细节图的范围，点击跳到那张图 */
    (cfg.frames || []).forEach(function (f) {
      var r = L.rectangle(f.bounds, { pane: "route", color: "#111", weight: 1, dashArray: "4 3", fill: true, fillColor: "#f2eee3", fillOpacity: 0.25, interactive: !!f.target });
      r.addTo(map);
      // 标签默认在方框左上角上方；pos: "sw" 放到左下角外侧，两个方框靠得近时互不遮挡
      var sw = f.pos === "sw";
      L.marker(sw ? [f.bounds[0][0], f.bounds[0][1]] : [f.bounds[1][0], f.bounds[0][1]], {
        pane: "badge", interactive: false,
        icon: L.divIcon({ className: "frame-icon", html: '<span class="frame-label' + (sw ? " sw" : "") + '">' + f.label + "</span>", iconSize: [0, 0], iconAnchor: [0, 0] })
      }).addTo(map);
      if (f.target) r.on("click", function () {
        var el = document.getElementById(f.target);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    var badges = [];
    for (var bi = 0; bi < cfg.segments.length; bi++) {
      var bs = cfg.segments[bi];
      if (!bs.badge) continue;
      var label = bs.badge[0];
      var w = 10 + label.length * 5.2;
      var bm = L.marker([bs.badge[1], bs.badge[2]], {
        pane: "badge", interactive: false,
        icon: L.divIcon({ className: "badge-icon", html: '<div class="badge">' + label + "</div>", iconSize: [w, 18], iconAnchor: [w / 2, 9] })
      }).addTo(map);
      badges.push({ days: bs.days, el: bm });
    }

    var stops = [];
    for (var ti = 0; ti < cfg.stops.length; ti++) {
      var st = cfg.stops[ti];
      var lbl = st.noLabel ? "" : '<span class="lbl"><b>' + st.n + "</b><span>" + st.d + "</span></span>";
      var html = '<div class="stop pos-' + st.pos + (st.minor ? " minor" : "") + '"><span class="dot"></span>' + lbl + "</div>";
      var m = L.marker([st.lat, st.lon], {
        pane: "stop",
        icon: L.divIcon({ className: "stop-icon", html: html, iconSize: [1, 1], iconAnchor: [0, 0] }),
        title: st.n
      }).addTo(map);
      var dayLink = st.days && st.days.length ? '<br><a class="route-pop-link" href="#day-' + st.days[0] + '">Day ' + st.days[0] + " →</a>" : "";
      m.bindPopup('<div class="route-pop"><b>' + st.n + (st.e ? " " + st.e : "") + '</b><span>' + st.d + "</span>" + dayLink + "</div>");
      stops.push({ cfg: st, marker: m });
    }

    // 城市里活动的那几天用虚线圈表示；local 可以是一个，也可以是几个（日本：大阪、东京）
    var rings = (cfg.local ? [].concat(cfg.local) : []).map(function (lc) {
      return { cfg: lc, marker: L.marker(lc.at, {
        pane: "stop", interactive: false,
        icon: L.divIcon({ className: "ring-icon", html: '<div class="local-ring"></div>', iconSize: [30, 30], iconAnchor: [15, 15] })
      }).addTo(map) };
    });

    var active = null, callouts = null;
    var cap = document.getElementById("cap-" + key);
    var strip = document.getElementById("strip-" + key);

    function setDay(d) {
      active = (d === null || d === undefined) ? null : Number(d);
      for (var i = 0; i < segs.length; i++) {
        var on = active === null || segs[i].cfg.days.indexOf(active) !== -1;
        var W2 = cfg.lineWeight || 2.4, tr = segs[i].cfg.transit;
        if (segs[i].casing) segs[i].casing.setStyle({ opacity: on ? 1 : 0.10, weight: W2 + (active !== null && on ? 5.6 : 4.6) });
        segs[i].line.setStyle({ opacity: on ? (tr ? 0.7 : 1) : 0.12, weight: tr ? 1.2 : (active !== null && on ? W2 + 0.7 : W2) });
      }
      for (var j = 0; j < badges.length; j++) {
        var bon = active === null || badges[j].days.indexOf(active) !== -1;
        var bel = badges[j].el.getElement();
        var badge = bel && bel.querySelector(".badge");
        if (badge) badge.classList.toggle("dim", !bon);
      }
      for (var k = 0; k < stops.length; k++) {
        var son = active === null || stops[k].cfg.days.indexOf(active) !== -1;
        var sel = stops[k].marker.getElement();
        var inner = sel && sel.querySelector(".stop");
        if (inner) inner.classList.toggle("on", active !== null && son);
      }
      rings.forEach(function (rg) {
        var ron = active !== null && rg.cfg.day.indexOf(active) !== -1;
        var rel = rg.marker.getElement();
        var r = rel && rel.querySelector(".local-ring");
        if (r) r.classList.toggle("on", ron);
      });
      if (callouts) callouts.forEach(function (c) { c.setDay(active); });
      if (!strip || !cap) return;
      for (var n = 0; n < strip.children.length; n++) {
        var btn = strip.children[n];
        var isOn = active !== null && btn.dataset.day === String(active);
        btn.classList.toggle("on", isOn);
        btn.setAttribute("aria-pressed", isOn ? "true" : "false");
      }
      cap.textContent = active === null ? "点击 Day 高亮当天路线" : (cfg.captions[active] || ("D" + active));
      var dayData = active !== null && window.CHAPTER && window.CHAPTER.days[active - 1];
      if (dayData && dayData.stops && dayData.stops.length) {
        var list = document.createElement("span");
        list.className = "route-cap-stops";
        list.textContent = dayData.stops.map(function (st) { return st[1]; }).join(" · ");
        cap.appendChild(list);
      }
    }

    for (var di = 0; strip && di < (cfg.days || []).length; di++) {
      (function (d) {
        var b = document.createElement("button");
        b.type = "button"; b.textContent = "D" + d; b.dataset.day = d;
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", function () { setDay(active === d ? null : d); });
        strip.appendChild(b);
      })(cfg.days[di]);
    }

    /* 容器尺寸为 0 时 fitBounds 会直接跳到 maxZoom；尺寸变化后、用户还没动过地图时重新适配 */
    var host = document.getElementById(cfg.el);
    var userMoved = false, fitting = false;
    function fit() {
      fitting = true;
      map.invalidateSize(false);
      map.fitBounds(cfg.bounds, { padding: [26, 26], animate: false });
      fitting = false;
    }
    map.on("dragstart", function () { userMoved = true; });
    map.on("zoomstart", function () { if (!fitting) userMoved = true; });
    fit();
    if (host) host.classList.remove("loading");
    if ("ResizeObserver" in window && host) {
      new ResizeObserver(function () {
        if (!host.clientWidth || !host.clientHeight) return;
        host.classList.toggle("compact", host.clientWidth < 640);  // 窄屏只显示主要地名，次要地名在选中当天时再出现
        if (userMoved) map.invalidateSize(); else fit();
      }).observe(host);
    } else {
      window.setTimeout(fit, 0);
    }
    return { map: map, setDay: setDay, attach: function (list) { callouts = list; } };
  }

  /* 放大镜框：在主图上叠几张小细节图（各自的精细底图），用引线指回原位置；点 Day 时一起高亮 */
  async function buildCallouts(main, region, key) {
    var host = document.getElementById(region.el);
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "callout-leaders");
    host.appendChild(svg);
    var built = await Promise.all(region.callouts.map(async function (c, i) {
      var box = document.createElement("div");
      box.className = "route-callout";
      box.style.cssText = c.css;
      box.innerHTML = '<div id="map-co-' + key + i + '" class="route-map callout-map"></div><span class="callout-label">' + c.label + "</span>";
      host.appendChild(box);
      L.DomEvent.disableClickPropagation(box);
      var cfg = Object.assign({}, region, c, { el: "map-co-" + key + i, static: true, callouts: null, inset: null, labels: c.labels || [], frames: null, local: c.local || region.local });
      var r = await buildRegion(key + "-co" + i, cfg);
      return { cfg: c, box: box, r: r };
    }));
    function leaders() {
      var hb = host.getBoundingClientRect(), lines = "";
      built.forEach(function (b) {
        var bb = b.box.getBoundingClientRect();
        var sw = main.map.latLngToContainerPoint([b.cfg.bounds[0][0], b.cfg.bounds[0][1]]);
        var ne = main.map.latLngToContainerPoint([b.cfg.bounds[1][0], b.cfg.bounds[1][1]]);
        var x0 = Math.min(sw.x, ne.x), x1 = Math.max(sw.x, ne.x), y0 = Math.min(sw.y, ne.y), y1 = Math.max(sw.y, ne.y);
        var bx0 = bb.left - hb.left, bx1 = bb.right - hb.left, by0 = bb.top - hb.top;
        lines += '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '"/>' +
          '<line x1="' + x0 + '" y1="' + y1 + '" x2="' + bx0 + '" y2="' + by0 + '"/>' +
          '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + bx1 + '" y2="' + by0 + '"/>';
      });
      svg.innerHTML = lines;
    }
    main.map.on("move zoom resize", leaders);
    if ("ResizeObserver" in window) new ResizeObserver(leaders).observe(host);
    leaders();
    main.attach(built.map(function (b) { return b.r; }).filter(Boolean));
  }

  function panel(p, legend) {
    var leg = (legend || []).map(function (l) { return '<span class="' + l[0] + '"><i></i>' + l[1] + "</span>"; }).join("");
    return '<div class="route-panel">' +
      '<div class="route-panel-head"><h3>' + p.title + ' <span class="zh">' + p.zh + '</span></h3><span class="route-days">' + p.dayLabel + "</span></div>" +
      '<div id="map-' + p.key + '" class="route-map loading"></div>' +
      '<div class="route-panel-foot">' +
        '<div class="route-daystrip" id="strip-' + p.key + '"></div>' +
        '<div class="route-legend">' + leg + "</div>" +
        '<div class="route-cap" id="cap-' + p.key + '">点击 Day 高亮当天路线</div>' +
      "</div>" +
    "</div>";
  }

  /* 方案 A 的引线：总览图上的方框 → 下面对应的细节图（两张图并排时才画；上下排列时会穿过别的图，不画） */
  function overviewLeaders(host, ov, frames) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "overview-leaders");
    host.appendChild(svg);
    var ovEl = document.getElementById("map-overview");
    function draw() {
      var hb = host.getBoundingClientRect(), ob = ovEl.getBoundingClientRect(), out = "";
      var panels = frames.map(function (f) { var el = document.getElementById(f.target); return el && el.closest(".route-panel"); });
      var side = panels.length === 2 && panels[0] && panels[1] &&
        Math.abs(panels[0].getBoundingClientRect().top - panels[1].getBoundingClientRect().top) < 4;
      if (side) frames.forEach(function (f, i) {
        var pb = panels[i].getBoundingClientRect();
        var a = ov.map.latLngToContainerPoint([f.bounds[0][0], f.bounds[0][1]]);
        var b = ov.map.latLngToContainerPoint([f.bounds[0][0], f.bounds[1][1]]);
        var x0 = ob.left - hb.left + a.x, x1 = ob.left - hb.left + b.x, y = ob.top - hb.top + a.y;
        var py = pb.top - hb.top, px0 = pb.left - hb.left, px1 = pb.right - hb.left;
        out += '<line x1="' + x0 + '" y1="' + y + '" x2="' + px0 + '" y2="' + py + '"/>' +
               '<line x1="' + x1 + '" y1="' + y + '" x2="' + px1 + '" y2="' + py + '"/>';
      });
      svg.innerHTML = out;
    }
    if ("ResizeObserver" in window) new ResizeObserver(draw).observe(host);
    window.addEventListener("resize", draw);
    ov.map.on("zoomend moveend resize", draw);
    draw();
  }

  window.renderChapterMaps = function (host) {
    var M = window.CHAPTER_MAP;
    if (!host || host.dataset.mapsReady) return;
    if (!M) { var sec = host.closest("section"); if (sec) sec.hidden = true; return; }
    host.dataset.mapsReady = "1";
    var conn = M.connector ?
      '<div class="route-connector"><div class="route-conn-kicker">' + M.connector.kicker + "</div>" +
        '<div class="route-conn-main">' + M.connector.main + "</div>" +
        '<div class="route-conn-meta">' + M.connector.meta + "</div></div>" : "";
    var ov = M.overview ? '<div class="route-overview"><div class="route-panel-head"><h3>' + M.overview.title + ' <span class="zh">' + M.overview.zh + '</span></h3><span class="route-days">' + (M.overview.note || "") + '</span></div><div id="map-overview" class="route-map overview-map loading"></div></div>' : "";
    host.innerHTML =
      '<div class="route-credit"><span>' + M.credit + "</span><span>拖动地图 · 左上角 + / − 缩放 · 点击 Day 筛选</span></div>" + ov +
      '<div class="route-panels' + (M.panels.length === 1 ? " single" : "") + '">' +
        M.panels.map(function (p) { return panel(p, M.legend); }).join("") +
      "</div>" + conn;

    var started = false;
    function start() {
      if (started) return;
      started = true;
      var jobs = M.panels.map(function (p) {
        var region = Object.assign({ el: "map-" + p.key }, M.regions[p.key]);
        return buildRegion(p.key, region).then(function (r) {
          if (r && region.callouts) return buildCallouts(r, region, p.key);
        });
      });
      if (M.overview) jobs.push(buildRegion("overview", Object.assign({ el: "map-overview", static: true, stops: [], days: [] }, M.overview))
        .then(function (ov) { if (ov) overviewLeaders(host, ov, M.overview.frames || []); }));
      Promise.all(jobs).catch(function (err) {
        console.error(err);
        M.panels.forEach(function (p) {
          var el = document.getElementById("map-" + p.key);
          if (el) {
            el.classList.remove("loading");
            el.innerHTML = '<div class="route-map-error">底图载入失败：' + err.message + "</div>";
          }
        });
      });
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        if (entries.some(function (e) { return e.isIntersecting; })) { io.disconnect(); start(); }
      }, { rootMargin: "700px 0px" });
      io.observe(host);
    } else {
      start();
    }
  };
})();
