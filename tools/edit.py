#!/usr/bin/env python3
"""编辑网站：在浏览器里改文字、换照片、加新的一章、发布。双击"编辑网站.command"打开，页面在 tools/edit.html。

- 只在这台 Mac 上运行（127.0.0.1），别人打不开；写操作还要带页面里的口令，别的网页冒充不了。
- 每一次改动之前，要动的文件先留一份在 备份/编辑记录.nosync/<时间 做了什么>/ 里；中途出错会自动放回去，
  页面上的"撤销"也是把那一份放回去。（.nosync 结尾的文件夹不会传到 iCloud，不占空间。）
- 改的就是网站本来的文件，没有另外的数据库：
    data/<章节>.js          标题、小记、导语、首页轮换、封面是哪张（只换要改的那几个字，见 jsdata.py）
    data/<章节>-photos.js   照片清单和说明（由 tools/picks/<章节>.json 生成，格式见 photolib.py）
    data/<章节>-places.js   大地图上的拍摄地
    photos/<章节>/          第 D 天第 K 张 = DD-K.*；换顺序就是给文件改名
- 加进来的照片只存网站用的尺寸（长边 1800），拍摄信息和定位都去掉；原图请自己留好。
"""
import contextlib, ctypes, glob, hashlib, html, io, json, os, re, secrets, shutil, socket, subprocess, sys, tempfile
import threading, time, traceback, urllib.parse, urllib.request, webbrowser

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photolib, publish, serve
from jsdata import Bad, Doc, Raw, text_of

ROOT = serve.ROOT
LOG = os.path.join(ROOT, "备份", "编辑记录.nosync")
TOKEN = secrets.token_hex(16)
LOCK = threading.RLock()          # 一次只做一件事，免得两处同时改同一个文件
STAGE = {}                        # 传上来、处理好、还没放进某一天的照片
STAGE_DIR = tempfile.mkdtemp(prefix="travel-edit-")
FIRST_PORT = 8790


class Oops(Exception):
    """给用户看的错误。"""


def full(rel):
    return os.path.join(ROOT, rel)


def read(rel):
    with open(full(rel), encoding="utf-8") as fh:
        return fh.read()


def sha(path):
    if not os.path.exists(path):
        return None
    with open(path, "rb") as fh:
        return hashlib.sha1(fh.read()).hexdigest()


# ---------------------------------------------------------------- 备份、出错还原、撤销

def clone(src, dst):
    """留一份：用 APFS 的克隆，瞬间完成、不多占空间；不行再普通复制。"""
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if os.path.exists(dst):
        os.remove(dst)
    try:
        if ctypes.CDLL(None).clonefile(os.fsencode(src), os.fsencode(dst), 0) == 0:
            return
    except (AttributeError, OSError):
        pass
    shutil.copy2(src, dst)


def put_back(folder, note):
    for rel in note["saved"]:
        tmp = full(rel) + ".tmp~"
        clone(os.path.join(folder, rel), tmp)
        os.replace(tmp, full(rel))
        os.utime(full(rel))       # 时间改成现在，浏览器才会重新取
    for rel in note["fresh"]:
        if os.path.exists(full(rel)):
            os.remove(full(rel))


class Change:
    """一次改动。用法：with Change("第 5 天 · 删掉第 3 张") as ch: ch.write(…)。出错就全部还原。"""

    def __init__(self, title):
        self.title, self.saved, self.fresh, self.temps = title, [], [], []
        t = time.time()
        stamp = time.strftime("%Y-%m-%d %H.%M.%S", time.localtime(t)) + ".%03d" % (t % 1 * 1000)
        self.dir = os.path.join(LOG, stamp + " " + re.sub(r"[/:\\\0\n]", " ", title)[:40].strip())

    def __enter__(self):
        return self

    def __exit__(self, kind, err, tb):
        for t in self.temps:
            shutil.rmtree(t, ignore_errors=True)
        if err is not None:
            put_back(self.dir, {"saved": self.saved, "fresh": self.fresh})
            shutil.rmtree(self.dir, ignore_errors=True)
        elif self.saved or self.fresh:
            self._note("改动.json", after={r: sha(full(r)) for r in self.saved + self.fresh})
            os.remove(os.path.join(self.dir, "未完成.json"))
        return False

    def _note(self, name, **more):
        os.makedirs(self.dir, exist_ok=True)
        path = os.path.join(self.dir, name)
        with open(path + ".tmp~", "w", encoding="utf-8") as fh:
            json.dump(dict(title=self.title, saved=self.saved, fresh=self.fresh, **more), fh, ensure_ascii=False, indent=1)
        os.replace(path + ".tmp~", path)

    def keep(self, *rels):
        """动手之前先把这些文件留一份（还没有的文件记一笔，还原时删掉）。"""
        rels = [r for r in dict.fromkeys(rels) if r not in self.saved and r not in self.fresh]
        if not rels:
            return
        for rel in rels:
            if os.path.exists(full(rel)):
                clone(full(rel), os.path.join(self.dir, rel))
                self.saved.append(rel)
            else:
                self.fresh.append(rel)
        self._note("未完成.json")   # 万一程序中途被关掉，下次打开时靠它还原

    def write(self, rel, data):
        data = data.encode("utf-8") if isinstance(data, str) else data
        path = full(rel)
        if os.path.exists(path):
            with open(path, "rb") as fh:
                if fh.read() == data:
                    return
        self.keep(rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path + ".tmp~", "wb") as fh:
            fh.write(data)
        os.replace(path + ".tmp~", path)


def records():
    """编辑记录，旧的在前。[(文件夹, 记录)]"""
    out = []
    for name in sorted(os.listdir(LOG)) if os.path.isdir(LOG) else []:
        p = os.path.join(LOG, name, "改动.json")
        if os.path.exists(p) and not name.endswith("（已撤销）"):
            out.append((os.path.join(LOG, name), json.load(open(p, encoding="utf-8"))))
    return out


def undo(_=None):
    rs = records()
    if not rs:
        raise Oops("没有可以撤销的改动了")
    folder, note = rs[-1]
    # 现在的样子要么是改完以后的，要么已经是改之前的（上次撤销做到一半）；别的样子说明又在别处改过
    if any(sha(full(r)) not in (h, sha(os.path.join(folder, r))) for r, h in note["after"].items()):
        raise Oops("“%s”之后，这些文件又在别处改过，不能自动撤销。改动前的文件在 %s" % (note["title"], os.path.relpath(folder, ROOT)))
    put_back(folder, note)
    os.rename(folder, folder + "（已撤销）")
    if photolib.ready():
        remember_covers()
    return {"done": note["title"]}


