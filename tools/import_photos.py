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

       python3 tools/import_photos.py <章节> --small   只补缺的小图（从已导入的大图缩，不需要原图）

输出（不写 EXIF：GPS 定位、机身序列号、拍摄参数都不会带到网站上）：
  jpg  → DD-K.jpg（长边 1800，JPEG 82）
  avif → DD-K.avif（长边 1800）、DD-K.jpg（长边 1000，给不支持 AVIF 的旧浏览器兜底）
  两种都另有小图 DD-K-1000.avif、DD-K-480.avif：网页按屏幕上显示的大小自己挑，手机和慢网络少下载很多。
  清单 data/<章节>-photos.js 的键统一是 "<章节>/DD-K.jpg"，值是 [宽, 高] 或 [宽, 高, "avif"]；
  PHOTO_SMALL 记着有哪几种小图。

某个来源不在（相机卡没插、候选文件夹已删）时，已导入的照片保持不变。
选片减少后多出来的旧文件会被删除（它们都是生成出来的，可随时重新导入）。
"""
import json, os, sys
import multiprocessing
from PIL import Image
import photolib
from photolib import SMALLS, crop, existing_size, load, mains, outputs, save, save_small

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if not a.startswith("--")]
FORCE = "--force" in sys.argv
ONLY_SMALL = "--small" in sys.argv
chapter = args[0] if args else sys.exit(__doc__)
cfg = json.load(open(os.path.join(ROOT, "tools", "picks", chapter + ".json"), encoding="utf-8"))
fmt = cfg.get("format", "jpg")


def folder(p):   # 相对路径从网站文件夹算起（"编辑网站"加的照片，原图在 照片原图/ 里）
    p = os.path.expanduser(p)
    return p if os.path.isabs(p) else os.path.join(ROOT, p)


sources = {k: [folder(x) for x in (v if isinstance(v, list) else [v])] for k, v in cfg["sources"].items()}
OUT = os.path.join(ROOT, "photos", chapter)
os.makedirs(OUT, exist_ok=True)


def find(ref):
    kind, name = ref.split(":", 1)
    for d in sources.get(kind, []):
        base = os.path.join(d, name)
        if kind == "cam":
            for ext in (".JPG", ".NEF"):
                if os.path.exists(base + ext):
                    return base + ext
        elif os.path.exists(base):
            return base
    return None


def job(task):
    stem, ref = task
    path = None if (ONLY_SMALL or (not FORCE and existing_size(OUT, stem, fmt))) else find(ref)
    if path:
        size, note = save(crop(load(path), cfg.get("crop")), OUT, stem, fmt), ref
    else:
        size, note = existing_size(OUT, stem, fmt), "已导入，跳过"
        if not size:
            return stem, None, "来源不在，且缺少已导入的 %s（%s）" % (stem, ref)
        with Image.open(os.path.join(OUT, mains(stem, fmt)[0])) as big:   # 缺的小图从大图缩
            if save_small(big.convert("RGB"), OUT, stem, only_missing=True):
                note = "已导入，补小图"
    kb = sum(os.path.getsize(os.path.join(OUT, f)) for f in outputs(stem, fmt)) // 1024
    print(stem, "<-", note, size, kb, "KB", flush=True)
    return stem, size, None


if __name__ == "__main__":
    manifest, wanted, tasks, captions = {}, set(), [], {}
    for day, refs in sorted(cfg["days"].items(), key=lambda kv: int(kv[0])):
        for k, ref in enumerate(refs, 1):
            stem = "%02d-%d" % (int(day), k)
            wanted.update(outputs(stem, fmt))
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

    with open(os.path.join(ROOT, "data", chapter + "-photos.js"), "w", encoding="utf-8") as fh:
        fh.write(photolib.manifest_text(chapter, manifest, captions))
    print(len(manifest), "photos")
