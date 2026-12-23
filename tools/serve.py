"""本地预览服务器：和 python3 -m http.server 一样，但让浏览器每次都重新取文件，
改完照片、数据或样式后刷新一下就能看到，不会被旧缓存挡住。

用法:
  python3 tools/serve.py [端口]          只允许本机访问（默认 8765）
  python3 tools/serve.py [端口] --lan    同一网络里的手机也能访问

端口也可以用环境变量 PORT 指定（Claude 的预览面板就是这样传的）。
没有指定端口、而 8765 已被别的会话占着时，自动往后找一个空端口（8766、8767……），
不会因为"端口已被占用"直接启动失败。

  python3 tools/serve.py --open          双击启动文件用：上次双击起的还在跑就直接打开它，
                                         没有就新起一个（端口自动避开 Claude 会话的预览），起好后自动打开浏览器
  python3 tools/serve.py --open --lan    手机版启动文件用：同上，但同一 Wi-Fi 的手机也能访问；
                                         电脑上打开的是一页大字地址 + 二维码，手机相机扫一下就能看

--lan 时，定位记录、git 仓库、工具脚本等内部文件一律返回 404，也不列目录。
"""
import functools, html, io, http.server, os, socket, subprocess, sys, tempfile, threading, unicodedata, urllib.parse, urllib.request, webbrowser

want_open = "--open" in sys.argv
lan = "--lan" in sys.argv
# 双击起的服务器带上这个标记；电脑版和手机版分开认，免得手机版误用了只听本机的那个
LAUNCHER = ("lan" if lan else "local") if want_open else None
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 网站用不到、也不该被别人看到的东西（一律写小写：Mac 的文件名不分大小写，比对前都转成小写）
PRIVATE_NAMES = {"timeline.json", "agents.md", "claude.md"}
PRIVATE_DIRS = {"docs", "tools", "preview", "备份", "版本截图", "照片原图"}


def clean_parts(url_path):
    """把网址里的路径还原成文件名再比对：先解开 %2E 这类编码，再统一大小写，
    不然 /timeline.json、/%2Egit 这样的写法能绕过检查。"""
    path = url_path.split("?", 1)[0].split("#", 1)[0]
    path = unicodedata.normalize("NFC", urllib.parse.unquote(path)).casefold()
    return [p for p in path.replace("\\", "/").split("/") if p and p != "."]


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        if LAUNCHER:
            self.send_header("X-Travel-Launcher", LAUNCHER)  # 让下一次双击认出这是自己起的
        super().end_headers()

    def _is_private(self):
        parts = clean_parts(self.path)
        return (any(p.startswith(".") for p in parts)  # .git .claude .gitignore 等
                or any(p in PRIVATE_DIRS for p in parts[:1])
                or any(p in PRIVATE_NAMES for p in parts))

    def send_head(self):
        if LAUNCHER == "lan" and self.path.split("?")[0] in ("/__phone", "/__phone.png"):
            return self._phone()
        if self._is_private():
            self.send_error(404)
            return None
        return super().send_head()

    def _phone(self):
        """手机版的地址页：大字地址 + 二维码（二维码图片由 tools/qr.swift 在启动时生成）。"""
        if self.path.startswith("/__phone.png"):
            if not os.path.exists(QR_PNG):
                self.send_error(404)
                return None
            body, ctype = open(QR_PNG, "rb").read(), "image/png"
        else:
            u = html.escape("http://%s:%d/" % (lan_ip(), self.server.server_address[1]))
            qr = '<img src="/__phone.png" alt="">' if os.path.exists(QR_PNG) else ""
            body = PHONE_PAGE.format(url=u, qr=qr).encode("utf-8")
            ctype = "text/html; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        return io.BytesIO(body)

    def list_directory(self, path):  # 不列目录
        self.send_error(404)
        return None


