"""生成分享卡片用的预览图（发链接到 iMessage / Telegram / Slack 时显示的那张大图）。

用法:  /usr/local/bin/python3 tools/make_og.py
每章取 data/<章节>.js 里的 coverShot（章节封面那张），裁成 1200×630 存到 assets/og/<章节>.jpg；
首页 assets/og/index.jpg 把各章封面并排拼在一起。在“编辑网站”里换封面时会自动重做；手改了封面就重新跑一次。
"""
import glob, io, os, sys
from PIL import Image, ImageCms, ImageOps

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from jsdata import Doc

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W, H = 1200, 630
PAPER = (243, 239, 230)


def srgb(im):
    """聊天软件大多不认颜色配置文件，先换成最通用的 sRGB。"""
    p = im.info.get("icc_profile")
    im = im.convert("RGB")
    if p:
        im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(p)), ImageCms.createProfile("sRGB"), renderingIntent=1, outputMode="RGB")
        im.info.pop("icc_profile", None)
    return im


def cover_of(c):
    """这一章的封面照片；还没有照片就返回 None。"""
    s = c.get("coverShot") or {"day": 1, "shot": 1}
    base = os.path.join(ROOT, "photos", c["id"], "%02d-%d" % (s["day"], s["shot"]))
    for ext in (".avif", ".jpg", ".webp"):
        if os.path.exists(base + ext):
            return srgb(ImageOps.exif_transpose(Image.open(base + ext)))
    return None


def jpeg(im):
    b = io.BytesIO()
    im.save(b, "JPEG", quality=82, optimize=True, progressive=True)
    return b.getvalue()


def build(only_on_home=None):
    """返回 {文件: 图片内容}。only_on_home：放在首页的章节 id，首页那张只拼这几章（不给就全拼）。"""
    chapters = []
    for p in glob.glob(os.path.join(ROOT, "data", "*.js")):
        src = open(p, encoding="utf-8").read()
        if "window.CHAPTER = {" in src:
            chapters.append(Doc(src, "window.CHAPTER").value)
    covers = [(c, cover_of(c)) for c in sorted(chapters, key=lambda c: c.get("number", 99))]
    covers = [(c, im) for c, im in covers if im]
    out = {"assets/og/%s.jpg" % c["id"]: jpeg(ImageOps.fit(im, (W, H), Image.LANCZOS)) for c, im in covers}
    # 首页：各章封面并排，中间留一道纸色细缝
    show = [im for c, im in covers if only_on_home is None or c["id"] in only_on_home]
    if show:
        gap = 6
        w = (W - gap * (len(show) - 1)) // len(show)
        home = Image.new("RGB", (W, H), PAPER)
        for i, im in enumerate(show):
            home.paste(ImageOps.fit(im, (w, H), Image.LANCZOS), (i * (w + gap), 0))
        out["assets/og/index.jpg"] = jpeg(home)
    return out


if __name__ == "__main__":
    os.makedirs(os.path.join(ROOT, "assets", "og"), exist_ok=True)
    for name, data in build().items():
        open(os.path.join(ROOT, name), "wb").write(data)
        print("%s  %d KB" % (name, len(data) // 1024))
