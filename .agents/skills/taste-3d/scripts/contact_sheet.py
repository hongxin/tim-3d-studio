#!/usr/bin/env python3
"""contact_sheet.py — 从 batch.json 生成带标签的候选比较板（taste-3d）。

用法:
  python3 contact_sheet.py batch.json --out contact-sheet.png
  python3 contact_sheet.py batch.json --out sheet.png --columns 2 --cell-width 720

manifest:
  {
    "title": "Batch title", "subtitle": "...", "columns": 2,
    "items": [{"image": "path.png", "title": "...", "score": "13/20",
               "direction": "interior", "gate": "PASS", "note": "..."}]
  }
相对 image 路径以 manifest 所在目录为基准。只做“看比较”，不代替全尺寸审图。
"""
import argparse
import json
import os
import sys
from pathlib import Path

try:
    from PIL import Image, ImageDraw, ImageFont, ImageOps
except ImportError as e:  # pragma: no cover
    raise SystemExit("contact_sheet.py 需要 Pillow: python3 -m pip install pillow") from e

FONT_CANDIDATES = [
    os.environ.get("TASTE3D_FONT"),
    "/System/Library/Fonts/PingFang.ttc",
    "/System/Library/Fonts/STHeiti Medium.ttc",
    "/System/Library/Fonts/STHeiti Light.ttc",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/msyh.ttc",
    "C:/Windows/Fonts/arial.ttf",
]
FONT_CANDIDATES = [p for p in FONT_CANDIDATES if p]

BG = (16, 20, 26)
CARD = (27, 34, 43)
TEXT = (232, 232, 229)
MUTED = (164, 170, 178)
FAINT = (110, 117, 127)
GREEN = (126, 205, 143)
RED = (245, 126, 126)
AMBER = (241, 189, 100)


def find_font(size, bold=False):
    for p in FONT_CANDIDATES:
        if p and os.path.isfile(p):
            try:
                # PingFang has collection faces; index 0 works on macOS Pillow.
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


def wrap(draw, text, font, width):
    """按像素宽度逐字换行；兼顾中文与英文。"""
    if not text:
        return []
    lines = []
    for paragraph in str(text).splitlines() or [""]:
        cur = ""
        for ch in paragraph:
            trial = cur + ch
            if cur and draw.textlength(trial, font=font) > width:
                lines.append(cur)
                cur = ch
            else:
                cur = trial
        lines.append(cur)
    return lines


def draw_lines(draw, lines, xy, font, fill, line_height):
    x, y = xy
    for line in lines:
        draw.text((x, y), line, font=font, fill=fill)
        y += line_height
    return y


def gate_color(gate):
    s = str(gate or "").upper()
    if "FAIL" in s:
        return RED
    if "PASS" in s or "OK" in s:
        return GREEN
    return AMBER


def ellipsize(draw, text, font, max_width):
    text = str(text)
    if draw.textlength(text, font=font) <= max_width:
        return text
    while text and draw.textlength(text + "…", font=font) > max_width:
        text = text[:-1]
    return text + "…"


