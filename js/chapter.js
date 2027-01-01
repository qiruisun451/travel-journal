/* 章节页（深色框架）。版式由 <body> 上的两个开关决定，改一个词就能换回去：
     data-layout="map"    封面 → 大地图（按地点 / 按天看）→ 全部照片 → 下一章   ← 2026.12.16 起用这个，大地图在 js/atlas.js
     data-layout="days"   封面 → 全部照片 → 路线与每一天（右边地图跟着走，一天一天往下滚）→ 下一章
     data-cover="plate"   图版封面：照片像挂在墙上的一幅，标题压在下沿，旁边是导语、数字和小路线图
     data-cover="full"    整屏照片封面
   点照片进看图页，两种版式共用。页面先载入 data/chapters.js、data/<章节>-photos.js、data/<章节>.js、Leaflet、
   data/<章节>-map.js、data/<章节>-places.js 和 js/atlas.js，最后载入本文件。首页用 js/site.js。 */
(function () {
  function boot() {
    var C = window.CHAPTER, P = window.PHOTOS || {}, CAP = window.CAPTIONS || {}, M = window.CHAPTER_MAP, CH = window.CHAPTERS || [];
    if (!C) { document.body.innerHTML = '<p style="padding:40px">没有找到这一章的数据</p>'; return; }
    var ZH = "〇一二三四五六七八九十";
    function zhNum(n) { return n <= 10 ? ZH[n] : n < 20 ? "十" + ZH[n - 10] : ZH[Math.floor(n / 10)] + "十" + (n % 10 ? ZH[n % 10] : ""); }
    function roman(n) { var s = ""; [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]].forEach(function (m) { while (n >= m[0]) { s += m[1]; n -= m[0]; } }); return s; }
    function pad(n) { return String(n).padStart(2, "0"); }
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
    function $(id) { return document.getElementById(id); }
    var WK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"], WKE = [];
    function weekday(s) { var m = String(s).split("."); var d = new Date(+m[0], +m[1] - 1, +m[2]); return isNaN(d) ? ["", ""] : [WK[d.getDay()], WKE[d.getDay()]]; }
    var REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var NARROW = matchMedia("(max-width: 900px)").matches;
    var chapterName = String(C.zh).split(" · ")[0];
    var REGION = M && M.regions[Object.keys(M.regions)[0]];
    var PHOTO_ONLY = C.mapMode === "none" || !REGION || !window.L;
    var unitZh = C.grouped ? "组" : "日", unitEn = C.grouped ? "Set" : "Day";
    var ATLAS = !PHOTO_ONLY && document.body.dataset.layout === "map" && !!window.Atlas, atlas = null;
    if (!ATLAS) document.body.dataset.layout = "days";   // 缺地图数据时退回旧版，样式跟着走
    // 下一章：按章节目录的顺序取下一个，最后一章接回第一章
    var at = CH.findIndex(function (c) { return c.id === C.id; });
    var other = CH.length > 1 ? CH[(at + 1) % CH.length] : null;
    if (other && !other.href) other.href = other.id + ".html";

    // 每天的照片；中文说明里的句号换成间隔号
    function zhDots(c) { return [c[0], String(c[1] || "").replace(/。\s*$/, "").replace(/\s*。\s*/g, " · ")]; }
    // 一张照片的几种大小：src 是最大的那份（长边 1800），set 是给浏览器自己挑的清单（480 / 1000 / 1800），
    // low 是最小的一份（大图没到之前先垫着），jpg 给打不开 AVIF 的老浏览器
    function photo(key, day, k, cap) {
      var m = P[key], stem = "photos/" + key.replace(/\.jpg$/, ""), long = Math.max(m[0], m[1]), small = (window.PHOTO_SMALL || {})[C.id] || [];
      var src = stem + (m[2] === "avif" ? ".avif" : ".jpg");
      var set = small.map(function (e) { return stem + "-" + e + ".avif " + Math.round(m[0] * e / long) + "w"; });
      return { key: key, day: day, src: src, jpg: stem + ".jpg", low: small.length ? stem + "-" + small[0] + ".avif" : src, set: set.concat(src + " " + m[0] + "w").join(", "), w: m[0], h: m[1], k: k, cap: cap };
    }
    // 给 <img> 装上照片；w = 在屏幕上大概显示多宽，浏览器按屏幕清晰度挑一份够用的
    // 同一张照片在缩图和灯箱共用一条 sRGB 曲线，原始导出不变。
    var tones = new Map();
    if (window.PRINTS) {
      var original = document.createElement("button");
      original.type = "button";
      original.className = "print-toggle";
      original.textContent = "原构图 · Original";
      original.setAttribute("aria-pressed", "false");
      original.onclick = function () {
        var active = document.body.classList.toggle("original-print");
        original.setAttribute("aria-pressed", String(active));
        original.textContent = active ? "恢复调整 · Edited" : "原构图 · Original";
      };
      $("sheet").querySelector("header").after(original);
    }
    function applyPrint(img, spec) {
      img.classList.add("print");
      var curve = spec[0], frame = spec[1];
      if (!tones.has(curve)) {
        var id = "tone-" + tones.size;
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.style.cssText = "position:absolute;width:0;height:0";
        svg.setAttribute("aria-hidden", "true");
        svg.innerHTML = '<defs><filter id="' + id + '" color-interpolation-filters="sRGB"><feComponentTransfer>' +
          ["R", "G", "B"].map(function (ch) { return '<feFunc' + ch + ' type="table" tableValues="' + curve + '"/>'; }).join("") +
          '</feComponentTransfer></filter></defs>';
        document.body.appendChild(svg);
        tones.set(curve, id);
      }
      img.style.filter = "url(#" + tones.get(curve) + ")";
      img.style.rotate = frame.length ? frame[0] + "deg" : "";
      img.style.scale = frame.length ? String(frame[1]) : "";
      img.style.translate = frame.length ? frame[2] + "% " + frame[3] + "%" : "";
      img.style.objectViewBox = spec[2] ? "inset(" + spec[2] + ")" : "";
      if (spec[2]) img.style.objectFit = "cover";
    }
    function setImg(img, p, w) {
      if (window.PRINTS && window.PRINTS[p.key]) applyPrint(img, window.PRINTS[p.key]);
      img.onerror = function () { img.onerror = null; img.removeAttribute("srcset"); img.src = p.jpg; };
      img.sizes = Math.max(1, Math.ceil(w)) + "px"; img.srcset = p.set; img.src = p.src;
    }
    var DAYS = C.days.map(function (d, i) {
      var n = i + 1, list = [];
      for (var k = 1; k < 40; k++) {
        var key = C.id + "/" + pad(n) + "-" + k + ".jpg";
        if (!P[key]) break;
        var c = CAP[key] || [];
        list.push(photo(key, n, k, zhDots([c[0] || d.en, c[1] || d.zh])));   // 还没写说明的照片，先用当天的标题
      }
      return { n: n, d: d, photos: list };
    });
    var total = DAYS.reduce(function (s, x) { return s + x.photos.length; }, 0);

    // ---------- 封面 ----------
    var cs = C.coverShot && DAYS[C.coverShot.day - 1] ? DAYS[C.coverShot.day - 1].photos[C.coverShot.shot - 1] : null;
    cs = cs || (DAYS.filter(function (x) { return x.photos.length; })[0] || { photos: [] }).photos[0];
    var ci = $("cover-img"), cover = $("top"); ci.onload = function () { cover.classList.add("loaded"); };
    cover.style.setProperty("--title-length", Array.from(chapterName).length);
    if (document.body.dataset.cover === "plate") plateCover();
    if (C.panorama) {
      ci.style.objectPosition = "left center";
      ci.fetchPriority = "high";
      ci.src = C.panorama;
      ci.alt = "采尔马特 · 马特洪峰";
      var link = document.createElement("a");
      link.href = "swiss-panorama.html";
      link.className = "cv-cap";
      link.textContent = "查看全景 · Panorama ↗";
      ci.parentNode.appendChild(link);
    } else if (cs) {
      ci.parentNode.style.setProperty("--low", 'url("' + new URL(cs.low, location.href).href + '")');   // 大图没到之前先垫一张模糊的小图
      ci.fetchPriority = "high"; setImg(ci, cs, frameWidth(ci, cs));
    }
    function frameWidth(img, p) {
      return Math.max(img.clientWidth, img.clientHeight * p.w / p.h) || innerWidth;
    }
    // 拼版的副图随精选照片一起重排。主图始终为 0，负号在前，正号在后。
    function openingFrames(plate) {
      var frames = [{ p: cs, order: 0 }];
      (C.highlights || []).forEach(function (h) {
        var day = DAYS[h.day - 1], p = day && day.photos[h.shot - 1];
        if (h.panel && p && frames.length < 3 && !frames.some(function (f) { return f.p === p; }))
          frames.push({ p: p, order: h.panel });
      });
      var series = frames.length > 1;
      if (series) cover.dataset.opening = frames.length === 2 ? "pair" : "trio";
      else if (C.opening) cover.dataset.opening = C.opening;
      if (cs.h > cs.w) cover.classList.add("portrait");
      if (series && frames.some(function (f) { return f.p.h > f.p.w; })) cover.classList.add("mixed");
      cover.style.setProperty("--image-ratio", cs.w / cs.h);
      frames.sort(function (a, b) { return a.order - b.order; });
      var acrossMonths = new Set(frames.map(function (f) {
        return (DAYS[f.p.day - 1].d.date || "").slice(0, 7);
      })).size > 1;
      frames.forEach(function (f) {
        var p = f.p, a = document.createElement("a"), img = p === cs ? ci : new Image();
        p.onCover = true;
        a.className = "cv-frame"; a.href = "#d" + p.day + "-" + p.k;
        a.setAttribute("aria-label", p.cap[1] + " " + p.cap[0]);
        a.style.setProperty("--ratio", p.w / p.h);
        a.addEventListener("click", function () { originBox = plate; flyFrom = null; });
        a.appendChild(img); plate.appendChild(a);
        var cap = document.createElement("span");
        cap.className = series ? "cv-place" : "cv-cap"; cap.lang = "zh-Hans";
        var month = acrossMonths ? (DAYS[p.day - 1].d.date || "").slice(0, 7) + " · " : "";
        cap.textContent = series ? month + p.cap[1].split(" · ").pop() : p.cap[1];
        a.appendChild(cap);
        if (p !== cs) {
          img.alt = ""; img.decoding = "async";
          img.onload = function () { img.classList.add("ready"); };
          f.img = img;
        }
      });
      frames.forEach(function (f) { if (f.img) setImg(f.img, f.p, frameWidth(f.img, f.p)); });
    }
    // 图版封面：照片收进一块图版，下面一排是 标题 | 导语 | 数字 | 小路线图
    function plateCover() {
      var plate = document.createElement("div"), txt = cover.querySelector(".cover-text"); plate.className = "cv-plate";
      cover.insertBefore(plate, cover.firstChild);
      if (cs && !C.panorama) openingFrames(plate); else plate.appendChild(ci);
      var svg = !PHOTO_ONLY && window.MiniRoute && window.MiniRoute(REGION, esc);
      if (!svg) return;
      var a = document.createElement("a"); a.className = "cv-mini"; a.href = ATLAS ? "#atl" : "#route";
      a.innerHTML = svg + '<span class="go"><span lang="zh-Hans">看地图</span> The map ↓</span>';
      txt.appendChild(a);
      a.addEventListener("click", function (e) { var t = document.querySelector(a.hash); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" }); } });
    }
    var volumes = Array.from(new Set(CH.map(function (c) { return c.collection || c.id; })));
    var num = volumes.indexOf((CH[at] || {}).collection || C.id) + 1 || C.number || 1, zhSub = String(C.zh).split(" · ")[1];
    $("cv-eyebrow").innerHTML = '<span lang="zh-Hans">第' + zhNum(num) + "章</span> · Chapter " + roman(num);
    var collection = CH[at] && CH[at].collection;
    if (collection) {
      var siblings = CH.filter(function (c) { return c.collection === collection; });
      var label = collection === "china" ? "国内篇 · China" : "英格兰 · England";
      $("cv-eyebrow").innerHTML = '<a href="index.html#' + collection + '">' + label + ' / ' + pad(siblings.indexOf(CH[at]) + 1) + '</a>';
    }
    $("cv-zh").textContent = chapterName; $("cv-en").textContent = C.en;
    $("cv-dates").innerHTML = (zhSub ? '<span lang="zh-Hans">' + esc(zhSub) + "</span> · " : "") + esc(C.dates);
    $("cv-intro").innerHTML = '<span lang="zh-Hans">' + esc(C.introZh) + '</span><span class="en">' + esc(C.introEn) + "</span>";
    $("cv-stats").innerHTML = (C.stats || []).map(function (s) { return "<li><b>" + esc(s[0]) + '</b><span><span lang="zh-Hans">' + esc(s[2]) + "</span> " + esc(s[1]) + "</span></li>"; }).join("");

    // ---------- 照片块（每天一组 + 全部照片，同一套） ----------
    function makeTile(x, p, i, dayno) {
      var ar = (p.w / p.h).toFixed(4), a = document.createElement("a");
      a.href = "#d" + x.n + "-" + (i + 1);
      a.style.flex = ar + " 1 calc(var(--rh) * " + ar + ")"; a.style.aspectRatio = p.w + "/" + p.h;
      a.setAttribute("aria-label", p.cap[1] + " " + p.cap[0]);
      a._day = x; a._p = p;
      var img = new Image(); img.alt = ""; img.loading = "lazy"; img.decoding = "async";
      img.onload = function () { img.classList.add("ok"); };
      setImg(img, p, 240); a._im = img; a.appendChild(img);   // 240 只是先占着，排好版后按实际宽度改
      if (dayno && DAYS.length > 1 && i === 0) { var dn = document.createElement("span"); dn.className = "dayno"; dn.textContent = x.n; a.appendChild(dn); }
      return a;
    }

    // ---------- 02 开头（整宽）：一行地名顺序 + 全程大地图 + 行程一览；右边钉住的地图从第一天开始 ----------
    // 2026.12.04 用户：信息太多要精简——日期、公里数、英文地名串都去掉；地图放大、地名只留一行
    var daycol = $("daycol"), dayBoxes = [];
    function chain(t) { return String(t || "").split(/\s+—\s+/).map(esc).join('&nbsp;<span class="dash">—</span> '); }
    function itinerary() {
      var ol = document.createElement("ol"); ol.className = "itin"; ol.setAttribute("aria-label", "Itinerary 行程一览");
      DAYS.forEach(function (x) {
        var d = x.d, li = document.createElement("li"), a = document.createElement("a");
        a.href = "#day-" + x.n; a.title = d.en;
        a.innerHTML = '<span class="n">' + pad(x.n) + '</span><span class="t" lang="zh-Hans">' + esc(String(d.zh).replace(/：/g, " · ")) + "</span>";
        a.addEventListener("click", function (e) { e.preventDefault(); jumpTo(x.n); });
        a.addEventListener("mouseenter", function () { var api = introApi || mapApi; if (api && api.hover) api.hover(x.n, true); });
        a.addEventListener("mouseleave", function () { var api = introApi || mapApi; if (api && api.hover) api.hover(x.n, false); });
        li.appendChild(a); ol.appendChild(li);
      });
      return ol;
    }
    function tileSizes(tiles) { tiles.forEach(function (t) { var w = t.offsetWidth; if (w && t._im) t._im.sizes = Math.ceil(w) + "px"; }); }
    var distanceStat = (C.stats || []).find(function (s) { return /^km\b/i.test(s[1]); });
    var groupedSheet = PHOTO_ONLY || (ATLAS && !REGION.segments.length && (DAYS.length <= 2 || C.cityAlbum));
    if (ATLAS) {   // 大地图：把 #map 和日期条搬过去，#journey 那一节拿掉
      atlas = window.Atlas({ C: C, DAYS: DAYS, R: REGION, esc: esc, pad: pad, zhNum: zhNum, weekday: weekday, REDUCED: REDUCED,
        setImg: setImg, itinerary: itinerary, bindTiles: bindTiles, layoutDay: layoutDay,
        bindFly: function (b) { b.addEventListener("click", function (e) { var a = e.target.closest("a"); if (!a || !a._p) return; flyFrom = e.metaKey || e.ctrlKey || e.shiftKey ? null : srcOf(a); originBox = b; }); } });
    } else if (PHOTO_ONLY) $("journey").remove();
    else daysColumn();

    // 短章在印样中直接按组阅读，单日地点图也用大一些的照片。
    if (groupedSheet) {
      var sheet = $("sheet");
      DAYS.forEach(function (x) {
        var group = document.createElement("article");
        if (!ATLAS) group.id = "day-" + x.n;
        if (DAYS.length > 1) {
          group.className = "day" + (x.photos.length === 1 ? " solo" : "");
          group.innerHTML = '<header class="day-head"><span class="num">' + pad(x.n) +
            '</span><span class="meta">' + esc(x.d.date) + '</span></header><h2><span lang="zh-Hans">' +
            glue(esc(x.d.zh)) + '</span><span class="en">' + glue(esc(x.d.en)) + '</span></h2>' +
            (x.d.noteZh ? '<p class="note" lang="zh-Hans">' + esc(x.d.noteZh) + '</p>' : '');
        }
        if (x.photos.length) group.appendChild(dayGrid(x, false));
        sheet.appendChild(group);
      });
    }
    function dayGrid(x, tap) {
      var box = document.createElement("div"); box.className = "tiles day-tiles";
      box._tiles = x.photos.map(function (p, i) {
        var t = makeTile(x, p, i); t.style.flex = (p.w / p.h).toFixed(4) + " 1 0%"; return t;
      });
      bindTiles(box, tap); dayBoxes.push(box);
      return box;
    }
    function daysColumn() {
    var BIG = !!(M && window.L) && !NARROW;   // 窄屏不放大地图：上面钉住的那张已经是整宽
    var intro = document.createElement("div");
    intro.className = "step route-intro"; intro.id = "route"; intro.dataset.day = 0;
    intro.innerHTML =
      '<header class="sec-head"><span class="no">02</span><span class="t"><span lang="zh-Hans">路线与每一天</span><span class="en">The route, day by day</span></span><span class="r"><span lang="zh-Hans">' + DAYS.length + " 天</span>" + (distanceStat ? " · " + esc(distanceStat[0]) + " km" : "") + "</span></header>" +
      (C.routeZh ? '<p class="route-line" lang="zh-Hans" title="' + esc(C.routeEn) + '">' + chain(C.routeZh) + "</p>" : "") +
      (BIG ? '<div class="bigmap"><div id="map0" class="loading" role="img" aria-label="Route overview 全程路线"></div></div>' : "");
    intro.appendChild(itinerary());
    $("journey").insertBefore(intro, $("journey").firstChild);

    DAYS.forEach(function (x) {
      var d = x.d, w = weekday(d.date);
      var art = document.createElement("article");
      art.className = "step day"; art.id = "day-" + x.n; art.dataset.day = x.n;
      art.innerHTML =
        '<header class="day-head"><span class="num">' + pad(x.n) + '</span><span class="meta"><span lang="zh-Hans">第' + zhNum(x.n) + "日 · " + w[0] + "</span> · " + esc(d.date) + "</span></header>" +
        '<h2><span lang="zh-Hans">' + esc(d.zh) + '</span><span class="en">' + esc(d.en) + "</span></h2>" +
        (d.noteZh ? '<p class="note" lang="zh-Hans">' + esc(d.noteZh) + "</p>" : "");
      if (x.photos.length) {
        art.appendChild(dayGrid(x, true));
        var foot = document.createElement("p"); foot.className = "day-foot";
        foot.innerHTML = '<a href="#d' + x.n + '"><span lang="zh-Hans">翻看这一天 · ' + zhNum(x.photos.length) + '张</span><span class="en">View the day</span> →</a>';
        art.appendChild(foot);
      }
      daycol.appendChild(art);
    });
    }

    // ---------- 每天的照片：按原比例、不裁切，每一行（包括最后一行）都排满栏宽 ----------
    // 断行用动态规划挑：一行的高度 = 栏宽 ÷ 这一行宽高比之和，挑"每行都接近目标行高"的切法（目标 ≈ 栏宽 × 0.29），
    // 同一天里各行高矮相近。行本身是 flex（宽度按宽高比分配），不用脚本算像素宽，栏宽带小数也不会把一张挤到下一行。
    function rowBreaks(ar, W, T, g) {
      var n = ar.length, f = [0], from = [0];
      for (var j = 1; j <= n; j++) {
        f[j] = Infinity;
        for (var i = j - 1, S = 0; i >= 0; i--) {
          S += ar[i];
          var h = (W - g * (j - i - 1)) / S, c = Math.pow(Math.log(h / T), 2);
          if (h > T * 1.6) c += 8 * Math.pow(Math.log(h / (T * 1.6)), 2);    // 太高：一行只放一两张、放得很大
          if (h < T * 0.75) c += 4 * Math.pow(Math.log(T * 0.75 / h), 2);    // 太矮：一行塞太多张
          if (f[i] + c < f[j]) { f[j] = f[i] + c; from[j] = i; }
        }
      }
      var out = [];
      for (var k = n; k > 0; k = from[k]) out.unshift([from[k], k]);
      return out;
    }
    function layoutDay(box) {
      var W = box.getBoundingClientRect().width;
      if (!W || box._w === Math.round(W * 2)) return;
      box._w = Math.round(W * 2);
      var g = parseFloat(getComputedStyle(box).rowGap) || 6, T = Math.max(96, Math.min(200, W * 0.29));
      if (box.parentElement && box.parentElement.classList.contains("solo")) T = Math.min(360, W * 0.5);
      var tiles = box._tiles, ar = tiles.map(function (t) { return t._p.w / t._p.h; }), frag = document.createDocumentFragment();
      rowBreaks(ar, W, T, g).forEach(function (r) {
        var row = document.createElement("div"), S = 0, m = r[1] - r[0];
        row.className = "trow";
        for (var k = r[0]; k < r[1]; k++) { S += ar[k]; row.appendChild(tiles[k]); }
        // 只有一两张、怎么排都会很大的那天：不超过 1.75 倍目标行高，靠左
        if ((W - g * (m - 1)) / S > T * 1.75) row.style.maxWidth = Math.floor(T * 1.75 * S + g * (m - 1)) + "px";
        frag.appendChild(row);
      });
      box.textContent = ""; box.appendChild(frag);
      tileSizes(tiles);
    }
    dayBoxes.forEach(layoutDay);
    if ("ResizeObserver" in window) { var rowRO = new ResizeObserver(function (es) { es.forEach(function (e) { layoutDay(e.target); }); }); dayBoxes.forEach(function (b) { rowRO.observe(b); }); }

    // ---------- 全部照片 ----------
    var grid = $("sheet-grid");
    if (groupedSheet) grid.remove();
    else {
      DAYS.forEach(function (x) { x.photos.forEach(function (p, i) { grid.appendChild(makeTile(x, p, i, true)); }); });
      bindTiles(grid);
    }
    $("sheet-count").textContent = total;
    // 全部照片一屏放下：按屏幕高度反推行高（排满一行的排法，总高度约和行高的平方成正比），量几次收敛
    var SG = 4;   // 印样的缝，跟着 CSS 走
    function fitSheet() { if (!grid.childElementCount) return; SG = parseFloat(getComputedStyle(grid).columnGap) || 4; fitSheetRows(); tileSizes(sheetTiles); }
    function fitSheetRows() {
      // 印样一屏放下：二分找"放得下的最大行高"。行数是整数跳的，所以底边只留 28px 呼吸，
      // 这一块的高度跟内容走（不再撑满 100svh），下一节的分隔线紧跟着露出来。
      unMosaic();
      if (innerWidth <= 760) { grid.style.removeProperty("--rh"); return; }
      var sec = $("sheet"), cs = getComputedStyle(sec);
      var base = innerHeight - parseFloat(cs.paddingTop) - sec.querySelector(".sec-head").offsetHeight - parseFloat(getComputedStyle(grid).marginTop) - 28;
      if (base < 200) return;
      var W = grid.clientWidth;
      function lastFill() {
        var t = grid.children, y = t[t.length - 1].offsetTop, w = 0;
        for (var i = t.length - 1; i >= 0 && t[i].offsetTop === y; i--) w += t[i].offsetWidth + SG;
        return w / W;
      }
      function fitTo(avail) {
        grid.classList.remove("flush");
        var lo = 46, hi = 220;
        for (var k = 0; k < 14; k++) {
          var m = (lo + hi) / 2;
          grid.style.setProperty("--rh", m + "px");
          if (!grid.offsetHeight) return 0;
          if (grid.offsetHeight <= avail) lo = m; else hi = m;
        }
        // 最后一行别只剩一两张：往小里退，找第一个"末行至少三分之一满"的行高；末行快满了就干脆撑齐，排成一整块
        var best = lo;
        for (var r = lo; r >= lo * 0.8; r -= 0.4) {
          grid.style.setProperty("--rh", r.toFixed(1) + "px");
          if (grid.offsetHeight <= avail && lastFill() >= 0.35) { best = r; break; }
        }
        grid.style.setProperty("--rh", best.toFixed(1) + "px");
        if (lastFill() >= 0.85) {
          grid.classList.add("flush");
          if (grid.offsetHeight > avail) grid.classList.remove("flush");
        }
        return best;
      }
      if (MOSAIC) {
        // 几乎全是横拍：二分找两屏内放得下的最大基准行高（上限一排约 7 张横图）
        grid.classList.add("mosaic");
        var avail = base + innerHeight, lo = 70, hi = Math.min(200, W / 9.5);
        for (var k = 0; k < 16; k++) { var m = (lo + hi) / 2; if (mosaic(W, m, false) <= avail) lo = m; else hi = m; }
        grid.style.height = mosaic(W, lo, true) + "px";
        return;
      }
      // 屏幕矮、一屏里行高不足 80px 时放宽到两屏
      for (var screens = 1; screens <= 3; screens++) if (fitTo(base + (screens - 1) * innerHeight) >= 80) break;
    }

    // 照片墙两种排法：
    // · 竖拍多的（日本）：等高行、两端对齐，一屏放下——竖图自然把格子打散，好看。
    // · 几乎全是横拍的（西藏 105 张，竖拍不到两成）：等高行只会排成一张"表格"。
    //   改成"两行小图、一块大图"交替：大图是一张横图，占两行高，旁边两行小图，左右轮换；
    //   仍按时间顺序往下读，允许排到两屏（2026.12.04 用户："我不介意它长一点"）。
    var sheetTiles = [].slice.call(grid.children);
    // 放大的照片相隔至少 20 张，免得前一块把下一块的主图当小图排掉。
    var BIG = [];
    // 印样优先放大开篇没出现过的精选，避免两次强调同一幅。
    var featured = [], repeated = [];
    (C.coverShot ? [C.coverShot] : []).concat(C.highlights || []).forEach(function (h) {
      var x = DAYS[h.day - 1], p = x && x.photos[h.shot - 1];
      if (p) (p.onCover ? repeated : featured).push(p);
    });
    featured.concat(repeated).forEach(function (p) {
      var i = sheetTiles.findIndex(function (t) { return t._p === p; });
      if (i < 0 || BIG.some(function (b) { return Math.abs(b.i - i) < 20; })) return;
      BIG.push({ i: i, p: p });
    });
    BIG = BIG.map(function (b) { return b.p; });
    var MOSAIC = sheetTiles.length > 0 && sheetTiles.filter(function (t) { return t._p.w < t._p.h; }).length / sheetTiles.length < 0.25;
    function unMosaic() {
      grid.classList.remove("mosaic"); grid.style.removeProperty("height");
      sheetTiles.forEach(function (t) { ["left", "top", "width", "height"].forEach(function (k) { t.style.removeProperty(k); }); });
    }
    // 排一遍，返回总高度；place 为真时把位置写到格子上
    function mosaic(W, h, place) {
      var g = SG, Q = sheetTiles.slice(), y = 0, blk = 0, side = 0;
      function ar(t) { return t._p.w / t._p.h; }
      function put(t, x, yy, w, hh) { if (place) { var s = t.style; s.left = x + "px"; s.top = yy + "px"; s.width = w + "px"; s.height = hh + "px"; } }
      // 从 list[start] 起取一行，排满 width：返回 [张数, 行高, 是否排满]
      function takeRow(list, start, width, hh) {
        var sum = 0, k = 0;
        while (start + k < list.length) { sum += ar(list[start + k]); k++; if (sum * hh + (k - 1) * g >= width) break; }
        if (sum * hh + (k - 1) * g < width) return [k, hh, false, sum];
        var hk = (width - (k - 1) * g) / sum;              // k 张：行高被压低一点
        if (k > 1) {                                        // k-1 张：行高被撑高一点，取离目标近的
          var s1 = sum - ar(list[start + k - 1]), hk1 = (width - (k - 2) * g) / s1;
          if (Math.abs(hk1 - hh) < Math.abs(hk - hh)) return [k - 1, hk1, true, s1];
        }
        return [k, hk, true, sum];
      }
      function layRow(list, start, k, x, yy, hh) { for (var j = 0; j < k; j++) { var t = list[start + j], w = ar(t) * hh; put(t, x, yy, w, hh); x += w + g; } }
      // 后面没有大图了：剩下的整体分行，让每一行（包括最后一行）都排满、行高又最接近 h
      function evenRows(list) {
        var n = list.length, best = [0], cut = [0];
        for (var e = 1; e <= n; e++) {
          best[e] = Infinity;
          for (var b = e - 1, sum = 0; b >= 0; b--) {
            sum += ar(list[b]);
            var hh = (W - (e - b - 1) * g) / sum, c = Math.pow(Math.log(hh / h), 2) + best[b];
            if (c < best[e]) { best[e] = c; cut[e] = b; }
            if (hh < h * 0.4) break;
          }
        }
        var rows = [];
        for (var q = n; q > 0; q = cut[q]) rows.unshift(q - cut[q]);
        return rows;
      }
      while (Q.length) {
        if (BIG.length && (Q.length < 10 || !Q.some(function (t) { return BIG.indexOf(t._p) >= 0; }))) {
          evenRows(Q).forEach(function (k) {
            var S = 0; for (var j = 0; j < k; j++) S += ar(Q[j]);
            var rh = (W - (k - 1) * g) / S;
            layRow(Q, 0, k, 0, y, rh);
            Q = Q.slice(k); y += rh + g;
          });
          break;
        }
        // 接下来八张里有选定的大图就来一块（同一天里前后挪几张，不打乱大顺序）；没有精选的章节每三块来一次
        var bi = -1;
        if (Q.length >= 10) {
          for (var q = 0; q < 8 && q < Q.length; q++)
            if (BIG.length ? BIG.indexOf(Q[q]._p) >= 0 : blk % 3 === 2 && q < 3 && ar(Q[q]) >= 1.25) { bi = q; break; }
        }
        if (bi >= 0) {
          var big = Q[bi], a = ar(big), rest = Q.slice(0, bi).concat(Q.slice(bi + 1));
          var Wr0 = W - a * (2 * h + g) - g, r1 = takeRow(rest, 0, Wr0, h), r2 = takeRow(rest, r1[0], Wr0, h);
          if (r1[2] && r2[2]) {
            // 精确解：大图高 H = 两行小图高 + 缝，两行都恰好排满大图旁边的宽度
            var k1 = r1[0], k2 = r2[0], S1 = r1[3], S2 = r2[3];
            var H = ((W - k1 * g) / S1 + (W - k2 * g) / S2 + g) / (1 + a / S1 + a / S2);
            var bw = a * H, h1 = (W - bw - g - (k1 - 1) * g) / S1, h2 = H - g - h1;
            if (h1 > 0.6 * h && h2 > 0.6 * h && H < 3 * h) {
              var xr = side ? 0 : bw + g;
              put(big, side ? W - bw : 0, y, bw, H);
              layRow(rest, 0, k1, xr, y, h1);
              layRow(rest, k1, k2, xr, y + h1 + g, h2);
              Q = rest.slice(k1 + k2); y += H + g; blk++; side = 1 - side;
              continue;
            }
          }
        }
        var r = takeRow(Q, 0, W, h), k = r[0], rh = r[1];
        if (r[2] && Q.length - k <= 2 && Q.length > k) {
          // 后面只剩一两张：并进这一行（行矮一点），不留孤零零的末行
          var S = 0; k = Q.length; for (var j = 0; j < k; j++) S += ar(Q[j]);
          rh = (W - (k - 1) * g) / S;
        } else if (!r[2] && (r[3] * h + (k - 1) * g) / W >= 0.7) rh = (W - (k - 1) * g) / r[3];   // 末行七成以上满就撑齐，否则靠左
        layRow(Q, 0, k, 0, y, rh);
        Q = Q.slice(k); y += rh + g; blk++;
      }
      return y - g;
    }
    fitSheet();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitSheet);   // 字体换上后标题高度会变
    // 字体样式表是异步载入的，fonts.ready 可能早于它；字体真正换上时再排一次
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitSheet, 60); });
    var fitTimer = 0;
    addEventListener("resize", function () { clearTimeout(fitTimer); fitTimer = setTimeout(fitSheet, 150); });

    // ---------- 下一章 ----------
    if (other) {
      $("next-ch").style.setProperty("--next-length", Array.from(other.zh).length);
      var preview = other.cover ? '<img class="next-art" loading="lazy" decoding="async" fetchpriority="low" src="' + esc(other.cover) + '" alt="">' : "";
      $("next-ch").innerHTML = '<div><p class="k"><span lang="zh-Hans">下一章</span> · Next chapter</p>' +
        '<a class="go" href="' + esc(other.href) + '">' + preview + '<span class="zh" lang="zh-Hans">' + esc(other.zh) + '</span><span class="en">' + esc(other.en) + " →</span></a>" +
        '<p class="m">' + esc(other.metaEn || "") + (other.metaZh ? ' · <span lang="zh-Hans">' + esc(other.metaZh) + "</span>" : "") + "</p></div>" +
        '<nav class="end-nav">' + (collection ? '<a class="home" href="index.html#' + collection + '">' + label + ' ↑</a>' : '') +
        '<a class="home" href="index.html"><span lang="zh-Hans">回到首页</span> Home ↑</a></nav>';
    }

    // 出现时淡入；滚到哪一天，地图就去哪一天
    var revealIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); revealIO.unobserve(e.target); } }); }, { rootMargin: "0px 0px -8% 0px", threshold: 0.04 });
    var steps = [].slice.call(document.querySelectorAll("#journey .step"));
    steps.forEach(function (s) { revealIO.observe(s); });
    var activeDay = -1;
    function activate(d) {
      if (d === activeDay) return;
      activeDay = d;
      steps.forEach(function (s) { s.classList.toggle("on", +s.dataset.day === d); });
      pushMap(d);
    }
    // 从全程飞进第一天：右边地图还在往上滑、没钉到顶之前，先停在全程，让读者看清整条路线和起点在哪；
    // 钉住后再停半秒才开始飞（2026.12.05 用户："地图还没看清就已经放大到城市了"）
    var mapcolEl = document.querySelector(".mapcol"), heldDay = null, holdT = null;
    // "到位" = 地图顶边离屏幕顶不到 10%（点日号跳过去时页面停在离顶边约 50px 处，也算）
    function mapPinned() { return !mapcolEl || mapcolEl.getBoundingClientRect().top <= innerHeight * 0.1; }
    function release(wait) {
      var d = heldDay; heldDay = null; clearTimeout(holdT);
      holdT = setTimeout(function () { if (activeDay === d && mapApi) mapApi.setDay(d); }, wait);
    }
    function pushMap(d) {
      if (!mapApi) return;
      clearTimeout(holdT);
      if (d > 0 && !REDUCED && mapApi.atOverview() && !mapPinned()) { heldDay = d; holdT = setTimeout(function () { release(0); }, 450); return; }
      heldDay = null; mapApi.setDay(d);
    }
    addEventListener("scroll", function () {
      if (heldDay == null) return;
      if (mapPinned()) { release(500); return; }
      clearTimeout(holdT); holdT = setTimeout(function () { release(0); }, 450);   // 停下不滚了也开始飞，不会一直卡在全程
    }, { passive: true });
    var stepIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) activate(+e.target.dataset.day); });
    }, { rootMargin: NARROW ? "-58% 0px -41% 0px" : "-46% 0px -53% 0px" });
    steps.forEach(function (s) { stepIO.observe(s); });

    // ================= 地图（Leaflet + 本章的本地矢量底图，深色配色） =================
    var mapApi = null, introApi = null;
    function jumpTo(d) {
      if (atlas) { atlas.select(d); return; }
      var el = d ? $("day-" + d) : $("journey");   // 全程：对齐整段的顶边，标题不钻到左上角的印章底下
      if (el) el.scrollIntoView({ behavior: REDUCED ? "auto" : "smooth", block: "start" });
    }
    var baseP = null;   // 底图只下载、解析一次，两张地图共用
    // 首屏先给照片让出带宽。直达行程、开始滚动或图片出错时不等封面。
    function coverReady() {
      if (!cs || ci.complete || location.hash || scrollY > 0) return Promise.resolve();
      return new Promise(function (resolve) {
        var timer = setTimeout(done, 4000);
        function done() {
          clearTimeout(timer);
          ci.removeEventListener("load", done);
          ci.removeEventListener("error", done);
          window.removeEventListener("scroll", done);
          resolve();
        }
        ci.addEventListener("load", done);
        ci.addEventListener("error", done);
        window.addEventListener("scroll", done, { passive: true });
      });
    }
    function baseData(R) {
      if (baseP) return baseP;
      var files = Array.isArray(R.data) ? R.data : [R.data];
      baseP = coverReady().then(function () {
        return Promise.all(files.map(function (f) {
          return fetch(f).then(function (r) {
            if (!r.ok) throw new Error("HTTP " + r.status + " " + f);
            return r.json();
          });
        }));
      })
        .then(function (parts) {
          var json = {};
          parts.forEach(function (p) { Object.keys(p).forEach(function (k) { json[k] = (json[k] || []).concat(p[k]); }); });
          return json;
        });
      return baseP;
    }
    function smooth(pts, steps) {
      if (pts.length < 3) return pts;
      var out = [pts[0]];
      for (var i = 0; i < pts.length - 1; i++) {
        var p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (var t = 1; t <= steps; t++) {
          var u = t / steps, u2 = u * u, u3 = u2 * u;
          out.push([
            0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
            0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3)
          ]);
        }
      }
      return out;
    }
    // main = 右边钉住、跟着每一天走的那张；否则是 02 开头的全程大地图（不能拖、不能缩放，悬停看是哪天，点了跳过去）
    function makeMap(host, main) {
      var R = M.regions[Object.keys(M.regions)[0]];
      host.classList.add("lmap");
      var CREAM = "#ebe5d9", ACC = "#d6492f", SEA = "#0e0d0b";
      var touch = matchMedia("(hover: none)").matches, b = R.bounds;
      var map = L.map(host, !main ? {
        zoomControl: false, attributionControl: false, scrollWheelZoom: false, dragging: false, touchZoom: false,
        doubleClickZoom: false, boxZoom: false, keyboard: false, zoomAnimation: false, zoomSnap: 0.05, minZoom: 3, maxZoom: R.maxZoom || 12
      } : {
        zoomControl: false, attributionControl: true, scrollWheelZoom: false,
        dragging: !touch, touchZoom: !touch, doubleClickZoom: !touch, boxZoom: false, keyboard: false,
        zoomAnimation: false, zoomSnap: 0.1, zoomDelta: 0.5, minZoom: Math.min(R.minZoom || 6, 5), maxZoom: R.maxZoom || 12,
        // 大地图上不设边界：通栏的画面比数据范围还宽，设了边界取全程时会被推偏（日本那张东京出画）；拖远了有"回到全程"
        maxBounds: atlas ? null : [[b[0][0] - 0.8, b[0][1] - 0.8], [b[1][0] + 0.8, b[1][1] + 0.8]], maxBoundsViscosity: 0.8
      });
      if (main) {
        L.control.zoom({ position: "topright" }).addTo(map);
        map.attributionControl.setPrefix(false);
        map.attributionControl.addAttribution(M.attribution || "");
      }
      map.createPane("geo"); map.getPane("geo").style.zIndex = 440; map.getPane("geo").style.pointerEvents = "none";
      map.createPane("route"); map.getPane("route").style.zIndex = 450;
      map.createPane("routeHi"); map.getPane("routeHi").style.zIndex = 460;
      map.createPane("stop"); map.getPane("stop").style.zIndex = 630;

      // 底图：陆地 = 容器底色，水面 = 页面底色（日本像浮在页面上），河/路/铁路只是极淡的纹理
      var BASE = [
        ["park", { stroke: false, fillColor: "#343831", fillOpacity: 0.56 }],
        ["water", { stroke: false, fillColor: SEA, fillOpacity: 1 }],
        ["glacier", { color: CREAM, weight: 0.3, opacity: 0.12, fillColor: "#3a3630", fillOpacity: 0.7 }],
        ["river", { color: "#7d8f95", weight: 0.45, opacity: 0.22, fill: false }],
        ["road", { color: CREAM, weight: 0.3, opacity: 0.06, fill: false }],
        ["rail", { color: CREAM, weight: 0.4, opacity: 0.1, fill: false }],
        ["border", { color: CREAM, weight: 0.7, opacity: 0.25, dashArray: "4 4", fill: false }]
      ];
      /* 底图和全程的奶白细线：自己用 canvas 每一帧按当前比例重画（2026.12.07 用户："从全程放到第一天，细节一帧一帧跳出来，不丝滑"）。
         Leaflet 自带的 canvas 飞行中不重画、只把旧画面拉大，之前每 0.6 级补画一次（每次 30–50ms，还要重新投影所有点），
         看起来就是一格一格跳。这里在载入时把每个要素投影一次、存成 Path2D（参考比例 Z0 的像素坐标），
         之后每一帧只换 setTransform 和线宽（线宽 ÷ 比例，屏幕上始终同样细），实测一帧 4–6ms。
         两块画布：底图在图版（430）下面，奶白路线在图版上面、地名（440）上面；都贴住容器左上角，跟着 Leaflet 的 move/zoom 事件同一帧画。 */
      var crs = map.options.crs, Z0 = 10, ORGLL = L.latLngBounds(R.bounds).getCenter(), ORG = crs.latLngToPoint(ORGLL, Z0);
      function refXY(lat, lon) { var p = crs.latLngToPoint(L.latLng(lat, lon), Z0); return [p.x - ORG.x, p.y - ORG.y]; }
      function mkCanvas(name, z) {
        map.createPane(name); map.getPane(name).style.zIndex = z; map.getPane(name).style.pointerEvents = "none";
        var c = L.DomUtil.create("canvas", "lcv", map.getPane(name));
        c.style.position = "absolute"; c.style.left = "0"; c.style.top = "0";
        return { c: c, ctx: c.getContext("2d") };
      }
      var cvBase = mkCanvas("basecv", 350), cvRoute = mkCanvas("routecv", 445), baseLayers = [];
      function view(cv) {   // 画布对齐容器、清空，设好"参考坐标 → 屏幕"的变换；返回比例和可见范围（参考坐标）
        if (!map._loaded) return null;
        var sz = map.getSize(), dpr = window.devicePixelRatio || 1, c = cv.c, ctx = cv.ctx;
        if (!sz.x || !sz.y) return null;
        var W = Math.round(sz.x * dpr), H = Math.round(sz.y * dpr);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; c.style.width = sz.x + "px"; c.style.height = sz.y + "px"; }
        L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
        var z = map.getZoom(), s = Math.pow(2, z - Z0);
        var o = map.project(ORGLL, z).subtract(map.getPixelOrigin()).add(map._getMapPanePos());   // 参考原点在容器里的位置（不取整，缩放才顺）
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
        ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * o.x, dpr * o.y);
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        var m = 4 / s;
        return { s: s, x0: -o.x / s - m, y0: -o.y / s - m, x1: (sz.x - o.x) / s + m, y1: (sz.y - o.y) / s + m };
      }
      function stroke(ctx, path, st, s) {
        ctx.globalAlpha = st.opacity == null ? 1 : st.opacity; ctx.strokeStyle = st.color; ctx.lineWidth = (st.weight || 1) / s;
        ctx.setLineDash(st.dashArray ? String(st.dashArray).split(/[ ,]+/).map(function (v) { return +v / s; }) : []);
        ctx.stroke(path);
      }
      function drawBase() {
        if (!baseLayers.length) return;
        var v = view(cvBase); if (!v) return;
        var ctx = cvBase.ctx;
        baseLayers.forEach(function (ly) {
          var st = ly.st, doFill = st.fill !== false && ly.poly, doStroke = st.stroke !== false;
          ly.items.forEach(function (it) {
            var b = it.bb; if (b[2] < v.x0 || b[0] > v.x1 || b[3] < v.y0 || b[1] > v.y1) return;
            if (doFill) { ctx.globalAlpha = st.fillOpacity == null ? 0.2 : st.fillOpacity; ctx.fillStyle = st.fillColor || st.color; ctx.fill(it.path, "evenodd"); }
            if (doStroke) stroke(ctx, it.path, st, v.s);
          });
        });
      }
      var segsRef = null;   // 下面建好路线后填进来
      // 全程共用一把按投影弧长累计的尺。分段只决定笔触，跨日不重置进度。
      var routeLength = 0, front = null;
      function intro(fraction) {
        front = fraction == null ? null : fraction * routeLength;
        reqRoute();
      }
      function passedAt(ll) {
        // 线头离开地点后再亮标记，避免折返时被数字圈遮住。
        var p = refXY(ll.lat, ll.lng), scale = Math.pow(2, map.getZoom() - Z0);
        var best = Infinity, nearest = 0, exit = -1;
        segsRef.forEach(function (g) {
          g.samples.forEach(function (q) {
            var dist = Math.hypot(p[0] - q[0], p[1] - q[1]) * scale;
            if (dist < best) { best = dist; nearest = q[2]; }
            if (dist < 13) exit = q[2];
          });
        });
        return routeLength ? (exit < 0 ? nearest : exit) / routeLength : 1;
      }
      function drawRouteBase() {
        if (!segsRef) return;
        var v = view(cvRoute); if (!v || front === 0) return;   // 计时前不把笔尖停在起点
        var ctx = cvRoute.ctx;
        for (var j = 0; j < segsRef.length; j++) {
          var g = segsRef[j];
          if (front == null || front >= g.end) { stroke(ctx, g.path, g.bs, v.s); continue; }
          // 只截当前这段。虚线、实线都保留原笔触，余量自然进入下一段。
          var pts = g.samples, path = new Path2D();
          path.moveTo(pts[0][0], pts[0][1]);
          for (var i = 1; i < pts.length; i++) {
            var a = pts[i - 1], b = pts[i];
            if (b[2] <= front) { path.lineTo(b[0], b[1]); continue; }
            var f = (front - a[2]) / (b[2] - a[2]);
            var x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
            path.lineTo(x, y);
            stroke(ctx, path, g.bs, v.s);
            // 奶白笔尖让虚线间隙、沿原路返回时也看得见前进方向。
            ctx.beginPath(); ctx.arc(x, y, 2.3 / v.s, 0, 2 * Math.PI);
            ctx.globalAlpha = 1; ctx.fillStyle = CREAM; ctx.fill();
            break;
          }
          break;
        }
      }
      // 路线动画及悬停不改变地理视口。只在镜头变化时重绘底图。
      var drawQ = false, baseDirty = false;
      function drawAll() {
        drawQ = false;
        if (baseDirty) { baseDirty = false; drawBase(); }
        drawRouteBase();
      }
      function reqRoute() {
        if (!drawQ) { drawQ = true; (window.queueMicrotask || setTimeout)(drawAll); }
      }
      function reqDraw() { baseDirty = true; reqRoute(); }
      map.on("move zoom viewreset resize zoomend moveend", reqDraw);

      // 路线各层（当天的朱线、悬停用的隐形粗线）还是 svg，多留 0.6 屏的边（默认只有 0.1）：平移镜头时线不会在半路被截掉
      var svgR = {};
      function rr(pane) { return svgR[pane] || (svgR[pane] = L.svg({ pane: pane, padding: 0.6 })); }
      function redrawAll() {
        for (var k in svgR) if (svgR[k]._map) svgR[k]._reset();
        for (var j in map._paneRenderers) map._paneRenderers[j]._reset();
      }
      if (main) {
        // 缩放中朱线还亮着（手动按加减号、日本夜巴那天前一天的线在淡出）：svg 只会被拉大，每 0.15 级按当前比例重画一下（只有几条线，很快）
        var hiZ = null;
        map.on("movestart", function () { hiZ = map.getZoom(); });
        map.on("zoom", function () {
          var z = map.getZoom();
          if (hiZ == null) hiZ = z;
          if (Math.abs(z - hiZ) < 0.15 || !segsRef || !segsRef.some(function (g) { return g.hi.options.opacity > 0; })) return;
          hiZ = z; if (svgR.routeHi && svgR.routeHi._map) svgR.routeHi._reset();
        });
        // 加减号：Leaflet 默认的缩放动画是 CSS 拉伸，自己画的底图跟不上——改成 0.4 秒的 flyTo，每帧都按比例重画
        var smoothZoom = function (z, at) {
          z = map._limitZoom(z); if (Math.abs(z - map.getZoom()) < 1e-3) return map;
          var c = map.getCenter();
          if (at) {   // 双击：以点的位置为中心缩放
            var half = map.getSize().divideBy(2), cp = map.latLngToContainerPoint(at);
            c = map.containerPointToLatLng(half.add(cp.subtract(half).multiplyBy(1 - 1 / map.getZoomScale(z))));
          }
          if (typeof cancelGlide === "function") cancelGlide();
          return map.flyTo(c, z, { duration: 0.4, easeLinearity: 0.3 });
        };
        map.zoomIn = function (dz) { return smoothZoom(map.getZoom() + (dz || map.options.zoomDelta)); };
        map.zoomOut = function (dz) { return smoothZoom(map.getZoom() - (dz || map.options.zoomDelta)); };
        map.setZoomAround = function (ll, z) { return smoothZoom(z, ll instanceof L.Point ? map.containerPointToLatLng(ll) : ll); };
      }
      function geoms(f) {
        if (!f) return [];
        if (Array.isArray(f)) return [].concat.apply([], f.map(geoms));
        if (f.type === "FeatureCollection") return geoms(f.features);
        if (f.type === "Feature") return f.geometry ? [f.geometry] : [];
        return f.coordinates ? [f] : [];
      }
      var baseReady = baseData(R)
        .then(async function (json) {
          // 分批投影底图，给滚动和封面留出绘制时间。准备完一次性显示，避免图层逐个跳出。
          var layers = [], start = performance.now();
          for (var bs of BASE) {
            if (!json[bs[0]]) continue;
            var st = Object.assign({}, bs[1], bs[0] === "water" ? {} : ((R.baseStyle || {})[bs[0]] || {})), poly = false;
            var items = [];
            for (var g of geoms(json[bs[0]])) {
              if (performance.now() - start > 6) {
                if (window.scheduler && window.scheduler.yield) await window.scheduler.yield();
                else await new Promise(function (resume) { setTimeout(resume, 0); });
                start = performance.now();
              }
              var path = new Path2D(), bb = [1e9, 1e9, -1e9, -1e9];
              var ring = function (r) { r.forEach(function (c, i) { var q = refXY(c[1], c[0]); if (q[0] < bb[0]) bb[0] = q[0]; if (q[0] > bb[2]) bb[2] = q[0]; if (q[1] < bb[1]) bb[1] = q[1]; if (q[1] > bb[3]) bb[3] = q[1]; if (i) path.lineTo(q[0], q[1]); else path.moveTo(q[0], q[1]); }); };
              var t = g.type, co = g.coordinates;
              if (t === "LineString") ring(co);
              else if (t === "MultiLineString") co.forEach(ring);
              else if (t === "Polygon") { poly = true; co.forEach(function (r) { ring(r); path.closePath(); }); }
              else if (t === "MultiPolygon") { poly = true; co.forEach(function (p) { p.forEach(function (r) { ring(r); path.closePath(); }); }); }
              items.push({ path: path, bb: bb });
            }
            layers.push({ st: st, poly: poly, items: items });
          }
          baseLayers = layers;
          drawBase();
          plate(json);
          host.classList.remove("loading");
        })
        .catch(function (err) { console.error(err); host.classList.remove("loading"); host.insertAdjacentHTML("beforeend", '<p class="map-err">底图载入失败：' + esc(err.message) + "</p>"); });

      /* 图版：底图数据只覆盖一个矩形，矩形外铺成页面底色，四边渐隐——地图像一块嵌在页面里的图版，看不到数据的硬边。
         用 svgOverlay（随地图平移缩放）；坐标按墨卡托投影算，四边用渐变条（不用模糊滤镜，大尺寸也不卡） */
      map.createPane("plate"); map.getPane("plate").style.zIndex = 430; map.getPane("plate").style.pointerEvents = "none";
      function plate(json) {
        var s = 90, w = 180, n = -90, e = -180;
        (function walk(c) {
          if (typeof c[0] === "number") { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; return; }
          for (var i = 0; i < c.length; i++) walk(c[i]);
        })(Object.keys(json).map(function (k) {
          return [].concat(json[k]).map(function (f) { var g = f.geometry || f; return g.coordinates || (f.features || []).map(function (q) { return q.geometry.coordinates; }); });
        }));
        if (!(e > w && n > s)) return;
        var crs = map.options.crs, PADW = 12, PADH = 8;
        var big = L.latLngBounds([Math.max(-80, s - PADH), w - PADW], [Math.min(80, n + PADH), e + PADW]);
        var A = crs.project(big.getSouthWest()), B = crs.project(big.getNorthEast());
        var a = crs.project(L.latLng(s, w)), z = crs.project(L.latLng(n, e)), K = 1000;
        var W = (B.x - A.x) / K, H = (B.y - A.y) / K;
        var hx = (a.x - A.x) / K, hy = (B.y - z.y) / K, hw = (z.x - a.x) / K, hh = (z.y - a.y) / K, f = Math.min(hw, hh) * 0.11;
        var o = f * 0.025;   // 外框往里多盖一点点：和渐变条正好对齐时，接缝会露出一条极淡的细线
        var C0 = SEA, NS = "http://www.w3.org/2000/svg", el = document.createElementNS(NS, "svg");
        el.setAttribute("viewBox", "0 0 " + W + " " + H); el.setAttribute("preserveAspectRatio", "none");
        function grad(id, x2, y2) { return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + x2 + '" y2="' + y2 + '"><stop offset="0" stop-color="' + C0 + '"/><stop offset="1" stop-color="' + C0 + '" stop-opacity="0"/></linearGradient>'; }
        el.innerHTML = "<defs>" + grad("pg-t", 0, 1) + grad("pg-l", 1, 0) +
          '<linearGradient id="pg-b" href="#pg-t" x1="0" y1="1" x2="0" y2="0"/><linearGradient id="pg-r" href="#pg-l" x1="1" y1="0" x2="0" y2="0"/></defs>' +
          '<path fill="' + C0 + '" fill-rule="evenodd" d="M0 0H' + W + "V" + H + "H0Z M" + (hx + o) + " " + (hy + o) + "h" + (hw - 2 * o) + "v" + (hh - 2 * o) + "h" + (2 * o - hw) + 'Z"/>' +
          '<rect x="' + hx + '" y="' + hy + '" width="' + hw + '" height="' + f + '" fill="url(#pg-t)"/>' +
          '<rect x="' + hx + '" y="' + (hy + hh - f) + '" width="' + hw + '" height="' + f + '" fill="url(#pg-b)"/>' +
          '<rect x="' + hx + '" y="' + hy + '" width="' + f + '" height="' + hh + '" fill="url(#pg-l)"/>' +
          '<rect x="' + (hx + hw - f) + '" y="' + hy + '" width="' + f + '" height="' + hh + '" fill="url(#pg-r)"/>';
        L.svgOverlay(el, big, { pane: "plate", interactive: false }).addTo(map);
      }

      (R.labels || []).forEach(function (g) {
        L.marker([g.lat, g.lon], { pane: "geo", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "geo-icon", html: '<span class="geo-label ' + (g.cls || "") + '"><b>' + g.zh + "</b>" + (g.en ? "<i>" + g.en + "</i>" : "") + "</span>", iconSize: [0, 0], iconAnchor: [0, 0] }) }).addTo(map);
      });

      // 路线：底下一层奶白细线（全程），上面一层朱色（当天，选中时一段段"画"出来）
      var segs = R.segments.map(function (s) {
        var pts = smooth(s.path, 10), dash = s.transit ? "2 6" : s.bus ? "0.5 5" : null;
        var path = new Path2D(), samples = [];
        pts.forEach(function (p, i) {
          var q = refXY(p[0], p[1]);
          if (i) {
            var prev = samples[i - 1];
            routeLength += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
            path.lineTo(q[0], q[1]);
          } else path.moveTo(q[0], q[1]);
          samples.push([q[0], q[1], routeLength]);
        });
        var bs = { color: CREAM, weight: s.transit ? 1 : 1.6, opacity: 0.8, dashArray: dash };
        var hi = L.polyline(pts, { pane: "routeHi", renderer: rr("routeHi"), interactive: false, color: ACC, weight: s.transit ? 1.6 : 3.2, opacity: 0, dashArray: dash, lineCap: "round", lineJoin: "round" }).addTo(map);
        // 看不见的粗线：方便鼠标指到细路线上，悬停显示是哪一天，点一下跳过去
        var dd = s.days[0], capOf = function (d) { return String((R.captions || {})[d] || "").replace(/^D\d+\s*·\s*/, ""); };
        var hit = L.polyline(pts, { pane: "route", renderer: rr("route"), color: "#000", opacity: 0, weight: 16, interactive: true, bubblingMouseEvents: false }).addTo(map);
        hit.bindTooltip('<b>' + pad(dd) + '</b><span lang="zh-Hans">第' + zhNum(dd) + "日</span><span>" + esc(capOf(dd)) + "</span>", { sticky: true, direction: "top", offset: [0, -12], className: "route-tip", opacity: 1 });
        var g = { s: s, samples: samples, end: routeLength, path: path, bs: bs, hi: hi, dash: !!dash, on: false, hover: false };
        hit.on("mouseover", function () { g.hover = true; paint(g); });
        hit.on("mouseout", function () { g.hover = false; paint(g); });
        hit.on("click", function () { jumpTo(dd); });
        return g;
      });
      function paint(g) {
        var all = !active;
        if (g.hover && !g.on) { g.bs.color = ACC; g.bs.opacity = 0.9; }
        else { g.bs.color = CREAM; g.bs.opacity = all || g.on ? 0.8 : 0.14; }
        reqRoute();
      }
      segsRef = segs; reqDraw();
      map.createPane("badge"); map.getPane("badge").style.zIndex = 620;
      var badges = R.segments.filter(function (s) { return s.badge; }).map(function (s) {
        var d = s.days[0];
        var m = L.marker([s.badge[1], s.badge[2]], { pane: "badge", keyboard: false, bubblingMouseEvents: false,
          icon: L.divIcon({ className: "badge-icon", html: '<span class="badge">' + pad(d) + "</span>", iconSize: [0, 0], iconAnchor: [0, 0] }) }).addTo(map);
        m.on("click", function () { jumpTo(d); });
        return { days: s.days, m: m };
      });
      // 标签互相压住时只留先出现的那个（全程视图里关西、关东两簇会挤成一团）；当天的标签本来就隐藏，不占位
      function declutter() {
        var kept = [];
        badges.forEach(function (b) {
          var el = b.m.getElement(), bx = el && el.querySelector(".badge");
          if (!bx) return;
          if (bx.classList.contains("cur")) { bx.classList.remove("hide"); return; }
          var p = map.latLngToContainerPoint(b.m.getLatLng()), w = bx.offsetWidth || 26, h = bx.offsetHeight || 18;
          var r = { l: p.x - w / 2 - 3, r: p.x + w / 2 + 3, t: p.y - h / 2 - 2, b: p.y + h / 2 + 2 };
          var hit = kept.some(function (k) { return r.l < k.r && r.r > k.l && r.t < k.b && r.b > k.t; });
          bx.classList.toggle("hide", hit);
          if (!hit) kept.push(r);
        });
      }
      map.on("zoomend", declutter);
      // 纯地点图的标记由 Atlas 聚合，同一位置不再叠第二套站名。
      var stops = (atlas && !R.segments.length ? [] : R.stops).map(function (st) {
        var parts = String(st.n).split(" "), zhN = parts[0], enN = st.e || parts.slice(1).join(" ");
        var html = '<div class="stop pos-' + (st.pos || "r") + (st.minor ? " minor" : "") + '"><i class="dot"></i>' +
          (st.noLabel ? "" : '<span class="lbl"><b>' + esc(zhN) + "</b>" + (enN ? "<em>" + esc(enN) + "</em>" : "") + "</span>") + "</div>";
        var m = L.marker([st.lat, st.lon], { pane: "stop", keyboard: false, bubblingMouseEvents: false, icon: L.divIcon({ className: "stop-icon", html: html, iconSize: [1, 1], iconAnchor: [0, 0] }) }).addTo(map);
        // 点地点：跳到去过这里的下一天（再点继续往后，循环）
        m.on("click", function () {
          var ds = (st.days || []).filter(function (d) { return DAYS[d - 1]; });
          if (!ds.length) return;
          var nx = ds.filter(function (d) { return d > (active || 0); })[0] || ds[0];
          jumpTo(nx);
        });
        return { st: st, m: m };
      });

      if (!main) {
        host.classList.add("overview");
        var fit = function () {
          if (!host.clientWidth || !host.clientHeight) return;
          host.classList.toggle("compact", host.clientWidth < 560);
          map.invalidateSize(false);
          map.fitBounds(L.latLngBounds(R.bounds), { padding: [Math.max(40, host.clientWidth * 0.075), Math.max(28, host.clientHeight * 0.11)] });   // 边上有渐隐遮罩，路线别落进去
          declutter();
        };
        fit();
        if ("ResizeObserver" in window) new ResizeObserver(fit).observe(host);
        return { map: map, hover: function (d, on) {   // 行程一览悬停：那天的路线变成粗朱线
          segs.forEach(function (g) { if (g.s.days.indexOf(d) !== -1) { g.hover = on; paint(g); g.hi.setStyle({ opacity: on ? 1 : 0 }); } });
        } };
      }

      function dayBounds(d) {
        var pts = [];
        segs.forEach(function (g) { if (g.s.days.indexOf(d) !== -1) pts = pts.concat(g.s.path); });
        if (!pts.length || R.estimated) R.stops.forEach(function (st) { if (st.days && st.days.indexOf(d) !== -1) pts.push([st.lat, st.lon]); });
        return pts.length ? L.latLngBounds(pts) : null;
      }
      function pads(all) {
        if (atlas) return atlas.pads(all);
        return NARROW ? { paddingTopLeft: [56, 34], paddingBottomRight: [40, 104] }
                      : { paddingTopLeft: [56, 150], paddingBottomRight: [64, 120] };
      }

      // 当天的路线：整天按同一个速度慢慢往前画，线头一个小圆点沿路走（往返的路，圆点会沿原路走回来）；
      // 经过的地点到了才点亮。地图一缩放就停，直接显示完整的线。
      map.createPane("trav"); map.getPane("trav").style.zIndex = 640; map.getPane("trav").style.pointerEvents = "none";
      var trav = L.DomUtil.create("div", "trav", map.getPane("trav"));
      var anim = 0, parts = [], drawnFor = null, drawDone = false;
      // 圆点画完一天后停在当天终点，像"现在在这里"；下一天如果从这里出发，换天时它留在原地、镜头带着它走，再从它开始画
      // （2026.12.07 用户："从前一天的终点平移到后一天的起点，再开始这个路线"）。记经纬度，缩放后按新比例放回原处
      var travLL = null;
      function travTo(pt) { L.DomUtil.setPosition(trav, pt); travLL = map.layerPointToLatLng(pt); }
      map.on("zoom viewreset zoomend", function () { if (travLL) L.DomUtil.setPosition(trav, map.latLngToLayerPoint(travLL)); });
      var marks = [];   // 大地图上当天的拍摄地红点：和站点一样，圆点走到了才亮
      function lightStops(d) {   // d：圆点已经走过的长度；null = 全部点亮
        stops.concat(marks).forEach(function (o) {
          if (!o.lit || o.shown || (d != null && o.at > d)) return;
          o.shown = true;
          var el = o.m.getElement(), inner = el && el.querySelector(".stop, .sp"); if (inner) inner.classList.add("on");
        });
      }
      function stopsAlong() {    // 每个要亮的地点：圆点第一次走到它附近（离线路最近处 + 14px 以内）时点亮，往返的起点不必等回程
        var line = [];
        parts.forEach(function (pp) { for (var l = 0; l <= pp.len; l += 8) { var pt = pp.p.getPointAtLength(l); line.push([pp.at + l, pt.x, pt.y]); } });
        stops.concat(marks).forEach(function (o) {
          if (!o.lit) return;
          var q = map.latLngToLayerPoint(o.m.getLatLng()), best = 1e9;
          var samples = line.map(function (p) { var dd = Math.hypot(p[1] - q.x, p[2] - q.y); if (dd < best) best = dd; return [p[0], dd]; });
          o.at = 0;
          for (var i = 0; i < samples.length; i++) if (samples[i][1] <= best + 14) { o.at = samples[i][0]; break; }
        });
      }
      function stopDraw() {   // 换天时：停下，不补画（旧的那天马上要隐藏）；圆点留不留由 setDay 决定
        cancelAnimationFrame(anim); anim = 0; drawDone = false;
        parts.forEach(function (o) { o.p.style.strokeDasharray = ""; o.p.style.strokeDashoffset = ""; });
        parts = [];
      }
      function finishDraw() {  // 画完 / 被缩放打断：整条显示出来，地点全亮，圆点停在终点
        cancelAnimationFrame(anim); anim = 0;
        var last = parts[parts.length - 1];
        if (last) { var pe = last.p.getPointAtLength(last.len); travTo(L.point(pe.x, pe.y)); trav.classList.add("on"); }
        parts.forEach(function (o) { o.p.style.strokeDasharray = ""; o.p.style.strokeDashoffset = ""; o.g.hi.setStyle({ opacity: 1 }); });
        parts = []; lightStops(null); drawDone = true;
        if (atlas) atlas.onDrawn(active);
      }
      function drawRoutes(noAnim) {
        if (drawnFor === active) return;
        drawnFor = active;
        stopDraw();
        marks = atlas ? atlas.marks() : [];
        segs.forEach(function (g) {
          if (!g.on) return;
          var p = g.hi._path;
          if (p && p.getTotalLength) parts.push({ g: g, p: p, len: p.getTotalLength() });
          else g.hi.setStyle({ opacity: 1 });
        });
        if (noAnim || REDUCED || !parts.length) { finishDraw(); return; }
        var total = 0;
        parts.forEach(function (o) {
          o.at = total; total += o.len;
          if (o.g.dash) o.g.hi.setStyle({ opacity: 0 });   // 虚线（巴士、夜巴）没法描边动画：圆点走到时淡入
          else { o.p.style.strokeDasharray = o.len + " " + (o.len + 12); o.p.style.strokeDashoffset = o.len + 8; o.g.hi.setStyle({ opacity: 1 }); }
        });
        stopsAlong();
        // 时长跟着屏幕上的长度走（约 160px/秒，限 1.8–7 秒）：天与天同一个比例尺以后，短的一天不该跟长的一天画得一样久
        var dur = Math.max(1800, Math.min(7000, total / 0.16)), t0 = performance.now(), k = 0;
        var pt0 = parts[0].p.getPointAtLength(0);
        travTo(L.point(pt0.x, pt0.y));
        trav.classList.add("on");
        var frame = function (now) {
          var t = Math.min(1, (now - t0) / dur), d = (0.5 - Math.cos(Math.PI * t) / 2) * total;
          parts.forEach(function (o) {
            var l = Math.max(0, Math.min(o.len, d - o.at));
            if (o.g.dash) { if (l > 0 && !o.shown) { o.shown = true; o.g.hi.setStyle({ opacity: 1 }); } }
            else o.p.style.strokeDashoffset = l > 0 ? o.len - l : o.len + 8;
          });
          while (k < parts.length - 1 && d > parts[k].at + parts[k].len) k++;
          var o = parts[k], pt = o.p.getPointAtLength(Math.max(0, Math.min(o.len, d - o.at)));
          travTo(L.point(pt.x, pt.y));
          lightStops(d);
          if (t < 1) anim = requestAnimationFrame(frame); else finishDraw();
        };
        anim = requestAnimationFrame(frame);
      }
      map.on("zoomstart", function () { if (anim) finishDraw(); });

      // 右上：第几天 + 当天的路线概要；下面一排 01–15 可以直接跳
      var daybar = $("daybar");
      if (!atlas) (function () {
      var allBtn = document.createElement("button"); allBtn.type = "button"; allBtn.className = "all"; allBtn.innerHTML = '<span lang="zh-Hans">全程</span>';
      allBtn.onclick = function () { jumpTo(0); }; daybar.appendChild(allBtn);
      DAYS.forEach(function (x) {
        var bt = document.createElement("button"); bt.type = "button"; bt.textContent = pad(x.n); bt.dataset.day = x.n;
        bt.setAttribute("aria-label", "Day " + x.n + " 第" + zhNum(x.n) + "日");
        bt.onclick = function () { jumpTo(x.n); }; daybar.appendChild(bt);
      });
      })();
      function hud(d) {
        if (atlas) { atlas.onDay(d || 0); return; }
        var n = $("hud-n"), t = $("hud-t");
        if (!d) {
          n.className = "n zh"; n.textContent = "全程";
          t.innerHTML = '<span lang="zh-Hans">' + DAYS.length + " 天" + (distanceStat ? " · " + esc(distanceStat[0]) + " 公里" : "") + "</span>";
        } else {
          var cap = String((R.captions || {})[d] || "").replace(/^D\d+\s*·\s*/, ""), w = weekday(DAYS[d - 1].d.date);
          n.className = "n"; n.textContent = pad(d);
          t.innerHTML = '<span lang="zh-Hans" style="color:var(--ink);font-size:15px">' + esc(cap || DAYS[d - 1].d.zh) + "</span><span>" + esc(DAYS[d - 1].d.date) + " · " + w[0] + "</span>";
        }
        [n, t].forEach(function (el) { el.classList.remove("swap"); void el.offsetWidth; el.classList.add("swap"); });
        [].forEach.call(daybar.children, function (bt) { bt.classList.toggle("on", (+bt.dataset.day || 0) === d); });
      }

      // 天与天之间用同一个比例尺，只平移镜头（2026.12.07 用户："放大放小感觉不稳"）。
      // 比例尺 = 所有天里最需要拉远那天的比例尺，保证每天都装得下；跨度大得离谱的天（比中位数还远 1.5 级以上，
      // 比如日本第九天的夜巴）不算进来，那天自己拉远，前后各缩放一次。
      function fitZ(bb) { var o = pads(); return Math.min(R.maxZoom || 12, R.dayMaxZoom || 11.4, map.getBoundsZoom(bb, false, L.point(o.paddingTopLeft).add(o.paddingBottomRight))); }
      function dayZoom(d) {
        var zs = DAYS.map(function (x) { var bb = dayBounds(x.n); return bb ? fitZ(bb) : null; }).filter(function (z) { return z != null; }).sort(function (a, b) { return a - b; });
        var med = zs[Math.floor(zs.length / 2)], common = Math.min.apply(null, zs.filter(function (z) { return z >= med - 1.5; }));
        common = Math.floor(common * 10 + 1e-6) / 10;
        var own = fitZ(dayBounds(d));
        return own < common ? own : common;
      }
      function camAt(bb, z) {   // 跟 fitBounds 一样，把当天路线放在留白之内的正中
        var o = pads(), off = L.point(o.paddingBottomRight).subtract(L.point(o.paddingTopLeft)).divideBy(2);
        return map.unproject(map.project(bb.getSouthWest(), z).add(map.project(bb.getNorthEast(), z)).divideBy(2).add(off), z);
      }
      // 镜头目标先收进地图的可移动范围（maxBounds）。不收的话，靠边的那几天（西藏吉隆）镜头会冲出边界，
      // 停下后 Leaflet 再自己弹回来——"往下滚一下再弹回来"（2026.12.07 用户指出）
      function clampC(c, z, bb) { return atlas ? leanIn(c, z, bb) : map._limitCenter(c, z, map.options.maxBounds); }
      // 大地图：底图只覆盖一块矩形（R.cover），靠东、靠西的那几天旁边会空出一大片黑。镜头往有地图的一边收，当天路线仍留在取景框里
      function leanIn(c, z, bb) {
        if (!R.cover || !bb) return c;
        var w = map.getSize().x, o = pads(), p = map.project(c, z), x = p.x;
        var d0 = map.project([R.cover[0][0], R.cover[0][1]], z).x, d1 = map.project([R.cover[0][0], R.cover[1][1]], z).x;   // 数据的西边、东边
        if (d1 - d0 < w) return c;
        x = Math.max(d0 - w * 0.2 + w / 2, Math.min(d1 + w * 0.05 - w / 2, x));   // 左边多留一点空：那里有标题和小记，路线别顶到字底下
        var lo = map.project(bb.getNorthEast(), z).x + o.paddingBottomRight[0] - w / 2, hi = map.project(bb.getSouthWest(), z).x - o.paddingTopLeft[0] + w / 2;
        p.x = lo <= hi ? Math.max(lo, Math.min(hi, x)) : p.x;
        return map.unproject(p, z);
      }
      // 相邻两天：当天路线已经整个在画面（留白之内）里就不动；不在，才挪。挪的时候停在"刚好装进来"和"挪到正中"的中间，
      // 只挪需要挪的那个方向——镜头动得少，路线也不会一直贴着框边。不再每天都把路线挪到正中，那样每换一天镜头都在晃。
      function lazyCam(bb) {
        var o = pads(), s = map.getSize(), f0 = L.point(o.paddingTopLeft), f1 = s.subtract(L.point(o.paddingBottomRight));
        var a = map.latLngToContainerPoint(bb.getNorthWest()), b = map.latLngToContainerPoint(bb.getSouthEast());
        function need(lo, hi, flo, fhi) {
          var mid = (lo + hi - flo - fhi) / 2;                 // 挪到正中要挪多少
          if (hi - lo > fhi - flo) return mid;                 // 装不下：居中
          var min = lo < flo ? lo - flo : hi > fhi ? hi - fhi : 0;   // 刚好装进来要挪多少
          return min && (min + mid) / 2;
        }
        var d = L.point(need(a.x, b.x, f0.x, f1.x), need(a.y, b.y, f0.y, f1.y));
        return clampC(map.containerPointToLatLng(s.divideBy(2).add(d)), map.getZoom(), bb);
      }
      // 平移：自己逐帧挪地图（Leaflet 的 flyTo 距离一远就会先拉远再拉近，panTo 又是一下冲出去再慢慢停）。
      // 先慢后快再慢；挪过 0.35 屏就按新位置重画一次底图，远距离平移边上不会露白
      var glideRaf = 0, glideP = null;
      function cancelGlide() { if (!glideRaf) return; cancelAnimationFrame(glideRaf); glideRaf = 0; map.fire("moveend"); }
      function glide(c, dur, done) {
        cancelGlide(); map._stop();
        var off = map.project(c).subtract(map.project(map.getCenter())), p0 = map._getMapPanePos(), t0 = performance.now();
        glideP = p0; map.fire("movestart");
        var step = function (now) {
          var t = Math.min(1, (now - t0) / (dur * 1000)), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
          L.DomUtil.setPosition(map._mapPane, p0.subtract(off.multiplyBy(e)));
          map.fire("move");
          if (t < 1) { glideRaf = requestAnimationFrame(step); return; }
          glideRaf = 0; map.fire("moveend"); if (done) done();
        };
        glideRaf = requestAnimationFrame(step);
      }
      map.on("move", function () {
        if (!glideRaf) return;
        var p = map._getMapPanePos(), s = map.getSize();
        if (Math.abs(p.x - glideP.x) > s.x * 0.35 || Math.abs(p.y - glideP.y) > s.y * 0.35) { glideP = p; redrawAll(); }
      });
      map.on("dragstart", cancelGlide);

      var active = null, camTimer = 0;
      function setDay(d, instant) {
        d = d || 0;
        if (d === active) return;
        var was = active, fadeOld = drawDone && !instant && !REDUCED;   // 前一天已经画完：它的朱线慢慢淡掉，不是一下消失
        active = d;
        stopDraw();
        var all = !d;
        host.classList.toggle("overview", all);
        var ends = [], first = null;
        segs.forEach(function (g) {
          var wasOn = g.on;
          g.on = !all && g.s.days.indexOf(d) !== -1;
          if (g.on && !first) first = L.latLng(g.s.path[0]);
          if (g.on && !g.s.transit) ends.push(g.s.path[0], g.s.path[g.s.path.length - 1]);
          g.hover = false; paint(g);
          if (!g.on) {
            var p = g.hi._path;
            if (wasOn && fadeOld && p) { p.style.transition = "stroke-opacity 600ms ease"; setTimeout(function () { p.style.transition = ""; }, 650); }
            g.hi.setStyle({ opacity: 0 });
          }
        });
        if (!all) segs.forEach(function (g) { if (g.on) g.hi.setStyle({ opacity: 0 }); });
        // 圆点停在昨天的终点、今天又从这里出发：留着它（连同那个地点的亮点），镜头带着它走；否则淡出，开画时在起点出现
        var jp = first && map.latLngToContainerPoint(first);
        var keepDot = !!jp && !!travLL && trav.classList.contains("on") && map.latLngToContainerPoint(travLL).distanceTo(jp) < 16;
        if (!keepDot) trav.classList.remove("on");
        stops.forEach(function (o) {
          var el = o.m.getElement(), inner = el && el.querySelector(".stop");
          var on = !all && ((!!o.st.days && o.st.days.indexOf(d) !== -1) || ends.some(function (p) { return Math.abs(p[0] - o.st.lat) < 0.04 && Math.abs(p[1] - o.st.lon) < 0.05; }));
          var keep = on && keepDot && map.latLngToContainerPoint(o.m.getLatLng()).distanceTo(jp) < 20;
          o.lit = on; o.shown = keep;   // 亮不亮先记下，等画线的圆点走到再点亮
          if (inner) inner.classList.toggle("on", keep);
        });
        badges.forEach(function (b) { var el = b.m.getElement(), bx = el && el.querySelector(".badge"); if (bx) bx.classList.toggle("cur", !all && b.days.indexOf(d) !== -1); });
        declutter();
        hud(d);
        // 镜头：快速滚过好几天时只飞最后停下的那天
        clearTimeout(camTimer);
        var run = function () {
          cancelGlide();
          var bb = all ? L.latLngBounds(R.bounds) : dayBounds(d);
          // 有照片但未能确认地点时仍保留该组，取全图，避免沿用上一组的位置。
          var overview = all || !bb;
          if (!bb) bb = L.latLngBounds(R.bounds);
          var o = pads(overview), z = overview ? map.getBoundsZoom(bb, false, L.point(o.paddingTopLeft).add(o.paddingBottomRight)) : dayZoom(d);
          var same = !overview && Math.abs(map.getZoom() - z) < 0.05;   // 已经是这个比例尺（相邻两天）
          var c = overview ? null : same && !instant ? lazyCam(bb) : clampC(camAt(bb, z), z, bb);
          if (instant || REDUCED) { if (overview) map.fitBounds(bb, o); else map.setView(c, z, { animate: false }); drawRoutes(true); return; }
          var my = active, done = false;
          var fin = function () { if (done || my !== active) return; done = true; drawRoutes(); };
          if (same) {
            var px = map.project(c).distanceTo(map.project(map.getCenter()));
            if (px < 3) { setTimeout(fin, fadeOld ? 550 : 150); return; }   // 不用动：等昨天的线淡下去再开画
            var pdur = Math.min(2.4, Math.max(1.1, 0.9 + px / 700));      // 只平移，时长跟着距离走，1.1–2.4 秒
            setTimeout(fin, pdur * 1000 + 700); glide(c, pdur, fin); return;
          }
          // 要缩放的（全程 ↔ 某一天、跨度特别大的那天）：时长跟着缩放跨度走（2026.12.05 用户："转得太快，看不清"）
          var dz = Math.abs(z - map.getZoom());
          var dur = Math.min(3.2, Math.max(1.4, 1.3 + dz * 0.38));
          if (atlas && was === 0 && !all) dur = Math.min(1.55, 0.95 + dz * 0.14);   // 全程进入单日：近处快落，远处多留一点辨认方向的时间
          map.once("moveend", fin); setTimeout(fin, dur * 1000 + 700);
          if (overview) map.flyToBounds(bb, Object.assign(o, { duration: dur, easeLinearity: 0.15 }));
          else map.flyTo(c, z, { duration: dur, easeLinearity: 0.15 });
        };
        drawnFor = null;
        if (instant || REDUCED) run(); else camTimer = setTimeout(run, atlas && was === 0 && !all ? 50 : 120);
      }

      if ("ResizeObserver" in window) {
        new ResizeObserver(function () {
          if (!host.clientWidth || !host.clientHeight) return;
          host.classList.toggle("compact", host.clientWidth < 560);
          map.invalidateSize(false);
          var d = active; active = null; setDay(d, true);
        }).observe(host);
      }
      function hoverDay(d, on) {   // 行程一览悬停：那天的路线用粗朱线标出来（选中某天时不动它）
        segs.forEach(function (g) { if (g.s.days.indexOf(d) !== -1) { g.hover = on; paint(g); if (!g.on) g.hi.setStyle({ opacity: on ? 1 : 0 }); } });
      }
      // 触控板双指张合（大地图）：以指针为中心，每帧直接换比例，停手后收尾；和手机双指走的是同一条路（_move → _resetView）
      var pinchT = 0, pinchZ = null;
      function pinch(z, at) {
        z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), z));
        if (pinchZ == null) { cancelGlide(); map._stop(); map._moveStart(true, false); }
        var half = map.getSize().divideBy(2), c = map.containerPointToLatLng(half.add(at.subtract(half).multiplyBy(1 - 1 / map.getZoomScale(z, map.getZoom()))));
        pinchZ = z; map._move(c, z, { pinch: true, round: false });
        clearTimeout(pinchT); pinchT = setTimeout(function () { pinchZ = null; map.fire("zoomend"); map._resetView(map.getCenter(), map.getZoom(), true); }, 180);
      }
      setDay(activeDay > 0 ? activeDay : 0, true);
      return { baseReady: baseReady, intro: intro, passedAt: passedAt, setDay: setDay, map: map, hover: hoverDay, atOverview: function () { return !active; },
        refit: function (instant) { var d = active; active = null; setDay(d, instant); },
        drawn: function () { return drawDone; }, pinch: pinch, pinchZoom: function () { return pinchZ == null ? map.getZoom() : pinchZ; } };
    }
    if (!PHOTO_ONLY) {
      mapApi = makeMap($("map"), true);
      if ($("map0")) introApi = makeMap($("map0"), false);
      if (atlas) atlas.ready(mapApi);
    }

    // ================= 照片的悬停浮层（液态玻璃），每天的照片块和全部照片共用 =================
    var CAN_HOVER = matchMedia("(hover: hover) and (min-width: 761px)").matches;
    var dim = $("dim"), lenses = [].slice.call(document.querySelectorAll(".lens")), li = 0, curLens = null;
    var REST = 130, GAP_AFTER_CLOSE = 280, JITTER = 7, RIM = 8;
    var openTile = null, restTimer = 0, closedAt = 0;
    lenses.forEach(function (el) {
      el.addEventListener("transitionend", function (e) { if (e.target === el && e.propertyName === "transform" && !el.classList.contains("on")) el.classList.remove("show"); });
      // 点开的浮层：再点一下 → 从浮层里飞进看图页
      el.addEventListener("click", function () { var a = el._tile; if (a && openTile === a) enter(a); });
      el.addEventListener("mousedown", function (e) { e.preventDefault(); });   // 不抢焦点
    });
    function enter(a) {
      flyFrom = srcOf(a); originBox = a.parentNode;
      closeLens(!!flyFrom.lens);
      location.hash = a.hash;
    }
    function place(el, x, y, sc) { el.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0) scale(" + sc.toFixed(5) + ")"; }
    function onTile(el, a) {
      var r = a.getBoundingClientRect(), pw = el._pw, ph = el._ph, sc = Math.max(r.width / pw, r.height / ph);
      place(el, r.left + scrollX + (r.width - pw * sc) / 2 - RIM * sc, r.top + scrollY + (r.height - ph * sc) / 2 - RIM * sc, sc);
    }
    function openLens(a, tap) {
      if (!CAN_HOVER || openTile === a) return;
      clearTimeout(restTimer);
      if (openTile) closeLens();
      li = 1 - li; var el = lenses[li], band = el.querySelector(".band"), pic = el.querySelector(".pic"), img = pic.querySelector("img");
      var p = a._p, r = a.getBoundingClientRect(), g = a.parentNode.getBoundingClientRect();
      // 点出来的（地图那一段）：更大，可以盖到地图上，限制在整个窗口里；悬停的（全部照片）：限制在网格里
      if (tap) g = { left: 24, right: innerWidth - 24, width: innerWidth - 48 };
      var ph = tap ? Math.min(innerHeight * 0.74, 680) : Math.min(Math.max(r.height * 2.4, 280), innerHeight * 0.56, 460), pw = ph * p.w / p.h;
      var maxW = tap ? Math.min(innerWidth * 0.62, 980) : Math.max(g.width * 0.8, 360);
      if (pw > maxW) { pw = maxW; ph = pw * p.h / p.w; }
      var w = pw + 2 * RIM;
      band.querySelector(".l2").innerHTML = "<span lang=zh-Hans>" + esc(p.cap[1]) + "</span><span class=en>" + esc(p.cap[0]) + "</span><span class=go lang=zh-Hans>再点一下 · 翻看这一" + (C.grouped ? "组" : "天") + " →</span>";
      el.classList.toggle("tap", !!tap);
      el.style.width = w + "px";
      var h = RIM + ph + band.offsetHeight;
      el._pw = pw; el._ph = ph; el._tile = a;
      pic.style.left = RIM + "px"; pic.style.top = RIM + "px"; pic.style.width = pw + "px"; pic.style.height = ph + "px";
      var cx = Math.max(g.left + w / 2, Math.min(g.right - w / 2, r.left + r.width / 2));
      var cy = Math.max(16 + h / 2, Math.min(innerHeight - 16 - h / 2, r.top + r.height / 2));
      el.style.height = h + "px";
      // 大图 160 毫秒内没到，就先用格子里已有的小图浮起来，大图到了再换上
      var small = (a.querySelector("img") || {}).currentSrc || p.low;
      pic.style.backgroundImage = 'url("' + small + '")'; img.style.opacity = 0; setImg(img, p, pw); el.querySelector(".rim").src = small;
      openTile = a; curLens = el;
      var gone = false, go = function () {
        if (gone || openTile !== a || curLens !== el || flying) return;
        gone = true;
        lenses.forEach(function (o) { if (o !== el && !o.classList.contains("on")) o.classList.remove("show"); });
        el.classList.add("snap"); el.classList.remove("on"); el.classList.add("show"); onTile(el, a);
        void el.offsetWidth;
        el.classList.remove("snap"); el.classList.add("on");
        place(el, cx - w / 2 + scrollX, cy - h / 2 + scrollY, 1);
        dim.classList.add("on");
      };
      var sharp = function () { if (el._tile === a) img.style.opacity = ""; go(); };
      if (img.decode) { img.decode().then(sharp, sharp); setTimeout(go, 160); } else sharp();
    }
    function closeLens(instant) {
      clearTimeout(restTimer);
      if (!openTile) return;
      var el = curLens;
      if (el && instant) { el.classList.add("snap"); el.classList.remove("on"); el.classList.remove("show"); void el.offsetWidth; el.classList.remove("snap"); }
      else if (el && el.classList.contains("on")) { el.classList.remove("on"); onTile(el, el._tile); }
      dim.classList.remove("on");
      openTile = null; curLens = null; closedAt = performance.now();
    }
    var flyFrom = null, flying = false;
    function srcOf(a) {
      var el = curLens, o = { key: a.hash, src: a._p.src, low: (a.querySelector("img") || {}).currentSrc || a._p.low, tile: a, t: performance.now(), lens: false, r: 0 };
      if (openTile === a && el && el.classList.contains("on")) { o.rect = el.querySelector(".pic").getBoundingClientRect(); o.r = 10 * o.rect.width / el._pw; o.lens = true; }
      else o.rect = a.getBoundingClientRect();
      return o;
    }
    var restX = -99, restY = -99, restTile = null, originBox = null;
    function bindTiles(box, tap) {
      box.addEventListener("focusin", function (e) { var a = e.target.closest("a"); if (!tap && a && a.matches(":focus-visible")) openLens(a); });
      box.addEventListener("mousemove", function (e) {
        if (tap || !CAN_HOVER || flying) return;
        var a = e.target.closest("a");
        if (openTile) { if (a && a !== openTile) closeLens(); else return; }
        if (!a) return;
        if (a === restTile && Math.abs(e.clientX - restX) < JITTER && Math.abs(e.clientY - restY) < JITTER) return;
        restTile = a; restX = e.clientX; restY = e.clientY;
        clearTimeout(restTimer);
        var wait = Math.max(REST, GAP_AFTER_CLOSE - (performance.now() - closedAt));
        restTimer = setTimeout(function () { openLens(a); }, wait);
      });
      box.addEventListener("mouseleave", function () { if (!tap) { closeLens(); restTile = null; } });
      box.addEventListener("click", function (e) {
        var a = e.target.closest("a");
        if (tap && a && CAN_HOVER && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault();
          if (openTile === a && curLens && curLens.classList.contains("on")) enter(a);   // 浮层开着又点了这张
          else { if (openTile) closeLens(); openLens(a, true); }
          return;
        }
        flyFrom = a && !e.metaKey && !e.ctrlKey && !e.shiftKey ? srcOf(a) : null;
        originBox = box;
        closeLens(!!(flyFrom && flyFrom.lens));
      });
      // 失焦收起只管键盘：点开的浮层被鼠标点到时焦点会落空（relatedTarget 为 null），那次不能收
      box.addEventListener("focusout", function (e) {
        if (box.contains(e.relatedTarget)) return;
        if (curLens && curLens.classList.contains("tap") && performance.now() - pointerAt < 600) return;   // 鼠标点的，交给下面的"点别处收起"
        closeLens();
      });
    }
    addEventListener("scroll", function () { if (openTile) closeLens(); else clearTimeout(restTimer); }, { passive: true });
    // 点开的浮层：点别处 / Esc 收起
    var pointerAt = -1e9;
    addEventListener("pointerdown", function () { pointerAt = performance.now(); }, true);
    // 捕获阶段拦下：蒙着暗层时点别处只负责收起，不顺带点到底下的地图 / 日期条
    document.addEventListener("click", function (e) {
      if (!openTile || !curLens || !curLens.classList.contains("tap")) return;
      if (e.target.closest(".lens") || e.target.closest(".day-tiles a, .atl-strip a")) return;
      e.preventDefault(); e.stopPropagation();
      closeLens();
    }, true);
    addEventListener("keydown", function (e) { if (e.key === "Escape" && openTile && !viewer.classList.contains("open")) closeLens(); });

    // ================= 看图页（引擎与浅色小样相同） =================
    var viewer = $("viewer"), track = $("track"), strip = $("strip"), slides = [], thumbs = [], cur = 0, curDay = 0, openedDay = 0;
    var rail = document.createElement("div"); rail.className = "rail"; track.appendChild(rail);
    function glue(t) { return t.replace(/ · /g, "&nbsp;· "); }
    (function () {
      function svg(dir, size) {
        var d = dir < 0 ? "M19 10.5 13.5 16l5.5 5.5" : "M13 10.5 18.5 16 13 21.5";
        return 'url("data:image/svg+xml,' + encodeURIComponent(
          "<svg xmlns='http://www.w3.org/2000/svg' width='" + size + "' height='" + size + "' viewBox='0 0 32 32'>" +
          "<circle cx='16' cy='16' r='13.5' fill='rgba(28,26,23,0.74)' stroke='rgba(255,255,255,0.9)' stroke-width='1'/>" +
          "<path d='" + d + "' fill='none' stroke='white' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/></svg>") + '")';
      }
      var hi = window.CSS && CSS.supports("cursor", "-webkit-image-set(url(x.png) 1x) 16 16, auto");
      [[-1, "--cur-l", "w-resize"], [1, "--cur-r", "e-resize"]].forEach(function (c) {
        viewer.style.setProperty(c[1], (hi ? "-webkit-image-set(" + svg(c[0], 32) + " 1x, " + svg(c[0], 64) + " 2x)" : svg(c[0], 32)) + " 16 16, " + c[2]);
      });
    })();

    function titleLabel(x) { return x.d.noteZh ? "小记 Notes" : "题页 Title"; }
    function buildDay(n) {
      var x = DAYS[n - 1], nx = DAYS[n];
      curDay = n; rail.innerHTML = "";
      var t = document.createElement("div");
      t.className = "slide text";
      t.innerHTML =
        '<p class="eyebrow"><span lang="zh-Hans">第' + zhNum(n) + unitZh + '</span> · ' + unitEn + ' ' + pad(n) + " · " + esc(x.d.date) + "</p>" +
        '<h2><span lang="zh-Hans">' + glue(esc(x.d.zh)) + '</span><span class="en">' + glue(esc(x.d.en)) + "</span></h2>" +
        (x.d.noteZh ? '<p class="note" lang="zh-Hans">' + esc(x.d.noteZh) + "</p>" : "") +
        '<p class="hint"><span lang="zh-Hans">' + zhNum(x.photos.length) + "张照片</span> · " + x.photos.length + (x.photos.length === 1 ? " photograph" : " photographs") + " →</p>";
      rail.appendChild(t);
      x.photos.forEach(function (p) {
        var f = document.createElement("figure");
        f.className = "slide ph"; f.style.setProperty("--ar", p.w + "/" + p.h); f.style.setProperty("--arn", (p.w / p.h).toFixed(4));
        var fr = document.createElement("div"); fr.className = "frame";
        var img = new Image(); img.alt = p.cap[0]; img.decoding = "async"; img.loading = "eager"; img.draggable = false;
        img.onload = function () { img.classList.add("ok"); };
        fr.style.backgroundImage = 'url("' + p.low + '")';   // 大图没到之前先看到小图
        f._load = function () { f._load = null; var sw = NARROW ? innerWidth : Math.min(innerHeight - 250, 860) * p.w / p.h; setImg(img, p, sw); };
        fr.appendChild(img); f.appendChild(fr);
        var fc = document.createElement("figcaption");
        fc.innerHTML = '<span lang="zh-Hans">' + esc(p.cap[1]) + '</span><span class="en">' + esc(p.cap[0]) + "</span>";
        f.appendChild(fc); rail.appendChild(f);
      });
      if (nx) {
        var e = document.createElement("a");
        e.className = "slide next"; e.href = "#d" + (n + 1);
        e.innerHTML = '<p class="eyebrow"><span lang="zh-Hans">下一' + unitZh + '</span> · ' + unitEn + ' ' + pad(n + 1) + '</p><p class="t"><span lang="zh-Hans">' + esc(nx.d.zh) + '</span><span class="en">' + esc(nx.d.en) + '</span></p><p class="go"><span lang="zh-Hans">继续</span> Continue →</p>';
        rail.appendChild(e);
      }
      slides = [].slice.call(rail.querySelectorAll(".slide"));
      slides.forEach(function (s, i) {
        s.addEventListener("click", function (ev) {
          if (moved) { ev.preventDefault(); return; }
          if (s.classList.contains("next") && s.classList.contains("cur")) return;
          ev.preventDefault();
          if (i !== cur) go(i); else if (s.classList.contains("ph")) go(i + 1);
        });
      });
      strip.innerHTML = ""; thumbs = [];
      function add(el, i, label) { el.type = "button"; el.setAttribute("aria-label", label); el.addEventListener("click", function () { go(i); }); strip.appendChild(el); thumbs[i] = el; }
      var lb = document.createElement("button"); lb.className = "lb";
      lb.innerHTML = '<span lang="zh-Hans">' + (x.d.noteZh ? "小记" : "题页") + "</span>";
      add(lb, 0, titleLabel(x));
      x.photos.forEach(function (p, i) {
        var bt = document.createElement("button"); bt.className = "th"; bt.title = p.cap[1];
        bt.style.setProperty("--arn", (p.w / p.h).toFixed(4));
        var im = new Image(); im.alt = ""; im.decoding = "async"; im.draggable = false; setImg(im, p, 30 * p.w / p.h); bt.appendChild(im);
        add(bt, i + 1, p.cap[1] + " " + p.cap[0]);
      });
      if (nx) { var nb = document.createElement("button"); nb.className = "lb"; nb.innerHTML = '<span lang="zh-Hans">下一' + unitZh + '</span>'; add(nb, slides.length - 1, "下一" + unitZh + " Next " + unitEn); }
      var ind = document.createElement("i"); ind.className = "ind"; ind._fresh = true; strip.appendChild(ind);
      $("v-run-a").innerHTML = '<span lang="zh-Hans">' + esc(chapterName) + "</span> " + esc(C.en) + ' · <span lang="zh-Hans">第' + zhNum(n) + unitZh + "</span> " + unitEn + " " + pad(n);
    }
    var TAU = 150;
    var x = 0, tx = 0, rafId = 0, lastT = 0, dragging = false, moved = false, tw = null;
    function bezier(x1, y1, x2, y2) {
      function c(a1, a2, t) { return ((1 - 3 * a2 + 3 * a1) * t + (3 * a2 - 6 * a1)) * t * t + 3 * a1 * t; }
      function d(a1, a2, t) { return 3 * (1 - 3 * a2 + 3 * a1) * t * t + 2 * (3 * a2 - 6 * a1) * t + 3 * a1; }
      return function (p) {
        if (p <= 0) return 0; if (p >= 1) return 1;
        var t = p;
        for (var k = 0; k < 8; k++) { var e = c(x1, x2, t) - p, s = d(x1, x2, t); if (Math.abs(e) < 1e-5 || !s) break; t -= e / s; }
        return c(y1, y2, Math.max(0, Math.min(1, t)));
      };
    }
    var EASE_JUMP = bezier(0.33, 0, 0.18, 1), EASE_RETARGET = bezier(0.2, 0.5, 0.18, 1);
    function lim() { return Math.min(0, track.clientWidth - rail.offsetWidth); }
    function posOf(i) { var s = slides[i], c = track.clientWidth / 2 - (s.offsetLeft + s.offsetWidth / 2); return Math.max(lim(), Math.min(0, c)); }
    function render() { rail.style.transform = "translate3d(" + x.toFixed(2) + "px,0,0)"; }
    function frame(t) {
      var dt = lastT ? Math.min(50, t - lastT) : 16; lastT = t;
      if (tw && !dragging) {
        if (!tw.t0) tw.t0 = t;
        var p = Math.min(1, (t - tw.t0) / tw.d);
        x = tw.from + (tw.to - tw.from) * tw.e(p);
        if (p >= 1) { tw = null; x = tx; }
      } else if (!dragging) x += (tx - x) * (1 - Math.exp(-dt / TAU));
      render();
      if (dragging || tw || Math.abs(tx - x) > 0.25) rafId = requestAnimationFrame(frame);
      else { x = tx; render(); rafId = 0; lastT = 0; }
    }
    function kick() { if (!rafId) { lastT = 0; rafId = requestAnimationFrame(frame); } }
    function go(i, instant) {
      i = Math.max(0, Math.min(slides.length - 1, i));
      var to = posOf(i), moving = !!rafId && Math.abs(tx - x) > 2;
      var far = cur >= 0 && Math.abs(i - cur) > 1 && Math.abs(to - x) > 2;
      tx = to;
      if (instant || REDUCED) { tw = null; x = tx; render(); }
      else if (far) { tw = { from: x, to: to, t0: 0, d: Math.min(1100, 620 + Math.abs(to - x) * 0.08), e: moving ? EASE_RETARGET : EASE_JUMP }; kick(); }
      else { tw = null; kick(); }
      mark(i);
    }
    function nearest(pos) { var best = 0, d = 1e9; slides.forEach(function (s, i) { var dd = Math.abs(posOf(i) - pos); if (dd < d) { d = dd; best = i; } }); return best; }
    function moveInd(i) {
      var ind = strip.querySelector(".ind"), bt = thumbs[i];
      if (!ind) return;
      if (!bt || !bt.offsetWidth) { ind.style.opacity = 0; return; }
      if (ind._fresh) ind.style.transition = "none";
      ind.style.opacity = 1;
      ind.style.transform = "translateX(" + bt.offsetLeft + "px) scaleX(" + bt.offsetWidth + ")";
      if (ind._fresh) { void ind.offsetWidth; ind.style.transition = ""; ind._fresh = false; }
    }
    // 看图页只先载入眼前这张和左右邻居，其余的随后补上：慢网络下点开就能看
    var restT = 0;
    function loadAround(i) {
      [i, i + 1, i - 1, i + 2].forEach(function (j) { if (slides[j] && slides[j]._load) slides[j]._load(); });
      clearTimeout(restT); restT = setTimeout(function () { slides.forEach(function (s) { if (s._load) s._load(); }); }, 1500);
    }
    function mark(i) {
      loadAround(i);
      if (i === cur && slides[i] && slides[i].classList.contains("cur")) return;
      cur = i;
      slides.forEach(function (s, j) { s.classList.toggle("cur", j === i); s.classList.toggle("bef", j < i); s.classList.toggle("aft", j > i); });
      thumbs.forEach(function (bt, j) { if (bt) bt.classList.toggle("on", j === i); });
      moveInd(i);
      var nph = DAYS[curDay - 1].photos.length, s = slides[i];
      $("v-run-b").textContent = s.classList.contains("ph") ? "" : s.classList.contains("next") ? "下一" + unitZh + " Next" : titleLabel(DAYS[curDay - 1]);
      $("count").textContent = s.classList.contains("ph") ? i + " / " + nph : s.classList.contains("text") ? "0 / " + nph : nph + " / " + nph;
      $("prev").disabled = i === 0; $("next").disabled = i === slides.length - 1;
      history.replaceState(null, "", location.pathname + location.search + "#d" + curDay + (i && s.classList.contains("ph") ? "-" + i : ""));
    }
    var startX = 0, startPos = 0, samples = [], pid = null;
    track.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      dragging = true; moved = false; pid = e.pointerId; tw = null;
      startX = e.clientX; startPos = x; tx = x; samples = [[performance.now(), e.clientX]];
      kick();
    });
    addEventListener("pointermove", function (e) {
      if (!dragging || e.pointerId !== pid) return;
      var dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 6) { moved = true; track.classList.add("dragging"); try { track.setPointerCapture(pid); } catch (_) {} }
      if (!moved) return;
      var nx = startPos + dx, lo = lim();
      if (nx > 0) nx = nx * 0.35; else if (nx < lo) nx = lo + (nx - lo) * 0.35;
      x = tx = nx;
      samples.push([performance.now(), e.clientX]); if (samples.length > 6) samples.shift();
    });
    function endDrag(e) {
      if (!dragging || (e && e.pointerId !== pid)) return;
      dragging = false; track.classList.remove("dragging");
      if (!moved) { tx = posOf(cur); kick(); return; }
      var a = samples[0], bb = samples[samples.length - 1];
      var v = bb && a && bb[0] - a[0] > 0 ? (bb[1] - a[1]) / (bb[0] - a[0]) : 0;
      var target = nearest(x + v * 220);
      if (target === cur && Math.abs(x - posOf(cur)) > 40) target = cur + (x < posOf(cur) ? 1 : -1);
      cur = -1; go(target);
      setTimeout(function () { moved = false; }, 0);
    }
    addEventListener("pointerup", endDrag);
    addEventListener("pointercancel", endDrag);
    track.addEventListener("dragstart", function (e) { e.preventDefault(); });
    var wheelLocked = false, wheelTimer = 0, lastMag = 0;
    track.addEventListener("wheel", function (e) {
      e.preventDefault();
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (e.deltaMode === 1) d *= 16;
      var mag = Math.abs(d);
      clearTimeout(wheelTimer); wheelTimer = setTimeout(function () { wheelLocked = false; lastMag = 0; }, 180);
      if (wheelLocked && mag > lastMag * 2.2 && mag > 30) wheelLocked = false;
      lastMag = mag;
      if (wheelLocked || mag < 3) return;
      wheelLocked = true; go(cur + (d > 0 ? 1 : -1));
    }, { passive: false });
    $("prev").onclick = function () { go(cur - 1); };
    $("next").onclick = function () { go(cur + 1); };

    function flyImg(o) {
      var A = o.from, B = o.to, big = B.width * B.height >= A.width * A.height ? B : A;
      var f = document.createElement("div"); f.className = "flyer" + (o.back ? " back" : "") + (o.lift ? " lift" : "");
      f.innerHTML = '<div class="sh"></div><div class="clip"></div>';
      var clip = f.lastChild, im = new Image(); im.alt = ""; im.src = o.src; clip.appendChild(im);
      f.style.left = big.left + "px"; f.style.top = big.top + "px"; f.style.width = big.width + "px"; f.style.height = big.height + "px";
      function at(r, rad) {
        var sx = r.width / big.width, sy = r.height / big.height;
        f.style.transform = "translate3d(" + (r.left - big.left).toFixed(2) + "px," + (r.top - big.top).toFixed(2) + "px,0) scale(" + sx.toFixed(5) + "," + sy.toFixed(5) + ")";
        clip.style.borderRadius = (rad / sx).toFixed(2) + "px";
      }
      var done = false;
      function end() { if (done) return; done = true; flying = false; if (o.onEnd) o.onEnd(); f.remove(); }
      function start() {
        at(A, o.r0 || 0); document.body.appendChild(f);
        if (o.onStart) o.onStart();
        void f.offsetWidth;
        f.classList.add("go"); at(B, o.r1 || 0);
        f.addEventListener("transitionend", function (e) { if (e.target === f && e.propertyName === "transform") end(); });
        setTimeout(end, 1500);
      }
      flying = true;
      var begun = false, go = function () { if (begun) return; begun = true; start(); };
      if (!im.decode) { go(); return; }
      im.decode().then(go, go);
      if (o.low) setTimeout(function () { if (begun) return; im.src = o.low; im.decode().then(go, go); }, 160);   // 大图还没到：先用小图飞过去
    }
    function inView(r) { return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; }

    // 关闭：回到打开前的位置；看的过程中翻到了别的一天，就回到那一天（地图也跟过去）。看得见原照片就飞回去
    var savedY = 0, opener = null;
    function hideViewer() {
      if (!viewer.classList.contains("open")) return;
      viewer.classList.remove("open"); document.body.classList.remove("lock");
      $("main").inert = false;
      document.querySelector(".top").inert = false;
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
    }
    function closeHere() {
      var s = slides[cur], back = null;
      if (!REDUCED && s && s.classList.contains("ph") && viewer.classList.contains("open")) {
        var fr = s.querySelector(".frame");
        var bp = DAYS[curDay - 1].photos[cur - 1], bi = fr.querySelector("img");
        back = { fr: fr, rect: fr.getBoundingClientRect(), key: "#d" + curDay + "-" + cur, src: (bi && bi.currentSrc) || bp.src, low: bp.low };
      }
      history.pushState(null, "", location.pathname + location.search + (atlas && atlas.day() ? "#day-" + atlas.day() : ""));
      hideViewer();
      if (atlas) {   // 大地图：从印样点开的回印样；从照片条、卡片点开后翻到了别的天，或直接打开链接进来的，地图跟到那一天
        if (originBox === grid || (originBox && curDay === openedDay)) scrollTo(0, savedY);
        else { atlas.show(curDay); originBox = atlas.strip; }
      }
      else if (curDay === openedDay) scrollTo(0, savedY);
      else { var dayEl = $("day-" + curDay); if (dayEl) { dayEl.scrollIntoView({ block: "start" }); originBox = dayEl.querySelector(".tiles"); } }
      if (!back) return;
      var sel = 'a[href="' + back.key + '"]', tile = originBox && originBox.querySelector(sel);
      if (!tile || !inView(tile.getBoundingClientRect())) tile = [].slice.call(document.querySelectorAll(".tiles " + sel + ", .atl-card.on " + sel)).filter(function (t) { return inView(t.getBoundingClientRect()); })[0];
      if (!tile) return;
      var r = tile.getBoundingClientRect(), ti = tile.querySelector("img");
      closeLens(true);
      flyImg({ src: back.src, low: back.low, from: back.rect, to: r, back: true,
        onStart: function () { back.fr.style.visibility = "hidden"; ti.style.visibility = "hidden"; },
        onEnd: function () { ti.style.visibility = ""; back.fr.style.visibility = ""; } });
    }
    $("v-close").onclick = closeHere;

    function openViewer(n, k) {
      var wasOpen = viewer.classList.contains("open");
      if (!wasOpen) { savedY = scrollY; openedDay = n; }
      if (curDay !== n || !slides.length) buildDay(n);
      k = k || 0;
      var f = flyFrom; flyFrom = null;
      var fly = !wasOpen && !REDUCED && f && f.key === "#d" + n + "-" + k && performance.now() - f.t < 2000 && slides[k] && slides[k].classList.contains("ph");
      viewer.classList.toggle("fly", !!fly);
      viewer.classList.add("open"); document.body.classList.add("lock");
      cur = -1; go(k, true);
      if (!wasOpen) {
        opener = document.activeElement;
        $("main").inert = true;
        document.querySelector(".top").inert = true;
        $("v-close").focus({ preventScroll: true });
      }
      if (!fly) return;
      var fr = slides[k].querySelector(".frame"), im = fr.querySelector("img"), ti = f.tile.querySelector("img");
      fr.style.visibility = "hidden";
      flyImg({ src: f.src, low: f.low, from: f.rect, to: fr.getBoundingClientRect(), r0: f.r, lift: f.lens,
        onStart: function () { ti.style.visibility = "hidden"; },
        onEnd: function () {
          im.style.transition = "none"; im.classList.add("ok"); fr.style.visibility = "";
          void im.offsetWidth; im.style.transition = "";
          ti.style.visibility = ""; viewer.classList.remove("fly");
        } });
    }

    function route() {
      var h = location.hash, m = h.match(/^#d(\d+)(?:-(\d+))?$/);
      if (m && DAYS[+m[1] - 1]) {
        var shot = +m[2] || 0;
        openViewer(+m[1], shot <= DAYS[+m[1] - 1].photos.length ? shot : 0);
        return;
      }
      hideViewer();
      var dm = h.match(/^#day-(\d+)$/);
      if (atlas && dm) { if (DAYS[+dm[1] - 1] && +dm[1] !== atlas.day()) atlas.show(+dm[1]); return; }
      var target = h && $(h.slice(1));
      if (target) target.scrollIntoView({ behavior: "auto" });
    }
    addEventListener("hashchange", route);
    addEventListener("keydown", function (e) {
      if (!viewer.classList.contains("open")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); }
      else if (e.key === "Home") { e.preventDefault(); go(0); }
      else if (e.key === "End") { e.preventDefault(); go(slides.length - 1); }
      else if (e.key === "Escape") closeHere();
    });
    addEventListener("resize", function () { if (viewer.classList.contains("open")) { var c = cur; cur = -1; go(c, true); } });
    route();
    // 首页等处链接到 japan.html#day-13：内容是脚本画出来的，浏览器自己跳不过去，画好后手动滚过去
    var dm = location.hash.match(/^#day-(\d+)$/);
    if (dm && atlas && "ResizeObserver" in window) {   // 封面高度会因字体换上而变：读者动之前（最多 4 秒）一直把地图对齐在整屏
      var ro2 = new ResizeObserver(function () { $("atl").scrollIntoView({ block: "start" }); }), EV2 = ["wheel", "touchstart", "keydown", "pointerdown"];
      var stop2 = function () { ro2.disconnect(); EV2.forEach(function (t) { removeEventListener(t, stop2, true); }); };
      ro2.observe(cover); EV2.forEach(function (t) { addEventListener(t, stop2, { capture: true, passive: true }); }); setTimeout(stop2, 4000);
    }
    if (dm && $("day-" + dm[1])) {
      var tgt = $("day-" + dm[1]);
      tgt.classList.add("in");
      // 程序滚动有时不触发 IntersectionObserver（落点没变就不报），所以这里直接把地图切到那一天
      var keep = function () { tgt.scrollIntoView({ block: "start" }); activate(+dm[1]); };
      requestAnimationFrame(keep);
      // 字体换上后印样会重排、高度变化，把滚好的位置推走；读者自己动之前（最多 4 秒）一直对准那一天
      if ("ResizeObserver" in window) {
        var ro = new ResizeObserver(keep), EV = ["wheel", "touchstart", "keydown", "pointerdown"];
        var stopKeep = function () { ro.disconnect(); EV.forEach(function (t) { removeEventListener(t, stopKeep, true); }); };
        ro.observe($("sheet"));
        EV.forEach(function (t) { addEventListener(t, stopKeep, { capture: true, passive: true }); });
        setTimeout(stopKeep, 4000);
      }
    }
  }

  boot();
})();
