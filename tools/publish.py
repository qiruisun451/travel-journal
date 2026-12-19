#!/usr/bin/env python3
"""发布：把这台 Mac 上的改动传到 GitHub，一两分钟后网上就是新的。一般在"编辑网站"里点"发布"，也可以在终端里跑：

    python3 tools/publish.py           先检查，列出改了什么，问一句再传
    python3 tools/publish.py --check   只检查，不传

仓库是公开的，所以只传属于网站的文件（见 OURS），传之前逐个检查：
照片里有没有拍摄信息和定位、文字里有没有真实邮箱、有没有私人文件、照片和数据对不对得上。有一条不过就不传。
"""
import contextlib, glob, os, re, subprocess, sys, threading, time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import photolib
from jsdata import Bad, Doc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://qiruisun451.github.io/travel-journal/"
AUTHOR = ("Qirui", "348526986+qiruisun451@users.noreply.github.com")   # 公开的提交里只用这个不回信的地址
PIC = r"(?:jpg|avif|png|webp|svg)"
# 属于网站、可以公开的文件；别的新文件一律不传（会列出来）
OURS = re.compile(r"""(?x)^(?:
    [a-z0-9-]+\.html | \.gitignore | 使用说明\.md | [^/]+\.command |
    css/[^/]+\.css | js/(?:vendor/)?.+\.(?:js|css|png) | js/vendor/.+ | fonts/[^/]+\.(?:woff2|css|txt) |
    data/.+\.(?:js|json|svg|geojson|md) | photos/[a-z0-9-]+/\d\d-\d+(?:-\d+)?\.%s | assets/(?:chapters/|og/)?[a-z0-9-]+\.%s |
    tools/[^/]+\.(?:py|html|mjs|sh|swift) | tools/picks/[a-z0-9-]+\.json | \.claude/skills/.+
)$""" % (PIC, PIC))
PRIVATE = re.compile(r"(?i)(^|/)(timeline[^/]*\.json|备份|照片原图|版本截图|preview)(/|$)|\.(heic|nef|dng|mov|mp4|log)$|花押")
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|cn|me|io|jp|hk|tw|co|edu|appleid\.com)\b", re.I)


class Stop(Exception):
    """不能发布，附原因。"""


ENV = dict(os.environ, GIT_TERMINAL_PROMPT="0", LC_ALL="en_US.UTF-8")
SLOW = "等太久了，GitHub 没有回应。网络不稳的时候会这样（在国内尤其常见），改动都还在这台 Mac 上，过会儿再点一次就行。"


def git(*args, timeout=60, data=None):
    try:
        r = subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=ROOT, capture_output=True, timeout=timeout, input=data, env=ENV)
    except subprocess.TimeoutExpired:
        raise Stop(SLOW)
    if r.returncode:
        raise Stop(explain((r.stderr or r.stdout).decode("utf-8", "replace")))
    return r.stdout.decode("utf-8", "replace")