def main():
    ap = argparse.ArgumentParser(description="生成 taste-3d 候选比较板")
    ap.add_argument("manifest", help="batch.json 路径")
    ap.add_argument("--out", default="contact-sheet.png", help="输出 PNG")
    ap.add_argument("--columns", type=int, help="覆盖 manifest.columns")
    ap.add_argument("--cell-width", type=int, default=720)
    ap.add_argument("--image-height", type=int, default=450)
    a = ap.parse_args()

    mp = Path(a.manifest).resolve()
    data = json.loads(mp.read_text())
    if isinstance(data, list):
        data = {"items": data}
    items = data.get("items") or []
    if not items:
        sys.exit("contact_sheet: manifest 里没有 items")

    title = data.get("title", "contact sheet")
    subtitle = data.get("subtitle", "")
    cols = a.columns or int(data.get("columns", 2))
    cols = max(1, min(cols, 8))
    cell_w = max(320, a.cell_width)
    img_h = max(220, a.image_height)
    pad = 24
    gap = 24
    header_h = 118
    label_h = 150
    footer_h = 44

    rows = (len(items) + cols - 1) // cols
    W = pad * 2 + cols * cell_w + (cols - 1) * gap
    H = header_h + rows * (img_h + label_h) + (rows - 1) * gap + footer_h + pad
    sheet = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(sheet)
    f_title = find_font(38)
    f_sub = find_font(20)
    f_card = find_font(25)
    f_meta = find_font(18)
    f_note = find_font(17)
    f_foot = find_font(15)

    draw.text((pad, 26), title, font=f_title, fill=TEXT)
    if subtitle:
        draw.text((pad, 80), subtitle, font=f_sub, fill=MUTED)

    for i, item in enumerate(items):
        col = i % cols
        row = i // cols
        x0 = pad + col * (cell_w + gap)
        y0 = header_h + row * (img_h + label_h + gap)
        draw.rounded_rectangle([x0, y0, x0 + cell_w, y0 + img_h + label_h],
                               radius=10, fill=CARD)

        rel = item.get("image")
        if not rel:
            raise SystemExit(f"item {i} 缺少 image")
        ip = Path(rel)
        if not ip.is_absolute():
            ip = mp.parent / ip
        if not ip.exists():
            raise SystemExit(f"找不到图片: {ip}")
        im = Image.open(ip).convert("RGB")
        im = ImageOps.exif_transpose(im)
        fitted = ImageOps.contain(im, (cell_w - 24, img_h - 16))
        bx = x0 + (cell_w - fitted.width) // 2
        by = y0 + (img_h - fitted.height) // 2
        sheet.paste(fitted, (bx, by))

        tx = x0 + 18
        ty = y0 + img_h + 6
        label = item.get("title") or item.get("id") or ip.stem
        score = item.get("score")
        gate = item.get("gate")
        inner_w = cell_w - 36
        score_w = 0
        if score:
            score_w = draw.textlength(str(score), font=f_card)
            draw.text((x0 + cell_w - 18 - score_w, ty), str(score), font=f_card, fill=TEXT)
        label_w = inner_w - (score_w + 16 if score_w else 0)
        draw.text((tx, ty), ellipsize(draw, label, f_card, label_w), font=f_card, fill=TEXT)

        # meta 行：direction 在左，gate 在右。
        meta_y = ty + 38
        gate_w = 0
        if gate:
            gate_text = f"gate: {gate}"
            gate_w = draw.textlength(gate_text, font=f_meta)
            draw.text((x0 + cell_w - 18 - gate_w, meta_y), gate_text,
                      font=f_meta, fill=gate_color(gate))
        if item.get("direction"):
            dir_w = inner_w - (gate_w + (18 if gate_w else 0))
            draw.text((tx, meta_y),
                      ellipsize(draw, f"direction: {item['direction']}", f_meta, dir_w),
                      font=f_meta, fill=MUTED)

        note = str(item.get("note") or "")
        if note:
            note_lines = wrap(draw, note, f_note, inner_w)
            if len(note_lines) > 2:
                note_lines = note_lines[:2]
                note_lines[-1] = ellipsize(
                    draw, note_lines[-1] + "…", f_note, inner_w)
            draw_lines(draw, note_lines, (tx, meta_y + 28), f_note, MUTED, 21)
        draw.text((tx, y0 + img_h + label_h - 26), ip.name, font=f_note, fill=FAINT)

    foot = "taste-3d · contact sheet · review thumbnails; inspect full-size images for detail"
    draw.text((pad, H - footer_h + 8), foot, font=f_foot, fill=FAINT)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out)
    print(f"wrote {out} ({sheet.width}×{sheet.height}, {len(items)} item(s))")


if __name__ == "__main__":
    main()
