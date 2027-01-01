// 首页脚本：首屏照片轮换 + 章节卷。章节页不用这个文件（它们用 js/chapter.js 和 js/atlas.js）。
// 要改内容不用动这里：章节目录在 data/chapters.js，轮换哪些照片在 data/<章节>.js 的 highlights。
(function () {
  document.documentElement.classList.add("js");

  /* ---------- 小工具 ---------- */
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

  // 照片的三种文件：原图 DD-K.jpg（西藏另有 1800 的 .avif）、小图 DD-K-480.avif
  function sizeOf(src) { return (window.PHOTOS || {})[src.replace(/^photos\//, "")]; }
  function big(src) { var s = sizeOf(src); return s && s[2] === "avif" ? src.replace(/\.jpg$/, ".avif") : src; }
  function small(src) {
    var id = src.split("/")[1];
    return (window.PHOTO_SMALL || {})[id] ? src.replace(/\.jpg$/, "-480.avif") : "";
  }

  /* ---------- 一份目录：封面合并同一合集，年表保留每次行程 ---------- */
  function rolls() {
    var section = document.getElementById("chapters");
    var list = document.getElementById("chapter-list"), timeline = document.getElementById("year-list");
    if (!list || !window.CHAPTERS) return;
    var nav = section.querySelector(".catalog-nav"), title = document.getElementById("catalog-title");
    var labels = { china: ["China", "国内篇"], england: ["England", "英格兰"] };
    var years = Object.create(null), groups = Object.create(null), dates = {}, counts = {};
    (window.ALL_CHAPTERS || []).forEach(function (c) { if (c) dates[c.id] = c.dates; });
    Object.keys(window.PHOTOS || {}).forEach(function (file) {
      var id = file.split("/")[0];
      counts[id] = (counts[id] || 0) + 1;
    });
    function count(items) {
      return items.reduce(function (n, c) { return n + (counts[c.id] || 0); }, 0);
    }
    function date(c) { return dates[c.id] || (c.metaEn || "").split(" · ").pop(); }
    function cover(c) {
      var media = h("span", { class: "roll-media" },
        h("img", { class: "roll-cover", src: c.cover, alt: "", loading: "lazy", fetchpriority: "low", width: 1536, height: 1024 }));
      if (c.paper) {
        media.classList.add("whole");
        media.style.background = c.paper;
      }
      return media;
    }
    function card(c, children) {
      var info = children ? children.length + " chapters · " + children.length + " 章" : date(c).slice(0, 7);
      var line = children ? children.map(function (d) { return d.zh; }).join(" · ") : c.metaZh;
      return h("li", { class: "reveal" }, h("a", { class: "roll", href: c.href },
        c.cover ? cover(c) : null,
        h("span", { class: "roll-kicker" }, info, h("span", { class: "roll-arrow", "aria-hidden": "true", text: children ? "+" : "↗" })),
        h("span", { class: "roll-name" }, c.en, h("span", { lang: "zh-Hans", text: c.zh })),
        h("span", { class: "roll-note", lang: "zh-Hans", text: line || "" })));
    }
    window.CHAPTERS.forEach(function (c) {
      var year = date(c).slice(0, 4);
      if (!years[year]) {
        years[year] = h("ol");
        timeline.appendChild(h("section", { class: "year" }, h("h3", { text: year }), years[year]));
      }
      years[year].appendChild(h("li", null, h("a", { href: c.href },
        h("span", { class: "when", text: date(c) }),
        h("span", { class: "where" }, c.en, h("span", { lang: "zh-Hans", text: c.zh })),
        h("span", { class: "frames", lang: "zh-Hans", text: (counts[c.id] || 0) + " 张" }),
        h("span", { class: "roll-arrow", "aria-hidden": "true", text: "↗" }))));
      var id = c.collection;
      if (!id) { list.appendChild(card(c)); return; }
      if (groups[id]) return;
      var children = window.CHAPTERS.filter(function (d) { return d.collection === id; });
      // 锚点紧贴目录标题。浏览器首次加载时自动定位也能保留视图切换栏。
      section.prepend(h("span", { class: "catalog-anchor", id: id }));
      var grid = h("ol", { class: "rolls", id: id + "-list", hidden: "" });
      children.forEach(function (d) { grid.appendChild(card(d)); });
      section.appendChild(grid);
      list.appendChild(card({ en: labels[id][0], zh: labels[id][1], href: "#" + id,
        cover: "assets/chapters/" + id + "-art.jpg" }, children));
      groups[id] = { grid: grid, chapters: children, entry: list.lastChild.firstChild };
    });

    // 视图写入地址，章节页返回和浏览器前进/后退都能还原。只在切换时定位一次。
    var active = "";
    function select(initial) {
      var key = location.hash.slice(1) || "chapters";
      if (!groups[key] && key !== "timeline" && key !== "chapters") {
        if (!initial) return;
        key = "chapters";
      }
      if (key === active) return;
      var previous = groups[active];
      active = key;
      var group = groups[key], names = group ? labels[key] : ["Chapters", "章节"];
      var items = group ? group.chapters : window.CHAPTERS;
      title.replaceChildren(names[0], " ", h("span", { lang: "zh-Hans", text: names[1] }));
      document.getElementById("catalog-count").textContent = items.length + " 章  ·  " + count(items) + " 张照片";
      nav.firstElementChild.innerHTML = group ? '← <span lang="zh-Hans">全部章节</span>' : 'Covers <span lang="zh-Hans">封面</span>';
      Array.from(nav.children).forEach(function (a) {
        if (a.hash === "#" + key) a.setAttribute("aria-current", "page");
        else a.removeAttribute("aria-current");
      });
      list.hidden = key !== "chapters";
      timeline.hidden = key !== "timeline";
      Object.keys(groups).forEach(function (id) { groups[id].grid.hidden = id !== key; });
      if (previous && key === "chapters") {
        section.scrollIntoView({ behavior: "instant" });
        if (previous.entry.getBoundingClientRect().top > innerHeight * 0.75) {
          previous.entry.scrollIntoView({ behavior: "instant", block: "center" });
        }
        previous.entry.focus({ preventScroll: true });
      } else if (location.hash === "#" + key) {
        section.scrollIntoView({ behavior: "instant" });
        if (!initial && group) title.focus({ preventScroll: true });
      }
    }
    nav.addEventListener("click", function (e) {
      var link = e.target.closest("a");
      if (link && link.hash === location.hash && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        section.scrollIntoView();
      }
    });
    select(true);
    window.addEventListener("hashchange", function () { select(false); });
  }

  /* ---------- 精选：同一章的照片分轮出现，先按当前屏幕方向选片 ---------- */
  function hero() {
    var stage = document.getElementById("hero-slides"), cap = document.getElementById("hero-cap");
    var dots = document.getElementById("hero-dots"), play = document.getElementById("hero-play");
    var chapter = document.getElementById("hero-chapter"), read = document.getElementById("hero-read");
    var box = stage.closest(".hero"), meta = {}, photos = [];
    (window.CHAPTERS || []).forEach(function (c) { meta[c.id] = c; });
    (window.ALL_CHAPTERS || []).forEach(function (c) {
      if (!c || !c.highlights || !meta[c.id]) return;
      c.highlights.forEach(function (item, round) {
        var d = (c.days || [])[item.day - 1] || {};
        photos.push({
          src: "photos/" + c.id + "/" + pad(item.day) + "-" + item.shot + ".jpg",
          chapter: meta[c.id], round: round,
          href: meta[c.id].href + (c.mapMode === "places" && (c.days.length === 1 || c.cityAlbum) ? "#atl" : "#day-" + item.day),
          date: /^\d{4}\.\d{2}$/.test(c.dates) ? c.dates : d.date,
          en: item.en, zh: item.zh
        });
      });
    });
    if (!photos.length) return;
    photos.sort(function (a, b) { return a.round - b.round; });

    var still = matchMedia("(prefers-reduced-motion: reduce)"), landscape = matchMedia("(orientation: landscape)");
    var pool, n, cur = -1, want = -1, serial = 0, timer;
    var paused = still.matches, visible = true, duration = 6500;
    dots.style.setProperty("--duration", duration + "ms");

    // 预读和手动点选共用同一次请求。两种格式都失败时解除缓存，下次可重试。
    function load(p, first) {
      if (p.loading) return p.loading;
      var img = h("img", { class: "hero-slide", alt: "", decoding: "async" });
      if (first) {
        img.classList.add("first");
        img.setAttribute("fetchpriority", "high");
        stage.appendChild(img);
      }
      p.loading = new Promise(function (resolve) {
        img.onload = function () { resolve(img); };
        img.onerror = function () {
          if (/\.avif$/.test(img.src)) { img.src = p.src; return; }
          img.remove();
          p.loading = null;
          resolve(null);
        };
        img.src = big(p.src);
      });
      return p.loading;
    }
    function restart() {
      clearTimeout(timer);
      var run = !paused && visible && !document.hidden && n > 1 && cur === want && cur >= 0;
      play.setAttribute("aria-label", paused ? "Play 播放精选" : "Pause 暂停精选");
      play.classList.toggle("paused", paused);
      dots.classList.toggle("playing", run);
      if (run) timer = setTimeout(function () { step(1); }, duration);
    }
    function caption(i) {
      var p = pool[i];
      chapter.href = read.href = p.chapter.href;
      chapter.replaceChildren(h("span", { class: "hero-en", text: p.chapter.en }),
        h("span", { lang: "zh-Hans", text: p.chapter.zh }));
      cap.href = p.href;
      cap.replaceChildren(h("span", { class: "hero-zh", lang: "zh-Hans", text: p.zh }),
        h("span", { class: "hero-kicker", text: [p.date, p.en].filter(Boolean).join("   ·   ") }));
      var start = Math.min(i - i % 5, Math.max(0, n - 5));
      Array.from(dots.children).forEach(function (b, j) {
        var index = start + j, photo = pool[index];
        b.dataset.index = index;
        b.setAttribute("aria-label", photo.chapter.zh + " · " + photo.zh);
        b.setAttribute("aria-pressed", index === i ? "true" : "false");
        var src = small(photo.src) || photo.src;
        if (b.firstChild.getAttribute("src") !== src) b.firstChild.src = src;
        b.classList.toggle("on", index === i);
      });
    }
    function go(i, attempts) {
      if (i === cur && i === want) return;
      clearTimeout(timer);
      dots.classList.remove("playing");
      want = i;
      var id = ++serial, p = pool[i];
      load(p, cur < 0 && id === 1).then(function (img) {
        if (id !== serial) return;
        if (!img) {
          if ((attempts || 0) + 1 < n) go((i + 1) % n, (attempts || 0) + 1);
          return;
        }
        // 仅保留交叠的两张。上一帧托底，新照片淡入时不露出黑底。
        var old = stage.querySelector(".on");
        if (old !== img) {
          Array.from(stage.children).forEach(function (el) {
            if (el !== old && el !== img) el.remove();
          });
          if (old) old.classList.remove("on");
          stage.appendChild(img);
          img.classList.add("on");
          if (id > 1) caption(i);
        }
        cur = i;
        restart();
        if (n > 1) {
          // 释放已离开的照片，避免长时间播放把整册大图都留在内存。
          photos.forEach(function (photo) {
            if (photo !== p && photo !== pool[(i + 1) % n] && photo !== pool[(i + n - 1) % n]) photo.loading = null;
          });
          load(pool[(i + 1) % n]);
          load(pool[(i + n - 1) % n]);
        }
      });
    }
    function step(delta) {
      if (n > 1) go((want + delta + n) % n);
    }
    function orient() {
      var current = pool && pool[cur];
      var fit = photos.filter(function (p) {
        var s = sizeOf(p.src);
        return !s || (s[0] >= s[1]) === landscape.matches;
      });
      pool = fit.length >= 2 ? fit : photos;
      n = pool.length;
      var start = pool.indexOf(current);
      if (start < 0) start = Math.floor(Math.random() * n);
      pool = pool.slice(start).concat(pool.slice(0, start));
      dots.replaceChildren();
      dots.parentNode.hidden = n < 2;
      pool.slice(0, 5).forEach(function () {
        var thumb = h("img", { alt: "", fetchpriority: "low" });
        var b = h("button", { class: "hero-dot", type: "button" }, thumb);
        thumb.onerror = function () {
          if (/\.avif$/.test(thumb.src)) thumb.src = pool[b.dataset.index].src;
        };
        b.addEventListener("click", function () { go(Number(b.dataset.index)); });
        dots.appendChild(b);
      });
      var sm = small(pool[0].src);
      if (sm && !current) stage.style.backgroundImage = "url(" + sm + ")";
      cur = -1;
      if (!current || current === pool[0]) caption(0);
      go(0);
    }
    orient();
    landscape.addEventListener("change", orient);
    still.addEventListener("change", function () { paused = still.matches; restart(); });
    play.addEventListener("click", function () { paused = !paused; restart(); });
    box.addEventListener("focusin", function (e) {
      if (e.target !== play && e.target.matches(":focus-visible")) { paused = true; restart(); }
    });
    document.addEventListener("visibilitychange", restart);
    new IntersectionObserver(function (entries) {
      var next = entries[entries.length - 1].isIntersecting;
      if (visible !== next) { visible = next; restart(); }
    }).observe(box);

    if (n > 1) {
      // 左右两侧各有一块看不见的点击区：点左边上一张、点右边下一张（不画箭头，2026.12.05 用户定）
      [["prev", "Previous photo 上一张", -1], ["next", "Next photo 下一张", 1]].forEach(function (z) {
        var b = h("button", { class: "hero-zone " + z[0], type: "button", "aria-label": z[1] });
        b.addEventListener("click", function () { step(z[2]); });
        box.appendChild(b);
      });
      // 键盘：首屏还在视线里时，← → 切换
      document.addEventListener("keydown", function (e) {
        if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        if (box.getBoundingClientRect().bottom < window.innerHeight * 0.5) return;
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      });
      // 手机：左右滑动（明显偏水平才算，不影响上下滚动）
      var sx = 0, sy = 0, touching = false;
      box.addEventListener("touchstart", function (e) {
        touching = e.touches.length === 1;
        if (touching) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
      }, { passive: true });
      box.addEventListener("touchend", function (e) {
        if (!touching) return;
        touching = false;
        var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
      }, { passive: true });
      // 触控板：两指左右划（每次手势只切一张）
      var wheelLock = 0;
      box.addEventListener("wheel", function (e) {
        if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) return;
        var now = Date.now(), free = now >= wheelLock;
        wheelLock = now + 400;
        if (free) step(e.deltaX > 0 ? 1 : -1);
      }, { passive: true });
    }

  }

  hero();
  rolls();
  var reveal = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("in");
      reveal.unobserve(entry.target);
    });
  });
  document.querySelectorAll(".reveal").forEach(function (el) { reveal.observe(el); });
})();
