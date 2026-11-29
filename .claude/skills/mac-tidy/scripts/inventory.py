#!/usr/bin/env python3
"""盘点一个或几个文件夹的第一层：按类别分组，列出数量和占用空间。只读，不改动任何文件。

用法: python3 -I inventory.py <文件夹> [<文件夹> ...] [--skip <路径>]...
  --skip  不统计的路径（例如旅行网站项目），可写多次
"""
import os
import sys
import collections

CATS = [
    ('安装包', {'.dmg', '.pkg', '.exe', '.msi', '.app'}),
    ('压缩包', {'.zip', '.rar', '.7z', '.tar', '.gz'}),
    ('图片', {'.png', '.jpg', '.jpeg', '.heic', '.dng', '.arw', '.gif', '.webp'}),
    ('视频', {'.mov', '.mp4', '.m4v'}),
    ('PDF', {'.pdf'}),
    ('文档/表格/演示', {'.docx', '.doc', '.xlsx', '.numbers', '.pptx', '.key', '.pages', '.txt', '.md', '.json', '.cls'}),
    ('电子书', {'.epub', '.mobi', '.azw3'}),
    ('代码脚本', {'.py', '.js', '.sh'}),
]
DATALESS = 0x40000000  # iCloud 里只在云端、没下载到本机的文件


def category(path):
    ext = os.path.splitext(path)[1].lower()
    if os.path.islink(path):
        return '快捷方式'
    if ext == '.app':
        return '安装包'
    if os.path.isdir(path):
        return '文件夹'
    for name, exts in CATS:
        if ext in exts:
            return name
    return '其他'


def size_of(path):
    """返回 (字节数, 云端未下载文件数)。只读元数据，不会触发 iCloud 下载。"""
    if os.path.islink(path):
        return 0, 0
    if os.path.isfile(path):
        st = os.lstat(path)
        return st.st_size, int(bool(st.st_flags & DATALESS))
    total = cloud = 0
    for root, _, files in os.walk(path):
        for f in files:
            p = os.path.join(root, f)
            try:
                st = os.lstat(p)
            except OSError:
                continue
            if not os.path.islink(p):
                total += st.st_size
                cloud += bool(st.st_flags & DATALESS)
    return total, cloud


def human(n):
    for unit in ['B', 'KB', 'MB', 'GB']:
        if n < 1024:
            return f'{n:.0f}{unit}' if unit == 'B' else f'{n:.1f}{unit}'
        n /= 1024
    return f'{n:.1f}TB'


def main():
    args, skips = [], []
    it = iter(sys.argv[1:])
    for a in it:
        if a == '--skip':
            skips.append(os.path.realpath(os.path.expanduser(next(it))))
        else:
            args.append(os.path.expanduser(a))
    if not args:
        sys.exit(__doc__)
    for top in args:
        groups = collections.defaultdict(list)
        for name in sorted(os.listdir(top)):
            if name in ('.DS_Store', '.localized'):
                continue
            p = os.path.join(top, name)
            if os.path.realpath(p) in skips:
                continue
            s, c = size_of(p)
            groups[category(p)].append((name, s, c))
        print(f'===== {top}')
        total = 0
        for cat, items in sorted(groups.items(), key=lambda kv: -sum(x[1] for x in kv[1])):
            s = sum(x[1] for x in items)
            total += s
            print(f'## {cat}: {len(items)} 项, {human(s)}')
            for name, sz, cloud in sorted(items, key=lambda t: -t[1]):
                note = f'  (云端未下载 {cloud} 个)' if cloud else ''
                print(f'   {human(sz):>9}  {name}{note}')
        print(f'合计 {human(total)}\n')


if __name__ == '__main__':
    main()
