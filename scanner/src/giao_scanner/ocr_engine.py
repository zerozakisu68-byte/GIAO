from __future__ import annotations

import os
import threading
from typing import Any

import cv2
import numpy as np

from .parser import OcrLine


def build_compact_card_image(card_bgr: np.ndarray) -> np.ndarray:
    """
    Stitches only the informative top band (piece name, slot, main stat, level, all 4 substats,
    set name: 0%..68% Y) and equipped footer band (85%..100% Y) with a clean divider, skipping
    the verbose 2-piece/4-piece set bonus essay for faster OCR while protecting set names &
    equipped character lines from clipping. On canonical-aspect cards the set name line sits at
    ~62% Y in both KB/M and controller layouts; ending at 68% drops the essay (~28% less OCR).
    """
    h, w = card_bgr.shape[:2]
    if h < 260 or w < 80:
        return card_bgr
    top = card_bgr[: int(round(h * 0.68)), :]
    bottom = card_bgr[int(round(h * 0.85)) :, :]
    divider = np.full((8, w, 3), (235, 229, 218), dtype=np.uint8)
    return np.vstack([top, divider, bottom])


class RapidOcrEngine:
    """
    Thread-safe offline RapidOCR (ONNX Runtime) wrapper supporting Simplified Chinese & English.
    Uses thread-local RapidOCR instances with orientation classifier disabled (`use_cls=False`)
    so multiple background worker threads can run OCR concurrently without lock contention.
    """

    def __init__(self, max_workers: int | None = None) -> None:
        cpu_cnt = os.cpu_count() or 4
        self._max_workers = max_workers or min(4, max(2, cpu_cnt // 2))
        self._intra_threads = max(1, min(3, cpu_cnt // self._max_workers))
        self._local = threading.local()

    @property
    def recommended_workers(self) -> int:
        return self._max_workers

    def _ensure_loaded(self) -> Any:
        eng = getattr(self._local, "engine", None)
        if eng is None:
            from rapidocr import RapidOCR

            eng = RapidOCR(
                params={
                    "Global.use_cls": False,
                    "Det.limit_side_len": 640,
                    "EngineConfig.onnxruntime.intra_op_num_threads": self._intra_threads,
                }
            )
            self._local.engine = eng
        return eng

    def recognize(self, card_bgr: np.ndarray, *, compact: bool = False) -> list[OcrLine]:
        if card_bgr is None or card_bgr.size == 0:
            return []

        src = build_compact_card_image(card_bgr) if compact else card_bgr
        h, w = src.shape[:2]
        img = src
        # Upscale only smaller crops (e.g. 720p windowed screenshots) for crisp decimal/CJK OCR
        min_target_h = 520 if compact else 600
        if 0 < h < min_target_h:
            scale = min(2.0, float(min_target_h + 60) / float(h))
            img = cv2.resize(
                src,
                (int(round(w * scale)), int(round(h * scale))),
                interpolation=cv2.INTER_CUBIC,
            )

        engine = self._ensure_loaded()
        out = engine(img)

        txts = getattr(out, "txts", None)
        scores = getattr(out, "scores", None)
        boxes = getattr(out, "boxes", None)
        if not txts:
            return []

        img_h = float(img.shape[0]) or 1.0
        entries: list[tuple[float, float, OcrLine]] = []
        for idx, txt in enumerate(txts):
            text = str(txt).strip()
            if not text:
                continue
            conf = float(scores[idx]) if scores is not None and idx < len(scores) else 0.9
            y_center = float(idx) / max(1.0, float(len(txts)))
            x_left = 0.0
            if boxes is not None and idx < len(boxes):
                box = boxes[idx]
                try:
                    ys = [float(pt[1]) for pt in box]
                    xs = [float(pt[0]) for pt in box]
                    y_center = (sum(ys) / len(ys)) / img_h
                    x_left = min(xs)
                except Exception:
                    pass
            entries.append((y_center, x_left, OcrLine(text=text, confidence=conf, y_norm=y_center)))

        # Sort top-to-bottom, left-to-right within same row band
        entries.sort(key=lambda item: (round(item[0] * 40), item[1]))
        return [item[2] for item in entries]