QR_PNG = os.path.join(tempfile.gettempdir(), "travel-journal-phone-qr.png")
PHONE_PAGE = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>用手机打开 · 旅行手记</title>
<style>
 body{{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f3efe6;color:#1d1b18;
      font:16px/1.6 -apple-system,"PingFang SC",sans-serif;text-align:center}}
 img{{width:260px;height:260px;image-rendering:pixelated;background:#fff;padding:18px;display:block;margin:0 auto 22px}}
 .u{{font:600 24px/1.3 ui-monospace,Menlo,monospace;letter-spacing:.01em;margin:6px 0 18px;user-select:all}}
 p{{margin:4px 0;color:#6b655c}} a{{color:#b8322c}}
</style>
<main>{qr}<div class="u">{url}</div>
<p>手机连同一个 Wi-Fi，用相机扫一下，或在浏览器里输入上面的地址。</p>
<p>打不开的话：看看 Mac 有没有弹出“允许 python3 接受传入连接”，点允许。</p>
<p>关掉终端窗口，网站就停了。　<a href="/">在这台电脑上打开 →</a></p></main>"""


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.168.0.1", 9))  # 不会真的发包，只用来取本机局域网地址
        return s.getsockname()[0]
    except OSError:
        return None
    finally:
        s.close()


def bind(port, host="127.0.0.1", handler=Handler):
    return http.server.ThreadingHTTPServer((host, port), functools.partial(handler, directory=ROOT))


def running_here():
    """上次双击起的服务器还在的话，返回它的端口。
    只认双击启动的那个：Claude 会话起的预览会随会话关掉而停，不能拿来用。"""
    for p in range(8765, 8785):
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/index.html" % p, timeout=0.4) as r:
                if r.headers.get("X-Travel-Launcher") == LAUNCHER:
                    return p
        except Exception:
            pass
    return None


def open_pages(port):
    if lan and lan_ip():
        try:
            subprocess.run(["swift", os.path.join(ROOT, "tools", "qr.swift"), "http://%s:%d/" % (lan_ip(), port), QR_PNG],
                           timeout=60, capture_output=True)
        except Exception:
            pass  # 没有二维码也没关系，页面上还有大字地址
        webbrowser.open("http://localhost:%d/__phone" % port)
    else:
        webbrowser.open("http://localhost:%d/" % port)


def free_port(first=8765, host="127.0.0.1", handler=Handler):
    """从 first 起找一个空端口，返回起好的服务器。"""
    for port in range(first, first + 20):
        try:
            # macOS 允许 127.0.0.1:端口 和别人的 0.0.0.0:端口 同时绑定，所以先试着连一下，
            # 有人在应答就当它被占了
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                raise OSError("in use")
        except ConnectionRefusedError:
            pass
        except OSError:
            print("端口 %d 有别的程序在用，换 %d。" % (port, port + 1), flush=True)
            continue
        try:
            return bind(port, host, handler)
        except OSError:
            print("端口 %d 有别的程序在用，换 %d。" % (port, port + 1), flush=True)
    sys.exit("从 %d 到 %d 的端口都被占着，重启一下电脑再试。" % (first, first + 19))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    fixed = args[0] if args else os.environ.get("PORT")
    host = "0.0.0.0" if lan else "127.0.0.1"
    if want_open and not fixed:
        p = running_here()
        if p:
            print("网站已经在运行，直接打开：http://localhost:%d" % p)
            if lan and lan_ip():
                print("手机（连同一个 Wi-Fi）打开：http://%s:%d" % (lan_ip(), p))
            open_pages(p)
            sys.exit(0)

    # 指定了端口就只用它，被占用时照常报错
    httpd = bind(int(fixed), host) if fixed else free_port(8765, host)
    port = httpd.server_address[1]
    with httpd:
        print("Serving %s at http://localhost:%d" % (ROOT, port), flush=True)
        if want_open:
            threading.Timer(0.3, open_pages, [port]).start()
            print("\n网站已打开。关掉这个窗口（或按 Ctrl+C）网站就停了。\n", flush=True)
        if lan and lan_ip():
            print("On your phone (same network): http://%s:%d" % (lan_ip(), port), flush=True)
        httpd.serve_forever()


if __name__ == "__main__":
    main()
