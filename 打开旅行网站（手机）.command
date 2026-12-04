#!/bin/zsh
# 双击打开旅行手记网站，并让同一 Wi-Fi 下的手机也能看（方便在手机上检查排版）。
# - 电脑浏览器里会打开一页大字地址 + 二维码，手机相机扫一下就能打开；
# - 只有连着同一个 Wi-Fi 的设备能访问，定位记录、工具脚本这些内部文件一律打不开；
# - 第一次用时 Mac 可能弹出"允许 python3 接受传入连接"，点允许；
# - 关掉这个终端窗口，网站就停了。
cd "${0:A:h}" || exit 1
PY=$(command -v python3 || echo /usr/bin/python3)
"$PY" tools/serve.py --open --lan
