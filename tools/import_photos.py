#!/usr/bin/env python3
"""把选中的照片压缩后放进 photos/<章节>/，并生成 data/<章节>-photos.js。

用法:  python3 tools/import_photos.py <章节> [--force]   例如  python3 tools/import_photos.py tibet
       已经导入过的照片默认跳过（避免重新压缩让 git 里多一份几乎一样的文件）；
       换了同一位置的照片、或想全部重做时加 --force。

选片写在 tools/picks/<章节>.json：
  "sources": {"cam": 相机卡文件夹（或几个文件夹的列表）, "ph": 手机照片文件夹, "edit": 修过的图的文件夹}
  "days": {"第几天": ["cam:DSC_7748", "ph:IMG_5443.HEIC", "edit:DSC_6624-已增强-降噪.jpg", ...]}
  每天的第 1 张是当天首图。cam 不写扩展名（自动找 JPG，没有再找 NEF）。
  "format": "jpg"（日本篇）或 "avif"（第二章起）。
  "captions": {"cam:DSC_7748": ["英文说明。地点", "中文说明。地点"], ...}（可选）：每张照片下面的一句话，
  随照片一起写进清单（window.CAPTIONS），换顺序也不会错位。
  "crop": {"landscape": [3, 2], "portrait": [3, 4]}（可选）：居中裁成统一比例，网页上同一排照片等高时只有两种宽度。

输出（不写 EXIF：GPS 定位、机身序列号、拍摄参数都不会带到网站上）：
  jpg  → DD-K.jpg（长边 1800，JPEG 82）
  avif → DD-K.avif（长边 1800）、DD-K-1000.avif（长边 1000，给每天的照片格子用）、
         DD-K.jpg（长边 1000，给不支持 AVIF 的旧浏览器兜底）
  清单 data/<章节>-photos.js 的键统一是 "<章节>/DD-K.jpg"，值是 [宽, 高] 或 [宽, 高, "avif"]。

某个来源不在（相机卡没插、候选文件夹已删）时，已导入的照片保持不变。
选片减少后多出来的旧文件会被删除（它们都是生成出来的，可随时重新导入）。
"""
import json, os, subprocess, sys, tempfile
import multiprocessing
from PIL import Image, ImageOps

AVIF_Q = 72     # SSIMULACRA2 测过：与 JPEG 82 同等画质，体积小 20–35%
JPEG_Q = 82
LONG, SMALL = 1800, 1000

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
FORCE = "--force" in sys.argv
chapter = args[0] if args else sys.exit(__doc__)
cfg = json.load(open(os.path.join(ROOT, "tools", "picks", chapter + ".json")))
fmt = cfg.get("format", "jpg")
sources = {k: [os.path.expanduser(x) for x in (v if isinstance(v, list) else [v])] for k, v in cfg["sources"].items()}
CROP = cfg.get("crop")
OUT = os.path.join(ROOT, "photos", chapter)
os.makedirs(OUT, exist_ok=True)


def find(ref):
    kind, name = ref.split(":", 1)
    for folder in sources[kind]:
        base = os.path.join(folder, name)
        if kind == "cam":
            for ext in (".JPG", ".NEF"):
                if os.path.exists(base + ext):
                    return base + ext
        elif os.path.exists(base):
            return base
    return None


def crop(im):
    """居中裁成 crop 里的横图/竖图比例。"""
    if not CROP:
        return im
    a, b = CROP["landscape"] if im.width >= im.height else CROP["portrait"]
    w, h = im.size
    if w * b > h * a:
        nw = round(h * a / b); x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = round(w * b / a); y = (h - nh) // 2
    return im.crop((0, y, w, y + nh))


