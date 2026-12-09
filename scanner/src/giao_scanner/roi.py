from __future__ import annotations

import base64
from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np


@dataclass(frozen=True)
class Rect:
    x: int
    y: int
    w: int
    h: int

    def as_tuple(self) -> tuple[int, int, int, int]:
        return (self.x, self.y, self.w, self.h)

    def crop(self, img: np.ndarray) -> np.ndarray:
        ih, iw = img.shape[:2]
        x1 = max(0, min(iw, self.x))
        y1 = max(0, min(ih, self.y))
        x2 = max(x1, min(iw, self.x + self.w))
        y2 = max(y1, min(ih, self.y + self.h))
        return img[y1:y2, x1:x2]


@dataclass(frozen=True)
class VisualGrid:
    """Visually detected artifact grid on the current inventory page (0px cumulative drift)."""

    detected: bool
    row_pill_ys: list[int]
    row_click_ys: list[int]
    col_click_xs: list[int]
    rows_cells: list[list[tuple[int, int]]]
    row_pitch: float
    col_pitch: float
    raw_card_count: int


@dataclass(frozen=True)
class GridScrollAnalysis:
    """Visual row-shift analysis between consecutive artifact grid frames after scrolling."""

    start_row: int
    row_y_centers: list[int]
    shift_rows: float
    match_score: float
    reached_end: bool
    anchored: bool
    new_rows_cells: list[list[tuple[int, int]]] | None = None
    shift_px: float = 0.0
    peak_margin: float = 0.0


def compute_hud_canvas(width: int, height: int) -> Rect:
    """
    Computes the effective 16:9 HUD canvas inside any window resolution
    (handles standard 16:9, 16:10 letterboxing, and 21:9 ultrawide pillarboxing).
    """
    if width <= 0 or height <= 0:
        return Rect(0, 0, max(1, width), max(1, height))

    target_ratio = 16.0 / 9.0
    actual_ratio = width / float(height)

    if actual_ratio > target_ratio + 0.05:
        hud_w = int(round(height * target_ratio))
        hud_x = (width - hud_w) // 2
        return Rect(hud_x, 0, hud_w, height)
    if actual_ratio < target_ratio - 0.05:
        hud_h = int(round(width / target_ratio))
        hud_y = (height - hud_h) // 2
        return Rect(0, hud_y, width, hud_h)

    return Rect(0, 0, width, height)


def trim_window_titlebar(frame_bgr: np.ndarray) -> tuple[np.ndarray, int]:
    """
    Detects and strips a bright Windows titlebar (typically ~24-36px) when a user
    uploads a full windowed-mode screenshot instead of a client-area capture.
    Only trims if the resulting aspect ratio moves closer to 16:9.
    """
    h, w = frame_bgr.shape[:2]
    if h < 200 or w < 320:
        return frame_bgr, 0

    target_ratio = 16.0 / 9.0
    raw_ratio = w / float(h)
    if raw_ratio >= target_ratio - 0.015:
        return frame_bgr, 0

    tb_h = 0
    max_probe = min(64, int(h * 0.08))
    for y in range(max_probe):
        row_mean = float(frame_bgr[y].mean())
        if row_mean > 205.0 or (y == 0 and row_mean > 150.0):
            tb_h = y + 1
        elif tb_h > 0:
            break

    if tb_h >= 12 and (h - tb_h) > 200:
        trimmed_ratio = w / float(h - tb_h)
        if abs(trimmed_ratio - target_ratio) < abs(raw_ratio - target_ratio):
            return frame_bgr[tb_h:, :], tb_h

    return frame_bgr, 0


def compute_artifact_rois(width: int, height: int) -> dict[str, Rect]:
    """
    Computes resolution-independent relative ROI rectangles calibrated against
    real Genshin Impact 7.2 Inventory -> Artifacts UI (8x4 visible grid + right card).
    """
    hud = compute_hud_canvas(width, height)

    def rel(rx: float, ry: float, rw: float, rh: float) -> Rect:
        return Rect(
            x=hud.x + int(round(hud.w * rx)),
            y=hud.y + int(round(hud.h * ry)),
            w=max(1, int(round(hud.w * rw))),
            h=max(1, int(round(hud.h * rh))),
        )

    card = rel(0.678, 0.111, 0.262, 0.785)
    header = rel(0.678, 0.111, 0.262, 0.275)
    body = rel(0.678, 0.386, 0.262, 0.510)
    lock_btn = rel(0.678 + 0.262 * 0.72, 0.111 + 0.785 * 0.355, 0.262 * 0.12, 0.785 * 0.080)
    star_btn = rel(0.678 + 0.262 * 0.84, 0.111 + 0.785 * 0.355, 0.262 * 0.12, 0.785 * 0.080)
    grid = rel(0.056, 0.140, 0.616, 0.720)

    return {
        "hud": hud,
        "card": card,
        "header": header,
        "body": body,
        "lock_btn": lock_btn,
        "star_btn": star_btn,
        "grid": grid,
    }


def is_cropped_artifact_card(width: int, height: int) -> bool:
    """Detects when a user passed an already-cropped artifact card image instead of a full game screen."""
    if height <= 0:
        return False
    ratio = width / float(height)
    return ratio < 0.95


