#!/bin/zsh
# 双击打开本地的旅行手记网站，不需要开着 Claude。
# - 上次双击起的还在跑，就直接在浏览器里打开它；
# - 没有就新起一个（Claude 会话的预览占着 8765 时自动换端口），起好后自动打开浏览器。
#   关掉这个终端窗口，网站就停了；它不跟着任何 Claude 会话走。
cd "${0:A:h}" || exit 1
PY=$(command -v python3 || echo /usr/bin/python3)
"$PY" tools/serve.py --open