def push(say, quiet_limit=300):
    """上传，边传边报百分比；五分钟没有任何动静就当断了。"""
    p = subprocess.Popen(["git", "push", "--progress", "origin", "main"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, env=ENV)
    last, log, stuck = [time.time()], b"", []

    def watch():
        while p.poll() is None:
            time.sleep(1)
            if time.time() - last[0] > quiet_limit:
                stuck.append(1)
                p.kill()
    threading.Thread(target=watch, daemon=True).start()
    while True:
        b = os.read(p.stderr.fileno(), 65536)
        if not b:
            break
        last[0], log = time.time(), (log + b)[-20000:]
        n = re.findall(rb"Writing objects:\s+(\d+)%", b)
        if n:
            say("正在上传 %s%%…" % n[-1].decode())
    if p.wait():
        raise Stop(SLOW if stuck else explain(re.sub(r"[^\r\n]*\d+%[^\r\n]*[\r\n]+", "", log.decode("utf-8", "replace"))))


def explain(err):
    low = err.lower()
    if any(w in low for w in ("could not resolve", "failed to connect", "timed out", "couldn't connect", "connection reset", "ssl", "network", "empty reply", "recv failure", "early eof", "rpc failed")):
        return "连不上 GitHub。在国内有时会这样，改动都还在这台 Mac 上，换个网络或过会儿再点一次就行。"
    if any(w in low for w in ("authentication failed", "could not read username", "permission denied", "403", "invalid username")):
        return "GitHub 没认出你的账号。打开“终端”，输入 gh auth login，按提示用浏览器重新登录一次，再回来发布。"
    if any(w in low for w in ("non-fast-forward", "fetch first", "rejected")):
        return "GitHub 上有这台 Mac 还没有的更新。为了不互相盖掉，这次没有传；需要先把两边合并。"
    if "index.lock" in low:
        return "另一个程序正在用 git，等它做完再试一次。"
    return "git 报错：" + err.strip()[-400:]


def changed():
    """[(状态, 文件)]，状态是 新 / 改 / 删。"""
    out, parts = [], git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames").split("\0")
    for p in parts:
        if len(p) > 3:
            code, name = p[:2], p[3:]
            out.append(("新" if code == "??" or "A" in code else "删" if "D" in code else "改", name))
    return out


def look_inside(name):
    """一个要公开的文件里有没有不该公开的东西；有就返回一句话。"""
    path = os.path.join(ROOT, name)
    size = os.path.getsize(path)
    if size > 25e6:
        return "%s 太大了（%d MB），GitHub 上放不下这么大的照片或视频" % (name, size // 1000000)
    if re.search(r"(?i)\.(jpg|avif|png|webp)$", name):
        with open(path, "rb") as fh:
            b = fh.read()
        marks = [b"Exif\0", b"ns.adobe.com/xap", b"application/rdf+xml", b"Photoshop 3.0\0"] + ([b"eXIf"] if name.lower().endswith(".png") else [])
        if any(m in b for m in marks):
            return "%s 里还带着拍摄信息（可能有定位）。请在编辑页里把这张照片重新加一次，会自动去掉" % name
    elif not name.startswith("js/vendor/") and re.search(r"(?i)\.(html|js|css|json|md|py|command|geojson|txt|mjs|sh|swift|svg)$|gitignore$", name):
        text = open(path, encoding="utf-8", errors="replace").read()
        for m in EMAIL.finditer(text):
            if m.group().lower() != AUTHOR[1] and not m.group().lower().endswith(("@github.com", "@users.noreply.github.com", "@example.com")):
                return "%s 里有一个邮箱地址（%s…），仓库是公开的，请删掉" % (name, m.group()[:4])
    return None


SYNTAX = r"""function run(argv) {
  ObjC.import("Foundation");
  return argv.map(function (p) {
    var s = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(p, $.NSUTF8StringEncoding, null));
    try { new Function(s); return ""; } catch (e) { return p + "\t" + Math.max(1, e.line - 2) + "\t" + e.message; }
  }).filter(String).join("\n");
}"""


def syntax():
    """每个 .js 文件能不能被浏览器读懂（少个引号、多个括号，整页就空了）。用 macOS 自带的 JavaScript 检查。"""
    files = sorted(glob.glob(os.path.join(ROOT, "data", "*.js")) + glob.glob(os.path.join(ROOT, "js", "*.js")))
    try:
        r = subprocess.run(["osascript", "-l", "JavaScript", "-", *files], input=SYNTAX, capture_output=True, text=True, timeout=30)
    except (OSError, subprocess.TimeoutExpired):
        return []
    out = []
    for row in r.stdout.strip().split("\n"):
        if row.count("\t") == 2:
            p, n, why = row.split("\t")
            out.append("%s 第 %s 行附近写坏了，网页会打不开（多半是少了引号、逗号，或多了括号）：%s" % (os.path.relpath(p, ROOT), n, why))
    return out


def health():
    """网站自己对不对得上：数据写坏了、缺照片、封面指向不存在的照片。返回问题列表。"""
    bad = syntax()
    if bad:
        return bad

    def load(rel, name):
        try:
            return Doc(open(os.path.join(ROOT, rel), encoding="utf-8").read(), name).value
        except FileNotFoundError:
            bad.append("缺文件 %s" % rel)
        except Bad as e:
            bad.append("%s 写坏了：%s" % (rel, e))

    for p in sorted(glob.glob(os.path.join(ROOT, "data", "*.js"))):
        if "window.CHAPTER = {" not in open(p, encoding="utf-8").read():
            continue
        cid = os.path.basename(p)[:-3]
        c, sizes = load("data/%s.js" % cid, "window.CHAPTER"), load("data/%s-photos.js" % cid, "window.PHOTOS")
        if not c or sizes is None:
            continue
        if not os.path.exists(os.path.join(ROOT, cid + ".html")):
            bad.append("缺网页 %s.html" % cid)
        for key, v in sizes.items():
            st = key.split("/")[1][:-4]
            for f in photolib.outputs(st, "avif" if v[2:] == ["avif"] else "jpg"):
                if not os.path.exists(os.path.join(ROOT, "photos", cid, f)):
                    bad.append("缺照片 photos/%s/%s" % (cid, f))
        if sizes:
            for s, what in [(c.get("coverShot"), "封面")] + [(h, "首页轮换") for h in c.get("highlights") or []]:
                if s and "%s/%02d-%d.jpg" % (cid, s["day"], s["shot"]) not in sizes:
                    bad.append("%s 的%s指向第 %d 天第 %d 张，但没有这张照片" % (c["zh"], what, s["day"], s["shot"]))
        if os.path.exists(os.path.join(ROOT, "data", cid + "-places.js")):
            for x in (load("data/%s-places.js" % cid, "window.PLACES") or {"list": []})["list"]:
                if any(abs(v * 1000 - round(v * 1000)) > 1e-6 for v in x["at"]):
                    bad.append("%s 的坐标太精确了，最多三位小数" % x["zh"])
    home = load("data/chapters.js", "window.CHAPTERS") or []
    for e in home:
        for f in (e["href"], e.get("cover")):
            if f and not os.path.exists(os.path.join(ROOT, f)):
                bad.append("首页上的 %s 缺文件 %s" % (e["zh"], f))
    return bad


def check(online=True):
    """只看不动。返回 {files:[(状态, 文件)], skip:[不传的], bad:[问题], ahead:还没传上去的提交数,
    pull:要先从 GitHub 拿下来的更新数（和这边不冲突，发布时自动拿）, note:网络提示}"""
    if git("rev-parse", "--abbrev-ref", "HEAD").strip() != "main":
        raise Stop("这个文件夹现在不在 main 分支上，先不发布。")
    note = ""
    if online:
        try:
            git("fetch", "-q", "origin", "main", timeout=40)
        except Stop as e:
            note = str(e)
    ahead, behind = map(int, git("rev-list", "--left-right", "--count", "main...origin/main").split())
    files, skip, bad = [], [], []
    for kind, name in changed():
        if kind != "删" and (PRIVATE.search(name) or not OURS.match(name)):
            skip.append(name)
            continue
        files.append((kind, name))
        if kind != "删":
            b = look_inside(name)
            if b:
                bad.append(b)
    if behind:
        theirs = set(git("diff", "--name-only", "-z", "main...origin/main").split("\0")) - {""}
        both = sorted(theirs & {n for _, n in changed()})
        if ahead or both:
            bad.append("GitHub 上有 %d 次更新这台 Mac 还没有，%s。为了不互相盖掉，先不传；怎么合并见“使用说明”最后一节。" % (
                behind, "两边都改了 " + "、".join(both[:3]) if both else "这边也有没传上去的改动"))
    return {"files": files, "skip": skip, "bad": bad + health(), "ahead": ahead, "pull": behind, "note": note, "site": SITE}


def go(message="", say=lambda text: None, guard=contextlib.nullcontext()):
    """再检查一遍，然后提交、上传。guard：检查和提交的时候要占住的锁（上传时不用占，传的是已经提交的那一份）。"""
    say("正在检查…")
    with guard:
        git("reset", "-q")                     # 别处暂存过的先放开（不动文件），只提交下面列出来的
        c = check()                            # 再问一次 GitHub：刚才检查完到现在，别处可能又有更新
        if c["pull"] and not c["bad"]:
            git("merge", "-q", "--ff-only", "origin/main", timeout=300)   # 只快进，不会动到这边改过的文件
            c = check(online=False)
        if c["bad"]:
            raise Stop("没有发布：" + "；".join(c["bad"][:3]))
        if not c["files"] and not c["ahead"]:
            return {"done": False, "text": "没有新的改动，网上已经是最新的。"}
        if c["files"]:
            names = "\0".join(n for _, n in c["files"]).encode("utf-8")
            git("add", "-A", "--pathspec-from-file=-", "--pathspec-file-nul", data=names, timeout=300)
            git("-c", "user.name=" + AUTHOR[0], "-c", "user.email=" + AUTHOR[1], "commit", "-q", "-m",
                message or "Update site content, %s" % time.strftime("%Y-%m-%d"), timeout=120)
    say("正在连接 GitHub…")
    push(say)
    return {"done": True, "text": "已经传上去了。一两分钟后打开 %s 就是新的（看到的还是旧的，就按住 Shift 点刷新）。" % SITE}


def summary(c):
    """给人看的一句话：照片 +3 −1，改了 5 个文件。"""
    main = [(k, n) for k, n in c["files"] if re.match(r"photos/[^/]+/\d\d-\d+\.", n)]
    stems = {}
    for k, n in main:
        stems.setdefault(n.rsplit(".", 1)[0], k)
    count = {k: sum(1 for v in stems.values() if v == k) for k in "新改删"}
    out = ["照片：" + "，".join(t % count[k] for k, t in (("新", "新加 %d 张"), ("改", "改了 %d 张"), ("删", "删掉 %d 张")) if count[k])] if stems else []
    rest = [n for _, n in c["files"] if not n.startswith("photos/")]
    if rest:
        out.append("其他文件：%d 个" % len(rest))
    if c["ahead"]:
        out.append("还有 %d 次以前的改动没传上去" % c["ahead"])
    if c["pull"] and not c["bad"]:
        out.append("GitHub 上有 %d 次别处做的更新，会先拿下来" % c["pull"])
    return out or ["没有新的改动，网上已经是最新的。"]


def main():
    try:
        c = check()
    except Stop as e:
        sys.exit(str(e))
    print("\n".join(summary(c)))
    for k, n in c["files"]:
        if not n.startswith("photos/"):
            print("  ", k, n)
    if c["skip"]:
        print("下面这些不属于网站，不会传：\n   " + "\n   ".join(c["skip"][:20]))
    if c["note"]:
        print(c["note"])
    if c["bad"]:
        sys.exit("不能发布：\n   " + "\n   ".join(c["bad"]))
    if "--check" in sys.argv or not (c["files"] or c["ahead"]):
        return
    if input("\n传到网上吗？输入 y 再按回车：").strip().lower() != "y":
        return print("没有传。")
    try:
        print(go(say=lambda t: print("\r" + t, end="  ", flush=True))["text"])
    except Stop as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