def recover():
    """上次有一步做到一半程序就没了：放回去。"""
    for d in glob.glob(os.path.join(ROOT, "photos", "*", ".tmp-*")):
        shutil.rmtree(d, ignore_errors=True)
    for p in sorted(glob.glob(os.path.join(glob.escape(LOG), "*", "未完成.json")), reverse=True):
        folder = os.path.dirname(p)
        if not os.path.exists(os.path.join(folder, "改动.json")):
            note = json.load(open(p, encoding="utf-8"))
            put_back(folder, note)
            os.rename(p, os.path.join(folder, "已还原.json"))   # 记一笔，下次打开就不再还原它
            os.rename(folder, folder + "（没做完，已还原）")
            print("上次“%s”没做完，已经还原。" % note["title"])
        else:
            os.remove(p)


# ---------------------------------------------------------------- 读

def chapter_ids():
    out = []
    for p in glob.glob(os.path.join(ROOT, "data", "*.js")):
        src = open(p, encoding="utf-8").read()
        if "window.CHAPTER = {" in src:
            c = Doc(src, "window.CHAPTER").value
            out.append((c.get("number", 99), c["id"]))
    return [i for _, i in sorted(out)]


def check_id(cid):
    if cid not in chapter_ids():
        raise Oops("没有这一章：%s" % cid)
    return cid


def name_of(cid):
    """改动记录里用的名字："日本"。"""
    return Doc(read("data/%s.js" % cid), "window.CHAPTER").value["zh"].split(" · ")[0]


def stem(day, k):
    return "%02d-%d" % (day, k)


def picks_of(cid):
    return json.loads(read("tools/picks/%s.json" % cid))


def photos_of(cid, ndays, picks=None):
    """每天的照片：[[{stem, size, cap, ref}, …], …]。ref 是 picks 里的来源名，说明就记在它名下。"""
    src, picks = read("data/%s-photos.js" % cid), picks or picks_of(cid)
    sizes = Doc(src, "window.PHOTOS").value
    caps = Doc(src, "window.CAPTIONS").value if "window.CAPTIONS" in src else {}
    out = []
    for d in range(1, ndays + 1):
        day = []
        while "%s/%s.jpg" % (cid, stem(d, len(day) + 1)) in sizes:
            s = stem(d, len(day) + 1)
            day.append({"stem": s, "size": sizes["%s/%s.jpg" % (cid, s)], "cap": caps.get("%s/%s.jpg" % (cid, s)) or ["", ""]})
        refs = picks["days"].get(str(d), [])
        if len(refs) != len(day):   # 选片单和清单对不上（手改过）：以网站上现有的照片为准
            refs = ["own:%s-%s" % (p["stem"], secrets.token_hex(3)) for p in day]
        for p, r in zip(day, refs):
            p["ref"] = r
        out.append(day)
    return out


def place_finder(places):
    by = {}
    for p in places:
        for n in [p["en"]] + p.get("also", []):
            by[n] = p

    def find(en):   # 和 js/atlas.js 的 placeOf 一样：整句对得上，或用" · "隔开的某一段对得上（从后往前）
        if en in by:
            return by[en]
        for part in reversed(str(en).split(" · ")):
            if part in by:
                return by[part]
        return None
    return find


def body_switch(cid):
    m = re.search(r'<body[^>]*data-cover="(\w+)"[^>]*data-layout="(\w+)"', read(cid + ".html"))
    return {"cover": m.group(1), "layout": m.group(2)} if m else {"cover": "full", "layout": "days"}


def version(rel):
    st = os.stat(full(rel))
    return "%x%x" % (int(st.st_mtime), st.st_size)


def rev(cid):
    """这一章现在的样子的指纹：页面上看到的如果已经过时，照片类的操作就不做。"""
    h = hashlib.sha1()
    for rel in ("data/%s.js" % cid, "data/%s-photos.js" % cid):
        h.update(open(full(rel), "rb").read())
    return h.hexdigest()[:12]


def home_entries():
    return Doc(read("data/chapters.js"), "window.CHAPTERS").value


def chapter(cid):
    c = Doc(read("data/%s.js" % cid), "window.CHAPTER").value
    places = []
    if os.path.exists(full("data/%s-places.js" % cid)):
        places = Doc(read("data/%s-places.js" % cid), "window.PLACES").value["list"]
    find, hl = place_finder(places), c.get("highlights") or []
    cover = c.get("coverShot") or {"day": 1, "shot": 1}
    days, used = [], {}
    for i, (d, photos) in enumerate(zip(c["days"], photos_of(cid, len(c["days"]))), 1):
        out = []
        for k, p in enumerate(photos, 1):
            pl, small = find(p["cap"][0]), "photos/%s/%s-480.avif" % (cid, p["stem"])
            small = small if os.path.exists(full(small)) else "photos/%s/%s.jpg" % (cid, p["stem"])
            if pl:
                used[pl["en"]] = used.get(pl["en"], 0) + 1
            out.append({"stem": p["stem"], "w": p["size"][0], "h": p["size"][1], "en": p["cap"][0], "zh": p["cap"][1],
                        "src": "/%s?v=%s" % (small, version(small)), "place": pl["en"] if pl else "",
                        "cover": cover["day"] == i and cover["shot"] == k, "home": any(h["day"] == i and h["shot"] == k for h in hl)})
        days.append({"date": d["date"], "zh": d.get("zh", ""), "en": d.get("en", ""), "noteZh": d.get("noteZh", ""), "photos": out})
    return {"id": cid, "number": c.get("number"), "zh": c["zh"], "en": c["en"], "dates": c.get("dates", ""), "introZh": c.get("introZh", ""), "introEn": c.get("introEn", ""),
            "routeZh": c.get("routeZh", ""), "routeEn": c.get("routeEn", ""), "stats": c.get("stats") or [], "days": days,
            "highlights": hl, "body": body_switch(cid), "hasMap": os.path.exists(full("data/%s-map.js" % cid)),
            "onHome": any(e["id"] == cid for e in home_entries()), "rev": rev(cid),
            "places": [dict(p, n=used.get(p["en"], 0)) for p in places]}


