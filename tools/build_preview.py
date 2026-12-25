"""Build the committed public site for Cloudflare Pages. Output directory: dist."""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = re.compile(
    r"(?:[a-z0-9][a-z0-9-]*\.html|css/[\w-]+\.css|js/[\w-]+\.js|"
    r"js/vendor/leaflet/(?:LICENSE|leaflet\.(?:css|js)|images/[\w-]+\.png)|"
    r"data/[a-z0-9-]+\.js|data/map/[a-z0-9-]+\.(?:json|svg)|"
    r"assets/(?:chapters/|og/)?[a-z0-9-]+\.(?:jpg|png|avif|webp)|"
    r"photos/[a-z0-9-]+/\d\d-\d+(?:-\d+)?\.(?:jpg|avif|webp))"
)


def build():
    output = ROOT / "dist"
    entries = subprocess.check_output(
        ["git", "ls-tree", "-rz", "HEAD"], cwd=ROOT
    ).decode().split("\0")
    files = []
    for entry in filter(None, entries):
        info, name = entry.split("\t", 1)
        if PUBLIC.fullmatch(name):
            if not info.startswith("100"):
                raise ValueError(name)
            files.append(name)
    if "index.html" not in files:
        raise ValueError("Missing homepage")
    # Refuse an existing output tree so an old build cannot leak extra files.
    output.mkdir()
    with subprocess.Popen(["git", "cat-file", "--batch"], cwd=ROOT,
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as git:
        for name in files:
            git.stdin.write(f"HEAD:{name}\n".encode())
            git.stdin.flush()
            _, kind, size = git.stdout.readline().split()
            if kind != b"blob":
                raise ValueError(name)
            target = output / name
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.write_bytes(git.stdout.read(int(size))) != int(size) or git.stdout.read(1) != b"\n":
                raise IOError(name)
        git.stdin.close()
    if git.returncode:
        raise RuntimeError("Git read failed")
    (output / "_headers").write_text("/*\n  X-Robots-Tag: noindex, nofollow\n")
    print(f"Preview ready with {len(files)} files")


if __name__ == "__main__":
    build()
