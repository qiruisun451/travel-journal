#!/usr/bin/env python3
"""在本机比较图片"长得像不像"（差异指纹，含旋转 90°），用来发现缩小版、裁剪版、副本。
不打开给人看，也不发到任何地方——适合证件照片。需要 Pillow（系统 python3 已装）。

用法: python3 -I similar_images.py <临时目录> <文件夹> [...] [--max 20]
  <临时目录>  HEIC 转换用的空目录（用会话的 scratchpad），脚本结束会清掉
  --max       差异阈值，0 = 几乎一样，<=8 很可能是同一张的不同尺寸，默认 20
输出: 差异值 文件A ~ 文件B（按差异从小到大）
"""
import os
import sys
import itertools
import subprocess
import tempfile

from PIL import Image

EXTS = {'.png', '.jpg', '.jpeg', '.heic'}
DATALESS = 0x40000000


def load(path, tmpdir):
    if path.lower().endswith('.heic'):
        tmp = os.path.join(tmpdir, 'heic.jpg')
        subprocess.run(['sips', '-s', 'format', 'jpeg', path, '--out', tmp], capture_output=True)
        im = Image.open(tmp)
        im.load()
        os.remove(tmp)
        return im
    return Image.open(path)


def dhash(im, rot=0):
    im = im.convert('L').rotate(rot, expand=True).resize((17, 16))
    px = list(im.getdata())
    return [px[r * 17 + c] > px[r * 17 + c + 1] for r in range(16) for c in range(16)]


def main():
    argv = sys.argv[1:]
    limit = 20
    if '--max' in argv:
        i = argv.index('--max')
        limit = int(argv[i + 1])
        del argv[i:i + 2]
    if len(argv) < 2:
        sys.exit(__doc__)
    scratch, roots = argv[0], argv[1:]
    home = os.path.expanduser('~')
    files = []
    for top in roots:
        for root, dirs, names in os.walk(os.path.expanduser(top)):
            if '.app' in root or '/.git' in root:
                dirs[:] = []
                continue
            for n in names:
                p = os.path.join(root, n)
                if os.path.splitext(n)[1].lower() in EXTS and not os.lstat(p).st_flags & DATALESS:
                    files.append(p)
    tmpdir = tempfile.mkdtemp(dir=scratch)
    hashes = {}
    for p in files:
        try:
            im = load(p, tmpdir)
            hashes[p] = [dhash(im, a) for a in (0, 90, 270)]
        except Exception as e:  # 损坏或不支持的图片
            print('跳过', p, e, file=sys.stderr)
    os.rmdir(tmpdir)
    pairs = []
    for a, b in itertools.combinations(hashes, 2):
        d = min(sum(x != y for x, y in zip(hashes[a][0], hb)) for hb in hashes[b])
        if d <= limit:
            pairs.append((d, a, b))
    for d, a, b in sorted(pairs):
        print(d, os.path.relpath(a, home), '~', os.path.relpath(b, home))


if __name__ == '__main__':
    main()