ABOUT = re.compile(r'(<!-- 把这两段换成你自己的介绍 -->\s*<p>)(.*?)(</p>\s*<p lang="zh-Hans">)(.*?)(</p>)', re.S)


def state(_=None):
    m = ABOUT.search(read("index.html"))
    rs = records()
    return {"chapters": [chapter(i) for i in chapter_ids()], "home": {"aboutEn": html.unescape(m.group(2)) if m else "", "aboutZh": html.unescape(m.group(4)) if m else ""},
            "undo": rs[-1][1]["title"] if rs else "", "canPhoto": photolib.ready(), "site": publish.SITE}


# ---------------------------------------------------------------- 改文字

def clean(v, limit=1200):
    v = re.sub(r"\s+", " ", str(v)).strip()
    if len(v) > limit:
        raise Oops("太长了（最多 %d 个字）" % limit)
    return v


NAMES = {"zh": "中文标题", "en": "英文标题", "noteZh": "小记", "introZh": "导语", "introEn": "英文导语", "routeZh": "路线", "routeEn": "英文路线"}
TEXT_OK = re.compile(r"(introZh|introEn|routeZh|routeEn|days\.\d+\.(zh|en|noteZh)|highlights\.\d+\.(zh|en))")


def set_text(q):
    cid, path, v = check_id(q["chapter"]), q["path"], clean(q["value"])
    if not TEXT_OK.fullmatch(path):
        raise Oops("这一项不能在这里改")
    parts = tuple(int(x) if x.isdigit() else x for x in path.split("."))
    doc = Doc(read("data/%s.js" % cid), "window.CHAPTER")
    if len(parts) > 1 and not doc.has(parts[:2]):
        raise Oops("找不到要改的地方，请刷新页面")
    where = "第 %d 天 · " % (parts[1] + 1) if parts[0] == "days" else "首页轮换 · " if parts[0] == "highlights" else ""
    changes = {parts: v}
    if parts[0] == "days" and parts[2] != "noteZh":   # 首页轮换里直接用了这天标题的，跟着改
        old = doc.value["days"][parts[1]].get(parts[2], "")
        changes.update({("highlights", i, parts[2]): v for i, h in enumerate(doc.value.get("highlights") or []) if v and h["day"] == parts[1] + 1 and h[parts[2]] == old})
    with Change("%s %s改%s" % (name_of(cid), where, NAMES[parts[-1]])) as ch:
        ch.write("data/%s.js" % cid, doc.set(changes))


def set_stats(q):
    cid = check_id(q["chapter"])
    rows = [[clean(x, 40) for x in r][:3] for r in q["value"]]
    rows = [r for r in rows if r[0]]
    if len(rows) > 4 or any(len(r) != 3 for r in rows):
        raise Oops("最多放四个数字")
    with Change("%s 改封面上的数字" % name_of(cid)) as ch:
        ch.write("data/%s.js" % cid, Doc(read("data/%s.js" % cid), "window.CHAPTER").set({("stats",): rows}))


def set_about(q):
    src = read("index.html")
    m = ABOUT.search(src)
    if not m:
        raise Oops("在 index.html 里没找到“关于”那两段")
    en, zh = (html.escape(clean(q[k], 2000), quote=False) for k in ("aboutEn", "aboutZh"))
    with Change("首页 改“关于”") as ch:
        ch.write("index.html", src[:m.start()] + m.group(1) + en + m.group(3) + zh + m.group(5) + src[m.end():])


def set_body(q):
    cid, key, v = check_id(q["chapter"]), q["key"], q["value"]
    if v not in {"cover": ("plate", "full"), "layout": ("map", "days")}.get(key, ()):
        raise Oops("没有这种版式")
    src = read(cid + ".html")
    new, n = re.subn(r'(<body[^>]*data-%s=")\w+(")' % key, lambda m: m.group(1) + v + m.group(2), src)
    if n != 1:
        raise Oops("在 %s.html 里没找到版式开关" % cid)
    with Change("%s 换%s" % (name_of(cid), "封面样式" if key == "cover" else "版式")) as ch:
        ch.write(cid + ".html", new)


# ---------------------------------------------------------------- 改照片

def fresh_page(q):
    cid = check_id(q["chapter"])
    if q.get("rev") != rev(cid):
        raise Oops("这一章刚才在别处改过，页面已经重新读取，请再做一次")
    return cid


def rows_text(rows):
    return Raw("[" + "".join("\n    %s," % text_of(r) for r in rows) + ("\n  ]" if rows else "]"))


def save_manifest(ch, cid, days, picks):
    """按 days 写回选片单和照片清单。"""
    caps = picks.setdefault("captions", {})
    used = set()
    sizes, shown = {}, {}
    picks["days"] = {str(d): [p["ref"] for p in day] for d, day in enumerate(days, 1) if day}
    for d, day in enumerate(days, 1):
        for k, p in enumerate(day, 1):
            key = "%s/%s.jpg" % (cid, stem(d, k))
            sizes[key] = p["size"]
            used.add(p["ref"])
            if any(p["cap"]):
                shown[key] = caps[p["ref"]] = list(p["cap"])
            else:
                caps.pop(p["ref"], None)
    for ref in [r for r in caps if r.startswith("own:") and r not in used]:
        del caps[ref]
    ch.write("tools/picks/%s.json" % cid, json.dumps(picks, ensure_ascii=False, indent=1) + "\n")
    ch.write("data/%s-photos.js" % cid, photolib.manifest_text(cid, sizes, shown))


