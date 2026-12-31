// 首页脚本：首屏照片轮换 + 章节卷。章节页不用这个文件（它们用 js/chapter.js 和 js/atlas.js）。
// 要改内容不用动这里：章节目录在 data/chapters.js，轮换哪些照片在 data/<章节>.js 的 highlights。
(function () {
  document.documentElement.classList.add("js");

  /* ---------- 小工具 ---------- */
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

  // 照片的三种文件：原图 DD-K.jpg（西藏另有 1800 的 .avif）、小图 DD-K-480.avif
  function sizeOf(src) { return (window.PHOTOS || {})[src.replace(/^photos\//, "")]; }
  function big(src) { var s = sizeOf(src); return s && s[2] === "avif" ? src.replace(/\.jpg$/, ".avif") : src; }
  function small(src) {
    var id = src.split("/")[1];
    return (window.PHOTO_SMALL || {})[id] ? src.replace(/\.jpg$/, "-480.avif") : "";
  }

  /* ---------- 章节卷：每章一卷，后面跟一卷"未冲洗"的下一站 ---------- */
  function rolls() {
    var list = document.getElementById("chapter-list");
    if (!list || !window.CHAPTERS) return;
    // 卷数多时先列一份可直接进章的短目录，顺序与下方封面相同。
    var index = window.CHAPTERS.length > 4 ? h("nav", { class: "roll-index", "aria-label": "Chapter index 章节目录" }) : null;
    if (index) list.parentNode.insertBefore(index, list);
    var byId = {};
    (window.ALL_CHAPTERS || []).forEach(function (c) { if (c) byId[c.id] = c; });
    var labels = { china: ["China", "国内篇"], england: ["England", "英格兰"] };
    var entries = window.CHAPTERS.filter(function (c, i, all) {
      return !c.collection || all.findIndex(function (d) { return d.collection === c.collection; }) === i;
    });
    entries.forEach(function (chapter, i) {
      var grouped = chapter.collection;
      var children = grouped && window.CHAPTERS.filter(function (d) { return d.collection === grouped; });
      var c = grouped ? { en: labels[grouped][0], zh: labels[grouped][1], href: "#" + grouped,
        cover: "assets/chapters/" + grouped + "-art.jpg", metaEn: children.length + " chapters", id: grouped } : chapter;
      var data = byId[c.id] || {}, media = null;
      if (grouped) data = {
        routeEn: children.map(function (d) { return d.en; }).join(" · "),
        routeZh: children.map(function (d) { return d.zh; }).join(" · ")
      };
      if (index) index.appendChild(h("a", { href: c.href },
        h("span", { class: "roll-no", text: roman(i + 1) }),
        h("span", { text: c.en }), h("span", { lang: "zh-Hans", text: c.zh })));
      if (c.cover) {
        media = h("span", { class: "roll-media" + (c.paper ? " whole" : "") },
          h("img", { class: "roll-cover", src: c.cover, alt: "", loading: "lazy", fetchpriority: "low", width: 1536, height: 1024 }));
        if (c.paper) media.style.background = c.paper;
      }
      var item = h("li", { class: "reveal" });
      list.appendChild(item);
      var card = h(grouped ? "summary" : "a", grouped ? { class: "roll" } : { class: "roll", href: c.href }, media,
          h("span", { class: "roll-body" },
            h("span", { class: "roll-kicker", text: "Roll " + roman(i + 1) + (c.metaEn ? " · " + c.metaEn : "") }),
            h("span", { class: "roll-name" },
              h("span", { class: "roll-en", text: c.en }),
              h("span", { class: "roll-zh", lang: "zh-Hans", text: c.zh + (c.metaZh ? " · " + c.metaZh : "") })),
            h("span", { class: "roll-route" },
              data.routeEn || "", data.routeZh ? h("span", { class: "zh", lang: "zh-Hans", text: data.routeZh }) : null,
              h("span", { class: "roll-open" }, grouped ? "Browse " : "Open the roll ",
                h("span", { lang: "zh-Hans", text: grouped ? "选择章节" : "阅读" }), " ",
                h("span", { class: "roll-arrow", text: grouped ? "↓" : "→" })))));
      if (!grouped) { item.appendChild(card); return; }

      var links = h("nav", { class: "domestic-grid", "aria-label": c.en + " " + c.zh });
      children.forEach(function (d) {
        links.appendChild(h("a", { href: d.href },
          h("img", { src: d.cover, loading: "lazy", alt: "", width: 360, height: 240 }),
          h("span", { text: d.en }), h("span", { lang: "zh-Hans", text: d.zh })));
      });
      var details = h("details", { id: grouped, class: "collection" }, card, links);
      item.appendChild(details);
      if (location.hash === c.href) details.open = true;
      if (index) index.lastChild.addEventListener("click", function () { details.open = true; });
    });
    list.appendChild(h("li", { class: "reveal" },
      h("div", { class: "roll-next" },
        h("span", { class: "roll-kicker", text: "Roll " + roman(entries.length + 1) + " · Undeveloped 未冲洗" }),
        h("span", { class: "roll-next-name" }, "Next ", h("span", { lang: "zh-Hans", text: "下一站" })))));
  }

  /* ---------- 首屏：各章精选（highlights）随机轮换 ---------- */
  function hero() {
    var stage = document.getElementById("hero-slides"),
        cap = document.getElementById("hero-cap"),
        dots = document.getElementById("hero-dots");
    if (!stage || !cap || !dots) return;
    var box = stage.closest(".hero") || stage.parentNode;

    var meta = {}, pool = [];
    (window.CHAPTERS || []).forEach(function (c) { meta[c.id] = c; });
    (window.ALL_CHAPTERS || []).forEach(function (c) {
      if (!c || !c.highlights || !meta[c.id]) return;
      c.highlights.forEach(function (item) {
        var d = (c.days || [])[item.day - 1] || {};
        pool.push({
          src: "photos/" + c.id + "/" + pad(item.day) + "-" + item.shot + ".jpg",
          href: meta[c.id].href + (c.mapMode === "places" && (c.days.length === 1 || c.cityAlbum) ? "#atl" : "#day-" + item.day),
          kicker: meta[c.id].en + " " + meta[c.id].zh + (d.date ? " · " + d.date : ""),
          en: roman(item.day) + ". " + item.en,
          zh: item.zh,
        });
      });
    });
    if (!pool.length) return;

    // 全屏背景会裁切：宽屏只轮换横图，竖屏（手机）只轮换竖图；同方向的不足两张时才混用
    var wide = window.innerWidth >= window.innerHeight;
    var fit = pool.filter(function (p) { var s = sizeOf(p.src); return !s || (s[0] >= s[1]) === wide; });
    if (fit.length >= 2) pool = fit;

    var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var SECONDS = 6, n = pool.length, cur = -1, want = -1, timer = null;

    // 从随机的一张开始，之后按顺序往后放；点首屏左右两侧、方向键、左右滑动都能手动切换
    var imgs = pool.map(function (p, i) {
      var img = h("img", { class: "hero-slide", alt: "", decoding: "async" });
      stage.appendChild(img);
      var b = h("button", { class: "hero-dot", type: "button", "aria-label": (i + 1) + " / " + n + " · " + p.zh, "aria-pressed": "false" }, h("span"));
      b.addEventListener("click", function () { go(i); });
      dots.appendChild(b);
      return img;
    });

    function load(i, then) {
      var img = imgs[i];
      if (img.dataset.ready) { if (then) then(); return; }
      img.onload = function () { img.dataset.ready = "1"; if (then) then(); };
      img.onerror = function () {
        if (/\.avif$/.test(img.src)) { img.src = pool[i].src; return; }   // 旧浏览器不认 AVIF：退回 JPEG
        if (then) then();
      };
      if (!img.getAttribute("src")) img.src = big(pool[i].src);
    }
    // 指示条只露出相邻的一组，保持每个按钮可点。只滚动条本身，避免带动整页。
    function alignDots(i) {
      var b = dots.children[i];
      var count = Math.max(1, Math.round(dots.clientWidth / b.getBoundingClientRect().width));
      dots.scrollLeft = dots.children[i - i % count].offsetLeft;
    }
    window.addEventListener("resize", function () { alignDots(cur < 0 ? first : cur); });
    function caption(i) {
      var p = pool[i];
      cap.href = p.href;
      cap.textContent = "";
      cap.appendChild(h("span", { class: "hero-kicker", text: p.kicker }));
      cap.appendChild(h("span", { class: "hero-zh", lang: "zh-Hans", text: p.zh }));
      cap.appendChild(h("span", { class: "hero-en", text: p.en }));
      Array.prototype.forEach.call(dots.children, function (b, j) {
        b.classList.toggle("on", j === i);
        b.tabIndex = j === i ? 0 : -1;
        b.setAttribute("aria-pressed", j === i ? "true" : "false");
      });
      alignDots(i);
      if (dots.contains(document.activeElement)) dots.children[i].focus({ preventScroll: true });
    }
    function show(i) {
      want = i;                                    // 连点时只显示最后点到的那张
      load(i, function () {
        if (want !== i) return;
        if (cur >= 0) imgs[cur].classList.remove("on");
        imgs[i].classList.add("on");
        caption(i);
        cur = i;
        restart();  // 照片实际显示后再计时，慢网下不跳过尚未载入的照片
        load((i + 1) % n);                         // 预先载入前后两张，手动切换时不闪
        load((i - 1 + n) % n);
      });
    }
    function go(i) { clearInterval(timer); show(i); }
    function step(d) { go((((want < 0 ? cur : want) + d) % n + n) % n); }
    function restart() {
      clearInterval(timer);
      if (!still && n > 1) timer = setInterval(function () {
        if (!document.hidden && !box.matches(":focus-within") && box.getBoundingClientRect().bottom > 0) step(1);
      }, SECONDS * 1000);
    }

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

    // 第一张：先铺 480 的小图（几十 KB）和文字，大图到了再盖上去，不留黑屏
    var first = Math.floor(Math.random() * n), sm = small(pool[first].src);
    if (sm) stage.style.backgroundImage = "url(" + sm + ")";
    caption(first);
    imgs[first].classList.add("first");
    imgs[first].setAttribute("fetchpriority", "high");
    show(first);
  }

  /* ---------- 卡片滚进屏幕时轻轻上移 ---------- */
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

  hero();
  rolls();
  reveal();

  // 从章节页点"全部章节"回来时（index.html#chapters）：卷是脚本生成的，生成完再对一次位置
  var target = location.hash && document.getElementById(location.hash.slice(1));
  if (target && target.id !== "top") {
    var align = function () { target.scrollIntoView({ behavior: "instant", block: "start" }); };
    align();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(align);
    window.addEventListener("load", align);
  }
})();
