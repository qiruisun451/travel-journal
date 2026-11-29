#!/usr/bin/env python3
"""把用户已确认的文件移到废纸篓（~/.Trash），不永久删除，每一项记进日志。
同名时自动改名，不覆盖废纸篓里已有的文件。只在用户确认清单之后运行。

用法: python3 -I trash_with_log.py <清单.txt> <日志.tsv>
  清单每行一个路径（绝对路径，或相对 ~），# 开头为注释
可选: 每行写成  待删路径<TAB>保留的那份路径  会先比对两者 SHA-256，不同就不删
"""
import os
import sys
import hashlib


def digest(p):
    h = hashlib.sha256()
    with open(p, 'rb') as fh:
        for b in iter(lambda: fh.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    home = os.path.expanduser('~')
    trash = os.path.join(home, '.Trash')
    ok = 0
    with open(sys.argv[2], 'a') as log:
        for line in open(sys.argv[1]):
            line = line.rstrip('\n')
            if not line.strip() or line.startswith('#'):
                continue
            parts = line.split('\t')
            src = os.path.join(home, os.path.expanduser(parts[0]))
            if not os.path.lexists(src):
                print('缺失', src)
                continue
            if len(parts) > 1:
                keep = os.path.join(home, os.path.expanduser(parts[1]))
                if not os.path.isfile(keep) or digest(src) != digest(keep):
                    print('!! 和保留的那份不同，没删', src)
                    continue
            base = os.path.basename(src.rstrip('/'))
            dst, i = os.path.join(trash, base), 1
            while os.path.lexists(dst):
                dst = os.path.join(trash, f'{i}-{base}')
                i += 1
            os.rename(src, dst)
            log.write(f'{src}\t{dst}\n')
            ok += 1
    print(f'已移到废纸篓: {ok}')


if __name__ == '__main__':
    main()