def apply_photos(ch, cid, days, picks, **doc_changes):
    """days 是想要的样子：每一项要么是原来的照片（stem 还是旧编号），要么是新处理好的（staged = 它所在的临时文件）。
    把文件改名到新的位置，再让封面、首页轮换跟着照片走。"""
    fmt, folder = picks.get("format", "jpg"), "photos/%s/" % cid
    doc = Doc(read("data/%s.js" % cid), "window.CHAPTER")
    old = [p["stem"] for day in photos_of(cid, len(doc.value["days"])) for p in day]
    moves, where = [], {}
    for d, day in enumerate(days, 1):
        for k, p in enumerate(day, 1):
            new = stem(d, k)
            if p.get("stem"):
                where[p["stem"]] = (d, k)
            if p.get("staged"):
                moves += [(os.path.join(STAGE_DIR, f), folder + g) for f, g in zip(photolib.outputs(p["staged"], fmt), photolib.outputs(new, fmt))]
            elif p["stem"] != new:
                moves += [(full(folder + f), folder + g) for f, g in zip(photolib.outputs(p["stem"], fmt), photolib.outputs(new, fmt)) if os.path.exists(full(folder + f))]
    kept = {p["stem"] for day in days for p in day if p.get("stem") and not p.get("staged")}
    gone = [folder + f for s in old if s not in kept for f in photolib.outputs(s, fmt) if os.path.exists(full(folder + f))]
    ch.keep(*gone, *[os.path.relpath(a, ROOT) for a, _ in moves if a.startswith(ROOT)], *[b for _, b in moves])
    os.makedirs(full(folder), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix=".tmp-", dir=full(folder))
    ch.temps.append(tmp)
    for i, (a, _) in enumerate(moves):   # 先全部挪到一边，再放到新位置，互换时才不会互相盖掉
        (shutil.move if a.startswith(STAGE_DIR) else os.rename)(a, os.path.join(tmp, str(i)))
    for rel in gone:
        if os.path.exists(full(rel)):
            os.remove(full(rel))
    for i, (_, b) in enumerate(moves):
        os.replace(os.path.join(tmp, str(i)), full(b))
        os.utime(full(b))                # 时间改成现在：不然浏览器会以为这个文件名还是原来那张
    save_manifest(ch, cid, days, picks)

    c, changes = doc.value, dict(doc_changes)
    rows = []
    for h in c.get("highlights") or []:
        w = where.get(stem(h["day"], h["shot"]))
        if w:
            rows.append(dict(h, day=w[0], shot=w[1]))
    if rows != (c.get("highlights") or []):
        changes[("highlights",)] = rows_text(rows)
    cs = c.get("coverShot") or {"day": 1, "shot": 1}
    w = where.get(stem(cs["day"], cs["shot"]))
    if not w:   # 封面那张被删了：换成首页轮换里的第一张，再没有就用最早的一张
        w = (rows[0]["day"], rows[0]["shot"]) if rows else next(((d, 1) for d, day in enumerate(days, 1) if day), (1, 1))
    if {"day": w[0], "shot": w[1]} != cs:
        changes[("coverShot",)] = {"day": w[0], "shot": w[1]}
    if changes:
        ch.write("data/%s.js" % cid, doc.set(changes))
    return where


def load_days(cid):
    picks = picks_of(cid)
    n = len(Doc(read("data/%s.js" % cid), "window.CHAPTER").value["days"])
    return photos_of(cid, n, picks), picks


def pick(days, day, k):
    try:
        if day < 1 or k < 1:
            raise IndexError
        return days[day - 1][k - 1]
    except IndexError:
        raise Oops("找不到这张照片，请刷新页面")


def home_words(cap, d):
    """照片放进首页轮换时用的字：它自己的说明，没有就用那一天的标题。"""
    return {"en": cap[0] or d["en"], "zh": cap[1].rstrip("。") or d["zh"]}


def set_caption(q):
    cid = fresh_page(q)
    days, picks = load_days(cid)
    p = pick(days, q["day"], q["k"])
    doc = Doc(read("data/%s.js" % cid), "window.CHAPTER")
    d, old = doc.value["days"][q["day"] - 1], home_words(p["cap"], doc.value["days"][q["day"] - 1])
    p["cap"] = [clean(q["en"], 200), clean(q["zh"], 200)]
    new = home_words(p["cap"], d)
    changes = {("highlights", i, key): new[key] for i, h in enumerate(doc.value.get("highlights") or [])
               if (h["day"], h["shot"]) == (q["day"], q["k"]) for key in ("en", "zh") if h[key] == old[key] != new[key]}
    with Change("%s 第 %d 天 · 改第 %d 张的说明" % (name_of(cid), q["day"], q["k"])) as ch:
        save_manifest(ch, cid, days, picks)
        if changes:   # 首页轮换里用的就是这句说明的，跟着改；在首页单独改过的不动
            ch.write("data/%s.js" % cid, doc.set(changes))


def move_photo(q):
    cid = fresh_page(q)
    days, picks = load_days(cid)
    p = pick(days, q["day"], q["k"])
    if not 1 <= q["toDay"] <= len(days):
        raise Oops("没有第 %s 天" % q["toDay"])
    days[q["day"] - 1].remove(p)
    to = days[q["toDay"] - 1]
    to.insert(max(0, min(len(to), q["toK"] - 1)), p)
    title = "第 %d 天 · 调照片顺序" % q["day"] if q["day"] == q["toDay"] else "把第 %d 天的一张照片挪到第 %d 天" % (q["day"], q["toDay"])
    with Change("%s %s" % (name_of(cid), title)) as ch:
        apply_photos(ch, cid, days, picks)
        refresh_share(ch, cid)


def remove_photo(q):
    cid = fresh_page(q)
    days, picks = load_days(cid)
    days[q["day"] - 1].remove(pick(days, q["day"], q["k"]))
    with Change("%s 第 %d 天 · 删掉第 %d 张照片" % (name_of(cid), q["day"], q["k"])) as ch:
        apply_photos(ch, cid, days, picks)
        refresh_share(ch, cid)


def staged(tokens):
    out = []
    for t in tokens:
        if t not in STAGE:
            raise Oops("照片没有传完整，请重新加一次")
        out.append(STAGE[t])
    return out


def own_ref(name, picks):
    taken = {r for rs in picks["days"].values() for r in rs} | set(picks.get("captions", {}))
    ref, n = "own:" + name, 2
    while ref in taken:
        ref = "own:%s #%d" % (name, n); n += 1
    return ref


def bare(ref):
    """"own:DSC_4119.NEF #2"、"cam:DSC_4119" → "dsc_4119"。"""
    return re.sub(r"(\.\w+)?( #\d+)?$", "", ref.split(":", 1)[-1]).lower()


