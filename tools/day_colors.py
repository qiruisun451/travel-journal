"""从每天的照片里提取主色（"一趟旅行的颜色"）。

用法:  /usr/local/bin/python3 tools/day_colors.py <章节> [<章节> ...] > 输出.json
每天：把当天网站上用到的照片都缩小，像素放在一起做 k-means 聚类（在 Lab 色彩空间里，
接近人眼感受），得到 6 种颜色和各自所占比例；另外挑一个"代表色"——占比不太小、又最鲜艳的那个。
palette 是如实的比例；vivid 是按饱和度加权后的版本（突出朱红、湖蓝这类小面积的鲜艳色）。
"""
import json, os, re, sys
import numpy as np
from PIL import Image, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
K = 6


def srgb_to_lab(rgb):
    c = rgb / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], 1)


def kmeans(x, k, iters=30, seed=1):
    rng = np.random.default_rng(seed)
    # k-means++ 初始化
    cent = [x[rng.integers(len(x))]]
    for _ in range(k - 1):
        d = np.min(((x[:, None] - np.array(cent)[None]) ** 2).sum(-1), 1)
        cent.append(x[rng.choice(len(x), p=d / d.sum())])
    cent = np.array(cent)
    for _ in range(iters):
        lab = np.argmin(((x[:, None] - cent[None]) ** 2).sum(-1), 1)
        new = np.array([x[lab == i].mean(0) if (lab == i).any() else cent[i] for i in range(k)])
        if np.allclose(new, cent, atol=0.05):
            break
        cent = new
    return lab


def day_files(chapter):
    src = open(os.path.join(ROOT, "data", chapter + "-photos.js"), encoding="utf-8").read()
    files = sorted(set(re.findall(r'"(%s/(\d\d)-(\d+)\.\w+)"\s*:\s*\[' % chapter, src)),
                   key=lambda t: (int(t[1]), int(t[2])))
    days = {}
    for f, d, n in files:
        days.setdefault(int(d), []).append(f)
    return days


def colors_for(paths, vivid=False):
    px = []
    for p in paths:
        im = ImageOps.exif_transpose(Image.open(os.path.join(ROOT, "photos", p))).convert("RGB")
        im.thumbnail((90, 90))
        px.append(np.asarray(im).reshape(-1, 3))
    rgb = np.concatenate(px).astype(float)
    lab = srgb_to_lab(rgb)
    if vivid:
        # 突出鲜艳色：按饱和度加权重新抽样，让小面积的朱红、湖蓝也能自成一类；
        # 灰、白、黑这些"背景色"权重很低
        ch = np.hypot(lab[:, 1], lab[:, 2])
        w = (ch + 2) ** 2
        idx = np.random.default_rng(2).choice(len(lab), size=min(len(lab), 40000), p=w / w.sum())
        rgb, lab = rgb[idx], lab[idx]
    lbl = kmeans(lab, K)
    out = []
    for i in range(K):
        m = lbl == i
        if not m.any():
            continue
        c = np.median(rgb[m], 0)  # 中位数比平均更"干净"
        L, a, b = srgb_to_lab(c[None])[0]
        out.append({"hex": "#%02x%02x%02x" % tuple(int(round(v)) for v in c),
                    "share": round(float(m.mean()), 4), "L": round(float(L), 1),
                    "chroma": round(float(np.hypot(a, b)), 1), "hue": round(float(np.degrees(np.arctan2(b, a)) % 360), 1)})
    out.sort(key=lambda c: -c["share"])
    cand = [c for c in out if c["share"] >= 0.06] or out
    sig = max(cand, key=lambda c: c["chroma"] * (0.6 + c["share"]))
    return out, sig["hex"]


result = {}
for ch in sys.argv[1:]:
    src = open(os.path.join(ROOT, "data", ch + ".js"), encoding="utf-8").read()
    titles = re.findall(r'date:\s*"([^"]+)",\s*en:\s*"([^"]+)",\s*zh:\s*"([^"]+)"', src)
    days = day_files(ch)
    result[ch] = []
    for d in sorted(days):
        pal, sig = colors_for(days[d])
        viv, vsig = colors_for(days[d], vivid=True)
        date, en, zh = titles[d - 1] if d - 1 < len(titles) else ("", "", "")
        result[ch].append({"day": d, "date": date, "en": en, "zh": zh,
                           "photos": days[d], "palette": pal, "signature": sig,
                           "vivid": viv, "vividSignature": vsig})
        print(ch, d, sig, " ".join(c["hex"] for c in pal), file=sys.stderr)
json.dump(result, sys.stdout, ensure_ascii=False, indent=1)
