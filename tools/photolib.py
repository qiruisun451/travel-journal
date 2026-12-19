"""照片处理的公共部分：读图、裁切、缩放、存各种尺寸、写 data/<章节>-photos.js。
import_photos.py（从相机卡批量导入）和 edit.py（在网页上换照片）都用它。

每张照片存成（不写 EXIF：GPS 定位、机身序列号、拍摄参数都不会带到网站上）：
  jpg  → DD-K.jpg（长边 1800，JPEG 82）
  avif → DD-K.avif（长边 1800）、DD-K.jpg（长边 1000，给不支持 AVIF 的旧浏览器兜底）
  两种都另有小图 DD-K-1000.avif、DD-K-480.avif：网页按屏幕上显示的大小自己挑。
颜色配置文件（ICC）会留下：iPhone 拍的是 Display P3，丢了它颜色会比原片淡。
"""
import json, os, subprocess, tempfile
try:
    from PIL import Image, ImageOps, features
except ImportError:   # 没装 Pillow：还能改文字、换顺序，只是不能加照片（见 ready）
    Image = ImageOps = features = None

AVIF_Q = 72     # SSIMULACRA2 测过：与 JPEG 82 同等画质，体积小 20–35%
JPEG_Q = 82
LONG, SMALL = 1800, 1000
SMALLS = {1000: 72, 480: 60}   # 小图的长边 → AVIF 质量（越小的图越看不出压缩）


def ready():
    """能不能处理照片：装了 Pillow，而且它会存 AVIF。"""
    return bool(Image) and features.check("avif")


def load(path, quick=False):
    """读一张照片（JPG / PNG / HEIC / NEF），转正方向。HEIC、NEF 用 macOS 自带的 sips 转。
    quick：NEF 先缩到长边 3600 再读，快四五倍（网站最大只用 1800，看不出差别）。"""
    low = path.lower()
    if low.endswith((".heic", ".heif", ".nef")):
        kind, small = ("tiff", ["-Z", "3600"]) if quick and low.endswith(".nef") else ("png", [])
        tmp = tempfile.NamedTemporaryFile(suffix="." + kind, delete=False).name
        try:
            subprocess.run(["sips", *small, "-s", "format", kind, path, "--out", tmp], check=True, capture_output=True)
            im = Image.open(tmp); im.load()
        finally:
            os.unlink(tmp)
        if low.endswith(".nef"):  # sips 不总是按 NEF 的方向转正
            with Image.open(path) as raw:
                o = raw.getexif().get(274, 1)
            if im.width > im.height and o in (6, 8):
                im = im.rotate(270 if o == 6 else 90, expand=True)
            return im.convert("RGB")
    else:
        im = Image.open(path)
    return ImageOps.exif_transpose(im).convert("RGB")


def crop(im, ratio):
    """居中裁成统一比例。ratio 形如 {"landscape": [3, 2], "portrait": [3, 4]}；没有就不裁。"""
    if not ratio:
        return im
    a, b = ratio["landscape"] if im.width >= im.height else ratio["portrait"]
    w, h = im.size
    if w * b > h * a:
        nw = round(h * a / b); x = (w - nw) // 2
        return im.crop((x, 0, x + nw, h))
    nh = round(w * b / a); y = (h - nh) // 2
    return im.crop((0, y, w, y + nh))


def sized(im, edge):
    r = im.copy()
    r.thumbnail((edge, edge), Image.LANCZOS)
    return r


def mains(stem, fmt):
    return [stem + ".avif", stem + ".jpg"] if fmt == "avif" else [stem + ".jpg"]


def outputs(stem, fmt):
    return mains(stem, fmt) + ["%s-%d.avif" % (stem, e) for e in SMALLS]


def save_small(im, folder, stem, only_missing=False):
    made = 0
    for edge, q in SMALLS.items():
        path = os.path.join(folder, "%s-%d.avif" % (stem, edge))
        if only_missing and os.path.exists(path):
            continue
        sized(im, edge).save(path, "AVIF", quality=q, speed=4)
        made += 1
    return made


def save_jpeg(im, path, quality):
    """存 JPEG 并带上颜色配置文件：iPhone 拍的是 Display P3，丢了它红和绿会比原片淡。（AVIF 会自动带上）"""
    im.save(path, "JPEG", quality=quality, optimize=True, progressive=True, icc_profile=im.info.get("icc_profile"))


def save(im, folder, stem, fmt):
    """存下一张照片的全部尺寸，返回大图的 (宽, 高)。"""
    big = sized(im, LONG)
    if fmt == "avif":
        big.save(os.path.join(folder, stem + ".avif"), "AVIF", quality=AVIF_Q, speed=4)
        save_jpeg(sized(im, SMALL), os.path.join(folder, stem + ".jpg"), 80)
    else:
        save_jpeg(big, os.path.join(folder, stem + ".jpg"), JPEG_Q)
    save_small(im, folder, stem)
    return big.size


def existing_size(folder, stem, fmt):
    if not all(os.path.exists(os.path.join(folder, f)) for f in mains(stem, fmt)):
        return None
    with Image.open(os.path.join(folder, mains(stem, fmt)[0])) as im:
        return im.size


def manifest_text(chapter, sizes, captions):
    """data/<章节>-photos.js 的全文。sizes: {"japan/01-1.jpg": [宽, 高(, "avif")]}，captions: {同样的键: [英文, 中文]}。"""
    s = "// 由 tools/import_photos.py 或“编辑网站”生成，请勿手改。格式：文件 -> [宽, 高(, 格式)]\n"
    s += "window.PHOTOS = Object.assign(window.PHOTOS || {}, %s);\n" % json.dumps(sizes, separators=(",", ":")).replace('],"', '],\n"')
    s += "window.PHOTO_SMALL = Object.assign(window.PHOTO_SMALL || {}, %s);\n" % json.dumps({chapter: sorted(SMALLS)})
    if captions:
        s += "window.CAPTIONS = Object.assign(window.CAPTIONS || {}, %s);\n" % ("{\n" + ",\n".join(
            " %s: %s" % (json.dumps(k), json.dumps(v, ensure_ascii=False)) for k, v in captions.items()) + "\n}")
    return s
