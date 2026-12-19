#!/bin/zsh
# 双击打开编辑页：在浏览器里改文字、加照片、换封面、加新的一章、发布到网上。
# - 只有这台 Mac 能打开编辑页；关掉这个终端窗口就停了，已经保存的改动都在。
# - 处理照片要用到一个叫 Pillow 的免费部件。这台 Mac 上已经有了；换新电脑时会问你要不要装，
#   装在 ~/.travel-journal-python 里，不动系统里别的东西。不装也能改文字、调顺序、发布，只是不能加照片。
cd "${0:A:h}" || exit 1
OWN="$HOME/.travel-journal-python"

works() { [[ -x "$1" ]] && "$1" -c 'import sys; sys.exit(sys.version_info < (3, 9))' >/dev/null 2>&1 }
photos() { "$1" -c 'import sys; from PIL import features; sys.exit(not features.check("avif"))' >/dev/null 2>&1 }

ANY=""; PY=""
for p in "$OWN/bin/python3" /usr/local/bin/python3 "$(command -v python3)" /opt/homebrew/bin/python3 /usr/bin/python3; do
  works "$p" || continue
  if photos "$p"; then PY="$p"; break; fi
  [[ -z "$ANY" && "$p" != "$OWN"/* ]] && ANY="$p"
done

if [[ -z "$PY$ANY" ]]; then
  echo "这台 Mac 还没有 python3。屏幕上应该弹出了“安装命令行开发者工具”的窗口，点“安装”，装完再双击一次。"
  echo "（没有弹窗的话，在这里输入 xcode-select --install 再按回车。）"
  exit 1
fi

if [[ -z "$PY" ]]; then
  echo "要加照片，需要先装一个免费的部件 Pillow（从 python 官方的 pypi.org 下载，约 5 MB）。"
  read -q "yes?现在装吗？按 y 安装，按别的键先不装："; echo
  if [[ "$yes" == y ]]; then
    for p in "$ANY" /usr/bin/python3; do
      echo "正在安装…"
      rm -rf "$OWN"
      if "$p" -m venv "$OWN" && "$OWN/bin/python3" -m pip install --quiet --disable-pip-version-check Pillow && photos "$OWN/bin/python3"; then
        PY="$OWN/bin/python3"; echo "装好了。"; break
      fi
      rm -rf "$OWN"
    done
    [[ -z "$PY" ]] && echo "没有装成（网络不通？）。先打开编辑页，文字和顺序能改，加照片等装好再说。"
  fi
fi

"${PY:-$ANY}" tools/edit.py
