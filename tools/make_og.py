"""生成分享卡片用的预览图（发链接到 iMessage / Telegram / Slack 时显示的那张大图）。

用法:  /usr/local/bin/python3 tools/make_og.py
每章取 data/<章节>.js 里的 coverShot（章节封面那张），裁成 1200×630 存到 assets/og/<章节>.jpg；
首页 assets/og/index.jpg 把各章封面并排拼在一起。换了封面照片后重新跑一次即可。
"""
import glob, os, re
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1200, 630
PAPER = (243, 239, 230)
OUT = os.path.join(ROOT, "assets", "og")
os.makedirs(OUT, exist_ok=True)


def cover_of(chapter):
    src = open(os.path.join(ROOT, "data", chapter + ".js"), encoding="utf-8").read()
    m = re.search(r"coverShot:\s*\{\s*day:\s*(\d+),\s*shot:\s*(\d+)", src)
    day, shot = int(m.group(1)), int(m.group(2))
    base = os.path.join(ROOT, "photos", chapter, "%02d-%d" % (day, shot))
    for ext in (".jpg", ".avif", ".webp"):
        if os.path.exists(base + ext):
            return ImageOps.exif_transpose(Image.open(base + ext)).convert("RGB")
    raise SystemExit("找不到封面照片：" + base)


def save(img, name):
    path = os.path.join(OUT, name + ".jpg")
    img.save(path, "JPEG", quality=82, optimize=True, progressive=True)
    print("%s  %d KB" % (os.path.relpath(path, ROOT), os.path.getsize(path) // 1024))


chapters = sorted(os.path.basename(p)[:-3] for p in glob.glob(os.path.join(ROOT, "data", "*.js"))
                  if not p.endswith("-photos.js") and "coverShot" in open(p, encoding="utf-8").read())
covers = {c: cover_of(c) for c in chapters}
for c, img in covers.items():
    save(ImageOps.fit(img, (W, H), Image.LANCZOS), c)

# 首页：各章封面并排，中间留一道纸色细缝
gap = 6
n = len(covers)
w = (W - gap * (n - 1)) // n
home = Image.new("RGB", (W, H), PAPER)
for i, c in enumerate(sorted(covers, key=lambda c: int(re.search(r"number:\s*(\d+)",
        open(os.path.join(ROOT, "data", c + ".js"), encoding="utf-8").read()).group(1)))):
    home.paste(ImageOps.fit(covers[c], (w, H), Image.LANCZOS), (i * (w + gap), 0))
save(home, "index")
