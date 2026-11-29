#!/usr/bin/env python3
"""找"内容一模一样"的文件：先按大小分组，只给大小相同的文件算 SHA-256 指纹。只读。

用法: python3 -I find_dups.py <文件夹> [...] [--skip <路径>]... [--download]
  --download  也比对只在 iCloud 云端的文件（读取时会自动下载它们，先征得用户同意）
              不加时跳过这些文件，并在最后列出来
输出每组重复: [大小] 文件A == 文件B == ...
"""
import os
import sys
import hashlib
import collections

DATALESS = 0x40000000
SKIP_PARTS = ('.app/', '/__pycache__/', '/.git/', '/node_modules/')


def main():
    roots, skips, download = [], [], False
    it = iter(sys.argv[1:])
    for a in it:
        if a == '--skip':
            skips.append(os.path.realpath(os.path.expanduser(next(it))))
        elif a == '--download':
            download = True
        else:
            roots.append(os.path.expanduser(a))
    if not roots:
        sys.exit(__doc__)
    home = os.path.expanduser('~')
    by_size = collections.defaultdict(set)
    cloud_only = []
    for top in roots:
        for root, dirs, files in os.walk(top):
            real = os.path.realpath(root)
            if any(real.startswith(s) for s in skips) or any(p in real + '/' for p in SKIP_PARTS):
                dirs[:] = []
                continue
            for f in files:
                if f == '.DS_Store':
                    continue
                p = os.path.join(root, f)
                if os.path.islink(p):
                    continue
                p = os.path.realpath(p)
                st = os.lstat(p)
                if st.st_flags & DATALESS and not download:
                    cloud_only.append(p)
                    continue
                if st.st_size > 0:
                    by_size[st.st_size].add(p)
    for size, paths in sorted(by_size.items(), reverse=True):
        if len(paths) < 2:
            continue
        by_hash = collections.defaultdict(list)
        for p in sorted(paths):
            h = hashlib.sha256()
            try:
                with open(p, 'rb') as fh:
                    for block in iter(lambda: fh.read(1 << 20), b''):
                        h.update(block)
            except OSError as e:
                print('读取失败', p, e)
                continue
            by_hash[h.hexdigest()].append(p)
        for group in by_hash.values():
            if len(group) > 1:
                print(f'[{size / 1048576:.2f}MB]', ' == '.join(os.path.relpath(p, home) for p in group), flush=True)
    if cloud_only:
        print(f'--- 跳过了 {len(cloud_only)} 个只在 iCloud 云端的文件（加 --download 才比对）:')
        for p in cloud_only:
            print('  ', os.path.relpath(p, home))


if __name__ == '__main__':
    main()
