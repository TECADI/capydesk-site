"""Turn the capture's PNGs into the site's images (images/v2/).

    python3 -I tools/shots/to_webp.py <png_dir> images/v2 [--mobile DIR | --no-mobile]

- <png_dir>/<module>/<name>.<pt|en>.png  ->  images/v2/<module>/<name>.<pt|en>.webp
  (WebP quality 82, at most 2400 px wide; the capture is 1440 CSS px at 2x).
- For every shot marked `"og": true` in shots.json (next to this script), the
  pt image also becomes images/v2/<module>/og.png: 1200x630, scaled to cover
  and cropped from the top-left corner (app bar and sidebar stay whole).
- Mobile: the product's App Store screenshots (iOS 6.5", pt-BR and en-US) are
  converted to images/v2/mobile/<name>.<pt|en>.webp. Default source:
  ~/git/capydesk/assets/store-screenshots/3.0.0/ios-6.5 (skipped if absent).

Pillow only. Run with -I (isolated): nothing is imported from the cwd.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image

QUALITY = 82
MAX_WIDTH = 2400
OG_SIZE = (1200, 630)
MOBILE_DEFAULT = Path.home() / "git/capydesk/assets/store-screenshots/3.0.0/ios-6.5"
# store file (without the NN- prefix) -> site name
MOBILE = ["painel-agente", "lista-tickets", "base-conhecimento", "ativo-qr"]
MOBILE_LOCALES = {"pt-BR": "pt", "en-US": "en"}


def to_webp(src: Path, dst: Path) -> None:
    with Image.open(src) as im:
        im = im.convert("RGB")
        if im.width > MAX_WIDTH:
            im = im.resize((MAX_WIDTH, round(im.height * MAX_WIDTH / im.width)), Image.LANCZOS)
        dst.parent.mkdir(parents=True, exist_ok=True)
        im.save(dst, "WEBP", quality=QUALITY, method=6)


def to_og(src: Path, dst: Path, top_css: int = 0) -> None:
    with Image.open(src) as im:
        im = im.convert("RGB")
        # `top_css` (CSS px of the 1440-wide page) drops the crop lower down.
        top = round(top_css * im.width / 1440)
        im = im.crop((0, top, im.width, im.height))
        scale = max(OG_SIZE[0] / im.width, OG_SIZE[1] / im.height)
        im = im.resize((round(im.width * scale), round(im.height * scale)), Image.LANCZOS)
        # Anchored top-left: the app bar (or the `ogTop` line) and the sidebar stay whole.
        im = im.crop((0, 0, OG_SIZE[0], OG_SIZE[1]))
        dst.parent.mkdir(parents=True, exist_ok=True)
        im.save(dst, "PNG", optimize=True)


def main(argv: list[str]) -> int:
    mobile_src: Path | None = MOBILE_DEFAULT
    args: list[str] = []
    i = 0
    while i < len(argv):
        if argv[i] == "--mobile" and i + 1 < len(argv):
            mobile_src = Path(argv[i + 1])
            i += 2
            continue
        if argv[i] == "--no-mobile":
            mobile_src = None
        elif not argv[i].startswith("--"):
            args.append(argv[i])
        i += 1
    if len(args) != 2:
        print(__doc__)
        return 2
    png_dir, out_dir = Path(args[0]), Path(args[1])

    pngs = sorted(p for p in png_dir.rglob("*.png") if not p.name.endswith(".FAILED.png"))
    if not pngs:
        print(f"no PNGs under {png_dir}")
        return 1
    for src in pngs:
        rel = src.relative_to(png_dir).with_suffix(".webp")
        to_webp(src, out_dir / rel)
        print(f"  {rel}")

    spec = json.loads((Path(__file__).resolve().parent / "shots.json").read_text(encoding="utf-8"))
    for shot in spec["shots"]:
        if not shot.get("og"):
            continue
        src = png_dir / f"{shot['name']}.pt.png"
        if not src.exists():
            print(f"  ! og source missing: {src}")
            continue
        module = shot["name"].split("/")[0]
        to_og(src, out_dir / module / "og.png", int(shot.get("ogTop", 0)))
        print(f"  {module}/og.png  <- {shot['name']}.pt")

    if mobile_src is not None:
        if not mobile_src.is_dir():
            print(f"  ! mobile source not found, skipped: {mobile_src}")
        else:
            for store_loc, code in MOBILE_LOCALES.items():
                for name in MOBILE:
                    hits = sorted((mobile_src / store_loc).glob(f"*-{name}.png"))
                    if len(hits) != 1:
                        print(f"  ! {store_loc}/{name}: expected one file, found {len(hits)}")
                        continue
                    to_webp(hits[0], out_dir / "mobile" / f"{name}.{code}.webp")
                    print(f"  mobile/{name}.{code}.webp  <- {store_loc}/{hits[0].name}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