def new_item(s, picks):
    item = {"staged": s["token"], "size": s["size"], "cap": ["", ""], "ref": own_ref(s["name"], picks)}
    picks["captions"][item["ref"]] = ["", ""]   # 先占住名字，同一批里重名的照片才分得开
    return item


def add_photos(q):
    """tokens 放进第 day 天的末尾；day 不给就按拍摄日期放进每一天，对不上日期的不放、报出来；
    这一天已经有的同名照片也不再放（重新选了一遍整个文件夹的时候）。"""
    cid = fresh_page(q)
    days, picks = load_days(cid)
    picks.setdefault("captions", {})
    items = sorted(staged(q["tokens"]), key=lambda s: s["date"] or "9")
    dates = [d["date"] for d in Doc(read("data/%s.js" % cid), "window.CHAPTER").value["days"]]
    left, again, put = [], 0, 0
    had = [{bare(p["ref"]) for p in day} for day in days]
    for s in items:
        day = q.get("day")
        if not day:
            on = (s["date"] or "")[:10].replace("-", ".")
            if on not in dates:
                left.append([s["name"], s["date"][:10] if s["date"] else ""])
                continue
            day = dates.index(on) + 1
            if bare(s["name"]) in had[day - 1]:
                again += 1
                continue
        if not 1 <= day <= len(days):
            raise Oops("没有第 %s 天" % day)
        if len(days[day - 1]) >= 39:
            raise Oops("第 %d 天的照片太多了（最多 39 张）" % day)
        days[day - 1].append(new_item(s, picks))
        put += 1
    if put:
        first = not any(p.get("stem") for d in days for p in d)
        with Change("%s %s加了 %d 张照片" % (name_of(cid), "第 %d 天 · " % q["day"] if q.get("day") else "", put)) as ch:
            apply_photos(ch, cid, days, picks)
            refresh_share(ch, cid, force=first)
    for t in q["tokens"]:
        STAGE.pop(t, None)
    return {"left": left, "again": again, "put": put}


def replace_photo(q):
    cid = fresh_page(q)
    days, picks = load_days(cid)
    picks.setdefault("captions", {})
    p, s = pick(days, q["day"], q["k"]), staged([q["token"]])[0]
    item = new_item(s, picks)
    item.update(stem=p["stem"], cap=p["cap"])   # 位置、说明、封面和首页轮换都沿用原来那张的
    days[q["day"] - 1][q["k"] - 1] = item
    with Change("%s 第 %d 天 · 换了第 %d 张照片" % (name_of(cid), q["day"], q["k"])) as ch:
        apply_photos(ch, cid, days, picks)
        refresh_share(ch, cid, force=True)
    STAGE.pop(q["token"], None)


def set_cover(q):
    cid = fresh_page(q)
    pick(load_days(cid)[0], q["day"], q["k"])
    with Change("%s 换封面照片" % name_of(cid)) as ch:
        ch.write("data/%s.js" % cid, Doc(read("data/%s.js" % cid), "window.CHAPTER").set({("coverShot",): {"day": q["day"], "shot": q["k"]}}))
        refresh_share(ch, cid, force=True)


def set_home(q):
    """某张照片放进 / 拿出首页的轮换。"""
    cid = fresh_page(q)
    doc = Doc(read("data/%s.js" % cid), "window.CHAPTER")
    c = doc.value
    p = pick(load_days(cid)[0], q["day"], q["k"])
    rows = [h for h in c.get("highlights") or [] if (h["day"], h["shot"]) != (q["day"], q["k"])]
    if q["on"]:
        rows.append(dict({"day": q["day"], "shot": q["k"]}, **home_words(p["cap"], c["days"][q["day"] - 1])))
    with Change("%s 第 %d 天第 %d 张%s首页轮换" % (name_of(cid), q["day"], q["k"], "放进" if q["on"] else "拿出")) as ch:
        ch.write("data/%s.js" % cid, doc.set({("highlights",): rows_text(rows)}))


COVER_OF = {}   # 上次做分享图时用的是哪张封面


def refresh_share(ch, cid, force=False):
    """封面照片变了：重做分享卡片的图；用"照片封面"的新章节，首页卡片也跟着换。"""
    if not photolib.ready():
        return
    c = Doc(read("data/%s.js" % cid), "window.CHAPTER").value
    s = c.get("coverShot") or {"day": 1, "shot": 1}
    base = full("photos/%s/%s" % (cid, stem(s["day"], s["shot"])))
    now = sha(base + "-480.avif")
    if now is None or (not force and COVER_OF.get(cid) == now):
        return
    COVER_OF[cid] = now
    import make_og
    on_home = [e["id"] for e in home_entries()]
    made = make_og.build(on_home)
    for rel in ("assets/og/%s.jpg" % cid, "assets/og/index.jpg"):
        if rel in made and (rel != "assets/og/index.jpg" or cid in on_home):
            ch.write(rel, made[rel])
    if any(e["id"] == cid and e.get("autoCover") for e in home_entries()):
        ch.write("assets/chapters/%s.jpg" % cid, home_cover(c))


def home_cover(c):
    import make_og
    return make_og.jpeg(photolib.ImageOps.fit(make_og.cover_of(c), (1536, 1024), photolib.Image.LANCZOS))


def remember_covers():
    for cid in chapter_ids():
        s = Doc(read("data/%s.js" % cid), "window.CHAPTER").value.get("coverShot") or {"day": 1, "shot": 1}
        COVER_OF[cid] = sha(full("photos/%s/%s-480.avif" % (cid, stem(s["day"], s["shot"]))))


def taken_at(path):
    """拍摄时间（当地时间）"2026-10-09 17:32:05"；没有就是 None。"""
    r = subprocess.run(["sips", "-g", "creation", path], capture_output=True, text=True)
    m = re.search(r"creation:\s*(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)", r.stdout)
    return "%s-%s-%s %s" % m.groups() if m and m.group(1) != "0000" else None


NEED_PIL = "这台 Mac 上还没有处理照片的部件，关掉终端窗口、重新双击“编辑网站”，按提示装一下"
KINDS = (".jpg", ".jpeg", ".png", ".heic", ".heif", ".nef", ".webp", ".tif", ".tiff", ".avif")


