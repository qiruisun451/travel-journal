(function () {
  document.documentElement.classList.add("js");

  /* ---------- helpers ---------- */
  function roman(n) {
    var map = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]], s = "";
    map.forEach(function (m) { while (n >= m[0]) { s += m[1]; n -= m[0]; } });
    return s;
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") el.className = attrs[k];
      else if (k === "text") el.textContent = attrs[k];
      else el.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }
  function zh(text) { return h("span", { class: "zh", lang: "zh-Hans", text: text }); }

  // 照片框：文件存在就显示照片，不存在就显示写着文件名的占位框
  // 已导入的照片在 data/<chapter>-photos.js 里登记了宽高，相框按照片原比例显示，不裁切
  // 第二章起照片是 AVIF：格子里用 1000px 的小图，大屏用 1800px；不支持 AVIF 的旧浏览器退回 1000px 的 JPEG
  function photo(src, alt, ratio, sizes) {
    var frame = h("div", { class: "ph" });
    var size = (window.PHOTOS || {})[src.replace(/^photos\//, "")];
    frame.style.aspectRatio = size ? size[0] + "/" + size[1] : (ratio || "4/5");
    var img = new Image();
    img.alt = alt; img.decoding = "async";
    if (size) { img.loading = "lazy"; img.width = size[0]; img.height = size[1]; }
    img.onerror = function () {
      (pic || img).remove();
      frame.classList.add("empty");
      frame.appendChild(h("span", { class: "ph-label", text: src }));
    };
    var pic = null;
    if (size && size[2] === "avif") {
      var stem = src.replace(/\.jpg$/, "");
      pic = h("picture", null, h("source", {
        type: "image/avif",
        srcset: stem + "-1000.avif 1000w, " + stem + ".avif " + size[0] + "w",
        sizes: sizes || "(min-width: 900px) 30vw, 50vw"
      }));
      pic.appendChild(img);
    }
    img.src = src;
    frame.appendChild(pic || img);
    return frame;
  }

  // 首屏大图：AVIF 章节用 1800px 的 .avif，载入失败再退回 .jpg
  function heroSrc(src) {
    var size = (window.PHOTOS || {})[src.replace(/^photos\//, "")];
    return size && size[2] === "avif" ? src.replace(/\.jpg$/, ".avif") : src;
  }

  function shotCount(chapterId, day) {
    var n = 0;
    while ((window.PHOTOS || {})[chapterId + "/" + pad(day) + "-" + (n + 1) + ".jpg"]) n++;
    return n;
  }

  function shotPath(chapterId, day, shot) {
    return "photos/" + chapterId + "/" + pad(day) + "-" + shot + ".jpg";
  }

  /* ---------- home ---------- */
  function renderHome() {
    var list = document.getElementById("chapter-list");
    if (!list || !window.CHAPTERS) return;
    var byId = {};
    (window.ALL_CHAPTERS || []).forEach(function (c) { if (c) byId[c.id] = c; });

    // 章节卷：每章一卷，后面跟一卷"未冲洗"的下一站
    window.CHAPTERS.forEach(function (c, i) {
      var data = byId[c.id] || {};
      list.appendChild(h("li", { class: "reveal" },
        h("a", { class: "roll", href: c.href },
          c.cover ? h("span", { class: "roll-media" },
            h("img", { class: "roll-cover", src: c.cover, alt: "", loading: "lazy", width: 1536, height: 1024 })) : null,
          h("span", { class: "roll-body" },
            h("span", { class: "roll-kicker", text: "Roll " + roman(i + 1) + " · " + c.metaEn }),
            h("span", { class: "roll-name" },
              h("span", { class: "roll-en", text: c.en }),
              h("span", { class: "roll-zh", lang: "zh-Hans", text: c.zh + " · " + c.metaZh })),
            h("span", { class: "roll-route" },
              data.routeEn || "", data.routeZh ? zh(data.routeZh) : null,
              h("span", { class: "roll-open" }, "Open the roll ", h("span", { lang: "zh-Hans", text: "阅读" }), " ", h("span", { class: "roll-arrow", text: "→" })))
          ))));
    });
    list.appendChild(h("li", { class: "reveal" },
      h("div", { class: "roll-next" },
        h("span", { class: "roll-kicker", text: "Roll " + roman(window.CHAPTERS.length + 1) + " · Undeveloped 未冲洗" }),
        h("span", { class: "roll-next-name" }, "Next ", h("span", { lang: "zh-Hans", text: "下一站" })))));

    hero(window.ALL_CHAPTERS || []);
  }

  /* ---------- home hero: 各章精选随机轮换 ---------- */
  function hero(chapters) {
    var stage = document.getElementById("hero-slides"),
        cap = document.getElementById("hero-cap"),
        dots = document.getElementById("hero-dots");
    if (!stage || !cap || !dots) return;

    var meta = {};
    (window.CHAPTERS || []).forEach(function (c) { meta[c.id] = c; });
    var pool = [];
    chapters.forEach(function (c) {
      if (!c || !c.highlights || !meta[c.id]) return;
      c.highlights.forEach(function (item) {
        var d = (c.days || [])[item.day - 1] || {};
        pool.push({
          src: shotPath(c.id, item.day, item.shot),
          href: meta[c.id].href + "#day-" + item.day,
          kicker: meta[c.id].en + " " + meta[c.id].zh + " · " + (d.date || ""),
          en: roman(item.day) + ". " + item.en,
          zh: item.zh,
        });
      });
    });
    if (!pool.length) return;

    // 全屏背景会裁切：宽屏只轮换横图，竖屏（手机）只轮换竖图；同方向的不足两张时才混用
    var sizes = window.PHOTOS || {};
    var wide = window.innerWidth >= window.innerHeight;
    var fit = pool.filter(function (p) {
      var s = sizes[p.src.replace(/^photos\//, "")];
      return !s || (s[0] >= s[1]) === wide;
    });
    if (fit.length >= 2) pool = fit;

    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var SECONDS = 6, cur = -1, timer = null, want = -1;
    var n = pool.length;

    // 从随机的一张开始，之后按顺序往后放；左右箭头、方向键、左右滑动都能手动切换
    var imgs = pool.map(function (p, i) {
      var img = h("img", { class: "hero-slide", alt: "", decoding: "async" });
      stage.appendChild(img);
      var b = h("button", { class: "hero-dot", type: "button", "aria-label": (i + 1) + " / " + n + " · " + p.zh, "aria-pressed": "false" }, h("span"));
      b.addEventListener("click", function () { go(i); });
      dots.appendChild(b);
      return img;
    });

    // 左右箭头放在首屏两侧、垂直居中
    if (n > 1) {
      var heroBox = stage.closest(".hero") || stage.parentNode;
      var prevBtn = h("button", { class: "hero-arrow prev", type: "button", "aria-label": "Previous photo 上一张", text: "←" });
      var nextBtn = h("button", { class: "hero-arrow next", type: "button", "aria-label": "Next photo 下一张", text: "→" });
      prevBtn.addEventListener("click", function () { step(-1); });
      nextBtn.addEventListener("click", function () { step(1); });
      heroBox.appendChild(prevBtn);
      heroBox.appendChild(nextBtn);
    }

    function load(i, then) {
      var img = imgs[i];
      if (img.dataset.ready) { if (then) then(); return; }
      img.onload = function () { img.dataset.ready = "1"; if (then) then(); };
      img.onerror = function () {
        if (/\.avif$/.test(img.src)) { img.src = pool[i].src; return; }  // 旧浏览器：退回 JPEG
        if (then) then();
      };
      if (!img.getAttribute("src")) img.src = heroSrc(pool[i].src);
    }
    function show(i) {
      want = i;  // 连点时只显示最后点到的那张
      load(i, function () {
        if (want !== i) return;
        if (cur >= 0) imgs[cur].classList.remove("on");
        imgs[i].classList.add("on");
        Array.prototype.forEach.call(dots.children, function (b, j) {
          b.classList.toggle("on", j === i);
          b.setAttribute("aria-pressed", j === i ? "true" : "false");
        });
        var p = pool[i];
        cap.href = p.href;
        cap.textContent = "";
        cap.appendChild(h("span", { class: "hero-kicker", text: p.kicker }));
        cap.appendChild(h("span", { class: "hero-zh", lang: "zh-Hans", text: p.zh }));
        cap.appendChild(h("span", { class: "hero-en", text: p.en }));
        cur = i;
        // 预先加载前后两张，手动切换时不闪
        load((i + 1) % n);
        load((i - 1 + n) % n);
      });
    }
    function go(i) { show(i); restart(); }
    function step(d) { go((((want < 0 ? cur : want) + d) % n + n) % n); }
    function restart() {
      clearInterval(timer);
      if (!still && n > 1) timer = setInterval(function () { if (!document.hidden) step(1); }, SECONDS * 1000);
    }

    if (n > 1) {
      var heroEl = stage.closest(".hero") || stage.parentNode;
      // 键盘：首屏还在视线里时，← → 切换
      document.addEventListener("keydown", function (e) {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || "")) return;
        if (heroEl.getBoundingClientRect().bottom < window.innerHeight * 0.5) return;
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      });
      // 手机：左右滑动（明显偏水平才算，不影响上下滚动）
      var sx = 0, sy = 0, touching = false;
      heroEl.addEventListener("touchstart", function (e) {
        if (e.touches.length !== 1) { touching = false; return; }
        touching = true; sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      }, { passive: true });
      heroEl.addEventListener("touchend", function (e) {
        if (!touching) return;
        touching = false;
        var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      }, { passive: true });
      // 触控板：两指左右划（每次手势只切一张）
      var wheelLock = 0;
      heroEl.addEventListener("wheel", function (e) {
        if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) return;
        var now = Date.now();
        if (now < wheelLock) { wheelLock = now + 400; return; }
        wheelLock = now + 400;
        step(e.deltaX > 0 ? 1 : -1);
      }, { passive: true });
    }

    show(Math.floor(Math.random() * n));
    restart();
  }

  /* ---------- chapter ---------- */
  function renderChapter() {
    var c = window.CHAPTER, root = document.getElementById("chapter");
    if (!root || !c) return;

    // 首屏：一张代表照片铺满一屏，标题、日期、一句导语和三个数字压在照片左下；右下角"路线 ↓"往下引。
    // 照片用 data/<id>.js 的 coverShot（某天第几张），导语 introEn/introZh，数字 stats。
    var chapterLabel = h("p", { class: "label" }, "Chapter " + roman(c.number) + " · ", zh("第" + "一二三四五六七八九十"[c.number - 1] + "章"));
    var shot = c.coverShot || (c.highlights && c.highlights[0]) || { day: 1, shot: 1 };
    var coverSrc = shotPath(c.id, shot.day, shot.shot);
    var coverImg = h("img", { src: heroSrc(coverSrc), alt: "", decoding: "async" });
    coverImg.onerror = function () { if (coverImg.src.indexOf(".avif") > 0) coverImg.src = coverSrc; };
    var cover = h("header", { class: "chapter-cover cover-hero" },
      h("div", { class: "cover-photo" }, coverImg),
      h("div", { class: "cover-text" },
        chapterLabel,
        h("h1", { class: "chapter-title", text: c.en }),
        h("p", { class: "cover-sub" }, zh(c.zh), h("span", { class: "cover-dates", text: c.dates })),
        c.introEn ? h("p", { class: "cover-intro" }, c.introEn, h("br"), zh(c.introZh)) : null,
        h.apply(null, ["ul", { class: "cover-stats" }].concat((c.stats || []).map(function (st) {
          return h("li", null, h("b", { text: st[0] }), h("span", null, st[1], " ", zh(st[2])));
        })))),
      h("a", { class: "cover-next label", href: "#route" }, "The route ", zh("路线"), " ↓"));
    root.appendChild(cover);

    var mapHost = h("div", { class: "chapter-maps", id: "chapter-maps" });
    root.appendChild(h("section", { id: "route" },
      h("div", { class: "section-head" }, h("h2", { class: "label" }, h("span", { class: "pg", text: "02" }), "The route ", zh("路线")),
        h("span", { class: "label", text: c.days.length + " days" })),
      mapHost));

    if (window.renderChapterMaps) window.renderChapterMaps(mapHost);

    // 每天：只留标题；照片排成一条，同一天的照片等高（横图 3:2、竖图 3:4），往下滚时整条横向平移，
    // 每张照片下面一句说明 + 地点（data/<章节>-photos.js 里的 window.CAPTIONS）
    var days = h("ol", { class: "days" });
    c.days.forEach(function (d, i) {
      var n = i + 1, count = shotCount(c.id, n);
      var dayLabel = "Day " + pad(n) + " · " + d.date;
      var head = h("header", { class: "day-head" },
        h("p", { class: "label day-meta" }, h("span", { text: dayLabel }),
          count ? h("span", { class: "day-count", text: "01 / " + pad(count) }) : null),
        // 中文在上、是主标题；英文地名在下、做小字
        h("h3", null, h("span", { class: "t-zh", lang: "zh-Hans", text: d.zh }), h("span", { class: "t-en", text: d.en })));
      var panel = h("div", { class: "day-panel" }, head);
      if (count) {
        var strip = h("div", { class: "strip" });
        for (var k = 1; k <= count; k++) {
          var src = shotPath(c.id, n, k), key = src.replace(/^photos\//, "");
          var size = (window.PHOTOS || {})[key], cap = (window.CAPTIONS || {})[key];
          var land = !size || size[0] >= size[1];
          var frame = photo(src, cap ? cap[0] : d.en + ", photo " + k, null,
            land ? "(min-width: 900px) 62vw, 92vw" : "(min-width: 900px) 32vw, 48vw");
          frame.style.aspectRatio = "";
          strip.appendChild(h("figure", { class: "pf " + (land ? "land" : "port") }, frame,
            h("figcaption", null,
              h("span", { class: "pday", text: dayLabel }),
              cap ? h("span", { class: "pzh", lang: "zh-Hans", text: cap[1] }) : null,
              cap ? h("span", { class: "pen", text: cap[0] }) : null)));
        }
        panel.appendChild(h("div", { class: "strip-view" }, strip));
        panel.appendChild(h("div", { class: "strip-bar", "aria-hidden": "true" }, h("i")));
      }
      days.appendChild(h("li", { class: "day" + (count ? "" : " text-only"), id: "day-" + n },
        h("div", { class: "day-stage" }, panel)));
    });
    root.appendChild(h("section", { id: "days" },
      h("div", { class: "section-head" }, h("h2", { class: "label" }, h("span", { class: "pg", text: "03" }), "Day by day ", zh("逐日行程")),
        h("span", { class: "label", text: c.dates })),
      days));

    root.appendChild(h("nav", { class: "chapter-foot block", "aria-label": "Chapter navigation" },
      h("a", { href: "index.html#chapters" }, "← All chapters ", zh("全部章节")),
      h("a", { href: "#top" }, "Back to top ", zh("回到顶部"), " ↑")));
  }

  /* ---------- 惯性滚动（章节页，电脑上）：页面滚动带一点阻尼，停下时轻轻吸到最近的"页"或某一天的开头 ---------- */
  // 用 Lenis（和动效练习场同一个库）。手机触屏、减少动态效果时保持原生滚动 + CSS 吸附。
  var smooth = null;
  function smoothScroll() {
    if (!document.body.classList.contains("chapter-page")) return;
    // Lenis 从外网 CDN 异步加载（<script async>），网络慢时不挡住页面；还没到就等它到了再开
    if (!window.Lenis) {
      var tag = document.querySelector('script[src*="lenis"]');
      if (tag && !tag.dataset.waiting) { tag.dataset.waiting = "1"; tag.addEventListener("load", smoothScroll); }
      return;
    }
    if (smooth) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !window.matchMedia("(pointer: fine)").matches) return;
    smooth = new Lenis({ lerp: 0.08, wheelMultiplier: 0.9, gestureOrientation: "both" });
    document.documentElement.classList.add("smooth");
    (function loop(t) { smooth.raf(t); requestAnimationFrame(loop); })(performance.now());
    // 页内链接（回到顶部、#day-N）也走平滑滚动
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute("href").slice(1), t = id === "top" ? 0 : document.getElementById(id);
      if (t === null) return;
      e.preventDefault();
      smooth.scrollTo(t, { duration: 1.4 });
    });
    // 停下来时，离某个"页"或某一天开头不到五分之一屏，就慢慢滑过去对齐
    var timer = 0;
    smooth.on("scroll", function () { clearTimeout(timer); timer = setTimeout(settle, 180); });
    function settle() {
      if (smooth.isScrolling) return;
      var y = window.scrollY, vh = window.innerHeight, best = null;
      var pts = Array.prototype.map.call(document.querySelectorAll("#route, #days, .day"), function (el) {
        return el.getBoundingClientRect().top + y;
      });
      pts.forEach(function (pt) { if (Math.abs(pt - y) < vh * 0.2 && (best === null || Math.abs(pt - y) < Math.abs(best - y))) best = pt; });
      if (best !== null && Math.abs(best - y) > 2) smooth.scrollTo(best, { duration: 0.9, easing: function (t) { return 1 - Math.pow(1 - t, 3); } });
    }
  }

  /* ---------- day strips: pinned while the page scrolls, photos move sideways ---------- */
  // 每天一个"舞台"：舞台高度 = 一屏 + 照片条超出屏幕的宽度；舞台里的面板 sticky 在屏幕上，
  // 往下滚多少，照片条就往左移多少（带一点跟随延迟）。减少动态效果时退回普通的横向滑动。
  function pinStrips() {
    var stages = Array.prototype.slice.call(document.querySelectorAll(".day-stage"))
      .filter(function (st) { return st.querySelector(".strip"); });
    if (!stages.length) return;
    var root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { root.classList.add("no-pin"); return; }
    root.classList.add("pin");
    var SPEED = 1.6;   // 往下滚 1px，照片条横移 1.6px：一天十来张照片不用滚太久
    // 不留"停顿"（滚了却什么都不动，会像卡住）。改成阻尼：每天开头、结尾照片条走得慢，中间正常，
    // 速度曲线 f'(p) = 1 - K·cos(2πp)，两端是 1-K，始终在动
    var K = 0.7;
    function damp(p) { return p - K * Math.sin(2 * Math.PI * p) / (2 * Math.PI); }
    // 有惯性滚动（电脑）时页面本身已经平滑，照片条只需轻微跟随；手机原生滚动时多跟随一些
    // （Lenis 是异步加载的，可能比这里晚到，所以每帧再判断）
    var raf = 0, vh = window.innerHeight;
    var items = stages.map(function (st) {
      return { stage: st, panel: st.querySelector(".day-panel"), view: st.querySelector(".strip-view"),
        strip: st.querySelector(".strip"), bar: st.querySelector(".strip-bar i"), count: st.querySelector(".day-count"),
        figs: st.querySelectorAll(".pf"), dist: 0, cur: 0, target: 0, p: 0, shown: 0 };
    });
    function measure() {
      vh = window.innerHeight;
      items.forEach(function (it) {
        it.dist = Math.max(0, it.strip.scrollWidth - it.view.clientWidth);
        it.stage.style.height = (it.panel.offsetHeight + it.dist / SPEED) + "px";
        it.lefts = Array.prototype.map.call(it.figs, function (f) { return f.offsetLeft - it.figs[0].offsetLeft; });
      });
      update();
    }
    function update() {
      items.forEach(function (it) {
        var r = it.stage.getBoundingClientRect();
        it.p = it.dist ? Math.min(1, Math.max(0, -r.top * SPEED / it.dist)) : 0;
        it.target = damp(it.p) * it.dist;
        // 进场、离场：面板内容跟着滚动慢半拍，并在交接时淡一点，前后两天自然叠过去
        it.enter = r.top > 0 ? Math.max(0, 1 - r.top / vh) : 1;
        it.exit = r.bottom < vh ? Math.max(0, r.bottom / vh) : 1;
        it.near = r.bottom > -vh && r.top < 2 * vh;
      });
      if (!raf) raf = requestAnimationFrame(tick);
    }
    function tick() {
      raf = 0;
      var moving = false;
      items.forEach(function (it) {
        if (!it.near && it.cur === it.target) return;
        var d = it.target - it.cur;
        if (Math.abs(d) > 0.4) { it.cur += d * (smooth ? 0.3 : 0.14); moving = true; } else it.cur = it.target;
        if (it.near) {
          var a = Math.min(it.enter, it.exit), ease = a * a * (3 - 2 * a);
          var lag = (1 - it.enter) * 0.18 * vh - (1 - it.exit) * 0.12 * vh;
          it.panel.style.setProperty("--o", (0.3 + 0.7 * ease).toFixed(3));
          it.panel.style.setProperty("--y", lag.toFixed(1) + "px");
        }
        it.strip.style.transform = "translate3d(" + (-it.cur).toFixed(1) + "px,0,0)";
        if (it.bar) it.bar.style.transform = "scaleX(" + (it.dist ? it.cur / it.dist : 1).toFixed(4) + ")";
        // 计数：屏幕左侧三分之一处正对着第几张（滚到底时算最后一张）
        var k = 0, edge = it.cur + it.view.clientWidth / 3;
        while (k < it.lefts.length && it.lefts[k] <= edge) k++;
        if (it.p >= 0.999) k = it.figs.length;
        k = Math.max(1, k);
        if (it.count && k !== it.shown) { it.shown = k; it.count.textContent = pad(k) + " / " + pad(it.figs.length); }
      });
      if (moving) raf = requestAnimationFrame(tick);
    }
    // 触控板横向滑、手机左右滑：换算成往下滚
    items.forEach(function (it) {
      it.panel.addEventListener("wheel", function (e) {
        if (smooth) return;   // 惯性滚动已把横向手势换算成纵向
        if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && it.dist) { e.preventDefault(); window.scrollBy(0, e.deltaX / SPEED); }
      }, { passive: false });
      var x0 = null, y0 = 0, lock = null;
      it.view.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; lock = null; }, { passive: true });
      it.view.addEventListener("touchmove", function (e) {
        if (x0 === null) return;
        var dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
        if (lock === null && Math.abs(dx) + Math.abs(dy) > 8) lock = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (lock === "x") { e.preventDefault(); window.scrollBy(0, -dx / SPEED); x0 = e.touches[0].clientX; }
      }, { passive: false });
    });
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", measure);
    window.addEventListener("load", measure);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
    measure();
  }

  /* ---------- 回到顶部：右下角，滚过首屏后出现 ---------- */
  function toTop() {
    var btn = document.querySelector(".to-top");
    if (!btn) return;
    // 花押没有底框：正压在照片上（封面或逐日照片）时换亮朱红，回到纸面再变回叠印的朱红
    var seal = document.querySelector(".corner.seal");
    var queued = false;
    function overPhoto() {
      var r = seal.getBoundingClientRect();
      return document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).some(function (el) {
        return !seal.contains(el) && el.closest(".cover-photo, .pf");
      });
    }
    function check() {
      queued = false;
      btn.classList.toggle("show", window.scrollY > window.innerHeight * 0.8);
      if (seal) seal.classList.toggle("on-photo", overPhoto());
    }
    // 首次定好颜色之后再打开过渡，免得一进页面就看到颜色渐变
    if (seal) setTimeout(function () { check(); seal.classList.add("ready"); }, 120);
    window.addEventListener("scroll", function () {
      if (!queued) { queued = true; requestAnimationFrame(check); }
    }, { passive: true });
    check();
    // 没有惯性滚动时（手机）也平滑回顶，并且不在地址栏留下 #top
    btn.addEventListener("click", function (e) {
      if (smooth) return;
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------- reveal on scroll ---------- */
  function reveal() {
    var pending = Array.prototype.slice.call(document.querySelectorAll(".reveal"));
    function check() {
      var limit = window.innerHeight * 0.94;
      pending = pending.filter(function (el) {
        var r = el.getBoundingClientRect();
        if (r.top < limit && r.bottom > 0) { el.classList.add("in"); return false; }
        return true;
      });
      if (!pending.length) {
        window.removeEventListener("scroll", check);
        window.removeEventListener("resize", check);
      }
    }
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    window.addEventListener("load", check);
    check();
  }

  renderHome();
  renderChapter();
  smoothScroll();
  pinStrips();
  toTop();
  reveal();

  // 带 #day-N 进入章节页时，内容是脚本生成的，需要手动滚动到位
  if (location.hash) {
    var target = document.getElementById(location.hash.slice(1));
    if (target) {
      var go = function () { target.scrollIntoView({ behavior: "instant", block: "start" }); };
      go();
      // 网络字体加载完后版面高度会变，再定位一次
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
      window.addEventListener("load", go);
    }
  }
})();
