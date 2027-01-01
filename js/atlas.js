/* 大地图（2026.12.16）。章节页 <body data-layout="map"> 时由 js/chapter.js 调用；写成 "days" 就回到一天一天往下滚的旧版。
   用户的想法："与其一天一天滚，不如一张大一点的地图，标出拍照的地点，鼠标放上去出来那里拍的照片。"
   · 按地点看：红点是拍照的地方，指一下浮出那里拍的全部照片；几处挤在一起时合成一个带数字的圆圈，点一下放大、分开。
   · 按天看：点日期，镜头飞到那天、把路线画出来，底下一条是当天的照片。飞行和画线都在 chapter.js 的 makeMap 里，和旧版同一套。
   拍摄地写在 data/<章节>-places.js，一行一个地方。样式在 css/atlas.css。 */
(function () {
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  /* ================= 封面上的小路线图（SVG，按真实路线等比缩小） ================= */
  window.MiniRoute = function (R, esc) {
    if (!R || !R.segments) return null;
    var k = Math.cos((R.bounds[0][0] + R.bounds[1][0]) / 2 * Math.PI / 180), W = 1000, PAD = 30;
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    function include(p) {
      var x = p[1] * k, y = -p[0];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    R.segments.forEach(function (s) { s.path.forEach(include); });
    if (!R.segments.length || R.estimated) R.stops.forEach(function (s) { include([s.lat, s.lon]); });
    if (x1 < x0) return null;
    // 南北向的地点图也留出标注空间；单点居中。
    var span = Math.max(x1 - x0, y1 - y0) || 1;
    x0 -= (span - (x1 - x0)) / 2;
    var sc = (W - PAD * 2) / span, H = Math.round((y1 - y0) * sc + PAD * 2);
    function xy(lat, lon) { return [(lon * k - x0) * sc + PAD, (-lat - y0) * sc + PAD]; }
    // 封面直接展示路线全貌，只取样，给地名挑一个不压线的位置
    var samples = [];
    var segs = R.segments.map(function (s) {
      var pts = s.path.map(function (p) { return xy(p[0], p[1]); });
      for (var i = 1; i < pts.length; i++) {
        var a = pts[i - 1], b = pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(d / 6));
        for (var j = 0; j <= n; j++) samples.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
      }
      return { s: s, pts: pts };
    });
    var paths = segs.map(function (o) {
      var tr = o.s.transit || o.s.bus;   // 夜巴、公交：点线
      return "<path" + (tr ? ' class="tr"' : '') + ' d="M' +
        o.pts.map(function (p) { return p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("L") + '"/>';
    }).join("");
    // 标几个主要地点：停得最久的优先，彼此隔开；名字在上下左右里挑压线最少、不碰别的名字的一边（来回挑三遍，互相让位）
    var FS = 40, shown = [];
    R.stops.filter(function (s) { return !s.minor; }).sort(function (a, b) { return (b.days || []).length - (a.days || []).length; }).forEach(function (s) {
      var q = xy(s.lat, s.lon), name = String(s.n).split(/[ ·]/)[0];
      if (shown.length < 7 && !shown.some(function (o) { return Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) < 78 || o.name === name; })) shown.push({ q: q, name: name, w: name.length * FS * 1.06 });
    });
    function pick(o) {
      var q = o.q, w = o.w, best = null;
      [["start", 18, 14, 14, -22], ["end", -18, 14, -14 - w, -22], ["middle", 0, -20, -w / 2, -20 - FS], ["middle", 0, FS + 12, -w / 2, 16]].forEach(function (c, i) {
        var bx = { l: q[0] + c[3], t: q[1] + c[4], r: q[0] + c[3] + w, b: q[1] + c[4] + FS + 4 };
        var bad = samples.reduce(function (n, p) { return n + (p[0] > bx.l - 4 && p[0] < bx.r + 4 && p[1] > bx.t - 2 && p[1] < bx.b + 2 ? 1 : 0); }, 0) + i * 0.5;
        shown.forEach(function (k) {
          if (k === o) return;
          if (k.bx && bx.l < k.bx.r + 8 && bx.r > k.bx.l - 8 && bx.t < k.bx.b + 2 && bx.b > k.bx.t - 2) bad += 200;
          if (k.q[0] > bx.l - 10 && k.q[0] < bx.r + 10 && k.q[1] > bx.t - 8 && k.q[1] < bx.b + 8) bad += 120;
        });
        if (bx.l < -60 || bx.r > W + 60) bad += 400;
        if (!best || bad < best.bad) best = { bad: bad, bx: bx, c: c };
      });
      o.bx = best.bx; o.c = best.c; o.bad = best.bad;
    }
    for (var pass = 0; pass < 3; pass++) shown.forEach(pick);
    shown = shown.filter(function (o) { return o.bad < 200; });
    var marks = shown.map(function (o) {
      return '<g transform="translate(' + o.q[0].toFixed(1) + "," + o.q[1].toFixed(1) + ')"><circle r="7"/><text x="' + o.c[1] + '" y="' + o.c[2] + '" text-anchor="' + o.c[0] + '">' + esc(o.name) + "</text></g>";
    }).join("");
    var vx0 = 0, vx1 = W, vy0 = 0, vy1 = H;   // 画框连名字一起装下
    shown.forEach(function (o) { vx0 = Math.min(vx0, o.bx.l - 4); vx1 = Math.max(vx1, o.bx.r + 4); vy0 = Math.min(vy0, o.bx.t - 4); vy1 = Math.max(vy1, o.bx.b + 8); });
    var vb = [vx0, vy0, vx1 - vx0, vy1 - vy0].map(Math.round);
    return '<svg viewBox="' + vb.join(" ") + '" style="aspect-ratio:' + vb[2] + "/" + vb[3] + '" aria-hidden="true"><g class="ln">' + paths + '</g><g class="mk">' + marks + "</g></svg>";
  };

  /* ================= 大地图 ================= */
  window.Atlas = function (X) {
    var C = X.C, DAYS = X.DAYS, R = X.R, esc = X.esc, pad = X.pad, zhNum = X.zhNum, REDUCED = X.REDUCED, N = DAYS.length;
    var TOUCH = matchMedia("(hover: none)").matches, routes = R.segments.length > 0;
    var singleMap = !routes && (N === 1 || C.cityAlbum);
    var unit = C.grouped ? "组" : "日", overview = routes && !R.estimated ? "全程" : "总览";
    function distance() {
      if (!routes) return "";
      if (R.estimated) {
        var total = R.segments.reduce(function (n, s) { return n + s.km; }, 0);
        return " · 已标路段约 " + total.toLocaleString("en-US") + " 公里";
      }
      var km = (C.stats || []).find(function (s) { return /^km\b/i.test(s[1]); });
      return km ? " · " + esc(km[0]) + " 公里" : "";
    }
    function dateLabel(x) {
      var date = String(x.date || ""), w = /^\d{4}\.\d{2}\.\d{2}$/.test(date) && X.weekday(date)[0];
      return (w ? " · " + w : "") + (date ? " · " + esc(date) : "");
    }
    function $(id) { return document.getElementById(id); }
    function narrow() { return innerWidth <= 900; }

    // ---------- 拍摄地：照片按说明里的英文地名归到 data/<章节>-places.js 里的某一行 ----------
    var PL = window.PLACES || { list: [] }, byName = {};
    var spots = PL.list.map(function (d) {
      var s = { zh: d.zh, en: d.en, lat: d.at[0], lon: d.at[1], area: String(d.area || "").split("/").filter(Boolean), road: !!d.road, photos: [], days: [] };
      [d.en].concat(d.also || []).forEach(function (n) { byName[n] = s; });
      return s;
    });
    function placeOf(name) {
      if (byName[name]) return byName[name];
      var parts = String(name).split(" · ");
      for (var i = parts.length - 1; i >= 0; i--) if (byName[parts[i]]) return byName[parts[i]];
      return null;
    }
    var lost = [];
    DAYS.forEach(function (x) {
      x.photos.forEach(function (p) {
        var s = placeOf(p.cap[0]);
        p.day = x.n;
        if (!s) {
          if ((PL.unlocated || []).indexOf(p.cap[0]) < 0) lost.push(p.key + "（" + p.cap[0] + "）");
          return;
        }
        s.photos.push(p); if (s.days.indexOf(x.n) < 0) s.days.push(x.n);
      });
    });
    if (lost.length) console.warn("这些照片的地名在 data/" + C.id + "-places.js 里没有，大地图上不会出现：\n" + lost.join("\n"));
    spots = spots.filter(function (s) { return s.photos.length; });
    if (PL.snapKm) spots.forEach(function (s) {   // 路边拍的：贴到当天走过的路上
      var k = Math.cos(s.lat * Math.PI / 180), best = null, bd = 1e9;
      R.segments.forEach(function (g) {
        if (!g.days.some(function (d) { return s.days.indexOf(d) >= 0; })) return;
        for (var i = 1; i < g.path.length; i++) {
          var a = g.path[i - 1], b = g.path[i], ax = a[1] * k, ay = a[0], dx = b[1] * k - ax, dy = b[0] - ay, px = s.lon * k, py = s.lat;
          var t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
          var qx = ax + dx * t, qy = ay + dy * t, dd = Math.hypot(qx - px, qy - py);
          if (dd < bd) { bd = dd; best = [qy, qx / k]; }
        }
      });
      if (best && bd * 111 <= PL.snapKm) { s.lat = best[0]; s.lon = best[1]; }
    });
    var nPhotos = spots.reduce(function (a, s) { return a + s.photos.length; }, 0);

    // ---------- 版面 ----------
    var sheet = $("sheet");
    var sec = el("section", "atlas"); sec.id = "atlas"; sec.setAttribute("aria-label", "Map 地图");
    sec.innerHTML =
      '<header class="sec-head"><span class="no">01</span><span class="t"><span lang="zh-Hans">地图</span><span class="en">Where the photographs were taken</span></span>' +
      '<span class="r" lang="zh-Hans">' + spots.length + " 个拍摄地 · " + nPhotos + " 张</span></header>" +
      '<div class="atl is-all" id="atl">' +
      '<div class="atl-map"></div>' +
      '<div class="atl-hud" aria-live="polite"><p class="n"></p><div class="t"></div></div>' +
      '<div class="atl-tools"><button type="button" class="atl-back" hidden></button>' +
      '<button type="button" class="atl-play"><i></i><span lang="zh-Hans">走一遍</span></button></div>' +
      '<div class="atl-index"></div>' +
      '<div class="atl-day"><div class="atl-row"><p class="atl-cap"></p><button type="button" class="atl-next"></button></div><div class="atl-strip"></div></div>' +
      "</div>";
    sheet.parentNode.insertBefore(sec, sheet);
    sheet.querySelector(".sec-head .no").textContent = "02";
    var box = sec.querySelector(".atl"), mapBox = sec.querySelector(".atl-map"), hudEl = sec.querySelector(".atl-hud"), idx = sec.querySelector(".atl-index");
    var dayEl = sec.querySelector(".atl-day"), capEl = sec.querySelector(".atl-cap"), nextBtn = sec.querySelector(".atl-next"), strip = sec.querySelector(".atl-strip");
    var backBtn = sec.querySelector(".atl-back"), playBtn = sec.querySelector(".atl-play"), bar = $("daybar");
    var mapEl = $("map"); mapEl.appendChild(el("div", "atl-veil"));   // 上下两道渐变垫在地图里面、加减号下面
    if (!routes) mapEl.setAttribute("aria-label", "Photograph locations 拍摄地点");
    if (C.grouped) bar.setAttribute("aria-label", "Sets 照片组");
    playBtn.hidden = !routes;
    mapBox.appendChild(mapEl);
    var locator = R.inset && el("img", "atl-locator");
    if (locator) {
      locator.alt = R.inset.alt;
      locator.src = R.inset.src;
      mapBox.appendChild(locator);
    }
    // 单日地点图与常住城市相册共用一张地点图。
    if (singleMap) {
      idx.remove();
    } else {
      box.appendChild(bar);
      idx.appendChild(X.itinerary());
    }
    // 目录竖着读：分成几栏，前面几栏多一条，不会最后一栏只剩一条
    [].forEach.call(idx.querySelectorAll("li"), function (li, i) {
      [4, 3].forEach(function (cols) {
        var q = Math.floor(N / cols), r = N % cols, c = 0, k = i;
        while (k >= q + (c < r ? 1 : 0)) { k -= q + (c < r ? 1 : 0); c++; }
        li.style.setProperty("--c" + cols, c + 1); li.style.setProperty("--r" + cols, k + 1);
      });
    });
    var card = el("div", "atl-card"); box.appendChild(card);
    var journey = $("journey"); if (journey) journey.remove();
    strip.classList.add("tiles"); X.bindTiles(strip, true);

    // 日期条
    var allBtn = el("button", "all", '<span lang="zh-Hans">' + overview + '</span>'); allBtn.type = "button"; allBtn.onclick = function () { select(0); }; bar.appendChild(allBtn);
    DAYS.forEach(function (x) {
      var bt = el("button", "", pad(x.n)); bt.type = "button"; bt.dataset.day = x.n; bt.setAttribute("aria-label", (C.grouped ? "Set " : "Day ") + x.n + " 第" + zhNum(x.n) + unit + " " + x.d.zh);
      bt.onclick = function () { select(x.n); };
      bt.onmouseenter = function () { if (day && x.n !== day) { caption('<b>' + pad(x.n) + '</b><span lang="zh-Hans">' + esc(x.d.zh) + "</span>"); if (api) api.hover(x.n, true); } };
      bt.onmouseleave = function () { caption(""); if (api) api.hover(x.n, false); };
      bar.appendChild(bt);
    });
    nextBtn.onclick = function () { select(day < N ? day + 1 : 0); };

    // ---------- 状态 ----------
    var api = null, map = null, day = 0, stripDay = 0;
    function caption(html) { capEl.innerHTML = html || (day ? '<span class="dim" lang="zh-Hans">' + DAYS[day - 1].photos.length + " 张 · 点一张放大</span>" : ""); }
    function chain(t) { return String(t || "").split(/\s+—\s+/).map(esc).join('<span class="dash"> — </span>'); }
    function hud(d) {
      var n = hudEl.querySelector(".n"), t = hudEl.querySelector(".t");
      if (singleMap) {
        n.className = "n zh"; n.textContent = "拍摄地";
        t.innerHTML = '<p class="hint" lang="zh-Hans"><i></i>' + (TOUCH ? "点红点看照片" : "指向红点看照片") + "</p>";
      } else if (!d) {
        n.className = "n zh"; n.textContent = overview;
        t.innerHTML = '<p class="m" lang="zh-Hans">' + N + (C.grouped ? " 组" : " 天") + distance() + "</p>" +
          '<p class="line" lang="zh-Hans">' + chain(C.routeZh) + "</p>" +
          '<p class="hint" lang="zh-Hans"><i></i>' + (TOUCH ? "点红点看照片" : "指向红点看照片") + (!routes ? "，选编号看拍摄地点" : C.grouped ? "，选编号看分段行程" : "，选日期看当天行程") + "</p>";
      } else {
        var x = DAYS[d - 1].d, km = String((R.captions || {})[d] || "").match(/约\s*([\d,]+(?:\.\d+)?)\s*km/);
        var detail = km ? " · 已标约 " + km[1] + " 公里" : R.estimated ? " · 仅标地点" : "";
        if (!R.segments.some(function (s) { return s.days.indexOf(d) >= 0; }) && !spots.some(function (s) { return s.days.indexOf(d) >= 0; })) detail = " · 地点待核，未标点";
        n.className = "n"; n.textContent = pad(d);
        t.innerHTML = '<h3><span lang="zh-Hans">' + esc(x.zh) + '</span><span class="en">' + esc(x.en) + "</span></h3>" +
          '<p class="m"><span lang="zh-Hans">第' + zhNum(d) + unit + dateLabel(x) + detail + "</span></p>" +
          (x.noteZh ? '<p class="note" lang="zh-Hans">' + esc(x.noteZh) + "</p>" : "");
      }
      [n, t].forEach(function (e) { e.classList.remove("swap"); void e.offsetWidth; e.classList.add("swap"); });
    }
    // chapter.js 的 setDay() 换天时先叫到这里：换文字、换照片条、换红点，然后镜头才动
    function onDay(d) {
      var changed = d !== day || !hudEl.querySelector(".t").firstChild;
      day = d;
      if (!changed) { layoutStrip(); foot(); return; }   // 窗口大小变了，setDay 会再来一次：照片条先按新宽度排好，再量底下那块有多高
      hideCard(0); roam(false);
      box.classList.toggle("is-day", d > 0); box.classList.toggle("is-all", !d);
      hud(d);
      [].forEach.call(bar.children, function (bt) { bt.classList.toggle("on", (+bt.dataset.day || 0) === d); });
      var on = bar.querySelector(".on"); if (on && narrow()) bar.scrollTo({ left: on.offsetLeft - bar.clientWidth / 2 + on.offsetWidth / 2, behavior: REDUCED ? "auto" : "smooth" });
      if (d) {
        buildStrip(d);
        var nx = DAYS[d];
        nextBtn.innerHTML = nx ? '<span lang="zh-Hans"><em>下一' + unit + '</em> ' + esc(nx.d.zh) + "</span> →" : '<span lang="zh-Hans">回到' + overview + '</span> ↑';
      }
      caption("");
      if (map) { cluster(true); foot(); }
    }
    // 底下那一块有多高：地图取景、署名的位置都要让开它
    function foot() { box.style.setProperty("--foot", (narrow() || singleMap ? 0 : box.clientHeight - (day ? dayEl : idx).offsetTop) + "px"); }

    // ---------- 当天的照片条：宽屏排成一行（放不下就整体缩小），窄屏按原比例排成几行 ----------
    function buildStrip(d) {
      var x = DAYS[d - 1]; stripDay = d;
      strip.textContent = "";
      strip._w = 0;
      strip._tiles = x.photos.map(function (p, i) {
        var a = el("a"), im = new Image();
        a.href = "#d" + d + "-" + (i + 1); a._p = p; a._day = x; a.setAttribute("aria-label", p.cap[1] + " " + p.cap[0]);
        a.style.setProperty("--i", i);
        im.alt = ""; im.decoding = "async"; im.onload = function () { im.classList.add("ok"); };
        a._im = im; a.appendChild(im); strip.appendChild(a); return a;
      });
      layoutStrip();
      strip._tiles.forEach(function (a) { X.setImg(a._im, a._p, a.offsetWidth || 200); });
      strip.classList.remove("swap"); void strip.offsetWidth; strip.classList.add("swap");
    }
    var STRIP_H = 126;
    function layoutStrip() {
      var T = strip._tiles; if (!T || !T.length) return;
      if (narrow()) {
        strip.classList.add("day-tiles"); strip.style.height = "";
        T.forEach(function (a) { a.style.width = a.style.height = ""; a.style.flex = (a._p.w / a._p.h).toFixed(4) + " 1 0%"; a.style.aspectRatio = a._p.w + "/" + a._p.h; });
        X.layoutDay(strip); return;
      }
      if (strip.classList.contains("day-tiles")) { strip.classList.remove("day-tiles"); strip.textContent = ""; T.forEach(function (a) { strip.appendChild(a); }); }
      var g = 6, W = strip.clientWidth, S = T.reduce(function (s, a) { return s + a._p.w / a._p.h; }, 0);
      var h = Math.min(innerHeight < 760 ? 96 : STRIP_H, (W - g * (T.length - 1)) / S);
      T.forEach(function (a) { a.style.flex = "none"; a.style.aspectRatio = ""; a.style.height = h.toFixed(2) + "px"; a.style.width = (h * a._p.w / a._p.h).toFixed(2) + "px"; });
    }
    function tileAt(e) { var a = e.target.closest && e.target.closest("a"); return a && a._p ? a : null; }
    strip.addEventListener("mouseover", function (e) {
      var a = tileAt(e); if (!a) return;
      caption('<span lang="zh-Hans">' + esc(a._p.cap[1]) + '</span><span class="en">' + esc(a._p.cap[0]) + "</span>"); hot(a._p);
    });
    strip.addEventListener("mouseleave", function () { caption(""); hot(null); });

    // ---------- 取景留白 ----------
    function pads(all) {
      var h = mapBox.clientHeight, w = mapBox.clientWidth;
      // 城市短段未必经过所有拍摄地，给路线两端以外的红点多留一点空间。
      if (narrow() && !all && R.cityRoutes) return { paddingTopLeft: [68, 62], paddingBottomRight: [76, 40] };
      if (narrow()) return all ? { paddingTopLeft: [26, 34], paddingBottomRight: [30, 30] } : { paddingTopLeft: [44, 62], paddingBottomRight: [52, 40] };   // 上边 62：让开右上角的"走一遍"
      var short = h < 760;
      return all ? { paddingTopLeft: [Math.max(70, w * 0.06), short ? 128 : 158], paddingBottomRight: [Math.max(90, w * 0.07), idx.offsetHeight + 44] }
                 : { paddingTopLeft: [Math.max(80, w * 0.08), short ? 152 : 178], paddingBottomRight: [Math.max(80, w * 0.08), short ? 190 : 222] };
    }

    // ---------- 红点：放大缩小后重新合并（屏幕上离得近的合成一个圆圈） ----------
    var layer = null, groups = [];
    function photosIn(s) { return day ? s.photos.filter(function (p) { return p.day === day; }) : s.photos; }
    // 一群地方的名字：共同的片区（先小后大）；凑不到一起时写照片最多的那个大片区，加"一带"。
    // 和别的点重名时（札达的两群）换成这一群里照片最多的那个地方的名字
    function nameOf(list, used) {
      if (list.length === 1) return list[0].zh;
      var opts = list[0].area.filter(function (a) { return list.every(function (s) { return s.area.indexOf(a) >= 0; }); });
      if (!opts.length) {
        var big = [], cnt = {};
        list.forEach(function (s) { var a = s.area[s.area.length - 1] || s.zh; if (!cnt[a]) { cnt[a] = 0; big.push(a); } cnt[a] += photosIn(s).length; });
        big.sort(function (a, b) { return cnt[b] - cnt[a]; });
        opts = big.map(function (a) { return a + "一带"; });
      }
      list.forEach(function (s) { if (!s.road) opts.push(s.zh); });
      return opts.filter(function (n) { return used.indexOf(n) < 0; })[0] || opts[0];
    }
    function cluster(fresh) {
      // 隔多近算"挤在一起"：全程时 32 像素，按天看时点少、分细一点，放到最大时只合并叠住的；手机上圆圈小一号，手指也要点得准
      var maxed = map.getZoom() >= map.getMaxZoom() - 0.05, th = maxed ? 12 : narrow() ? 27 : day ? 20 : 32, on = api.drawn() && !introIO;
      var old = layer; layer = L.layerGroup().addTo(map); groups = [];
      if (old) {   // 换天：旧的点淡出去；只是缩放：直接换掉
        if (fresh && !REDUCED) { old.eachLayer(function (m) { var e = m.getElement(); if (e) e.firstChild.classList.remove("on"); }); setTimeout(function () { map.removeLayer(old); }, 420); }
        else map.removeLayer(old);
      }
      spots.map(function (s) { return { s: s, ps: photosIn(s) }; }).filter(function (o) { return o.ps.length; })
        .sort(function (a, b) { return a.s.road - b.s.road || b.ps.length - a.ps.length; })
        .forEach(function (o) {
          var p = map.latLngToContainerPoint([o.s.lat, o.s.lon]);
          var g = groups.filter(function (g) { return g.p.distanceTo(p) < th; })[0];
          if (!g) groups.push(g = { p: p, list: [], photos: [] });
          g.list.push(o.s); g.photos = g.photos.concat(o.ps);
        });
      // 两个带数字的圆圈挨得太近，数字会被盖住：再并成一个
      var tight = narrow() ? 23 : 26;
      for (var again = true; again;) {
        again = false;
        groups.some(function (a, i) {
          if (a.list.length < 2) return false;
          var k = groups.findIndex(function (b, j) { return j > i && b.list.length > 1 && a.p.distanceTo(b.p) < tight; });
          if (k < 0) return false;
          var b = groups.splice(k, 1)[0], big = a.photos.length >= b.photos.length ? a : b;
          a.list = big.list.concat((big === a ? b : a).list); a.photos = a.photos.concat(b.photos); a.p = big.p;
          return (again = true);
        });
      }
      var used = [];
      groups.slice().sort(function (a, b) { return (a.list.length > 1) - (b.list.length > 1) || b.photos.length - a.photos.length; }).forEach(function (g) { g.name = nameOf(g.list, used); used.push(g.name); });
      groups.forEach(function (g, i) {
        var many = g.list.length > 1, s = g.list[0];
        g.many = many; g.road = !many && s.road;
        g.photos.sort(function (a, b) { return a.day - b.day || a.k - b.k; });
        var html = '<div class="sp' + (many ? " many" : "") + (g.road ? " road" : "") + (on ? " on" : "") + '" style="--i:' + (day ? i : 0) + '">' +
          (many ? '<i class="ring">' + g.photos.length + "</i>" : '<i class="pin"></i>') + '<b class="nm" lang="zh-Hans">' + esc(g.name) + "</b></div>";
        var m = g.m = L.marker([s.lat, s.lon], { pane: "spot", keyboard: false, riseOnHover: true, bubblingMouseEvents: false,
          icon: L.divIcon({ className: "sp-icon", html: html, iconSize: [0, 0], iconAnchor: [0, 0] }) }).addTo(layer);
        if (introIO) g.passed = api.passedAt(m.getLatLng());
        m.on("mouseover", function () { if (!TOUCH) showCard(g, 70); });
        m.on("mouseout", function () { if (!TOUCH) hideCard(240); });
        m.on("click", function () { pick(g, maxed); });
      });
      declutter();
    }
    function pick(g, maxed) {
      stopPlay();
      if (TOUCH && cur !== g) { showCard(g, 0); return; }
      if (g.many && !maxed) {   // 圆圈：放大到能分开
        hideCard(0); roam(true);
        var b = L.latLngBounds(g.list.map(function (s) { return [s.lat, s.lon]; }));
        map.flyToBounds(b, { paddingTopLeft: [120, narrow() ? 60 : 170], paddingBottomRight: [140, narrow() ? 60 : 170], maxZoom: Math.min(map.getMaxZoom(), map.getZoom() + 3.6), duration: REDUCED ? 0.01 : 1.5, easeLinearity: 0.2 });
        return;
      }
      location.hash = "#d" + g.photos[0].day + "-" + g.photos[0].k;
    }
    // 地名在右、左、上、下和四个斜角里，挑一个不碰别的点和字、压路线最少的位置；都碰就先收起来，指到那个点时再显示。
    // 路上随手拍的不显示名字。原来的站点（日喀则、狮泉河……）离红点太近的整个藏掉，压到字的只藏名字；底图上的地名被压住的也让开。
    function rel(r, o) { return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top }; }
    function clash(a, list) { return list.some(function (k) { return a.l < k.r && a.r > k.l && a.t < k.b && a.b > k.t; }); }
    var world = null;   // 路线的点，先投影一次存着（0 级的像素坐标），每次只换算比例
    function lineCells(W, H) {   // 路线经过哪些 8×8 的小格
      if (!world) world = R.segments.map(function (s) { return { days: s.days, pts: s.path.map(function (p) { return map.project(p, 0); }) }; });
      var k = Math.pow(2, map.getZoom()), o = map.getPixelBounds().min, cells = {};
      world.forEach(function (s) {
        if (day && s.days.indexOf(day) < 0) return;
        for (var i = 1; i < s.pts.length; i++) {
          var ax = s.pts[i - 1].x * k - o.x, ay = s.pts[i - 1].y * k - o.y, bx = s.pts[i].x * k - o.x, by = s.pts[i].y * k - o.y;
          if (Math.max(ax, bx) < 0 || Math.min(ax, bx) > W || Math.max(ay, by) < 0 || Math.min(ay, by) > H) continue;
          var n = Math.min(400, Math.ceil(Math.hypot(bx - ax, by - ay) / 5)) || 1;
          for (var j = 0; j <= n; j++) cells[((ax + (bx - ax) * j / n) >> 3) + "," + ((ay + (by - ay) * j / n) >> 3)] = 1;
        }
      });
      return function (b) { var c = 0; for (var x = b.l >> 3; x <= b.r >> 3; x++) for (var y = b.t >> 3; y <= b.b >> 3; y++) c += cells[x + "," + y] || 0; return c; };
    }
    function declutter() {
      if (!map) return;
      var o = mapBox.getBoundingClientRect(), W = o.width, H = o.height, kept = [], taken = [], onLine = lineCells(W, H);
      [hudEl.querySelector(".n"), hudEl.querySelector(".t"), sec.querySelector(".atl-tools"), mapBox.querySelector(".leaflet-control-zoom"), mapBox.querySelector(".leaflet-control-attribution")].concat(narrow() ? [] : day ? [capEl, nextBtn, bar].concat(strip._tiles || []) : idx).forEach(function (e) {
        if (e && e.offsetWidth && getComputedStyle(e).visibility !== "hidden") taken.push(rel(e.getBoundingClientRect(), o));
      });
      var names = groups.map(function (g) { return g.name; });
      var items = groups.map(function (g) {
        var p = map.latLngToContainerPoint(g.m.getLatLng()), e = g.m.getElement(), nm = e.querySelector(".nm"), r = e.querySelector("i").offsetWidth / 2 + 2;
        // 短途可能整段藏在照片数下面。只移开数字圈，地点坐标保持不变。
        if (day && g.many) {
          var dx = 0;
          if (onLine({ l: p.x - r, r: p.x + r, t: p.y - r, b: p.y + r })) {
            [28, -28].some(function (shift) {
              var x = p.x + shift, b = { l: x - r, r: x + r, t: p.y - r, b: p.y + r };
              if (b.l < 6 || b.r > W - 6 || onLine(b) || clash(b, taken) || clash(b, kept)) return false;
              if (groups.some(function (other) { return other !== g && map.latLngToContainerPoint(other.m.getLatLng()).distanceTo(L.point(x, p.y)) < 30; })) return false;
              dx = shift; return true;
            });
          }
          g.dx = dx;
          p.x += dx;
        }
        kept.push({ l: p.x - r, r: p.x + r, t: p.y - r, b: p.y + r });
        return { g: g, p: p, nm: nm, sp: e.firstChild, w: nm.offsetWidth, h: nm.offsetHeight, d: parseFloat(getComputedStyle(e.firstChild).getPropertyValue("--d")) };
      });
      // 小位置图优先靠左下，沿两侧寻找不挡行程、控件和拍摄点的空位。
      if (locator) {
        var lw = locator.offsetWidth, lh = locator.offsetHeight, gap = narrow() ? 6 : 20;
        locator.style.visibility = "hidden";
        for (var y = H - lh - gap; y >= gap; y -= 8) {
          if ([gap, W - lw - gap].some(function (x) {
            var b = { l: x - 3, r: x + lw + 3, t: y - 3, b: y + lh + 3 };
            if (clash(b, kept) || clash(b, taken) || onLine(b)) return false;
            taken.push(b);
            locator.style.left = x + "px";
            locator.style.top = y + "px";
            locator.style.visibility = "visible";
            return true;
          })) break;
        }
      }
      var POS = ["r", "l", "t", "b", "rt", "rb", "lt", "lb"];
      items.forEach(function (q) {
        var p = q.p, w = q.w, h = q.h, d = q.d, c = d * 0.62, v = d * 0.3, best = null;
        if (!q.g.road) [[p.x + d, p.y - h / 2], [p.x - d - w, p.y - h / 2], [p.x - w / 2, p.y - d - h + 3], [p.x - w / 2, p.y + d - 3],
          [p.x + c, p.y - v - h], [p.x + c, p.y + v], [p.x - c - w, p.y - v - h], [p.x - c - w, p.y + v]].forEach(function (a, i) {
          if ((q.g.dx > 0 && (i === 1 || i === 6 || i === 7)) || (q.g.dx < 0 && (i === 0 || i === 4 || i === 5))) return;
          var bx = { l: a[0] - 2, r: a[0] + w + 2, t: a[1] + 1, b: a[1] + h - 1 };
          if (bx.l < 6 || bx.r > W - 6 || bx.t < 6 || bx.b > H - 6 || clash(bx, kept) || clash(bx, taken)) return;
          var bad = onLine({ l: bx.l + 2, r: bx.r - 2, t: bx.t + 2, b: bx.b - 2 }) + i * 0.35;
          if (!best || bad < best.bad) best = { bad: bad, bx: bx, k: POS[i] };
        });
        if (best) kept.push(best.bx);
        if (q.g.many && day) {
          q.sp.style.left = q.g.dx + "px";
          q.sp.classList.toggle("lead-left", q.g.dx > 0);
          q.sp.classList.toggle("lead-right", q.g.dx < 0);
        }
        POS.forEach(function (k) { q.sp.classList.remove("n" + k); });
        q.sp.classList.add("n" + (best ? best.k : "r")); q.sp.classList.toggle("off", !best);
      });
      [].forEach.call(mapBox.querySelectorAll(".leaflet-stop-pane .stop-icon"), function (ic) {
        var r = ic.getBoundingClientRect(), x = r.left - o.left, y = r.top - o.top, lb = ic.querySelector(".lbl");
        var same = lb ? names.indexOf(lb.firstChild.textContent.split(/[ ·]/)[0]) : -1;   // 红点已经叫这个名字了：站点不再写一遍
        var near = items.some(function (q, i) { return Math.hypot(q.p.x - x, q.p.y - y) < (i === same ? 150 : q.g.many ? 24 : 16); });
        ic.classList.remove("atl-nolbl"); ic.classList.toggle("atl-off", near);
        if (near || !lb) return;
        var bx = rel(lb.getBoundingClientRect(), o), bad = same >= 0 || clash(bx, kept) || clash(bx, taken) || bx.l < 4 || bx.r > W - 4;
        ic.classList.toggle("atl-nolbl", bad);
        if (!bad && parseFloat(getComputedStyle(lb).opacity) > 0.05) kept.push(bx);
      });
      [].forEach.call(mapBox.querySelectorAll(".geo-label"), function (g) {
        var b = rel(g.getBoundingClientRect(), o);
        var bad = b.l < 4 || b.r > W - 4 || b.t < 4 || b.b > H - 4 || clash(b, kept) || clash(b, taken) || onLine(b);
        g.classList.toggle("atl-hid", !!bad);
        if (!bad) kept.push(b);
      });
    }
    function hot(p) {   // 指着照片条里的某一张：地图上它的位置亮一下
      groups.forEach(function (g) { var e = g.m.getElement(); if (e) e.classList.toggle("hot", !!p && g.photos.indexOf(p) >= 0); });
    }

    // ---------- 浮出来的照片卡片 ----------
    var cur = null, tShow = 0, tHide = 0;
    card.addEventListener("mouseenter", function () { clearTimeout(tHide); });
    card.addEventListener("mouseleave", function () { if (!TOUCH) hideCard(200); });
    card.addEventListener("mouseover", function (e) { var a = tileAt(e), f = card.querySelector(".ac-foot"); if (a && f) f.innerHTML = '<span lang="zh-Hans">' + esc(a._p.cap[1]) + "</span>"; });
    X.bindFly(card);
    card.addEventListener("click", function (e) { if (e.target.closest(".ac-x")) { e.preventDefault(); hideCard(0); } });
    // 照片按原比例排成几行，每行都排满。试 1–8 行，取照片总面积最大、又放得进 maxW × maxH 的那种：
    // 一处只有一两张时照片大，一座城几十张时是一小版印样
    function pack(list, maxW, maxH, rowMax, g, wide) {   // wide：手机上优先排满整个宽度
      var ar = list.map(function (p) { return p.w / p.h; }), n = ar.length, cum = [0], best = null;
      ar.forEach(function (a) { cum.push(cum[cum.length - 1] + a); });
      for (var r = 1; r <= Math.min(n, 8); r++) {
        var mean = cum[n] / r, f = [[0]], from = [[]];   // 分成 r 行，各行的宽度尽量接近
        for (var k = 1; k <= r; k++) {
          f[k] = []; from[k] = [];
          for (var j = k; j <= n; j++) for (var i = k - 1; i < j; i++) {
            if (f[k - 1][i] == null) continue;
            var c = f[k - 1][i] + Math.pow(cum[j] - cum[i] - mean, 2);
            if (f[k][j] == null || c < f[k][j]) { f[k][j] = c; from[k][j] = i; }
          }
        }
        var br = [], e = n, a = 0, b = g * (r - 1), W = maxW;
        for (k = r; k > 0; k--) { br.unshift([from[k][e], e]); e = from[k][e]; }
        br.forEach(function (q) { var S = cum[q[1]] - cum[q[0]], m = q[1] - q[0]; a += 1 / S; b -= g * (m - 1) / S; W = Math.min(W, rowMax * S + g * (m - 1)); });
        W = Math.min(W, (maxH - b) / a);
        var area = W * (a * W + b) * (wide && W < maxW - 1 ? 0.5 : 1);
        if (W > 60 && (!best || area > best.area)) best = { area: area, W: W, br: br, cum: cum };
      }
      return best;
    }
    function fillCard(g, sheetMode) {
      var gap = 4, many = g.photos.length > 16;
      var fit = sheetMode ? pack(g.photos, innerWidth - 32, innerHeight * 0.5, innerHeight * 0.42, gap, true)
                          : pack(g.photos, Math.min(many ? 640 : 560, box.clientWidth - 80), Math.min(many ? 400 : 360, box.clientHeight * 0.44), 280, gap);
      card.style.width = sheetMode ? "" : Math.max(250, Math.ceil(fit.W)) + 38 + "px";
      var ds = []; g.photos.forEach(function (p) { if (ds.indexOf(p.day) < 0) ds.push(p.day); });
      var names = g.many ? g.list.filter(function (s) { return !s.road; }).map(function (s) { return s.zh; }) : [];
      card.innerHTML =
        '<p class="ac-h"><b lang="zh-Hans">' + esc(g.name) + "</b>" + (g.many ? "" : "<em>" + esc(g.list[0].en) + "</em>") + '<button type="button" class="ac-x" aria-label="关闭 Close">×</button></p>' +
        '<p class="ac-k" lang="zh-Hans">第' + ds.map(zhNum).join("、") + unit + " · " + (g.many ? g.list.length + " 处 · " : "") + g.photos.length + " 张</p>" +
        (names.length ? '<p class="ac-n" lang="zh-Hans">' + names.slice(0, 9).map(esc).join(" · ") + (names.length > 9 ? " …" : "") + "</p>" : "") +
        '<div class="ac-ps"></div><p class="ac-foot" lang="zh-Hans">' + (TOUCH ? "点照片看大图" : g.many ? "点照片看大图 · 点圆圈放大分开看" : "点照片看大图") + "</p>";
      var ps = card.querySelector(".ac-ps");
      fit.br.forEach(function (q) {
        var d = el("div", "ac-row"), h = (fit.W - gap * (q[1] - q[0] - 1)) / (fit.cum[q[1]] - fit.cum[q[0]]);
        g.photos.slice(q[0], q[1]).forEach(function (p) {
          var a = el("a"), im = new Image(), w = p.w / p.h * h;
          a.href = "#d" + p.day + "-" + p.k; a._p = p; a._day = DAYS[p.day - 1]; a.style.width = w.toFixed(2) + "px"; a.style.height = h.toFixed(2) + "px"; a.setAttribute("aria-label", p.cap[1]);
          im.alt = ""; im.decoding = "async"; im.onload = function () { im.classList.add("ok"); }; X.setImg(im, p, w); a.appendChild(im); d.appendChild(a);
        });
        ps.appendChild(d);
      });
    }
    function showCard(g, wait) {
      clearTimeout(tHide); clearTimeout(tShow);
      if (cur === g && card.classList.contains("on")) return;
      tShow = setTimeout(function () {
        mark(null); cur = g; mark(g);
        var sm = narrow();
        card.classList.add("snap"); card.classList.remove("on"); card.classList.toggle("bottom", sm); fillCard(g, sm);
        if (!sm) {
          var p = map.latLngToContainerPoint(g.m.getLatLng()), cw = card.offsetWidth, ch = card.offsetHeight, fw = box.clientWidth, fh = box.clientHeight, off = g.many ? 26 : 20;
          p.x += g.dx || 0;
          var left = p.x + off + cw > fw - 14, x = left ? Math.max(14, p.x - off - cw) : p.x + off, y = Math.max(14, Math.min(fh - ch - 14, p.y - ch * 0.4));
          card.style.left = x + "px"; card.style.top = y + "px"; card.style.transformOrigin = (left ? "100% " : "0 ") + (p.y - y) + "px";
        } else { card.style.left = card.style.top = card.style.transformOrigin = ""; }
        void card.offsetWidth; card.classList.remove("snap"); card.classList.add("on");
      }, wait);
    }
    function mark(g) { if (cur && cur.m.getElement()) cur.m.getElement().classList.remove("cur"); if (g && g.m.getElement()) g.m.getElement().classList.add("cur"); }
    function hideCard(wait) { clearTimeout(tShow); clearTimeout(tHide); tHide = setTimeout(function () { card.classList.remove("on"); mark(null); cur = null; }, wait); }

    // ---------- 选一天 / 回到全程 ----------
    function roam(on) {   // 自己拖远、放大过：出现"回到全程 / 回到这一天"，目录先让开
      box.classList.toggle("roamed", on);
      backBtn.hidden = !on; backBtn.innerHTML = '<span lang="zh-Hans">← 回到' + (day ? (C.grouped ? "这一组" : "这一天") : overview) + "</span>";
    }
    function toFrame(instant) { var y = (narrow() ? mapBox : box).getBoundingClientRect().top; if (Math.abs(y) < 4) return; scrollTo({ top: scrollY + y, behavior: instant || REDUCED ? "auto" : "smooth" }); }
    function select(d, o) {
      o = o || {};
      if (singleMap) d = 0;
      if (!o.play) stopPlay();
      endIntro();
      hideCard(0);
      toFrame(o.instant);
      // 日期立即响应，页面对齐与镜头起步并行。
      if (d === day) { roam(false); api.refit(); } else api.setDay(d);
      try { history.replaceState(null, "", location.pathname + location.search + (d ? "#day-" + d : "")); } catch (_) {}
    }
    backBtn.onclick = function () { select(day); };

    // ---------- 走一遍：从第一天一路播到最后一天，动一下就停 ----------
    var playing = false, playT = 0;
    function stopPlay() { if (!playing) return; playing = false; clearTimeout(playT); box.classList.remove("playing"); playBtn.querySelector("span").textContent = "走一遍"; }
    playBtn.onclick = function () {
      if (playing) { stopPlay(); return; }
      var d = day && day < N ? day + 1 : 1;
      playing = true; box.classList.add("playing"); playBtn.querySelector("span").textContent = "停";
      select(d, { play: true });
    };
    function onDrawn(d) {   // 当天的线画完了
      if (map) declutter();
      if (!playing || !d) return;
      clearTimeout(playT);
      playT = setTimeout(function () { if (!playing) return; if (d < N) select(d + 1, { play: true }); else { stopPlay(); select(0); } }, 2600);
    }
    box.addEventListener("pointerdown", function (e) { if (!e.target.closest(".atl-play")) stopPlay(); });

    // 一个时钟走完全程。离屏暂停，回到视野不补跳。
    var introIO, raf = 0, visible = false, prepared = false, elapsed = 0, last = null;
    function syncIntro() {
      var run = introIO && prepared && visible && !document.hidden;
      if (run && !raf) raf = requestAnimationFrame(stepIntro);
      if (!run) { cancelAnimationFrame(raf); raf = 0; last = null; }
    }
    function endIntro() {
      if (!introIO) return;
      introIO.disconnect(); introIO = null;
      document.removeEventListener("visibilitychange", syncIntro);
      syncIntro();
      api.intro(null);
      groups.forEach(function (g) { g.m.getElement().firstChild.classList.add("on"); });
    }
    function stepIntro(now) {
      if (last != null) elapsed += Math.min(50, now - last);
      last = now;
      var progress = elapsed / 4500;
      if (progress >= 1) return endIntro();
      api.intro(progress);
      groups.forEach(function (g) {
        if (g.passed <= progress) { g.m.getElement().firstChild.classList.add("on"); g.passed = Infinity; }
      });
      raf = requestAnimationFrame(stepIntro);
    }

    // ---------- 地图建好以后（chapter.js 调用） ----------
    function ready(mapApi) {
      api = mapApi; map = api.map;
      map.createPane("spot"); map.getPane("spot").style.zIndex = 660;
      var hashDay = /^#d/.test(location.hash);
      if (routes && !REDUCED && !hashDay && "IntersectionObserver" in window) {
        api.intro(0);
        api.baseReady.then(function () { prepared = true; syncIntro(); });
        document.addEventListener("visibilitychange", syncIntro);
        introIO = new IntersectionObserver(function (entries) {
          visible = entries[entries.length - 1].intersectionRatio >= 0.45;
          syncIntro();
        }, { threshold: 0.45 });
        introIO.observe(mapBox);
      }
      foot(); api.refit(true); cluster();
      var lastZ = map.getZoom();
      map.on("zoomstart", function () { endIntro(); box.classList.add("zooming"); hideCard(0); });
      map.on("zoomend", function () { box.classList.remove("zooming"); });
      map.on("moveend", function () { if (Math.abs(map.getZoom() - lastZ) > 0.01) { lastZ = map.getZoom(); cluster(); } else declutter(); });
      map.on("dragstart", function () { endIntro(); hideCard(0); stopPlay(); });
      map.on("dragend", function () { roam(true); });
      map.on("click", function () { if (TOUCH) hideCard(0); });
      ["zoomIn", "zoomOut", "setZoomAround"].forEach(function (k) { var f = map[k]; map[k] = function () { stopPlay(); roam(true); return f.apply(map, arguments); }; });
      // 手机、平板：单指照常滚页面，双指缩放和移动地图
      if (TOUCH) { map.touchZoom.enable(); mapBox.addEventListener("touchmove", function (e) { if (e.touches.length > 1 && !box.classList.contains("roamed")) { stopPlay(); roam(true); } }, { passive: true }); }
      // 触控板双指张合（或按住 ⌘ / Ctrl 滚动）：以指针为中心缩放；普通滚动照常滚页面
      mapBox.addEventListener("wheel", function (e) {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault(); begin();
        var dy = Math.max(-30, Math.min(30, e.deltaY * (e.deltaMode === 1 ? 16 : 1)));   // 鼠标滚轮一格是 120，别一下放太大
        api.pinch(api.pinchZoom() - dy * 0.012, map.mouseEventToContainerPoint(e));
      }, { passive: false });
      var gz = 0;   // Safari 的触控板手势是另一套事件
      mapBox.addEventListener("gesturestart", function (e) { if (TOUCH) return; e.preventDefault(); begin(); gz = map.getZoom(); });
      mapBox.addEventListener("gesturechange", function (e) { if (TOUCH) return; e.preventDefault(); api.pinch(gz + Math.log(e.scale) / Math.LN2, map.mouseEventToContainerPoint(e)); });
      function begin() { if (!box.classList.contains("roamed")) { endIntro(); stopPlay(); roam(true); } hideCard(0); }

      addEventListener("hashchange", function () { hideCard(0); });   // 点照片进看图页时收起卡片
      document.addEventListener("pointerdown", function (e) { if (cur && narrow() && !e.target.closest(".atl-card, .sp-icon")) hideCard(0); });
      // 地图在眼前时：← → 换天，Esc 回到全程
      addEventListener("keydown", function (e) {
        if (e.metaKey || e.ctrlKey || e.altKey || document.body.classList.contains("lock") || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) return;
        var r = box.getBoundingClientRect();
        if (r.bottom < innerHeight * 0.5 || r.top > innerHeight * 0.5) return;
        if (e.key === "ArrowRight" && !singleMap && day < N) { e.preventDefault(); select(day + 1); }
        else if (e.key === "ArrowLeft" && day) { e.preventDefault(); select(day - 1); }
        else if (e.key === "Escape") { if (cur) hideCard(0); else if (document.querySelector(".lens.on")) return; else if (day || box.classList.contains("roamed")) select(0); }
      });
      if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { if (!es[es.length - 1].isIntersecting) stopPlay(); }, { threshold: 0.15 }).observe(box);
      if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { foot(); declutter(); });   // 字体换上后字宽会变
      addEventListener("resize", foot);
    }

    return {
      ready: ready, onDay: onDay, onDrawn: onDrawn, pads: pads, select: select, strip: strip,
      // 初次定位和窗口重排也会触发 finishDraw。开场期间圆点只由 stepIntro 点亮。
      marks: function () { return introIO ? [] : groups.map(function (g) { return { m: g.m, lit: true, shown: !g.m.getElement() || g.m.getElement().firstChild.classList.contains("on"), at: 0 }; }); },
      day: function () { return day; },
      show: function (d) { select(d, { instant: true }); }
    };
  };
})();