def stage_photo(cid, name, path):
    """传上来的一张照片：读图、按这一章的规矩裁切、存成各种尺寸，先放在一边。"""
    if not photolib.ready():
        raise Oops(NEED_PIL)
    check_id(cid)
    name = re.sub(r'[/:\\"#\0-\x1f]', "_", os.path.basename(name))[:80] or "照片.jpg"
    if not name.lower().endswith(KINDS):
        raise Oops("%s 不是照片（能用 JPG、HEIC、PNG、NEF、TIFF、WebP）" % name)
    src = path + os.path.splitext(name)[1].lower()
    os.rename(path, src)
    try:
        with LOCK:
            picks = picks_of(cid)
        im = photolib.load(src, quick=True)
        if max(im.size) < 1000:
            raise Oops("%s 太小了（%d×%d），放大看会糊；请用原图" % (name, *im.size))
        token = secrets.token_hex(8)
        size = photolib.save(photolib.crop(im, picks.get("crop")), STAGE_DIR, token, picks.get("format", "jpg"))
        s = {"token": token, "name": name, "date": taken_at(src), "size": list(size) + (["avif"] if picks.get("format") == "avif" else [])}
    except (OSError, ValueError, subprocess.CalledProcessError):
        traceback.print_exc()
        raise Oops("%s 打不开，可能不是完整的照片文件" % name)
    finally:
        os.remove(src)
    STAGE[token] = s
    return {"token": token, "name": name, "date": s["date"]}


# ---------------------------------------------------------------- 大地图上的地点

def read_at(v):
    """"35.204, 139.026" → [35.204, 139.026]，只留三位小数（约 100 米，够地图用，也不会精确到门牌）。"""
    m = re.fullmatch(r"\s*[\[（(]?\s*(-?\d+(?:\.\d+)?)\s*°?\s*[NnSs]?\s*[,，、\s]\s*(-?\d+(?:\.\d+)?)\s*°?\s*[EeWw]?\s*[\]）)]?\s*", str(v))
    if not m:
        raise Oops("坐标要写成“纬度, 经度”，例如 35.204, 139.026")
    a, b = round(float(m.group(1)), 3), round(float(m.group(2)), 3)
    if not (-90 <= a <= 90 and -180 <= b <= 180):
        raise Oops("坐标不对：纬度在前（-90 到 90），经度在后")
    return [a, b]


def place_fields(q):
    zh, area = clean(q["zh"], 30), clean(q.get("area", ""), 40)
    if not zh:
        raise Oops("地点要有中文名")
    return zh, area or zh, read_at(q["at"])


def add_place(q):
    cid = check_id(q["chapter"])
    zh, area, at = place_fields(q)
    en = clean(q["en"], 60)
    if not en or " · " in en:
        raise Oops("地点要有英文名（照片靠它归到这里），而且不能带“ · ”")
    doc = Doc(read("data/%s-places.js" % cid), "window.PLACES")
    if place_finder(doc.value["list"])(en):
        raise Oops("已经有“%s”这个地点了" % en)
    row = '{ zh: %s, en: %s, at: [%s, %s], area: %s }' % (text_of(zh), text_of(en), *at, text_of(area))
    with Change("%s 新地点：%s" % (name_of(cid), zh)) as ch:
        ch.write("data/%s-places.js" % cid, doc.append(("list",), row))


def edit_place(q):
    cid = check_id(q["chapter"])
    zh, area, at = place_fields(q)
    doc = Doc(read("data/%s-places.js" % cid), "window.PLACES")
    i = next((i for i, p in enumerate(doc.value["list"]) if p["en"] == q["en"]), None)
    if i is None:
        raise Oops("找不到这个地点，请刷新页面")
    with Change("%s 改地点：%s" % (name_of(cid), zh)) as ch:
        ch.write("data/%s-places.js" % cid, doc.set({("list", i, "zh"): zh, ("list", i, "area"): area, ("list", i, "at"): at}))


# ---------------------------------------------------------------- 新的一章

ZH = "〇一二三四五六七八九十"


