"""Build a public-only GitHub Pages artifact in a new or empty directory."""

import argparse
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "CNAME", "robots.txt", "sitemap.xml", "llms.txt", "llms-full.txt",
    "ai-index.json", "answers.json", "community-directory.json",
    "content-status.json", "third-party-register.json", "crawler-policy.txt",
)
DIRECTORIES = ("assets", "ai", "lang")
BLOCKED = {"worker", "scripts", "docs", "node_modules", "__pycache__"}


def excluded(path):
    name = path.name.lower()
    return (name.startswith(".") or name.endswith(".env") or ".env." in name
            or name in BLOCKED or path.is_symlink())


def ignore_private(directory, names):
    return [name for name in names if excluded(Path(directory) / name)]


def validate(out):
    if (out / "CNAME").read_text(encoding="utf-8").strip() != "www.aussiewhvcompass.com":
        raise ValueError("Unexpected Pages CNAME")
    if not (out / "index.html").is_file():
        raise ValueError("Missing index.html")
    for path in out.rglob("*"):
        if path != out / ".nojekyll" and excluded(path):
            raise ValueError(f"Private path in Pages bundle: {path}")


def build(out, root=ROOT):
    # Never merge stale files or recursively copy the destination into itself.
    if out.is_symlink():
        raise ValueError("Output cannot be a symlink")
    root = root.resolve()
    out = out.resolve()
    if out == root or (root in out.parents and out.relative_to(root).parts[0]
                       in (*DIRECTORIES, "data", *BLOCKED, ".git", ".github")):
        raise ValueError("Output overlaps a source directory")
    out.mkdir(parents=True, exist_ok=True)
    if any(out.iterdir()):
        raise ValueError("Output directory must be empty")

    for name in FILES:
        source = root / name
        if source.is_symlink() or not source.is_file():
            raise ValueError(f"Missing or unsafe public file: {name}")
        shutil.copy2(source, out)
    for page in root.glob("*.html"):
        if not excluded(page) and page.is_file():
            shutil.copy2(page, out)
    for name in (*DIRECTORIES, "data"):
        source = root / name
        if name == "data" and not source.exists() and not source.is_symlink():
            continue
        if source.is_symlink() or not source.is_dir():
            raise ValueError(f"Missing or unsafe public directory: {name}")
        shutil.copytree(source, out / name, ignore=ignore_private)
    (out / ".nojekyll").touch()
    validate(out)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    build(args.out)
    print(f"Verified Pages bundle in {args.out}")
