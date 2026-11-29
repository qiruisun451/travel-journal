#!/usr/bin/env python3
"""按清单移动文件，每一步记进日志，方便撤销。绝不覆盖已存在的文件。

用法:
  python3 -I move_with_log.py <清单.tsv> <日志.tsv>            移动
  python3 -I move_with_log.py --undo <日志.tsv> [<新日志.tsv>]  按日志倒序移回原处

清单每行: 源路径<TAB>目标文件夹   （相对 ~，# 开头为注释）
日志每行: 原绝对路径<TAB>新绝对路径
"""
import os
import sys


def move(src, dst, log):
    if not os.path.lexists(src):
        print('缺失', src)
        return
    if os.path.lexists(dst):
        print('目标已存在，跳过', dst)
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    os.rename(src, dst)
    if log:
        log.write(f'{src}\t{dst}\n')
        log.flush()
    print('OK', os.path.relpath(dst, os.path.expanduser('~')))


def main():
    a = sys.argv[1:]
    home = os.path.expanduser('~')
    if a[:1] == ['--undo'] and len(a) >= 2:
        lines = [l.rstrip('\n').split('\t') for l in open(a[1]) if l.strip()]
        log = open(a[2], 'a') if len(a) > 2 else None
        for src, dst in reversed(lines):
            move(dst, src, log)
        return
    if len(a) != 2:
        sys.exit(__doc__)
    with open(a[1], 'a') as log:
        for line in open(a[0]):
            line = line.rstrip('\n')
            if not line.strip() or line.startswith('#'):
                continue
            src, folder = line.split('\t')
            src = os.path.join(home, src)
            move(src, os.path.join(home, folder, os.path.basename(src)), log)


if __name__ == '__main__':
    main()