def zh_num(n):
    return ZH[n] if n <= 10 else "十" + ZH[n - 10] if n < 20 else ZH[n // 10] + "十" + (ZH[n % 10] if n % 10 else "")


def day_dates(start, n):
    import datetime
    try:
        d = datetime.date(*map(int, re.split(r"[-./]", start)))
    except (ValueError, TypeError):
        raise Oops("出发日期不对")
    return [(d + datetime.timedelta(i)).strftime("%Y.%m.%d") for i in range(n)]


def new_chapter(q):
    zh, en, n = clean(q["zh"], 20), clean(q["en"], 40), int(q["days"])
    cid = re.sub(r"[^a-z0-9]+", "-", en.lower()).strip("-")
    if not zh or not re.fullmatch(r"[a-z][a-z0-9-]{1,30}", cid):
        raise Oops("要填中文名和英文名（英文名会用在网址里，例如 Iceland → iceland.html）")
    if not 1 <= n <= 60:
        raise Oops("天数填 1 到 60")
    if cid in ("index", "chapters") or any(os.path.exists(full(f % cid)) for f in ("%s.html", "data/%s.js", "tools/picks/%s.json", "photos/%s/01-1.jpg")):
        raise Oops("已经有 %s 这一章了，换一个英文名" % cid)
    dates = day_dates(q["start"], n)
    span = "%s – %s" % (dates[0], dates[-1]) if n > 1 else dates[0]
    number = max([Doc(read("data/%s.js" % i), "window.CHAPTER").value.get("number", 0) for i in chapter_ids()] or [0]) + 1
    J = text_of
    page = read("japan.html")   # 页面照日本篇的来：换掉名字，去掉地图那几行
    page = page.replace("Japan 日本", html.escape("%s %s" % (en, zh)))
    page = re.sub(r'(<meta (?:name="description"|property="og:description") content=")[^"]*', lambda m: m.group(1) + html.escape("%s, %d days. %s%s日。" % (en, n, zh, zh_num(n))), page)
    page = re.sub(r'\s*<(?:link rel="stylesheet" href="js/vendor/leaflet/leaflet\.css"|script src="(?:js/vendor/leaflet/leaflet|data/japan-map|data/japan-places|js/atlas)\.js"></script)>', "", page)
    page = re.sub(r'(<body[^>]*data-cover=")\w+(" data-layout=")\w+', r"\1plate\2days", page)
    page = page.replace("japan", cid)
    if 'src="data/%s.js"' % cid not in page or "css/atlas.css" not in page or 'data-layout="days"' not in page or "atlas.js" in page:   # 图版封面的样式在 atlas.css
        raise Oops("japan.html 和预想的不一样，没法照着做新页面")
    page = re.sub(r"<!-- 章节目录 → .*? -->", "<!-- 章节目录 → 照片尺寸和说明 → 本章内容 → 章节页脚本。做好路线图以后，照 japan.html 加上地图那几行，再把 data-layout 改成 map -->", page)
    data = "// %s章节的内容。可以在“编辑网站”里改，也可以直接改这里（只改引号里的字）。\n" % zh
    data += "// 照片在 photos/%s/<两位天数>-<序号>.*，每天第 1 张是当天首图\nwindow.CHAPTER = {\n" % cid
    data += "  id: %s,\n  number: %d,\n  en: %s,\n  zh: %s,\n  dates: %s,\n  routeEn: \"\",\n  routeZh: \"\",\n\n" % (J(cid), number, J(en), J("%s · %s日" % (zh, zh_num(n))), J(span))
    data += "  // 封面：第几天的第几张；下面是导语和几个数字\n  coverShot: { day: 1, shot: 1 },\n  introEn: \"\",\n  introZh: \"\",\n  stats: [[%s, %s, \"天\"]],\n\n" % (J(str(n)), J("days" if n > 1 else "day"))
    data += "  // 首页轮换的照片：day 指向第几天，shot 是当天第几张\n  highlights: [],\n\n  days: [\n"
    data += "".join('    { date: %s, en: %s, zh: %s,\n      stops: [],\n      noteEn: "", noteZh: "" },\n' % (J(d), J("Day %d" % i), J("第%s天" % zh_num(i))) for i, d in enumerate(dates, 1))
    data += "  ],\n};\n"
    places = "/* %s：大地图上的拍摄地。一行一个地方，写法见 data/japan-places.js 开头。不要写住处的位置。 */\nwindow.PLACES = {\n  snapKm: 0,\n  list: []\n};\n" % zh
    picks = {"chapter": cid, "format": "avif", "note": "%s篇：在“编辑网站”里建的。own: 开头的照片是从那里加的，只有网站用的尺寸，原图不在这里。" % zh,
             "sources": {}, "days": {}, "crop": {"landscape": [3, 2], "portrait": [3, 4]}, "captions": {}}
    Doc(data, "window.CHAPTER"), Doc(places, "window.PLACES")
    with Change("新的一章：%s" % zh) as ch:
        ch.write(cid + ".html", page)
        ch.write("data/%s.js" % cid, data)
        ch.write("data/%s-places.js" % cid, places)
        ch.write("data/%s-photos.js" % cid, photolib.manifest_text(cid, {}, {}))
        ch.write("tools/picks/%s.json" % cid, json.dumps(picks, ensure_ascii=False, indent=1) + "\n")
    return {"id": cid}


def set_days(q):
    """没有地图的章节：在最后加一天，或去掉没有照片的最后一天。（有地图的章节，路线是按天画的，不在这里改。）"""
    cid = fresh_page(q)
    if os.path.exists(full("data/%s-map.js" % cid)):
        raise Oops("这一章的地图是按天画的，天数不能在这里改")
    doc = Doc(read("data/%s.js" % cid), "window.CHAPTER")
    c = doc.value
    n = len(c["days"])
    if q["add"]:
        date = day_dates(c["days"][-1]["date"], 2)[1]
        out = doc.append(("days",), '{ date: %s, en: %s, zh: %s,\n      stops: [],\n      noteEn: "", noteZh: "" }' % (text_of(date), text_of("Day %d" % (n + 1)), text_of("第%s天" % zh_num(n + 1))))
        n += 1
    else:
        if n == 1 or load_days(cid)[0][-1]:
            raise Oops("最后一天还有照片，先把照片删掉或挪走")
        last, prev = doc.node(("days", n - 1)), doc.node(("days", n - 2))
        out = doc.text[:prev.end] + doc.text[last.end:]
        n -= 1
    doc = Doc(out, "window.CHAPTER")
    dates = [d["date"] for d in doc.value["days"]]
    changes = {("dates",): "%s – %s" % (dates[0], dates[-1]) if n > 1 else dates[0], ("zh",): re.sub(r" · [〇一二三四五六七八九十]+日$", " · %s日" % zh_num(n), c["zh"])}
    if c.get("stats") and c["stats"][0][2] == "天":
        changes[("stats", 0, 0)] = str(n)
    with Change("%s %s一天" % (name_of(cid), "加了" if q["add"] else "去掉最后")) as ch:
        ch.write("data/%s.js" % cid, doc.set(changes))
        entry = next((i for i, e in enumerate(home_entries()) if e["id"] == cid), None)
        if entry is not None:
            ch.write("data/chapters.js", Doc(read("data/chapters.js"), "window.CHAPTERS").set({(entry, "metaEn"): "%d days · %s" % (n, changes[("dates",)]), (entry, "metaZh"): zh_num(n) + "日"}))


def scripts_of(cid):
    return ('  <script src="data/%s-photos.js"></script>\n  <script src="data/%s.js"></script>\n'
            "  <script>(window.ALL_CHAPTERS = window.ALL_CHAPTERS || []).push(window.CHAPTER);</script>\n") % (cid, cid)


def put_on_home(q):
    """新做的章节放到首页 / 从首页拿下来。"""
    cid = check_id(q["chapter"])
    doc, page = Doc(read("data/chapters.js"), "window.CHAPTERS"), read("index.html")
    i = next((i for i, e in enumerate(doc.value) if e["id"] == cid), None)
    c = Doc(read("data/%s.js" % cid), "window.CHAPTER").value
    days = load_days(cid)[0]
    if q["on"]:
        if i is not None:
            raise Oops("已经在首页上了")
        if not any(days):
            raise Oops("先加几张照片，再放到首页")
        if not photolib.ready():
            raise Oops(NEED_PIL)
        name, n = c["zh"].split(" · ")[0], len(c["days"])
        row = ("{\n    id: %s,\n    href: %s,\n    en: %s,\n    zh: %s,\n    metaEn: %s,\n    metaZh: %s,\n    cover: %s,\n    autoCover: true,   // 首页卡片的图跟着这一章的封面照片自动换\n  }" % tuple(
            text_of(x) for x in (cid, cid + ".html", c["en"], name, "%d day%s · %s" % (n, "s" if n > 1 else "", c["dates"]), zh_num(n) + "日", "assets/chapters/%s.jpg" % cid)))
        mark = '  <script src="js/site.js"></script>'
        if page.count(mark) != 1:
            raise Oops("index.html 和预想的不一样，没法自动加")
        with Change("%s 放到首页" % name_of(cid)) as ch:
            ch.write("assets/chapters/%s.jpg" % cid, home_cover(c))
            ch.write("data/chapters.js", doc.append((), row))
            ch.write("index.html", page.replace(mark, scripts_of(cid) + mark))
            refresh_share(ch, cid, force=True)
    else:
        if i is None:
            raise Oops("本来就不在首页上")
        if len(doc.value) < 2 or scripts_of(cid) not in page:
            raise Oops("这一章不能从首页拿下来")
        n = doc.node((i,))
        a, b = doc.text.rfind("\n", 0, n.start) + 1, n.end
        b += doc.text[b:b + 1] == ","
        b += doc.text[b:b + 1] == "\n"
        out = doc.text[:a] + doc.text[b:]
        if [e["id"] for e in Doc(out, "window.CHAPTERS").value] != [e["id"] for e in doc.value if e["id"] != cid]:
            raise Oops("data/chapters.js 和预想的不一样，没法自动改")
        with Change("%s 从首页拿下来" % name_of(cid)) as ch:
            ch.write("data/chapters.js", out)
            ch.write("index.html", page.replace(scripts_of(cid), ""))


# ---------------------------------------------------------------- 发布：在后台传，页面每秒问一次进度

PUB = {"running": False}


def publish_go(q):
    if PUB["running"]:
        raise Oops("正在发布，等它传完")
    PUB.clear()
    PUB.update(running=True, say="正在检查…")

    def run():
        end = {"running": False}
        try:
            end.update(publish.go(clean(q.get("message", ""), 200), lambda t: PUB.update(say=t), LOCK))
        except Exception as e:
            if not isinstance(e, (publish.Stop, Oops)):
                traceback.print_exc()
            end["error"] = str(e)
        PUB.update(end)
    threading.Thread(target=run, daemon=True).start()


# ---------------------------------------------------------------- 服务器

ACTIONS = {"text": set_text, "stats": set_stats, "about": set_about, "body": set_body, "caption": set_caption, "move": move_photo,
           "remove": remove_photo, "add": add_photos, "replace": replace_photo, "cover": set_cover, "home": set_home,
           "place/add": add_place, "place/edit": edit_place, "chapter/new": new_chapter, "chapter/days": set_days, "chapter/home": put_on_home,
           "undo": undo}


class Editor(serve.Handler):
    def end_headers(self):
        self.send_header("X-Travel-Editor", "1")
        super().end_headers()

    def log_message(self, *a):
        pass

    def _ours(self):
        """只认从这台 Mac 打开的 localhost：别的网站把域名指到 127.0.0.1 也进不来。"""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0]
        return host in ("localhost", "127.0.0.1")

    def _json(self, data, code=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._ours():
            return self.send_error(403)
        path = self.path.split("?")[0]
        if path == "/__edit":
            body = open(full("tools/edit.html"), encoding="utf-8").read().replace("__TOKEN__", TOKEN).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        return super().do_GET()

    def do_POST(self):
        url = urllib.parse.urlsplit(self.path)
        if not self._ours() or not url.path.startswith("/__api/") or self.headers.get("X-Edit") != TOKEN:
            self.close_connection = True
            return self.send_error(403)
        name, size = url.path[len("/__api/"):], int(self.headers.get("Content-Length") or 0)
        try:
            if name == "stage":
                q = dict(urllib.parse.parse_qsl(url.query))
                if not 0 < size < 400e6:
                    raise Oops("文件是空的，或者太大了")
                fd, tmp = tempfile.mkstemp(dir=STAGE_DIR)
                with os.fdopen(fd, "wb") as fh:
                    left = size
                    while left:
                        b = self.rfile.read(min(1 << 20, left))
                        if not b:
                            raise Oops("照片没有传完")
                        fh.write(b); left -= len(b)
                return self._json(stage_photo(q.get("chapter", ""), q.get("name", ""), tmp))
            q = json.loads(self.rfile.read(size) or b"{}")
            if name == "state":
                with LOCK:
                    return self._json(state())
            if name == "publish/status":
                return self._json(dict(PUB))
            if name == "publish/go":
                publish_go(q)
                return self._json({})
            if name == "publish/check":
                with LOCK:
                    return self._json(publish.check())
            if name not in ACTIONS:
                raise Oops("没有这个操作")
            with LOCK:
                r = ACTIONS[name](q) or {}
                r["state"] = state()
            return self._json(r)
        except (Oops, publish.Stop, Bad) as e:
            now = None
            if not name.startswith(("publish/", "stage")):
                with LOCK:
                    with contextlib.suppress(Exception):
                        now = state()
            return self._json({"error": str(e), "state": now}, 400)
        except Exception as e:
            traceback.print_exc()
            return self._json({"error": "没做成，已经恢复原样（%s：%s）" % (type(e).__name__, e)}, 500)


def running():
    for p in range(FIRST_PORT, FIRST_PORT + 20):
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/__edit" % p, timeout=0.4) as r:
                if r.headers.get("X-Travel-Editor"):
                    return p
        except Exception:
            pass
    return None


def main():
    quiet = "--quiet" in sys.argv   # 不自动打开浏览器（测试用）
    p = None if quiet else running()
    if p:
        print("编辑页已经开着，直接打开。")
        return webbrowser.open("http://localhost:%d/__edit" % p)
    recover()
    if photolib.ready():
        remember_covers()
    httpd = serve.free_port(FIRST_PORT, "127.0.0.1", Editor)
    url = "http://localhost:%d/__edit" % httpd.server_address[1]
    print("\n编辑页：%s\n改完关掉这个窗口就行。\n" % url, flush=True)
    if not quiet:
        threading.Timer(0.3, webbrowser.open, [url]).start()
    try:
        with httpd:
            httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        shutil.rmtree(STAGE_DIR, ignore_errors=True)


if __name__ == "__main__":
    main()
