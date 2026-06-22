#!/usr/bin/env python3
"""Copy generated icons from Cursor cache into assets/."""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = Path.home() / ".cursor/projects/home-andrey-Project-project-2/assets"

PAIRS = [
    ("investt-icon-main.png", "assets/icon.png"),
    ("investt-icon-main.png", "assets/splash-icon.png"),
    ("investt-icon-main.png", "assets/favicon.png"),
    ("investt-android-fg.png", "assets/android-icon-foreground.png"),
    ("investt-icon-monochrome.png", "assets/android-icon-monochrome.png"),
]

def main() -> None:
    for name, rel in PAIRS:
        src = SRC / name
        dst = ROOT / rel
        if not src.is_file():
            print(f"SKIP missing: {src}")
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        print(f"OK {src.name} -> {dst}")

if __name__ == "__main__":
    main()
