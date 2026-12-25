#!/usr/bin/env python3
"""taste_lint.py — 3D 渲染图的量化护栏（taste-3d）。

它只检查可量化的画面症状：
  - 背景相对内容覆盖率（过低 = 可能太空；依赖裁切/背景估计，是估算）
  - 主体高光裁切 / 暗部压实 / 明度对比
  - 饱和色相簇（强调色是否过多）
  - 内容是否贴边/被裁切

它**不是**审美评委，不替代 critique.md 的 10 项评分；WARN 必须能解释或修复。
用法:
  python3 taste_lint.py <png...|dir> [--json] [--max-clip 0.02] [--max-dark 0.05]
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".bmp"}


def _load(path):
    im = Image.open(path)
    has_alpha = "A" in im.getbands() or im.mode in ("RGBA", "LA", "PA")
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    return arr, has_alpha, im.size


def _border_color(rgb, frac=0.04):
    H, W, _ = rgb.shape
    b = max(2, int(min(H, W) * frac))
    parts = [rgb[:b, :, :].reshape(-1, 3), rgb[-b:, :, :].reshape(-1, 3),
             rgb[:, :b, :].reshape(-1, 3), rgb[:, -b:, :].reshape(-1, 3)]
    border = np.concatenate(parts, axis=0)
    return np.median(border, axis=0)


def analyze(path, max_clip=0.02, max_dark=0.05):
    arr, has_alpha, size = _load(path)
    H, W, _ = arr.shape
    rgb = arr[..., :3]
    alpha = arr[..., 3]

    transparent = bool(has_alpha and float((alpha < 0.99).mean()) > 0.005)
    notes = []
    if transparent:
        content = alpha > 0.10
        bg = None
        notes.append("alpha-mask")
    else:
        bg = _border_color(rgb)
        dist = np.linalg.norm(rgb - bg.reshape(1, 1, 3), axis=2)
        content = dist > 0.12
        notes.append("bg-relative")

    total = H * W
    content_count = int(content.sum())
    coverage = content_count / max(total, 1)

    luma = 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]
    result = {
        "file": str(path),
        "width": int(W),
        "height": int(H),
        "content_coverage": round(coverage, 3),
        "notes": notes,
    }

    if content_count < 50:
        result["error"] = "no measurable content"
        return result, []

    vals = luma[content]
    p5, p50, p95 = (float(np.percentile(vals, q)) for q in (5, 50, 95))
    chroma = np.max(rgb, axis=2) - np.min(rgb, axis=2)

    highlight_clip = float(np.mean(np.min(rgb[content], axis=1) > 0.94))
    shadow_crush = float(np.mean(np.max(rgb[content], axis=1) < 0.03))

    # 粗略强调色簇：只统计足够饱和、亮度足够的像素；30° 一档。
    sat = (chroma > 0.15) & (np.max(rgb, axis=2) > 0.20)
    sat_content = sat & content
    sat_count = int(sat_content.sum())
    accent_clusters = 0
    if sat_count > max(200, int(content_count * 0.01)):
        r, g, b = rgb[..., 0][sat_content], rgb[..., 1][sat_content], rgb[..., 2][sat_content]
        hue = np.arctan2(np.sqrt(3.0) * (g - b), 2.0 * r - g - b) * 180.0 / math.pi
        buckets = {}
        for h in ((hue + 360.0) % 360.0 // 30.0).astype(int):
            buckets[int(h)] = buckets.get(int(h), 0) + 1
        accent_clusters = sum(1 for c in buckets.values() if c > sat_count * 0.08)

    edge = max(1, int(min(H, W) * 0.01))
    edge_mask = np.zeros((H, W), dtype=bool)
    edge_mask[:edge, :] = True
    edge_mask[-edge:, :] = True
    edge_mask[:, :edge] = True
    edge_mask[:, -edge:] = True
    edge_touch = float(np.mean(edge_mask[content])) if content_count else 0.0

    ys, xs = np.where(content)
    center_x = float(xs.mean() / max(W - 1, 1)) if len(xs) else 0.5
    center_y = float(ys.mean() / max(H - 1, 1)) if len(ys) else 0.5

    result.update({
        "luma_p05": round(p5, 3),
        "luma_p50": round(p50, 3),
        "luma_p95": round(p95, 3),
        "luma_contrast": round(p95 - p5, 3),
        "highlight_clip": round(highlight_clip, 4),
        "shadow_crush": round(shadow_crush, 4),
        "accent_hue_clusters": int(accent_clusters),
        "edge_touch": round(edge_touch, 4),
        "content_center": [round(center_x, 3), round(center_y, 3)],
    })

    warns = []
    if coverage < 0.08:
        warns.append(f"content-coverage={coverage:.1%} (<8%) — 可能过空或主体太小")
    if highlight_clip > max_clip:
        warns.append(f"highlight-clip={highlight_clip:.1%} (> {max_clip:.0%}) — 查高光/灯功率/曝光")
    if shadow_crush > max_dark:
        warns.append(f"shadow-crush={shadow_crush:.1%} (> {max_dark:.0%}) — 暗部可能丢形")
    if p95 - p5 < 0.18:
        warns.append(f"luma-contrast={p95 - p5:.2f} (<0.18) — 可能太灰/太平")
    if accent_clusters > 4:
        warns.append(f"accent-hue-clusters={accent_clusters} (>4) — 检查强调色是否过多")
    if edge_touch > 0.02:
        warns.append(f"edge-touch={edge_touch:.1%} — 内容贴边/可能被切；确认是否故意")
    if abs(center_x - 0.5) > 0.22:
        warns.append(f"content-center-x={center_x:.2f} — 视觉质量明显偏一侧；确认构图意图")

    return result, warns


def collect(paths):
    files = []
    for raw in paths:
        p = Path(raw)
        if p.is_dir():
            files.extend(sorted(x for x in p.rglob("*") if x.suffix.lower() in IMAGE_EXT))
        elif p.exists():
            files.append(p)
        else:
            print(f"taste_lint: skip missing {p}", file=sys.stderr)
    return files


def main():
    ap = argparse.ArgumentParser(description="3D 渲染图的量化护栏（不是审美评委）")
    ap.add_argument("paths", nargs="+", help="图片文件或包含图片的目录")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--max-clip", type=float, default=0.02,
                    help="内容高光裁切比例告警阈值（默认 0.02）")
    ap.add_argument("--max-dark", type=float, default=0.05,
                    help="内容暗部压实比例告警阈值（默认 0.05）")
    a = ap.parse_args()

    files = collect(a.paths)
    if not files:
        sys.exit("taste_lint: 没有找到图片")

    rows, had_warn = [], False
    for f in files:
        try:
            res, warns = analyze(f, a.max_clip, a.max_dark)
        except Exception as e:  # pragma: no cover - 用户路径/格式异常
            res, warns = {"file": str(f), "error": str(e)}, []
            print(f"taste_lint: {f}: {e}", file=sys.stderr)
        res["warnings"] = warns
        had_warn = had_warn or bool(warns)
        rows.append(res)

    if a.json:
        print(json.dumps({
            "tool": "taste_lint.py",
            "version": "1.0",
            "note": "heuristic guardrail; not an aesthetic verdict; confirm WARNs in the render",
            "files": rows,
        }, ensure_ascii=False, indent=2))
        return

    print("taste_lint · 量化护栏（不是审美评委；WARN 需人工确认）")
    print("-" * 72)
    for r in rows:
        if "error" in r:
            print(f"{r['file']}: ERROR {r['error']}")
            continue
        print(f"{r['file']}")
        print(f"  {r['width']}×{r['height']}  coverage={r['content_coverage']:.1%}"
              f"  luma P5/P50/P95={r['luma_p05']:.2f}/{r['luma_p50']:.2f}/{r['luma_p95']:.2f}"
              f"  contrast={r['luma_contrast']:.2f}")
        print(f"  clip={r['highlight_clip']:.1%}  dark={r['shadow_crush']:.1%}"
              f"  accents={r['accent_hue_clusters']}  edge={r['edge_touch']:.1%}"
              f"  center=({r['content_center'][0]:.2f},{r['content_center'][1]:.2f})")
        if r["warnings"]:
            for w in r["warnings"]:
                print(f"  WARN {w}")
        else:
            print("  WARN none")
    print("-" * 72)
    print(f"{len(rows)} image(s); {'some WARN' if had_warn else 'no WARN'}")
    if any("bg-relative" in r.get("notes", []) for r in rows):
        print("注意：不透明画面的 content 由四角/边缘中位色估算；渐变/满版/复杂背景时 coverage 仅作参考。")


if __name__ == "__main__":
    main()