def load(path):
    low = path.lower()
    if low.endswith((".heic", ".nef")):
        tmp = tempfile.NamedTemporaryFile(suffix=".png", delete=False).name
        subprocess.run(["sips", "-s", "format", "png", path, "--out", tmp], check=True, capture_output=True)
        im = Image.open(tmp); im.load(); os.unlink(tmp)
        if low.endswith(".nef"):  # sips 不总是按 NEF 的方向转正
            with Image.open(path) as raw:
                o = raw.getexif().get(274, 1)
            if im.width > im.height and o in (6, 8):
                im = im.rotate(270 if o == 6 else 90, expand=True)
            return im.convert("RGB")
    else:
        im = Image.open(path)
    return ImageOps.exif_transpose(im).convert("RGB")


def sized(im, edge):
    r = im.copy()
    r.thumbnail((edge, edge), Image.LANCZOS)
    return r


def outputs(stem):
    if fmt == "avif":
        return [stem + ".avif", stem + "-1000.avif", stem + ".jpg"]
    return [stem + ".jpg"]


def save(im, stem):
    big = sized(im, LONG)
    if fmt == "avif":
        big.save(os.path.join(OUT, stem + ".avif"), "AVIF", quality=AVIF_Q, speed=4)
        small = sized(im, SMALL)
        small.save(os.path.join(OUT, stem + "-1000.avif"), "AVIF", quality=AVIF_Q, speed=4)
        small.save(os.path.join(OUT, stem + ".jpg"), "JPEG", quality=80, optimize=True, progressive=True)
    else:
        big.save(os.path.join(OUT, stem + ".jpg"), "JPEG", quality=JPEG_Q, optimize=True, progressive=True)
    return big.size


def existing_size(stem):
    main = os.path.join(OUT, stem + (".avif" if fmt == "avif" else ".jpg"))
    if not all(os.path.exists(os.path.join(OUT, f)) for f in outputs(stem)):
        return None
    with Image.open(main) as im:
        return im.size


def job(task):
    stem, ref = task
    path = None if (not FORCE and existing_size(stem)) else find(ref)
    if path:
        size, note = save(crop(load(path)), stem), ref
    else:
        size, note = existing_size(stem), "已导入，跳过"
        if not size:
            return stem, None, "来源不在，且缺少已导入的 %s（%s）" % (stem, ref)
    kb = sum(os.path.getsize(os.path.join(OUT, f)) for f in outputs(stem)) // 1024
    print(stem, "<-", note, size, kb, "KB", flush=True)
    return stem, size, None


manifest, wanted, tasks, captions = {}, set(), [], {}
for day, refs in sorted(cfg["days"].items(), key=lambda kv: int(kv[0])):
    for k, ref in enumerate(refs, 1):
        stem = "%02d-%d" % (int(day), k)
        wanted.update(outputs(stem))
        tasks.append((stem, ref))
        if ref in cfg.get("captions", {}):
            captions["%s/%s.jpg" % (chapter, stem)] = cfg["captions"][ref]
with multiprocessing.get_context("fork").Pool(max(1, os.cpu_count() - 1)) as pool:   # 编码 AVIF 很慢，多核并行（fork：子进程不重新执行本脚本）
    results = pool.map(job, tasks, chunksize=1)
for stem, size, err in results:
    if err:
        sys.exit(err)
    manifest["%s/%s.jpg" % (chapter, stem)] = list(size) + (["avif"] if fmt == "avif" else [])

for f in sorted(os.listdir(OUT)):
    if f not in wanted and not f.startswith("."):
        os.remove(os.path.join(OUT, f))
        print("removed stale", f)

with open(os.path.join(ROOT, "data", chapter + "-photos.js"), "w") as fh:
    fh.write("// 由 tools/import_photos.py 生成，请勿手改。格式：文件 -> [宽, 高(, 格式)]\n")
    fh.write("window.PHOTOS = Object.assign(window.PHOTOS || {}, %s);\n" % json.dumps(manifest, separators=(",", ":")).replace('],"', '],\n"'))
    if captions:
        fh.write("window.CAPTIONS = Object.assign(window.CAPTIONS || {}, %s);\n" % ("{\n" + ",\n".join(" %s: %s" % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in captions.items()) + "\n}"))
print(len(manifest), "photos")
