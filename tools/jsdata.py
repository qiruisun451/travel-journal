"""读写 data/*.js 里的内容：只换要改的那几个字，别的（注释、缩进、行内排版）原样不动。

data/*.js 是 `window.某名字 = { … };` 这样的 JS 对象，里面有注释、不带引号的键、行尾逗号，
不能直接当 JSON 读。这里把它解析成一棵树，每个值都记着自己在文件里的起止位置；改的时候只替换那一段，
改完重新解析一遍核对，对不上就报错、不写文件。

    doc = Doc(text, "window.CHAPTER")
    doc.value                                    # 普通的 dict / list
    text = doc.set({("days", 4, "noteZh"): "新的小记"})
"""
import json
import re


class Bad(ValueError):
    pass


class Node:
    __slots__ = ("kind", "start", "end", "items", "value")

    def __init__(self, kind, start, end, value=None, items=None):
        self.kind, self.start, self.end, self.value, self.items = kind, start, end, value, items

    def plain(self):
        if self.kind == "object":
            return {k: n.plain() for k, n in self.items.items()}
        if self.kind == "array":
            return [n.plain() for n in self.items]
        return self.value


_SPACE = re.compile(r"(?:\s+|//[^\n]*|/\*.*?\*/)*", re.S)
_IDENT = re.compile(r"[A-Za-z_$][\w$]*")
_NUMBER = re.compile(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?")
_ESC = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


def _skip(s, i):
    return _SPACE.match(s, i).end()


def _string(s, i):
    q, out, j = s[i], [], i + 1
    while True:
        if j >= len(s) or s[j] == "\n":
            raise Bad("第 %d 行的引号没有配对" % (s.count("\n", 0, i) + 1))
        c = s[j]
        if c == q:
            return "".join(out), j + 1
        if c == "\\":
            e = s[j + 1]
            if e == "u" and s[j + 2] == "{":
                k = s.index("}", j)
                out.append(chr(int(s[j + 3:k], 16))); j = k + 1; continue
            if e in "ux":
                n = 4 if e == "u" else 2
                out.append(chr(int(s[j + 2:j + 2 + n], 16))); j += 2 + n; continue
            out.append("" if e == "\n" else _ESC.get(e, e)); j += 2; continue
        out.append(c); j += 1


def parse(s, i):
    """从 s[i] 开始读一个值，返回 Node（start / end 是它在 s 里的位置）。"""
    i = _skip(s, i)
    if i >= len(s):
        raise Bad("文件提前结束了")
    c = s[i]
    if c == "{":
        items, j = {}, _skip(s, i + 1)
        while s[j:j + 1] != "}":
            if s[j:j + 1] in ('"', "'"):
                key, j = _string(s, j)
            else:
                m = _IDENT.match(s, j) or _NUMBER.match(s, j)
                if not m:
                    raise Bad("第 %d 行看不懂：%r" % (s.count("\n", 0, j) + 1, s[j:j + 20]))
                key, j = m.group(), m.end()
            j = _skip(s, j)
            if s[j:j + 1] != ":":
                raise Bad("第 %d 行少了冒号" % (s.count("\n", 0, j) + 1))
            node = parse(s, j + 1)
            items[key] = node
            j = _skip(s, node.end)
            if s[j:j + 1] == ",":
                j = _skip(s, j + 1)
            elif s[j:j + 1] != "}":
                raise Bad("第 %d 行少了逗号" % (s.count("\n", 0, node.end) + 1))
        return Node("object", i, j + 1, items=items)
    if c == "[":
        items, j = [], _skip(s, i + 1)
        while s[j:j + 1] != "]":
            node = parse(s, j)
            items.append(node)
            j = _skip(s, node.end)
            if s[j:j + 1] == ",":
                j = _skip(s, j + 1)
            elif s[j:j + 1] != "]":
                raise Bad("第 %d 行少了逗号" % (s.count("\n", 0, node.end) + 1))
        return Node("array", i, j + 1, items=items)
    if c in "\"'":
        v, j = _string(s, i)
        return Node("string", i, j, v)
    m = _NUMBER.match(s, i)
    if m:
        t = m.group()
        return Node("number", i, m.end(), float(t) if re.search(r"[.eE]", t) else int(t))
    m = _IDENT.match(s, i)
    if m and m.group() in ("true", "false", "null"):
        return Node("word", i, m.end(), {"true": True, "false": False, "null": None}[m.group()])
    raise Bad("第 %d 行看不懂：%r" % (s.count("\n", 0, i) + 1, s[i:i + 20]))


def text_of(v):
    """一个 Python 值写成 JS。字符串用双引号、中文照写；对象写成 { a: 1, b: "…" } 的一行。"""
    if isinstance(v, Raw):
        return v
    if isinstance(v, dict):
        return "{ " + ", ".join("%s: %s" % (k if _IDENT.fullmatch(k) else json.dumps(k, ensure_ascii=False), text_of(x)) for k, x in v.items()) + " }"
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(text_of(x) for x in v) + "]"
    # </script> 和两个特殊的换行符在网页里会出事，转义掉
    return json.dumps(v, ensure_ascii=False).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


class Raw(str):
    """已经排好版的 JS 片段，原样写进去。"""


class Doc:
    def __init__(self, text, name):
        """name：赋值语句的左边，如 "window.CHAPTER"；也认 `window.PHOTOS = Object.assign(window.PHOTOS || {}, {…})`。"""
        m = re.search(r"(?m)^[ \t]*" + re.escape(name) + r"\s*=\s*(Object\.assign\([^,]*,)?", text)
        if not m:
            raise Bad("没有找到 %s" % name)
        self.text, self.name = text, name
        self.root = parse(text, m.end())

    @property
    def value(self):
        return self.root.plain()

    def node(self, path):
        n = self.root
        for p in path:
            n = n.items[p]
        return n

    def has(self, path):
        try:
            self.node(path)
            return True
        except (KeyError, IndexError, TypeError):
            return False

    def set(self, changes):
        """changes: {路径: 新值}。对象里还没有的键会加在最前面。返回新的全文。"""
        cuts = []
        for path, v in changes.items():
            if self.has(path):
                n = self.node(path)
                cuts.append((n.start, n.end, text_of(v)))
            else:
                n = self.node(path[:-1])
                if n.kind != "object":
                    raise Bad("找不到 %s" % (path,))
                cuts.append((n.start + 1, n.start + 1, " %s: %s," % (path[-1], text_of(v))))
        cuts.sort(reverse=True)
        out = self.text
        for a, b, t in cuts:
            out = out[:a] + t + out[b:]
        new = Doc(out, self.name)
        for path, v in changes.items():   # 写之前核对：重新读出来的就是要写进去的
            if not isinstance(v, Raw) and new.node(path).plain() != json.loads(json.dumps(v)):
                raise Bad("写入核对没通过：%s" % (path,))
        return out

    def append(self, path, text):
        """在数组末尾加一项（text 是排好版的 JS），接着原来的行和缩进写。返回新的全文。"""
        n = self.node(path)
        if n.items:
            last = n.items[-1]
            line = self.text.rfind("\n", 0, last.start) + 1
            pad = re.match(r"[ \t]*", self.text[line:]).group()
            rest = _comma(self.text, last.end)
            out = self.text[:last.end] + "," + "\n" + pad + text + ("," if rest else "") + self.text[last.end + (1 if rest else 0):]
        else:
            line = self.text.rfind("\n", 0, n.start) + 1
            pad = re.match(r"[ \t]*", self.text[line:]).group()
            out = self.text[:n.start] + "[\n" + pad + "  " + text + ",\n" + pad + "]" + self.text[n.end:]
        Doc(out, self.name)
        return out


def _comma(s, i):
    return s[i:i + 1] == ","