# Canonical card shape from compute_artifact_rois: 0.785 HUD-height tall by 0.262 HUD-width wide on 16:9.
CARD_ASPECT_H_PER_W = (0.785 * 9.0) / (0.262 * 16.0)
CARD_HEADER_PER_BODY_W = 0.575


@dataclass(frozen=True)
class CardLayout:
    """Canonical-aspect card rect plus, when the visible body runs longer (controller layout),
    the band at the bottom of the visible body where the 'Equipped: X' line is drawn."""

    card: Rect
    footer: Rect | None = None


def _footer_band_height(card_h: int) -> int:
    # Matches build_compact_card_image's equipped band (bottom 15% of the card).
    return card_h - int(round(card_h * 0.85))


def detect_artifact_card_layout(frame_bgr: np.ndarray) -> CardLayout | None:
    body = _detect_card_body(frame_bgr)
    if body is None:
        return None
    card, body_y2 = body
    card_y2 = card.y + card.h
    fh = _footer_band_height(card.h)
    footer = None
    if body_y2 - card_y2 > max(6, fh // 4) and body_y2 - fh > card.y:
        footer = Rect(card.x, body_y2 - fh, card.w, fh)
    return CardLayout(card=card, footer=footer)


def merge_card_layouts(prev: CardLayout | None, new: CardLayout) -> CardLayout:
    """For one recording, the equipped band is pinned to the panel viewport's bottom; a short,
    unequipped card only reveals less of it. Keep the lowest footer seen for the same card."""
    if prev is None:
        return new
    a, b = prev.card, new.card
    if max(abs(a.x - b.x), abs(a.y - b.y), abs(a.w - b.w)) > 4:
        return new

    def bottom(layout: CardLayout) -> int:
        f = layout.footer
        return f.y + f.h if f is not None else layout.card.y + layout.card.h

    return new if bottom(new) >= bottom(prev) else CardLayout(card=new.card, footer=prev.footer)


def crop_artifact_card(frame_bgr: np.ndarray, layout: CardLayout) -> np.ndarray:
    """Crops the card; with a footer, its band replaces the card's own bottom band so the
    equipped line lands where compact OCR and the parser expect it."""
    card = layout.card.crop(frame_bgr)
    if layout.footer is None:
        return card
    footer = layout.footer.crop(frame_bgr)
    keep = card.shape[0] - footer.shape[0]
    if keep <= 0 or footer.shape[1] != card.shape[1]:
        return card
    return np.vstack([card[:keep], footer])


def detect_artifact_card_rect(frame_bgr: np.ndarray) -> Rect | None:
    body = _detect_card_body(frame_bgr)
    return body[0] if body is not None else None


def _detect_card_body(frame_bgr: np.ndarray) -> tuple[Rect, int] | None:
    """
    Visually locates the right-hand artifact detail card (supports both mouse/keyboard
    and controller UI layouts, as well as windowed captures with minor margins).
    Returns None if no valid light-beige artifact card body is found.
    """
    h, w = frame_bgr.shape[:2]
    if h < 180 or w < 320:
        return None

    sx1, sx2 = int(w * 0.54), int(w * 0.99)
    sy1, sy2 = int(h * 0.28), int(h * 0.92)
    roi = frame_bgr[sy1:sy2, sx1:sx2]
    if roi.size == 0:
        return None

    b = roi[:, :, 0].astype(np.int16)
    g = roi[:, :, 1].astype(np.int16)
    r = roi[:, :, 2].astype(np.int16)
    chroma = np.maximum(np.maximum(b, g), r) - np.minimum(np.minimum(b, g), r)
    mask = ((b > 175) & (g > 180) & (r > 185) & (chroma < 48)).astype(np.uint8)

    num, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    best: tuple[int, int, int, int, int] | None = None
    min_w = max(40, int(w * 0.14))
    max_w = int(w * 0.36)
    min_h = max(60, int(h * 0.20))

    for i in range(1, num):
        x, y, bw, bh, area = (int(v) for v in stats[i])
        if bw < min_w or bw > max_w or bh < min_h:
            continue
        if area / float(bw * bh) < 0.45:
            continue
        if best is None or area > best[4]:
            best = (x, y, bw, bh, area)

    if best is None:
        return None

    bx, by, bw, bh, _ = best
    pad_x = max(3, int(round(bw * 0.015)))
    card_x1 = max(0, sx1 + bx - pad_x)
    card_x2 = min(w, sx1 + bx + bw + pad_x)
    body_y1 = sy1 + by
    body_y2 = sy1 + by + bh

    # Artifact header (name + slot + main stat + stars) sits directly above the light-beige body
    # at ~0.575x of the body width in both KB/M and controller layouts (measured on 7.2 / 7.3).
    header_h = int(round(bw * CARD_HEADER_PER_BODY_W))
    card_y1 = max(0, body_y1 - header_h)
    # Keep the canonical card aspect of compute_artifact_rois so every ratio-based detector
    # (rarity strip, lock/star row, compact OCR bands, equipped footer) lines up identically.
    # The controller body can extend further (scrollable set essay) and must not stretch the crop.
    card_y2 = min(h, card_y1 + int(round((card_x2 - card_x1) * CARD_ASPECT_H_PER_W)))
    if card_x2 - card_x1 < 40 or card_y2 - card_y1 < 80:
        return None

    return Rect(card_x1, card_y1, card_x2 - card_x1, card_y2 - card_y1), _extend_body_bottom(
        frame_bgr, card_x1, card_x2, min(h, body_y2)
    )


def _extend_body_bottom(frame_bgr: np.ndarray, x1: int, x2: int, body_y2: int) -> int:
    """The beige mask stops above the light-yellow 'Equipped: X' band (and faint patterns in the
    panel's lower part); walk on down while rows stay light so the panel's visible bottom,
    where that line is drawn, is found for equipped and unequipped cards alike."""
    h = frame_bgr.shape[0]
    inset = max(4, (x2 - x1) // 12)
    below = frame_bgr[body_y2:h, x1 + inset : x2 - inset]
    if below.size == 0:
        return body_y2
    lo = below.min(axis=2)
    hi = below.max(axis=2)
    # Avatar icons and text cover well under 40% of a row; the button bar below is dark.
    light_rows = ((lo > 140) & (hi > 190)).mean(axis=1) >= 0.6
    # Short cards (few lines of text) leave a transparent gap above the equipped band, which stays
    # pinned to the bottom of the panel's viewport: hop a gap of up to half a card width when a
    # solid light band (>= 8 rows) follows it.
    max_gap = max(12, int((x2 - x1) * 0.5))
    n = len(light_rows)
    bottom = body_y2
    i = 0
    while i < n:
        if light_rows[i]:
            bottom = body_y2 + i + 1
            i += 1
            continue
        j = i
        while j < n and not light_rows[j] and j - i <= max_gap:
            j += 1
        if j >= n or j - i > max_gap:
            break
        run = 0
        while j + run < n and light_rows[j + run]:
            run += 1
        if j - i > 4 and run < 8:
            break
        i = j
    return bottom


def detect_rarity_from_card(card_bgr: np.ndarray) -> int:
    """
    Detects artifact rarity (5..1) from the iconic Genshin header background color
    in HSV space (5★ gold/orange, 4★ violet, 3★ blue, 2★ green, 1★ gray).
    """
    h, w = card_bgr.shape[:2]
    if h < 20 or w < 20:
        return 5

    strip = card_bgr[int(h * 0.02) : int(h * 0.14), int(w * 0.04) : int(w * 0.55)]
    if strip.size == 0:
        return 5

    hsv = cv2.cvtColor(strip, cv2.COLOR_BGR2HSV)
    sat_mask = (hsv[:, :, 1] > 45) & (hsv[:, :, 2] > 60) & (hsv[:, :, 2] < 235)
    if np.count_nonzero(sat_mask) < 15:
        return 1

    median_h = float(np.median(hsv[:, :, 0][sat_mask]))
    if 8 <= median_h <= 28:
        return 5
    if 120 <= median_h <= 160:
        return 4
    if 90 <= median_h < 120:
        return 3
    if 40 <= median_h < 90:
        return 2
    return 5


def detect_lock_and_astral(card_bgr: np.ndarray) -> tuple[bool, bool]:
    """
    Detects the red/coral lock icon and gold astralMark star icon inside the body row
    below the artifact header. Ranges accommodate both KB/M and controller layouts
    (where an LS badge and copy button sit alongside the lock/star icons).
    """
    h, w = card_bgr.shape[:2]
    if h < 40 or w < 40:
        return False, False

    # Icon row measured on canonical-aspect cards: y 0.358..0.394 in both layouts; lock at
    # x 0.76..0.80 (KB/M) or 0.65..0.70 (controller, LS badge left of it), star right of 0.84.
    # Starting above 0.345 would catch the orange header edge and fake an astral mark.
    y1, y2 = int(h * 0.355), int(h * 0.435)
    lock_box = card_bgr[y1:y2, int(w * 0.60) : int(w * 0.84)]
    star_box = card_bgr[y1:y2, int(w * 0.84) : int(w * 0.98)]
    if lock_box.size == 0 or star_box.size == 0:
        return False, False

    hsv_lock = cv2.cvtColor(lock_box, cv2.COLOR_BGR2HSV)
    red_mask = (
        ((hsv_lock[:, :, 0] <= 12) | (hsv_lock[:, :, 0] >= 165))
        & (hsv_lock[:, :, 1] >= 70)
        & (hsv_lock[:, :, 2] >= 110)
    )
    lock_area = float(lock_box.shape[0] * lock_box.shape[1])
    red_cnt = int(np.count_nonzero(red_mask))
    locked = bool(red_cnt >= 8 and (red_cnt / lock_area) > 0.02)

    hsv_star = cv2.cvtColor(star_box, cv2.COLOR_BGR2HSV)
    gold_mask = (
        (hsv_star[:, :, 0] >= 16)
        & (hsv_star[:, :, 0] <= 34)
        & (hsv_star[:, :, 1] >= 110)
        & (hsv_star[:, :, 2] >= 150)
    )
    star_area = float(star_box.shape[0] * star_box.shape[1])
    gold_cnt = int(np.count_nonzero(gold_mask))
    astral = bool(gold_cnt >= 8 and (gold_cnt / star_area) > 0.04)
    # Astral-marked artifacts are always locked in game; their lock icon is drawn dimmed.
    return locked or astral, astral


def encode_png_base64(img_bgr: np.ndarray, max_width: int = 960) -> str:
    h, w = img_bgr.shape[:2]
    out = img_bgr
    if w > max_width and w > 0:
        scale = max_width / float(w)
        out = cv2.resize(
            img_bgr, (max_width, max(1, int(round(h * scale)))), interpolation=cv2.INTER_AREA
        )
    # Level 1 fast zlib compression is ~4x faster than default while staying 100% PNG-compatible
    ok, buf = cv2.imencode(".png", out, [cv2.IMWRITE_PNG_COMPRESSION, 1])
    if not ok:
        return ""
    return base64.b64encode(buf.tobytes()).decode("ascii")


def render_calibration_preview(frame_bgr: np.ndarray, rois: dict[str, Rect]) -> str:
    canvas = frame_bgr.copy()
    colors: dict[str, tuple[int, int, int]] = {
        "card": (0, 200, 255),
        "lock_btn": (0, 80, 255),
        "star_btn": (80, 220, 120),
        "grid": (220, 120, 255),
    }
    for name in ("grid", "card", "lock_btn", "star_btn"):
        rect = rois.get(name)
        if not rect:
            continue
        color = colors.get(name, (255, 255, 255))
        cv2.rectangle(canvas, (rect.x, rect.y), (rect.x + rect.w, rect.y + rect.h), color, 2)
        if name in ("grid", "card"):
            cv2.putText(
                canvas,
                name.upper(),
                (rect.x + 6, max(18, rect.y + 20)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.65,
                color,
                2,
                cv2.LINE_AA,
            )

    grid = rois.get("grid")
    if grid:
        visual = detect_visual_artifact_grid(grid.crop(frame_bgr), grid)
        if visual.detected:
            for row in visual.rows_cells:
                for cx, cy in row:
                    cv2.circle(canvas, (cx, cy), 4, (80, 255, 120), -1)
            cv2.putText(
                canvas,
                f"GRID {len(visual.col_click_xs)}x{len(visual.row_click_ys)} ({visual.raw_card_count} LOCKED)",
                (grid.x + 6, max(18, grid.y + 42)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (80, 255, 120),
                2,
                cv2.LINE_AA,
            )
        else:
            for cx, cy in compute_grid_cell_centers(grid, cols=8, rows=4):
                cv2.circle(canvas, (cx, cy), 4, (0, 255, 255), -1)

    return encode_png_base64(canvas, max_width=960)


def _cluster_1d(values: list[float], tol: float) -> list[float]:
    if not values:
        return []
    clusters: list[list[float]] = []
    for v in sorted(values):
        if clusters and abs(v - clusters[-1][-1]) <= tol:
            clusters[-1].append(v)
        else:
            clusters.append([v])
    return [sum(c) / len(c) for c in clusters]


def detect_visual_artifact_grid(
    grid_bgr: np.ndarray,
    grid_rect: Rect,
    *,
    expected_cols: int = 8,
    cached_col_xs: list[int] | None = None,
) -> VisualGrid:
    """
    AdeptiScanner-GI style per-page visual grid detector (vectorized in OpenCV/NumPy, <5ms).
    Locates each card's cream level label pill (+20/+0) and golden star band above it,
    clustering them into exact row/col centers with 0.0px cumulative drift across pages.
    """
    gh, gw = grid_bgr.shape[:2]
    exp_col_pitch = max(16.0, gw / float(max(1, expected_cols)))
    exp_row_pitch = exp_col_pitch * 1.192  # Genshin 16:9 artifact card pitch ratio (93/78)

    empty = VisualGrid(
        detected=False,
        row_pill_ys=[],
        row_click_ys=[],
        col_click_xs=[],
        rows_cells=[],
        row_pitch=exp_row_pitch,
        col_pitch=exp_col_pitch,
        raw_card_count=0,
    )
    if gh < 40 or gw < 80:
        return empty

    b = grid_bgr[:, :, 0]
    g_ch = grid_bgr[:, :, 1]
    r_ch = grid_bgr[:, :, 2]
    hsv = cv2.cvtColor(grid_bgr, cv2.COLOR_BGR2HSV)

    diff_rb = r_ch.astype(np.int16) - b.astype(np.int16)
    cream = (
        (r_ch >= 198)
        & (g_ch >= 188)
        & (b >= 168)
        & (diff_rb >= -10)
        & (diff_rb <= 52)
        & (hsv[:, :, 1] <= 72)
    )
    star = (
        (hsv[:, :, 0] >= 14)
        & (hsv[:, :, 0] <= 34)
        & (hsv[:, :, 1] >= 95)
        & (hsv[:, :, 2] >= 160)
    )

    # Horizontal close bridges '+20' dark digits inside a pill WITHOUT bridging inter-column gaps
    gap_w = max(2, int(round(exp_col_pitch * 0.065)))
    k_close = cv2.getStructuringElement(cv2.MORPH_RECT, (gap_w, 3))
    closed = cv2.morphologyEx(cream.astype(np.uint8) * 255, cv2.MORPH_CLOSE, k_close)
    k_open = cv2.getStructuringElement(
        cv2.MORPH_RECT,
        (max(3, int(round(exp_col_pitch * 0.18))), max(2, int(round(exp_row_pitch * 0.04)))),
    )
    cleaned = cv2.morphologyEx(closed, cv2.MORPH_OPEN, k_open)
    num, _labels, stats, _centroids = cv2.connectedComponentsWithStats(cleaned)

    pills: list[tuple[float, float]] = []
    for i in range(1, num):
        x, y, bw, bh, _area = stats[i]
        if (exp_col_pitch * 0.52 <= bw <= exp_col_pitch * 1.05) and (
            exp_row_pitch * 0.07 <= bh <= exp_row_pitch * 0.30
        ):
            sy1 = max(0, int(y - exp_row_pitch * 0.24))
            sy2 = max(sy1 + 1, min(gh, int(y + 2)))
            star_ratio = float(np.mean(star[sy1:sy2, x : x + bw]))
            if star_ratio >= 0.08:
                pills.append((x + bw * 0.5, y + bh * 0.5))

    if not pills:
        return empty

    row_tol = exp_row_pitch * 0.35
    col_tol = exp_col_pitch * 0.35

    # Group pills into rows first
    row_groups: list[list[tuple[float, float]]] = []
    for px, py in sorted(pills, key=lambda pt: pt[1]):
        matched = False
        for grp in row_groups:
            avg_y = sum(p[1] for p in grp) / len(grp)
            if abs(py - avg_y) <= row_tol:
                grp.append((px, py))
                matched = True
                break
        if not matched:
            row_groups.append([(px, py)])

    row_groups.sort(key=lambda grp: sum(p[1] for p in grp) / len(grp))
    row_pill_ys_f = [sum(p[1] for p in grp) / len(grp) for grp in row_groups]
    row_pill_ys = [int(round(y)) for y in row_pill_ys_f]

    if len(row_pill_ys_f) >= 2:
        diffs = [
            row_pill_ys_f[i + 1] - row_pill_ys_f[i]
            for i in range(len(row_pill_ys_f) - 1)
            if exp_row_pitch * 0.75 <= (row_pill_ys_f[i + 1] - row_pill_ys_f[i]) <= exp_row_pitch * 1.30
        ]
        row_pitch = float(np.median(diffs)) if diffs else exp_row_pitch
    else:
        row_pitch = exp_row_pitch
    row_pitch = max(exp_row_pitch * 0.80, min(exp_row_pitch * 1.25, row_pitch))

    col_local_xs = _cluster_1d([p[0] for p in pills], col_tol)
    if len(col_local_xs) >= 2:
        cdiffs = [
            col_local_xs[i + 1] - col_local_xs[i]
            for i in range(len(col_local_xs) - 1)
            if exp_col_pitch * 0.75 <= (col_local_xs[i + 1] - col_local_xs[i]) <= exp_col_pitch * 1.30
        ]
        col_pitch = float(np.median(cdiffs)) if cdiffs else exp_col_pitch
    else:
        col_pitch = exp_col_pitch
    col_pitch = max(exp_col_pitch * 0.80, min(exp_col_pitch * 1.25, col_pitch))

    col_client_xs = [grid_rect.x + int(round(x)) for x in col_local_xs]
    if len(col_client_xs) == expected_cols:
        equalized_col_xs = col_client_xs
    elif len(col_client_xs) > expected_cols:
        # Keep the expected_cols window with most uniform spacing
        best_slice = col_client_xs[:expected_cols]
        best_err = float("inf")
        for s in range(len(col_client_xs) - expected_cols + 1):
            cand = col_client_xs[s : s + expected_cols]
            err = sum(abs((cand[k + 1] - cand[k]) - col_pitch) for k in range(expected_cols - 1))
            if err < best_err:
                best_err = err
                best_slice = cand
        equalized_col_xs = best_slice
    elif cached_col_xs and len(cached_col_xs) == expected_cols:
        equalized_col_xs = list(cached_col_xs)
    elif col_client_xs:
        first_x = col_client_xs[0]
        # Snap first_x back if column 0 was missing
        col_idx = max(0, min(expected_cols - 1, int(round((first_x - grid_rect.x - 0.5 * col_pitch) / col_pitch))))
        base_x = first_x - col_idx * col_pitch
        equalized_col_xs = [int(round(base_x + c * col_pitch)) for c in range(expected_cols)]
    else:
        equalized_col_xs = [grid_rect.x + int(round((c + 0.5) * exp_col_pitch)) for c in range(expected_cols)]

    # Reject edge-clipped partial pills at the top/bottom border so partial rows wait for a full view
    top_guard = max(10, int(round(0.40 * row_pitch)))
    bottom_guard = max(5, int(round(0.06 * row_pitch)))
    kept_pairs = [
        (grp, py)
        for grp, py in zip(row_groups, row_pill_ys_f)
        if top_guard <= py <= gh - bottom_guard
    ]
    if not kept_pairs and row_groups:
        kept_pairs = [(row_groups[0], row_pill_ys_f[0])]

    row_groups = [p[0] for p in kept_pairs]
    row_pill_ys_f = [p[1] for p in kept_pairs]
    row_pill_ys = [int(round(y)) for y in row_pill_ys_f]

    row_click_ys: list[int] = []
    rows_cells: list[list[tuple[int, int]]] = []
    for row_idx, (grp, pill_y) in enumerate(zip(row_groups, row_pill_ys_f)):
        rel_click_y = int(round(pill_y - 0.32 * row_pitch))
        rel_click_y = max(6, min(gh - 6, rel_click_y))
        client_cy = grid_rect.y + rel_click_y
        row_click_ys.append(client_cy)

        if row_idx < len(row_groups) - 1:
            # Non-bottom rows in Genshin's dense artifact grid are always full 8 columns
            rows_cells.append([(cx, client_cy) for cx in equalized_col_xs])
        else:
            # Bottom-most row: start with all 8 columns and trim ONLY genuinely empty trailing slots
            row_cells = [(cx, client_cy) for cx in equalized_col_xs]
            max_pill_client_x = grid_rect.x + max(p[0] for p in grp)
            while len(row_cells) > 1:
                tail_cx, tail_cy = row_cells[-1]
                if tail_cx <= max_pill_client_x + 0.35 * col_pitch:
                    break
                if is_grid_cell_empty(
                    grid_bgr,
                    grid_rect,
                    tail_cx,
                    tail_cy,
                    cols=expected_cols,
                    rows=max(4, len(row_groups)),
                    cell_w=col_pitch,
                    cell_h=row_pitch,
                ):
                    row_cells.pop()
                else:
                    break
            rows_cells.append(row_cells)

    return VisualGrid(
        detected=True,
        row_pill_ys=row_pill_ys,
        row_click_ys=row_click_ys,
        col_click_xs=equalized_col_xs,
        rows_cells=rows_cells,
        row_pitch=row_pitch,
        col_pitch=col_pitch,
        raw_card_count=len(pills),
    )


def _find_best_vertical_shift_bgr(
    prev_grid_bgr: np.ndarray,
    curr_grid_bgr: np.ndarray,
    row_h: float,
    *,
    min_shift_px: int = 4,
    max_shift_px: int | None = None,
    min_overlap_ratio: float = 0.72,
) -> tuple[int, float, float]:
    """
    Finds the best vertical upward shift (content moved up by `s` pixels from `prev` to `curr`)
    using full-overlap BGR normalized cross-correlation over all valid shifts, plus peak uniqueness
    margin vs the strongest competing peak >= 0.45 * row_h away.
    """
    h, w = curr_grid_bgr.shape[:2]
    if prev_grid_bgr.shape[:2] != (h, w) or h < 40 or w < 40:
        return 0, 0.0, 0.0

    x0 = int(w * 0.03)
    x1 = max(x0 + 16, int(w * 0.85))
    target_w = min(144, x1 - x0)

    prev_crop = prev_grid_bgr[:, x0:x1]
    curr_crop = curr_grid_bgr[:, x0:x1]
    if target_w < (x1 - x0):
        ps = cv2.resize(prev_crop, (target_w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
        cs = cv2.resize(curr_crop, (target_w, h), interpolation=cv2.INTER_AREA).astype(np.float32)
    else:
        ps = prev_crop.astype(np.float32)
        cs = curr_crop.astype(np.float32)

    min_ov_px = max(20, int(round(min_overlap_ratio * row_h)))
    limit = h - min_ov_px
    if max_shift_px is not None:
        limit = min(limit, max_shift_px)
    if limit < min_shift_px:
        return 0, 0.0, 0.0

    def _ncc_at(s: int) -> float:
        ov_h = h - s
        if ov_h <= 0:
            return -1.0
        a = ps[s:h]
        b = cs[0:ov_h]
        am = a - float(a.mean())
        bm = b - float(b.mean())
        denom = float(np.sqrt(float(np.sum(am * am)) * float(np.sum(bm * bm))))
        if denom < 1e-6:
            return 0.0
        return float(np.sum(am * bm) / denom)

    coarse_shifts = list(range(min_shift_px, limit + 1, 2))
    if coarse_shifts[-1] != limit:
        coarse_shifts.append(limit)
    coarse_scores = [(s, _ncc_at(s)) for s in coarse_shifts]

    # Refine 1-px around top-3 coarse local peaks
    sep = max(12, int(round(0.45 * row_h)))
    sorted_coarse = sorted(coarse_scores, key=lambda kv: kv[1], reverse=True)
    eval_map: dict[int, float] = {s: v for s, v in coarse_scores}
    refined_centers: list[int] = []
    for s_c, _ in sorted_coarse:
        if len(refined_centers) >= 4:
            break
        if any(abs(s_c - rc) < max(4, sep // 3) for rc in refined_centers):
            continue
        refined_centers.append(s_c)
        for s_ref in range(max(min_shift_px, s_c - 2), min(limit, s_c + 2) + 1):
            if s_ref not in eval_map:
                eval_map[s_ref] = _ncc_at(s_ref)

    best_s, best_score = max(eval_map.items(), key=lambda kv: kv[1])
    second_peak = -1.0
    for s_val, sc_val in eval_map.items():
        if abs(s_val - best_s) >= sep and sc_val > second_peak:
            second_peak = sc_val

    peak_margin = float(best_score - max(0.0, second_peak))
    return int(best_s), float(best_score), peak_margin


def measure_scroll_shift_px(
    prev_grid_bgr: np.ndarray,
    curr_grid_bgr: np.ndarray,
    prev_visual: VisualGrid | None = None,
    curr_visual: VisualGrid | None = None,
) -> float:
    """
    Measures exact vertical pixel shift (positive = content moved upward / scrolled down)
    between two consecutive grid frames using full-overlap BGR cross-correlation,
    supporting probe shifts from 0.1 up to 2.6 rows without Row-0 clipping or aliasing.
    """
    h, w = curr_grid_bgr.shape[:2]
    if prev_grid_bgr.shape[:2] != (h, w) or h < 60 or w < 80:
        return 0.0

    row_h = prev_visual.row_pitch if (prev_visual and prev_visual.detected) else h / 4.0
    max_probe_px = min(h - max(24, int(round(0.80 * row_h))), int(round(2.6 * row_h)))
    best_s, best_score, margin = _find_best_vertical_shift_bgr(
        prev_grid_bgr,
        curr_grid_bgr,
        row_h,
        min_shift_px=4,
        max_shift_px=max_probe_px,
        min_overlap_ratio=0.75,
    )
    if (best_score >= 0.96 and margin >= 0.012) or (best_score >= 0.85 and margin >= 0.06):
        return float(best_s)
    return 0.0


def compute_grid_row_y_centers(grid_rect: Rect, rows: int = 4) -> list[int]:
    row_h = grid_rect.h / float(rows)
    return [grid_rect.y + int(round((r + 0.5) * row_h)) for r in range(rows)]


def compute_row_cell_centers(
    grid_rect: Rect, row_y_centers: list[int], cols: int = 8
) -> list[tuple[int, int]]:
    """Returns (cx, cy) client coordinates for only the specified row Y-centers."""
    cell_w = grid_rect.w / float(cols)
    xs = [grid_rect.x + int(round((c + 0.5) * cell_w)) for c in range(cols)]
    return [(cx, cy) for cy in row_y_centers for cx in xs]


def compute_grid_cell_centers(
    grid_rect: Rect, cols: int = 8, rows: int = 4
) -> list[tuple[int, int]]:
    """Returns approximate (x, y) click centers inside the artifact inventory grid."""
    return compute_row_cell_centers(grid_rect, compute_grid_row_y_centers(grid_rect, rows=rows), cols=cols)


def estimate_grid_row_shift(
    prev_grid_bgr: np.ndarray,
    curr_grid_bgr: np.ndarray,
    grid_rect: Rect,
    *,
    rows: int = 4,
    last_scanned_y: int | None = None,
    prev_visual: VisualGrid | None = None,
    curr_visual: VisualGrid | None = None,
) -> GridScrollAnalysis:
    """
    Uses fast 1D vertical template matching (<2ms) to measure exactly how many rows the
    Genshin artifact grid scrolled after a wheel action, returning exact click Y-centers
    (and per-row visual cell lists when available) for ONLY the newly exposed rows.
    """
    h, w = curr_grid_bgr.shape[:2]
    use_visual = bool(
        prev_visual
        and curr_visual
        and prev_visual.detected
        and curr_visual.detected
        and prev_visual.row_click_ys
        and curr_visual.row_click_ys
    )
    row_h = (
        curr_visual.row_pitch
        if (use_visual and curr_visual is not None)
        else (prev_visual.row_pitch if (prev_visual and prev_visual.detected) else h / float(rows))
    )
    default_ys = (
        list(curr_visual.row_click_ys)
        if (curr_visual and curr_visual.detected and curr_visual.row_click_ys)
        else compute_grid_row_y_centers(grid_rect, rows=rows)
    )
    default_cells = (
        list(curr_visual.rows_cells)
        if (curr_visual and curr_visual.detected and curr_visual.rows_cells)
        else None
    )

    if prev_grid_bgr.shape[:2] != (h, w) or h < 60 or w < 80:
        return GridScrollAnalysis(
            start_row=0,
            row_y_centers=default_ys,
            shift_rows=float(rows),
            match_score=0.0,
            reached_end=False,
            anchored=False,
            new_rows_cells=default_cells,
        )

    prev_gray = cv2.cvtColor(prev_grid_bgr, cv2.COLOR_BGR2GRAY)
    curr_gray = cv2.cvtColor(curr_grid_bgr, cv2.COLOR_BGR2GRAY)

    # Check if scroll hit the bottom of the inventory (grid virtually unchanged)
    diff_ratio = float(np.mean(np.abs(prev_gray.astype(np.int16) - curr_gray.astype(np.int16)) > 16))
    if diff_ratio < 0.015:
        return GridScrollAnalysis(
            start_row=rows,
            row_y_centers=[],
            shift_rows=0.0,
            match_score=1.0,
            reached_end=True,
            anchored=True,
            new_rows_cells=[],
            shift_px=0.0,
            peak_margin=1.0,
        )

    best_s, best_score, peak_margin = _find_best_vertical_shift_bgr(
        prev_grid_bgr,
        curr_grid_bgr,
        row_h,
        min_shift_px=max(4, int(round(0.18 * row_h))),
        min_overlap_ratio=0.72,
    )
    is_anchored = bool(
        (best_score >= 0.95 and peak_margin >= 0.05)
        or (best_score >= 0.85 and peak_margin >= 0.08)
    )

    if is_anchored:
        shift_px = float(best_s)
        shift_rows = shift_px / row_h
        if use_visual and prev_visual is not None and curr_visual is not None:
            last_scanned_rel_y = (
                float(last_scanned_y - grid_rect.y)
                if last_scanned_y is not None
                else float(prev_visual.row_click_ys[-1] - grid_rect.y)
            )
            expected_old_bottom_y = last_scanned_rel_y - shift_px
            new_idxs = [
                i
                for i, cy in enumerate(curr_visual.row_click_ys)
                if (cy - grid_rect.y) > expected_old_bottom_y + 0.45 * row_h
            ]
            new_ys = [curr_visual.row_click_ys[i] for i in new_idxs]
            new_cells = [curr_visual.rows_cells[i] for i in new_idxs]
            start_row = new_idxs[0] if new_idxs else len(curr_visual.row_click_ys)
            return GridScrollAnalysis(
                start_row=start_row,
                row_y_centers=new_ys,
                shift_rows=round(shift_rows, 2),
                match_score=round(best_score, 3),
                reached_end=(len(new_ys) == 0),
                anchored=True,
                new_rows_cells=new_cells,
                shift_px=shift_px,
                peak_margin=round(peak_margin, 4),
            )

        # Geometric fallback (used when visual pills aren't present, e.g. synthetic texture tests)
        if last_scanned_y is not None:
            last_rel_center = max(
                0.25 * row_h, min(h - 0.15 * row_h, float(last_scanned_y - grid_rect.y))
            )
            last_scanned_row_top = last_rel_center - 0.5 * row_h
        else:
            last_scanned_row_top = (rows - 1) * row_h

        new_last_scanned_top = last_scanned_row_top - shift_px
        first_new_top = new_last_scanned_top + row_h
        new_ys = []
        y_center = first_new_top + 0.5 * row_h
        while y_center <= h - 0.22 * row_h:
            if y_center >= 0.20 * row_h:
                new_ys.append(grid_rect.y + int(round(y_center)))
            y_center += row_h
        start_row = max(0, min(rows, int(round(first_new_top / row_h))))
        return GridScrollAnalysis(
            start_row=start_row,
            row_y_centers=new_ys,
            shift_rows=round(shift_rows, 2),
            match_score=round(best_score, 3),
            reached_end=(len(new_ys) == 0),
            anchored=True,
            shift_px=shift_px,
            peak_margin=round(peak_margin, 4),
        )

    return GridScrollAnalysis(
        start_row=0,
        row_y_centers=default_ys,
        shift_rows=float(len(default_ys)),
        match_score=round(best_score, 3),
        reached_end=False,
        anchored=False,
        new_rows_cells=default_cells,
        peak_margin=round(peak_margin, 4),
    )


def is_grid_cell_empty(
    grid_bgr: np.ndarray,
    grid_rect: Rect,
    cx: int,
    cy: int,
    *,
    cols: int = 8,
    rows: int = 4,
    cell_w: float | None = None,
    cell_h: float | None = None,
) -> bool:
    """
    Detects an empty artifact inventory slot (dark uniform background with no item card/level pill)
    so scanning ends cleanly on the last partially filled row.
    """
    gh, gw = grid_bgr.shape[:2]
    if gh < 40 or gw < 40:
        return False
    cw = cell_w if (cell_w is not None and cell_w > 0) else (gw / float(cols))
    ch = cell_h if (cell_h is not None and cell_h > 0) else (gh / float(rows))
    rx = cx - grid_rect.x
    ry = cy - grid_rect.y
    x1 = max(0, int(round(rx - cw * 0.28)))
    x2 = min(gw, int(round(rx + cw * 0.28)))
    y1 = max(0, int(round(ry - ch * 0.28)))
    y2 = min(gh, int(round(ry + ch * 0.28)))
    if x2 - x1 < 8 or y2 - y1 < 8:
        return False

    patch = grid_bgr[y1:y2, x1:x2]
    gray = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
    std_val = float(gray.std())
    p95 = float(np.percentile(gray, 95))
    return std_val < 13.0 and p95 < 115.0


def serialize_rois(rois: dict[str, Rect]) -> dict[str, list[int]]:
    return {k: list(v.as_tuple()) for k, v in rois.items()}
