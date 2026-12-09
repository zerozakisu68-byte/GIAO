from __future__ import annotations

import json
import sys
import threading
import time
from concurrent.futures import Future, ThreadPoolExecutor, wait as wait_futures
from pathlib import Path
from typing import Any, Callable, Literal

import cv2
import numpy as np

from .dictionary import GenshinDictionary
from .ocr_engine import RapidOcrEngine
from .parser import ParsedArtifactResult, detect_language_from_lines, parse_artifact_lines
from .roi import (
    CardLayout,
    Rect,
    VisualGrid,
    compute_artifact_rois,
    compute_grid_row_y_centers,
    compute_row_cell_centers,
    crop_artifact_card,
    detect_artifact_card_layout,
    merge_card_layouts,
    detect_lock_and_astral,
    detect_rarity_from_card,
    detect_visual_artifact_grid,
    encode_png_base64,
    estimate_grid_row_shift,
    is_cropped_artifact_card,
    is_grid_cell_empty,
    measure_scroll_shift_px,
    render_calibration_preview,
    serialize_rois,
    trim_window_titlebar,
)
from .window import (
    EmergencyStopMonitor,
    FastScreenCapturer,
    ForegroundMismatchError,
    capture_window_client_ex,
    focus_window,
    get_foreground_window_info,
    get_window_client_rect,
    is_emergency_stop_pressed,
    is_frame_blank,
    is_process_admin,
    is_window_elevated,
    is_window_foreground,
    list_candidate_windows,
    send_client_click,
    send_client_scroll,
)

EventEmitter = Callable[[str, dict[str, Any]], None]

VIDEO_MIN_SAMPLE_FPS = 24.0
VIDEO_RELOCATE_EVERY_SAMPLES = 30
# Below this sample spacing a card visible in a single sample is a transition frame, not a card.
VIDEO_UNSETTLED_FLUSH_MIN_SEC = 0.08

# Live (manual_watch) capture: the card is located on a full client frame now and then, between
# those only the card (+ controller equipped band) is grabbed, as fast as the loop can go.
LIVE_RELOCATE_SEC = 1.0
LIVE_RELOCATE_RETRY_SEC = 0.25
LIVE_SAMPLE_SLEEP_SEC = 0.004
# Live frames of a still card are pixel-identical, while two +20 pieces of one set can differ by a
# single substat digit (~60-100 changed px at the signature's 360 px width): compare exactly.
LIVE_SIG_WIDTH = 360
LIVE_SIG_DIFF_LEVEL = 40
LIVE_SIG_MAX_CHANGED_PX = 12
# A card held this long has finished its lock / astral icon fade-in and is recognised right away.
LIVE_SETTLE_SEC = 0.15
# Queued cards beyond this are kept PNG-compressed so a long fast flick cannot exhaust memory.
LIVE_BACKLOG_COMPRESS = 24
# OCR worker threads hold the GIL in long Python stretches; a short switch interval keeps the
# capture loop sampling every few ms instead of stalling ~100 ms while a card flashes past.
LIVE_GIL_SWITCH_INTERVAL = 0.0005


def _layout_bounds(layout: CardLayout) -> Rect:
    r = layout.card
    if layout.footer is None:
        return r
    f = layout.footer
    x1, y1 = min(r.x, f.x), min(r.y, f.y)
    x2, y2 = max(r.x + r.w, f.x + f.w), max(r.y + r.h, f.y + f.h)
    return Rect(x1, y1, x2 - x1, y2 - y1)


def _shift_layout(layout: CardLayout, dx: int, dy: int) -> CardLayout:
    def mv(r: Rect) -> Rect:
        return Rect(r.x + dx, r.y + dy, r.w, r.h)

    return CardLayout(card=mv(layout.card), footer=mv(layout.footer) if layout.footer else None)


def _open_video_capture(path: str) -> cv2.VideoCapture:
    """Prefers hardware decoding (frees CPU for OCR workers); falls back to software decoding."""
    try:
        cap = cv2.VideoCapture(
            path, cv2.CAP_FFMPEG, [cv2.CAP_PROP_HW_ACCELERATION, cv2.VIDEO_ACCELERATION_ANY]
        )
        if cap.isOpened():
            return cap
        cap.release()
    except Exception:
        pass
    return cv2.VideoCapture(path)

STOP_REASON_LABELS: dict[str, str] = {
    "done": "扫描完成",
    "filter_reached": "已达到设定星级/等级下限，提前收工",
    "idle_timeout": "长时间无新圣遗物，已自动停止",
    "hotkey_f9": "已响应 F9 急停",
    "hotkey_esc": "已响应 Esc 急停",
    "mouse_moved": "检测到手动移动鼠标，已安全急停",
    "focus_lost": "检测到离开《原神》窗口，已安全急停",
    "user_stop": "已手动停止扫描",
}


def _frame_signature(img_bgr: np.ndarray) -> np.ndarray:
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    # Focus strictly on the top variable zone (piece name, slot, main stat, level, substats: 0..62% Y, 0..80% X)
    # excluding the identical 2pc/4pc set description at the bottom so same-set cards never collide.
    h, w = gray.shape[:2]
    y_end = max(1, int(h * 0.62)) if h > 20 else h
    x_end = max(1, int(w * 0.80)) if w > 20 else w
    roi = gray[:y_end, :x_end]
    small = cv2.resize(roi, (144, 160), interpolation=cv2.INTER_AREA)
    return small.astype(np.float32)


def _frames_similar(
    sig_a: np.ndarray | None, sig_b: np.ndarray | None, threshold: float = 0.005
) -> bool:
    """
    Compares two card signatures by fraction of pixels differing by >12 intensity levels.
    Robust against H.264/MP4 compression noise while reliably catching text changes even
    between two 5-star +20 artifacts from the exact same set.
    """
    if sig_a is None or sig_b is None:
        return False
    diff = np.abs(sig_a - sig_b)
    changed_ratio = float(np.mean(diff > 12.0))
    return changed_ratio < threshold


def _video_card_signature(img_bgr: np.ndarray) -> np.ndarray:
    """_frame_signature with the lock / LS / copy / astral icon row blanked: those icons fade for
    ~0.1 s after every card switch and must not split one card's run into unsettled pieces."""
    h = img_bgr.shape[0]
    if h > 40:
        img_bgr = img_bgr.copy()
        img_bgr[int(h * 0.345) : int(h * 0.44)] = 0
    return _frame_signature(img_bgr)


def _live_text_signature(card_bgr: np.ndarray) -> np.ndarray:
    """Fine grayscale signature of a card's text zone (name .. substats) for live capture. The
    icon row (fades after every switch) and the artwork are blanked."""
    h, w = card_bgr.shape[:2]
    gray = cv2.cvtColor(card_bgr, cv2.COLOR_BGR2GRAY)
    zone = gray[: max(1, int(h * 0.62)), : max(1, int(w * 0.80))].copy()
    if h > 40 and w > 40:
        zone[int(h * 0.08) : int(h * 0.34), int(w * 0.55) :] = 0  # artwork
        zone[int(h * 0.345) : int(h * 0.44)] = 0  # lock / LS / copy / astral icons
    th = max(1, int(round(zone.shape[0] * LIVE_SIG_WIDTH / float(zone.shape[1]))))
    return cv2.resize(zone, (LIVE_SIG_WIDTH, th), interpolation=cv2.INTER_AREA).astype(np.int16)


def _live_text_similar(sig_a: np.ndarray | None, sig_b: np.ndarray | None) -> bool:
    if sig_a is None or sig_b is None or sig_a.shape != sig_b.shape:
        return False
    changed = int(np.count_nonzero(np.abs(sig_a - sig_b) > LIVE_SIG_DIFF_LEVEL))
    return changed < LIVE_SIG_MAX_CHANGED_PX


def _live_card_signature(img_bgr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """
    Dual-zone lossless signature for live scanning:
      1. `head_sig`: top 66% Y, 80% X (piece name, slot, main stat, level, substats)
      2. `sub_sig`: 38..68% Y, 4..78% X (zoomed substat lines — 2.2x more sensitive to 1-line diffs
         between adjacent +0 artifacts of the exact same set & slot).
    """
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape[:2]
    y_end = max(1, int(h * 0.66)) if h > 20 else h
    x_end = max(1, int(w * 0.80)) if w > 20 else w
    head_sig = cv2.resize(gray[:y_end, :x_end], (144, 160), interpolation=cv2.INTER_AREA).astype(
        np.float32
    )
    sy1 = int(h * 0.38) if h > 30 else 0
    sy2 = max(sy1 + 4, int(h * 0.68)) if h > 30 else h
    sx1 = int(w * 0.04) if w > 30 else 0
    sx2 = max(sx1 + 4, int(w * 0.78)) if w > 30 else w
    sub_sig = cv2.resize(gray[sy1:sy2, sx1:sx2], (180, 120), interpolation=cv2.INTER_AREA).astype(
        np.float32
    )
    return head_sig, sub_sig


def _live_card_diff(
    sig_a: tuple[np.ndarray, np.ndarray], sig_b: tuple[np.ndarray, np.ndarray]
) -> float:
    head_diff = float(np.mean(np.abs(sig_a[0] - sig_b[0]) > 10.0))
    sub_diff = float(np.mean(np.abs(sig_a[1] - sig_b[1]) > 10.0))
    return max(head_diff, sub_diff)


def _live_cards_similar(
    sig_a: tuple[np.ndarray, np.ndarray] | None,
    sig_b: tuple[np.ndarray, np.ndarray] | None,
    threshold: float = 0.0025,
) -> bool:
    if sig_a is None or sig_b is None:
        return False
    return _live_card_diff(sig_a, sig_b) < threshold


class ScannerRunner:
    """Orchestrates calibration previews, offline image/video scans, and high-speed live scans."""

    def __init__(
        self,
        dictionary: GenshinDictionary | None = None,
        ocr_engine: RapidOcrEngine | None = None,
    ) -> None:
        self.dictionary = dictionary or GenshinDictionary()
        self.ocr = ocr_engine or RapidOcrEngine()
        self._stop_event = threading.Event()
        self._stop_reason: str = ""
        self._thread: threading.Thread | None = None

    def _interruptible_sleep(self, seconds: float) -> bool:
        """Sleeps up to `seconds` while waking in <=15ms if stop_event is set. Returns True if stopped."""
        deadline = time.monotonic() + max(0.0, seconds)
        while not self._stop_event.is_set():
            rem = deadline - time.monotonic()
            if rem <= 0:
                return False
            self._stop_event.wait(min(0.015, rem))
        return True

    def _wait_for_grid_settled(
        self,
        capturer: FastScreenCapturer,
        hwnd: int,
        grid: Rect,
        *,
        initial_sleep: float = 0.16,
        poll_interval: float = 0.04,
        max_wait: float = 0.80,
        diff_threshold: float = 0.004,
    ) -> np.ndarray | None:
        """Waits until Genshin's ScrollRect deceleration settles before capturing the grid."""
        if self._interruptible_sleep(initial_sleep):
            return None
        prev = capturer.capture_client_subrect(
            hwnd, grid.x, grid.y, grid.w, grid.h, require_foreground=True
        )
        deadline = time.monotonic() + max(0.0, max_wait - initial_sleep)
        while time.monotonic() < deadline and not self._stop_event.is_set():
            if self._interruptible_sleep(poll_interval):
                return None
            curr = capturer.capture_client_subrect(
                hwnd, grid.x, grid.y, grid.w, grid.h, require_foreground=True
            )
            if prev.shape == curr.shape:
                diff_ratio = float(
                    np.mean(np.abs(prev.astype(np.int16) - curr.astype(np.int16)) > 12)
                )
                if diff_ratio < diff_threshold:
                    return curr
            prev = curr
        return prev

    def get_privileges(self) -> dict[str, Any]:
        return {"isAdmin": is_process_admin()}

    def list_windows(self) -> list[dict[str, Any]]:
        return [w.to_dict() for w in list_candidate_windows()]

    def scan_card_image(
        self,
        frame_bgr: np.ndarray,
        language: Literal["auto", "chs", "en"] = "auto",
        *,
        fast_compact: bool = False,
    ) -> tuple[ParsedArtifactResult, str, list[str]]:
        h, w = frame_bgr.shape[:2]
        if is_cropped_artifact_card(w, h):
            card = frame_bgr
        else:
            trimmed, _ = trim_window_titlebar(frame_bgr)
            th, tw = trimmed.shape[:2]
            layout = detect_artifact_card_layout(trimmed)
            card = (
                crop_artifact_card(trimmed, layout)
                if layout is not None
                else compute_artifact_rois(tw, th)["card"].crop(trimmed)
            )

        rarity = detect_rarity_from_card(card)
        locked, astral = detect_lock_and_astral(card)

        if fast_compact:
            lines = self.ocr.recognize(card, compact=True)
            parsed = parse_artifact_lines(
                lines,
                self.dictionary,
                language=language,
                rarity_hint=rarity,
                lock_hint=locked,
                astral_hint=astral,
            )
            # Zero-accuracy-loss safeguard: if compact OCR had any warning or missing substats, re-check full card!
            if parsed.warnings or not parsed.artifact.get("substats"):
                full_lines = self.ocr.recognize(card, compact=False)
                full_parsed = parse_artifact_lines(
                    full_lines,
                    self.dictionary,
                    language=language,
                    rarity_hint=rarity,
                    lock_hint=locked,
                    astral_hint=astral,
                )
                if (
                    len(full_parsed.artifact.get("substats", [])) >= len(parsed.artifact.get("substats", []))
                    and len(full_parsed.warnings) <= len(parsed.warnings)
                ):
                    lines = full_lines
                    parsed = full_parsed
        else:
            lines = self.ocr.recognize(card, compact=False)
            parsed = parse_artifact_lines(
                lines,
                self.dictionary,
                language=language,
                rarity_hint=rarity,
                lock_hint=locked,
                astral_hint=astral,
            )

        raw_texts = [ln.text for ln in lines[:16]]
        thumb_b64 = encode_png_base64(card, max_width=240)
        return parsed, thumb_b64, raw_texts

    def scan_image_files(
        self,
        file_paths: list[str],
        language: Literal["auto", "chs", "en"] = "auto",
    ) -> dict[str, Any]:
        artifacts: list[dict[str, Any]] = []
        meta_by_index: dict[int, dict[str, Any]] = {}

        for raw_path in file_paths:
            p = Path(raw_path)
            if not p.exists():
                continue
            buf = np.fromfile(str(p), dtype=np.uint8)
            img = cv2.imdecode(buf, cv2.IMREAD_COLOR)
            if img is None:
                continue
            parsed, thumb, _ = self.scan_card_image(img, language=language, fast_compact=True)
            idx = len(artifacts)
            artifacts.append(parsed.artifact)
            meta_by_index[idx] = {
                "confidence": parsed.confidence,
                "warnings": parsed.warnings,
                "thumbnailBase64": thumb,
                "sourceFile": p.name,
            }

        return {
            "artifacts": artifacts,
            "scanMetaByIndex": meta_by_index,
        }

    def scan_video_file(
        self,
        video_path: str,
        *,
        language: Literal["auto", "chs", "en"] = "auto",
        seek_fps: float = 18.0,
        min_rarity: int = 1,
        min_level: int = 0,
        max_artifacts: int = 2700,
        emit: EventEmitter | None = None,
    ) -> dict[str, Any]:
        """
        Artiscan-style offline video scanning supporting both Simplified Chinese & English,
        accelerated with a multi-threaded RapidOCR worker pool.
        """
        p = Path(video_path)
        if not p.exists():
            raise FileNotFoundError(f"视频文件不存在: {video_path}")

        cap = _open_video_capture(str(p))
        if not cap.isOpened():
            raise RuntimeError(f"无法打开视频文件（请确认编码格式为 H.264/MP4/MKV）: {video_path}")

        t0 = time.monotonic()
        src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        # Cards are only OCR'd once two consecutive samples agree, so sample densely enough
        # (>= 24 Hz) that a card held for ~1/10 s while flicking still yields two equal samples.
        sample_fps = max(VIDEO_MIN_SAMPLE_FPS, min(30.0, seek_fps))
        step = max(1, int(round(src_fps / sample_fps)))
        flush_unsettled = (step / max(1.0, src_fps)) >= VIDEO_UNSETTLED_FLUSH_MIN_SEC

        artifacts: list[dict[str, Any]] = []
        meta_by_index: dict[int, dict[str, Any]] = {}
        seen_fps: set[str] = set()
        warning_count = 0
        last_submitted_sig: np.ndarray | None = None
        # Current run of consecutive samples showing the same card (icon row ignored).
        run_sig: np.ndarray | None = None
        run_card: np.ndarray | None = None
        run_pct: float = 0.0
        run_len = 0
        frame_idx = 0
        last_progress_ts = 0.0
        state_lock = threading.Lock()
        pending_futures: list[Future[None]] = []
        cached_layout: tuple[int, int, CardLayout] | None = None
        samples_since_detect = 0

        def _process_video_card(card_img: np.ndarray, pct_snapshot: float) -> None:
            nonlocal warning_count, last_progress_ts
            parsed, thumb, _ = self.scan_card_image(
                card_img, language=language, fast_compact=True
            )
            art = parsed.artifact
            if not art.get("substats"):
                return
            if art.get("rarity", 5) < min_rarity or art.get("level", 0) < min_level:
                return
            with state_lock:
                if len(artifacts) >= max_artifacts or parsed.fingerprint in seen_fps:
                    return
                seen_fps.add(parsed.fingerprint)
                idx = len(artifacts)
                artifacts.append(art)
                if parsed.warnings:
                    warning_count += 1
                meta = {
                    "confidence": parsed.confidence,
                    "warnings": parsed.warnings,
                    "thumbnailBase64": thumb,
                }
                meta_by_index[idx] = meta
                count_now = len(artifacts)
                warn_now = warning_count

            if emit:
                emit(
                    "progress",
                    {
                        "artifactIndex": idx,
                    "scannedCount": count_now,
                        "warningCount": warn_now,
                        "videoPercent": round(pct_snapshot, 1),
                        "message": (
                            f"视频识别进度 {pct_snapshot:.0f}% · 已收录 #{count_now}: "
                            f"{art['setKey']} +{art['level']}"
                        ),
                        "lastArtifact": art,
                        "lastMeta": meta,
                    },
                )
                last_progress_ts = time.monotonic()

        def _finish_run() -> None:
            """Submits the finished run's newest frame. A card seen in a single sample is usually
            mid-transition (header of one artifact, substats of the next); only coarse sampling,
            where one sample may be all there is of a card, may submit it."""
            nonlocal last_submitted_sig
            if run_card is None or run_sig is None or len(artifacts) >= max_artifacts:
                return
            if run_len < 2 and not flush_unsettled:
                return
            if _frames_similar(run_sig, last_submitted_sig, threshold=0.005):
                return
            last_submitted_sig = run_sig
            if min_rarity <= 1 or detect_rarity_from_card(run_card) >= min_rarity:
                pending_futures.append(pool.submit(_process_video_card, run_card, run_pct))
                _prune_video_futures(max_in_flight=32)

        def _prune_video_futures(max_in_flight: int = 32) -> None:
            pending_futures[:] = [f for f in pending_futures if not f.done()]
            while len(pending_futures) >= max_in_flight:
                if self._stop_event.is_set():
                    break
                time.sleep(0.012)
                pending_futures[:] = [f for f in pending_futures if not f.done()]

        try:
            with ThreadPoolExecutor(
                max_workers=self.ocr.recommended_workers, thread_name_prefix="giao-video-ocr"
            ) as pool:
                while not self._stop_event.is_set() and len(artifacts) < max_artifacts:
                    ok = cap.grab()
                    if not ok:
                        break

                    if frame_idx % step == 0:
                        ok_ret, frame = cap.retrieve()
                        if not ok_ret or frame is None:
                            frame_idx += 1
                            continue

                        trimmed, _ = trim_window_titlebar(frame)
                        th, tw = trimmed.shape[:2]
                        if is_cropped_artifact_card(tw, th):
                            card = trimmed
                        else:
                            # Re-locate the card now and then: the recording may start on another
                            # screen, or the game window may be moved while recording a desktop.
                            samples_since_detect += 1
                            if (
                                cached_layout is None
                                or cached_layout[:2] != (tw, th)
                                or samples_since_detect >= VIDEO_RELOCATE_EVERY_SAMPLES
                            ):
                                samples_since_detect = 0
                                detected = detect_artifact_card_layout(trimmed)
                                if detected is not None:
                                    prev = (
                                        cached_layout[2]
                                        if cached_layout is not None and cached_layout[:2] == (tw, th)
                                        else None
                                    )
                                    cached_layout = (tw, th, merge_card_layouts(prev, detected))
                            if cached_layout is not None and cached_layout[:2] == (tw, th):
                                card = crop_artifact_card(trimmed, cached_layout[2])
                            else:
                                card = compute_artifact_rois(tw, th)["card"].crop(trimmed)
                        sig = _video_card_signature(card)
                        pct = (
                            min(100.0, (frame_idx / float(total_frames)) * 100.0)
                            if total_frames > 0
                            else 0.0
                        )

                        if run_sig is not None and _frames_similar(sig, run_sig, threshold=0.005):
                            # Same card still shown: keep its newest frame so the lock / astral icons
                            # have finished their switch animation by the time it is OCR'd.
                            run_len += 1
                            run_card, run_pct = card, pct
                        else:
                            _finish_run()
                            run_sig, run_card, run_pct, run_len = sig, card, pct, 1

                        now = time.monotonic()
                        if emit and now - last_progress_ts >= 0.6:
                            pct = (
                                min(100.0, (frame_idx / float(total_frames)) * 100.0)
                                if total_frames > 0
                                else 0.0
                            )
                            with state_lock:
                                count_now = len(artifacts)
                                warn_now = warning_count
                            emit(
                                "progress",
                                {
                                    "scannedCount": count_now,
                                    "warningCount": warn_now,
                                    "videoPercent": round(pct, 1),
                                    "message": f"正在并行解析视频帧 {pct:.0f}%（已识别 {count_now} 件）...",
                                },
                            )
                            last_progress_ts = now

                    frame_idx += 1

                if not self._stop_event.is_set():
                    _finish_run()

                for fut in pending_futures:
                    try:
                        fut.result(timeout=20.0)
                    except Exception:
                        pass
        finally:
            cap.release()

        reason = self._stop_reason or ("user_stop" if self._stop_event.is_set() else "done")
        return {
            "artifacts": artifacts,
            "scanMetaByIndex": meta_by_index,
            "elapsedSec": round(time.monotonic() - t0, 2),
            "stopReason": reason,
            "interrupted": reason not in ("done", "filter_reached"),
        }

    def start_video_scan(
        self,
        *,
        video_path: str,
        language: Literal["auto", "chs", "en"] = "auto",
        seek_fps: float = 18.0,
        min_rarity: int = 1,
        min_level: int = 0,
        emit: EventEmitter,
    ) -> dict[str, Any]:
        if self._thread and self._thread.is_alive():
            return {"started": False}

        self._stop_event.clear()
        self._stop_reason = ""

        def _worker() -> None:
            emit("started", {"mode": "video_file", "hwnd": 0})
            try:
                res = self.scan_video_file(
                    video_path,
                    language=language,
                    seek_fps=seek_fps,
                    min_rarity=min_rarity,
                    min_level=min_level,
                    emit=emit,
                )
                emit("completed", res)
            except Exception as exc:
                emit("error", {"message": f"视频扫描失败: {exc}"})

        self._thread = threading.Thread(target=_worker, daemon=True)
        self._thread.start()
        return {"started": True}

    def preview_calibration(
        self,
        hwnd: int,
        language: Literal["auto", "chs", "en"] = "auto",
        *,
        require_foreground: bool = True,
    ) -> dict[str, Any]:
        fg_ok = True
        fg_title = ""
        capture_method = "mss_foreground"

        if require_foreground:
            fg_ok, _, fg_title = focus_window(hwnd, timeout_sec=1.0)
            if not fg_ok:
                return {
                    "width": 0,
                    "height": 0,
                    "detectedLanguage": "chs" if language != "en" else "en",
                    "previewBase64": "",
                    "roiBoxes": {},
                    "isBlank": True,
                    "foregroundOk": False,
                    "foregroundTitle": fg_title,
                    "captureMethod": "failed_foreground",
                    "errorMessage": (
                        f"无法将《原神》窗口置顶（当前前台窗口：{fg_title or '未知'}）。"
                        "请使用「启动GIAO(管理员-自动扫描).bat」并确认《原神》为窗口化或无边框模式，且未最小化。"
                    ),
                    "rawOcrLines": [],
                    "parsedPreview": None,
                }
            time.sleep(0.12)

        try:
            frame, capture_method = capture_window_client_ex(
                hwnd, require_foreground=require_foreground
            )
        except ForegroundMismatchError as exc:
            return {
                "width": 0,
                "height": 0,
                "detectedLanguage": "chs" if language != "en" else "en",
                "previewBase64": "",
                "roiBoxes": {},
                "isBlank": True,
                "foregroundOk": False,
                "foregroundTitle": exc.actual_title,
                "captureMethod": "failed_foreground",
                "errorMessage": str(exc),
                "rawOcrLines": [],
                "parsedPreview": None,
            }

        if frame is None or is_frame_blank(frame):
            _, cur_title = get_foreground_window_info()
            return {
                "width": int(frame.shape[1]) if frame is not None else 0,
                "height": int(frame.shape[0]) if frame is not None else 0,
                "detectedLanguage": "chs" if language != "en" else "en",
                "previewBase64": "",
                "roiBoxes": {},
                "isBlank": True,
                "foregroundOk": fg_ok,
                "foregroundTitle": cur_title or fg_title,
                "captureMethod": capture_method,
                "errorMessage": "抓到空白/黑屏帧：请确认《原神》未最小化且处于窗口化或无边框窗口模式。",
                "rawOcrLines": [],
                "parsedPreview": None,
            }

        return self.build_calibration_result_from_frame(
            frame,
            language=language,
            foreground_ok=fg_ok,
            foreground_title=fg_title,
            capture_method=capture_method,
        )

    def build_calibration_result_from_frame(
        self,
        frame: np.ndarray,
        *,
        language: Literal["auto", "chs", "en"] = "auto",
        foreground_ok: bool = True,
        foreground_title: str = "",
        capture_method: str = "frame",
    ) -> dict[str, Any]:
        trimmed, _ = trim_window_titlebar(frame)
        h, w = trimmed.shape[:2]
        rois = compute_artifact_rois(w, h)
        card = rois["card"].crop(trimmed)
        rarity = detect_rarity_from_card(card)
        locked, astral = detect_lock_and_astral(card)
        lines = self.ocr.recognize(card, compact=True)
        detected_lang = (
            detect_language_from_lines(lines) if language == "auto" else language
        )
        parsed = parse_artifact_lines(
            lines,
            self.dictionary,
            language=language,
            rarity_hint=rarity,
            lock_hint=locked,
            astral_hint=astral,
        )
        if parsed.warnings or not parsed.artifact.get("substats"):
            full_lines = self.ocr.recognize(card, compact=False)
            full_parsed = parse_artifact_lines(
                full_lines,
                self.dictionary,
                language=language,
                rarity_hint=rarity,
                lock_hint=locked,
                astral_hint=astral,
            )
            if len(full_parsed.artifact.get("substats", [])) >= len(parsed.artifact.get("substats", [])):
                lines = full_lines
                parsed = full_parsed
        preview_b64 = render_calibration_preview(trimmed, rois)
        return {
            "width": int(w),
            "height": int(h),
            "detectedLanguage": detected_lang,
            "previewBase64": preview_b64,
            "roiBoxes": serialize_rois(rois),
            "isBlank": is_frame_blank(trimmed),
            "foregroundOk": foreground_ok,
            "foregroundTitle": foreground_title,
            "captureMethod": capture_method,
            "errorMessage": "",
            "rawOcrLines": [ln.text for ln in lines[:16]],
            "parsedPreview": {
                **parsed.artifact,
                "confidence": parsed.confidence,
                "warnings": parsed.warnings,
            },
        }

    def start_scan(
        self,
        *,
        hwnd: int,
        mode: Literal["auto_scroll", "manual_watch"],
        language: Literal["auto", "chs", "en"] = "auto",
        max_artifacts: int = 2500,
        scroll_delay_ms: int = 140,
        min_rarity: int = 1,
        min_level: int = 0,
        stop_on_filter: bool = True,
        idle_timeout_sec: float = 25.0,
        emit: EventEmitter,
    ) -> dict[str, Any]:
        if self._thread and self._thread.is_alive():
            return {"started": False}

        if mode == "auto_scroll" and is_window_elevated(hwnd) and not is_process_admin():
            emit(
                "error",
                {
                    "message": (
                        "权限不足：《原神》正以管理员权限运行，普通权限无法自动置顶或模拟点击。"
                        "请关闭后双击「启动GIAO(管理员-自动扫描).bat」启动，或改用免权限的「导入录屏视频扫描」/「手动翻页实时抓帧」。"
                    )
                },
            )
            return {"started": False}

        self._stop_event.clear()
        self._stop_reason = ""
        self._thread = threading.Thread(
            target=self._run_loop,
            kwargs={
                "hwnd": hwnd,
                "mode": mode,
                "language": language,
                "max_artifacts": max_artifacts,
                "scroll_delay_ms": scroll_delay_ms,
                "min_rarity": min_rarity,
                "min_level": min_level,
                "stop_on_filter": stop_on_filter,
                "idle_timeout_sec": idle_timeout_sec,
                "emit": emit,
            },
            daemon=True,
        )
        self._thread.start()
        return {"started": True}

    def stop_scan(self, reason: str = "user_stop") -> dict[str, Any]:
        if not self._stop_reason:
            self._stop_reason = reason
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=0.35)
        return {"stopped": True, "reason": self._stop_reason}

    def _run_loop(
        self,
        *,
        hwnd: int,
        mode: Literal["auto_scroll", "manual_watch"],
        language: Literal["auto", "chs", "en"] = "auto",
        max_artifacts: int = 2500,
        scroll_delay_ms: int = 140,
        min_rarity: int = 1,
        min_level: int = 0,
        stop_on_filter: bool = True,
        idle_timeout_sec: float = 25.0,
        emit: EventEmitter,
    ) -> None:
        t0 = time.monotonic()
        artifacts: list[dict[str, Any]] = []
        meta_by_index: dict[int, dict[str, Any]] = {}
        seen_fps: set[str] = set()
        warning_count = 0
        captured_count = 0
        below_ocr_streak = 0
        state_lock = threading.Lock()
        diag: dict[str, Any] = {
            "mode": mode,
            "pages": 0,
            "cellsPlanned": 0,
            "cellsClicked": 0,
            "anchorProbes": 0,
            "cardsChanged": 0,
            "skippedUnchanged": 0,
            "ocrEmpty": 0,
            "dupDropped": 0,
            "filteredOut": 0,
            "parsedKept": 0,
            "anchorModes": {
                "visual": 0,
                "card_identity": 0,
                "nudge_up_recovered": 0,
                "underscroll_boosted": 0,
                "fallback": 0,
            },
            "pageLog": [],
            "rarityPrefiltered": 0,
            "unsettledDropped": 0,
            # Every card that reached OCR but was not kept, so a "missing" artifact can be traced.
            "rejects": [],
        }

        def note_reject(reason: str, art: dict[str, Any] | None = None) -> None:
            # Caller holds state_lock (or is the only thread touching diag).
            if len(diag["rejects"]) >= 200:
                return
            entry: dict[str, Any] = {"reason": reason}
            if art:
                entry.update(
                    {
                        k: art.get(k)
                        for k in ("setKey", "slotKey", "rarity", "level", "mainStatKey", "location")
                    }
                )
                entry["substats"] = [
                    f"{x.get('key')}={x.get('value')}" for x in art.get("substats", [])
                ]
            diag["rejects"].append(entry)

        emit("started", {"mode": mode, "hwnd": hwnd})

        def record_parsed(
            parsed: ParsedArtifactResult, thumb: str, *, allow_duplicate_fp: bool = False
        ) -> bool:
            nonlocal warning_count, below_ocr_streak
            art = parsed.artifact
            below_filter = art.get("rarity", 5) < min_rarity or art.get("level", 0) < min_level
            with state_lock:
                if below_filter:
                    diag["filteredOut"] += 1
                    note_reject("below_filter", art)
                    below_ocr_streak += 1
                    if stop_on_filter and (min_level > 0 or min_rarity > 1) and below_ocr_streak >= 6:
                        if not self._stop_reason:
                            self._stop_reason = "filter_reached"
                        self._stop_event.set()
                    return False
                below_ocr_streak = 0
                if len(artifacts) >= max_artifacts:
                    return False
                if not allow_duplicate_fp and parsed.fingerprint in seen_fps:
                    diag["dupDropped"] += 1
                    note_reject("duplicate", art)
                    return False
                seen_fps.add(parsed.fingerprint)
                idx = len(artifacts)
                artifacts.append(art)
                if parsed.warnings:
                    warning_count += 1
                meta = {
                    "confidence": parsed.confidence,
                    "warnings": parsed.warnings,
                    "thumbnailBase64": thumb,
                }
                meta_by_index[idx] = meta
                count_now = len(artifacts)
                warn_now = warning_count
                cap_now = captured_count

            speed = count_now / max(0.2, time.monotonic() - t0)
            emit(
                "progress",
                {
                    "artifactIndex": idx,
                    "scannedCount": count_now,
                    "warningCount": warn_now,
                    "message": (
                        f"已识别 #{count_now}"
                        + (f" / 队列采帧 {cap_now}" if cap_now > count_now else "")
                        + f" ({speed:.1f} 件/秒): {art['setKey']} +{art['level']}"
                    ),
                    "lastArtifact": art,
                    "lastMeta": meta,
                },
            )
            return True

        monitor = EmergencyStopMonitor(
            self._stop_event,
            target_hwnd=hwnd,
            watch_mouse=(mode == "auto_scroll"),
            watch_focus=(mode == "auto_scroll"),
        )

        try:
            if mode == "manual_watch":
                if hasattr(self.ocr, "_ensure_loaded"):
                    try:
                        self.ocr._ensure_loaded()
                    except Exception:
                        pass
                monitor.start()
                last_submitted_sig: np.ndarray | None = None
                # Current run of consecutive samples showing the same card (icon row ignored).
                run_sig: np.ndarray | None = None
                run_card: np.ndarray | None = None
                run_len = 0
                run_t0 = 0.0
                run_submitted = False
                live_layout: tuple[int, int, CardLayout] | None = None
                last_locate_ts = float("-inf")
                locate_size: tuple[int, int] | None = None
                occluded_notified = False
                pending_futures: list[Future[None]] = []
                ocr_workers = self.ocr.recommended_workers

                def _process_watch_card(payload: np.ndarray) -> None:
                    card_img = payload if payload.ndim == 3 else cv2.imdecode(payload, cv2.IMREAD_COLOR)
                    if card_img is None:
                        return
                    parsed, thumb, _ = self.scan_card_image(
                        card_img, language=language, fast_compact=True
                    )
                    if parsed.artifact.get("substats"):
                        record_parsed(parsed, thumb)
                    else:
                        with state_lock:
                            diag["ocrEmpty"] += 1
                            note_reject("ocr_empty", parsed.artifact)

                def _submit_watch_run() -> None:
                    """Queues the current run's newest frame for OCR, once. A card seen in one sample
                    only is a mid-switch frame (one artifact's header over the next one's substats);
                    the newest frame has the lock / astral icons past their fade-in."""
                    nonlocal last_submitted_sig, captured_count, run_submitted
                    if run_submitted or run_card is None or run_sig is None:
                        return
                    if run_len < 2:
                        with state_lock:
                            diag["unsettledDropped"] += 1
                        return
                    run_submitted = True
                    if _live_text_similar(run_sig, last_submitted_sig):
                        return
                    last_submitted_sig = run_sig
                    if min_rarity > 1 and detect_rarity_from_card(run_card) < min_rarity:
                        with state_lock:
                            diag["rarityPrefiltered"] += 1
                        return
                    with state_lock:
                        captured_count += 1
                        diag["cardsChanged"] += 1
                    # Never block the capture loop on OCR: a stalled loop misses cards.
                    pending_futures[:] = [f for f in pending_futures if not f.done()]
                    payload = run_card
                    if len(pending_futures) >= LIVE_BACKLOG_COMPRESS:
                        ok_png, buf = cv2.imencode(".png", run_card, [cv2.IMWRITE_PNG_COMPRESSION, 1])
                        if ok_png:
                            payload = buf
                    pending_futures.append(pool.submit(_process_watch_card, payload))

                def _locate_live_card(cw: int, ch: int) -> CardLayout | None:
                    # Detection works on client-sized frames but only looks at the right side.
                    x0 = int(cw * 0.5)
                    right = capturer.capture_client_subrect(
                        hwnd, x0, 0, cw - x0, ch, require_foreground=False
                    )
                    if right is None or is_frame_blank(right):
                        return None
                    full = np.zeros((ch, cw, 3), dtype=np.uint8)
                    full[: right.shape[0], x0 : x0 + right.shape[1]] = right
                    return detect_artifact_card_layout(full)

                def _capture_live_card(cw: int, ch: int) -> np.ndarray | None:
                    nonlocal live_layout, last_locate_ts, locate_size
                    now = time.monotonic()
                    # Retry sooner while unlocated (inventory not open yet), but never every sample.
                    interval = LIVE_RELOCATE_SEC if live_layout is not None else LIVE_RELOCATE_RETRY_SEC
                    if locate_size != (cw, ch) or now - last_locate_ts >= interval:
                        last_locate_ts = now
                        locate_size = (cw, ch)
                        detected = _locate_live_card(cw, ch)
                        same_size = live_layout is not None and live_layout[:2] == (cw, ch)
                        if detected is not None:
                            prev = live_layout[2] if same_size and live_layout is not None else None
                            live_layout = (cw, ch, merge_card_layouts(prev, detected))
                        elif not same_size:
                            live_layout = None
                    if live_layout is None:
                        # Not on the artifact screen yet (or unrecognised): canonical KB/M card.
                        r = compute_artifact_rois(cw, ch)["card"]
                        return capturer.capture_client_subrect(
                            hwnd, r.x, r.y, r.w, r.h, require_foreground=False
                        )
                    layout = live_layout[2]
                    box = _layout_bounds(layout)
                    region = capturer.capture_client_subrect(
                        hwnd, box.x, box.y, box.w, box.h, require_foreground=False
                    )
                    if region is None or region.shape[:2] != (box.h, box.w):
                        return region
                    return crop_artifact_card(region, _shift_layout(layout, -box.x, -box.y))

                emit(
                    "progress",
                    {
                        "scannedCount": 0,
                        "warningCount": 0,
                        "message": "高速实时抓帧已开启：请切到《原神》圣遗物背包点击或用手柄连按切换，按 F9 / Esc 或点悬浮条停止",
                    },
                )
                prev_switch_interval = sys.getswitchinterval()
                sys.setswitchinterval(LIVE_GIL_SWITCH_INTERVAL)
                try:
                    with FastScreenCapturer() as capturer, ThreadPoolExecutor(
                        max_workers=ocr_workers, thread_name_prefix="giao-watch-ocr"
                    ) as pool:
                        last_activity_ts = time.monotonic()
                        while not self._stop_event.is_set() and len(artifacts) < max_artifacts:
                            if (
                                idle_timeout_sec > 0
                                and len(artifacts) > 0
                                and (time.monotonic() - last_activity_ts) >= idle_timeout_sec
                            ):
                                if not self._stop_reason:
                                    self._stop_reason = "idle_timeout"
                                self._stop_event.set()
                                break
                            if not is_window_foreground(hwnd):
                                if not occluded_notified:
                                    occluded_notified = True
                                    emit(
                                        "progress",
                                        {
                                            "scannedCount": len(artifacts),
                                            "warningCount": warning_count,
                                            "message": "等待切至《原神》窗口前台（DX11 画面后台无法直接抓取，请点进原神窗口）...",
                                        },
                                    )
                                self._interruptible_sleep(0.20)
                                continue

                            _, _, cw, ch = get_window_client_rect(hwnd)
                            card = _capture_live_card(cw, ch)
                            if card is None or is_frame_blank(card):
                                if not occluded_notified:
                                    occluded_notified = True
                                    emit(
                                        "progress",
                                        {
                                            "scannedCount": len(artifacts),
                                            "warningCount": warning_count,
                                            "message": "等待游戏画面就绪...",
                                        },
                                    )
                                self._interruptible_sleep(0.20)
                                continue

                            occluded_notified = False
                            sig = _live_text_signature(card)
                            if run_sig is not None and _live_text_similar(sig, run_sig):
                                # Same card still shown: keep its newest frame; once it has held
                                # long enough for the icon fade-in, recognise it without waiting
                                # for the next card.
                                run_len += 1
                                run_card = card
                                if run_len == 2:
                                    last_activity_ts = time.monotonic()
                                if time.monotonic() - run_t0 >= LIVE_SETTLE_SEC:
                                    _submit_watch_run()
                            else:
                                after_settled = run_len >= 2
                                _submit_watch_run()
                                run_sig, run_card, run_len = sig, card, 1
                                run_t0, run_submitted = time.monotonic(), False
                                # Confirm a new card right away: during a fast flick it may be on
                                # screen for only a few samples' worth of time. (Only right after a
                                # settled card, so an ever-changing screen cannot spin the loop.)
                                if after_settled:
                                    continue
                            self._interruptible_sleep(LIVE_SAMPLE_SLEEP_SEC)

                        if len(artifacts) < max_artifacts:
                            _submit_watch_run()

                        for fut in [f for f in pending_futures if not f.done()]:
                            try:
                                fut.result(timeout=20.0)
                            except Exception:
                                pass
                finally:
                    sys.setswitchinterval(prev_switch_interval)
            else:
                # High-speed Producer-Consumer Pipeline + Per-Page Visual Grid Detection + 2-Notch Calibration
                emit(
                    "progress",
                    {
                        "scannedCount": 0,
                        "warningCount": 0,
                        "message": "正在置顶《原神》并启动零漂移视觉寻格扫描（按 F9 / Esc 或晃动鼠标随时毫秒急停）...",
                    },
                )
                if not self._interruptible_sleep(0.22):
                    fg_ok, _, fg_title = focus_window(hwnd, timeout_sec=1.2)
                    if not fg_ok:
                        emit(
                            "error",
                            {
                                "message": (
                                    f"安全中止：未能将《原神》切到前台（当前前台：{fg_title or '未知'}），"
                                    "未执行任何点击操作。请用「启动GIAO(管理员-自动扫描).bat」并确认原神处于窗口化或无边框窗口模式。"
                                )
                            },
                        )
                        return

                    # Pre-warm OCR engine before starting watchdog so model init cannot stall cell #12.
                    if hasattr(self.ocr, "_ensure_loaded"):
                        try:
                            self.ocr._ensure_loaded()
                        except Exception:
                            pass

                    if not self._interruptible_sleep(0.16):
                        monitor.start()

                    # Resolve window client geometry once and build ROIs
                    _, _, cw, ch = get_window_client_rect(hwnd)
                    rois = compute_artifact_rois(cw, ch)
                    grid = rois["grid"]
                    card_rect = rois["card"]

                    pending_futures = []
                    ocr_workers = self.ocr.recommended_workers
                    fast_test_mode = scroll_delay_ms < 80
                    max_wait_sec = (
                        max(0.02, scroll_delay_ms / 1000.0)
                        if fast_test_mode
                        else max(0.24, min(0.38, scroll_delay_ms / 1000.0))
                    )
                    base_hold_ms = 20 if fast_test_mode else 35
                    base_settle_ms = 10 if fast_test_mode else 28
                    settle_cfg = (
                        {"initial_sleep": 0.02, "poll_interval": 0.01, "max_wait": 0.10}
                        if fast_test_mode
                        else {"initial_sleep": 0.16, "poll_interval": 0.04, "max_wait": 0.80}
                    )

                    def _process_card_async(
                        card_img: np.ndarray, allow_duplicate_fp: bool = False
                    ) -> None:
                        parsed, thumb, _ = self.scan_card_image(
                            card_img, language=language, fast_compact=True
                        )
                        if parsed.artifact.get("substats"):
                            record_parsed(parsed, thumb, allow_duplicate_fp=allow_duplicate_fp)
                        else:
                            with state_lock:
                                diag["ocrEmpty"] += 1

                    def _prune_futures(max_in_flight: int = 40) -> None:
                        pending_futures[:] = [f for f in pending_futures if not f.done()]
                        while len(pending_futures) >= max_in_flight:
                            if self._stop_event.is_set():
                                break
                            time.sleep(0.015)
                            pending_futures[:] = [f for f in pending_futures if not f.done()]

                    with FastScreenCapturer() as capturer, ThreadPoolExecutor(
                        max_workers=ocr_workers, thread_name_prefix="giao-ocr"
                    ) as pool:
                        def _click_and_capture_card(
                            cx: int,
                            cy: int,
                            prev_live_sig: tuple[np.ndarray, np.ndarray] | None,
                        ) -> tuple[np.ndarray | None, tuple[np.ndarray, np.ndarray] | None, bool]:
                            monitor.begin_programmatic_move()
                            try:
                                send_client_click(
                                    hwnd,
                                    cx,
                                    cy,
                                    hold_ms=base_hold_ms,
                                    settle_ms=base_settle_ms,
                                )
                            finally:
                                monitor.end_programmatic_move(grace_sec=0.14)

                            card_img: np.ndarray | None = None
                            live_sig: tuple[np.ndarray, np.ndarray] | None = None
                            wait_deadline = time.monotonic() + max_wait_sec
                            changed = False

                            if self._interruptible_sleep(0.015 if fast_test_mode else 0.035):
                                return None, None, False

                            while not self._stop_event.is_set():
                                card_img = capturer.capture_client_subrect(
                                    hwnd,
                                    card_rect.x,
                                    card_rect.y,
                                    card_rect.w,
                                    card_rect.h,
                                    require_foreground=True,
                                )
                                live_sig = _live_card_signature(card_img)
                                if prev_live_sig is None or not _live_cards_similar(
                                    live_sig, prev_live_sig
                                ):
                                    changed = True
                                    break
                                if time.monotonic() >= wait_deadline:
                                    break
                                if self._interruptible_sleep(0.015):
                                    break

                            # 3-tier offset retry if Unity swallowed the click (e.g. pointer enter missed)
                            if (
                                not changed
                                and prev_live_sig is not None
                                and not self._stop_event.is_set()
                            ):
                                retry_offsets = [
                                    (max(grid.y + 4, cy - 6), 45, 35),
                                    (min(grid.y + grid.h - 4, cy + 6), 50, 40),
                                ]
                                for ry_try, r_hold, r_settle in retry_offsets:
                                    if changed or self._stop_event.is_set():
                                        break
                                    monitor.begin_programmatic_move()
                                    try:
                                        send_client_click(
                                            hwnd,
                                            cx,
                                            ry_try,
                                            hold_ms=20 if fast_test_mode else r_hold,
                                            settle_ms=10 if fast_test_mode else r_settle,
                                        )
                                    finally:
                                        monitor.end_programmatic_move(grace_sec=0.08)
                                    retry_deadline = time.monotonic() + min(0.22, max_wait_sec)
                                    while not self._stop_event.is_set():
                                        card_img = capturer.capture_client_subrect(
                                            hwnd,
                                            card_rect.x,
                                            card_rect.y,
                                            card_rect.w,
                                            card_rect.h,
                                            require_foreground=True,
                                        )
                                        live_sig = _live_card_signature(card_img)
                                        if not _live_cards_similar(live_sig, prev_live_sig):
                                            changed = True
                                            break
                                        if time.monotonic() >= retry_deadline:
                                            break
                                        if self._interruptible_sleep(0.015):
                                            break

                            if self._stop_event.is_set() or card_img is None:
                                return None, None, False

                            if changed and prev_live_sig is not None:
                                if self._interruptible_sleep(0.012 if fast_test_mode else 0.025):
                                    return None, None, False
                                card_img = capturer.capture_client_subrect(
                                    hwnd,
                                    card_rect.x,
                                    card_rect.y,
                                    card_rect.w,
                                    card_rect.h,
                                    require_foreground=True,
                                )
                                live_sig = _live_card_signature(card_img)

                            return card_img, live_sig, changed

                        curr_grid = capturer.capture_client_subrect(
                            hwnd, grid.x, grid.y, grid.w, grid.h, require_foreground=True
                        )
                        if is_frame_blank(curr_grid):
                            emit(
                                "error",
                                {
                                    "message": "抓到黑屏帧，已安全停止：请确认《原神》为窗口化或无边框窗口模式。"
                                },
                            )
                            return

                        curr_visual: VisualGrid = detect_visual_artifact_grid(curr_grid, grid)
                        cached_col_xs: list[int] | None = (
                            list(curr_visual.col_click_xs)
                            if (curr_visual.detected and len(curr_visual.col_click_xs) == 8)
                            else None
                        )
                        active_rows_cells: list[list[tuple[int, int]]] | None = (
                            list(curr_visual.rows_cells) if curr_visual.detected else None
                        )
                        row_y_centers = (
                            list(curr_visual.row_click_ys)
                            if curr_visual.detected
                            else compute_grid_row_y_centers(grid, rows=4)
                        )
                        active_row_seqs: list[int] = list(
                            range(
                                len(active_rows_cells)
                                if active_rows_cells is not None
                                else len(row_y_centers)
                            )
                        )
                        last_card_sig: tuple[np.ndarray, np.ndarray] | None = None
                        row_anchors: dict[int, dict[int, tuple[np.ndarray, np.ndarray]]] = {}
                        last_scanned_seq = -1
                        prev_top_seq = 0
                        scroll_notches = -9  # Calibrated live via 2-notch probe on first scroll
                        wheel_calibrated = False
                        page_num = 0
                        page_strictly_new = True
                        hit_empty_end = False
                        below_fg_streak = 0

                        def _probe_and_identify_top_seq(
                            vis_grid: VisualGrid,
                        ) -> tuple[int | None, tuple[np.ndarray, np.ndarray] | None]:
                            nonlocal last_card_sig
                            if not vis_grid.detected or not vis_grid.rows_cells or not row_anchors:
                                return None, last_card_sig
                            probe_rows = [0] + ([1] if len(vis_grid.rows_cells) > 1 else [])
                            for probe_r in probe_rows:
                                row_pts = vis_grid.rows_cells[probe_r]
                                if not row_pts:
                                    continue
                                cx0, cy0 = row_pts[0]
                                card0, sig0, _ = _click_and_capture_card(cx0, cy0, last_card_sig)
                                diag["anchorProbes"] += 1
                                if sig0 is None or card0 is None:
                                    continue
                                last_card_sig = sig0
                                cand_0 = [
                                    (seq, _live_card_diff(sig0, cols_map[0]))
                                    for seq, cols_map in row_anchors.items()
                                    if 0 in cols_map and _live_card_diff(sig0, cols_map[0]) < 0.004
                                ]
                                cand_0.sort(key=lambda item: item[1])
                                if len(cand_0) == 1:
                                    return cand_0[0][0] - probe_r, last_card_sig
                                if len(cand_0) > 1 and len(row_pts) >= 2:
                                    cx1, cy1 = row_pts[1]
                                    card1, sig1, _ = _click_and_capture_card(cx1, cy1, last_card_sig)
                                    diag["anchorProbes"] += 1
                                    if sig1 is not None and card1 is not None:
                                        last_card_sig = sig1
                                        best_pair: tuple[int, float] | None = None
                                        for seq, d0 in cand_0:
                                            cols_map = row_anchors.get(seq, {})
                                            if 1 in cols_map:
                                                d1 = _live_card_diff(sig1, cols_map[1])
                                                if d1 < 0.004:
                                                    score = d0 + d1
                                                    if best_pair is None or score < best_pair[1]:
                                                        best_pair = (seq, score)
                                        if best_pair is not None:
                                            return best_pair[0] - probe_r, last_card_sig
                                    return cand_0[0][0] - probe_r, last_card_sig
                                if len(cand_0) == 0 and len(row_pts) >= 2:
                                    cx1, cy1 = row_pts[1]
                                    card1, sig1, _ = _click_and_capture_card(cx1, cy1, last_card_sig)
                                    diag["anchorProbes"] += 1
                                    if sig1 is not None and card1 is not None:
                                        last_card_sig = sig1
                                        cand_1 = [
                                            (seq, _live_card_diff(sig1, cols_map[1]))
                                            for seq, cols_map in row_anchors.items()
                                            if 1 in cols_map and _live_card_diff(sig1, cols_map[1]) < 0.004
                                        ]
                                        cand_1.sort(key=lambda item: item[1])
                                        if cand_1:
                                            return cand_1[0][0] - probe_r, last_card_sig
                            return None, last_card_sig

                        while not self._stop_event.is_set() and captured_count < max_artifacts:
                            if not is_window_foreground(hwnd):
                                monitor.stop_reason = monitor.stop_reason or "focus_lost"
                                self._stop_event.set()
                                break

                            if active_rows_cells is not None:
                                rows_to_scan_pts = list(active_rows_cells)
                                last_clicked_y = (
                                    active_rows_cells[-1][0][1]
                                    if (active_rows_cells and active_rows_cells[-1])
                                    else (row_y_centers[-1] if row_y_centers else None)
                                )
                            else:
                                all_pts = compute_row_cell_centers(grid, row_y_centers, cols=8)
                                rows_to_scan_pts = [
                                    all_pts[i * 8 : (i + 1) * 8] for i in range(len(row_y_centers))
                                ]
                                last_clicked_y = row_y_centers[-1] if row_y_centers else None

                            if len(active_row_seqs) != len(rows_to_scan_pts):
                                active_row_seqs = [
                                    last_scanned_seq + 1 + i for i in range(len(rows_to_scan_pts))
                                ]

                            diag["pages"] += 1
                            diag["cellsPlanned"] += sum(len(rp) for rp in rows_to_scan_pts)
                            empty_streak = 0

                            for r_idx, row_pts in enumerate(rows_to_scan_pts):
                                if hit_empty_end or self._stop_event.is_set() or captured_count >= max_artifacts:
                                    break
                                r_seq = active_row_seqs[r_idx]
                                for c_idx, (cx, cy) in enumerate(row_pts):
                                    if self._stop_event.is_set() or is_emergency_stop_pressed():
                                        break
                                    if not is_window_foreground(hwnd):
                                        monitor.stop_reason = monitor.stop_reason or "focus_lost"
                                        self._stop_event.set()
                                        break

                                    # Fallback trailing empty check when visual grid wasn't available
                                    if (
                                        active_rows_cells is None
                                        and page_num > 0
                                        and is_grid_cell_empty(curr_grid, grid, cx, cy, cols=8, rows=4)
                                    ):
                                        empty_streak += 1
                                        if empty_streak >= 2:
                                            hit_empty_end = True
                                            break
                                        continue
                                    empty_streak = 0

                                    card_img, card_sig, changed = _click_and_capture_card(
                                        cx, cy, last_card_sig
                                    )
                                    diag["cellsClicked"] += 1
                                    if self._stop_event.is_set() or card_img is None or card_sig is None:
                                        break

                                    if last_card_sig is None or changed:
                                        is_first_card = last_card_sig is None
                                        last_card_sig = card_sig
                                        diag["cardsChanged"] += 1
                                        if c_idx in (0, 1):
                                            row_anchors.setdefault(r_seq, {})[c_idx] = card_sig
                                        if min_rarity > 1 and detect_rarity_from_card(card_img) < min_rarity:
                                            below_fg_streak += 1
                                            if below_fg_streak >= 8:
                                                self._stop_reason = "filter_reached"
                                                self._stop_event.set()
                                                break
                                            continue
                                        below_fg_streak = 0
                                        with state_lock:
                                            captured_count += 1
                                        allow_dup = bool(page_strictly_new and (changed or is_first_card))
                                        pending_futures.append(
                                            pool.submit(_process_card_async, card_img, allow_dup)
                                        )
                                        _prune_futures(max_in_flight=12 if (stop_on_filter and (min_level > 0 or min_rarity > 1)) else 40)
                                    else:
                                        diag["skippedUnchanged"] += 1

                                    if captured_count >= max_artifacts:
                                        break

                                if not self._stop_event.is_set() and not hit_empty_end:
                                    last_scanned_seq = max(last_scanned_seq, r_seq)

                            # Prune old row anchors (>12 rows behind frontier)
                            stale_seqs = [s for s in row_anchors if s < last_scanned_seq - 12]
                            for s in stale_seqs:
                                del row_anchors[s]

                            if (
                                not hit_empty_end
                                and curr_visual.detected
                                and rows_to_scan_pts
                                and 0 < len(rows_to_scan_pts[-1]) < 8
                            ):
                                hit_empty_end = True

                            if hit_empty_end or self._stop_event.is_set() or captured_count >= max_artifacts:
                                break

                            if not is_window_foreground(hwnd):
                                monitor.stop_reason = monitor.stop_reason or "focus_lost"
                                self._stop_event.set()
                                break

                            prev_grid = capturer.capture_client_subrect(
                                hwnd, grid.x, grid.y, grid.w, grid.h, require_foreground=True
                            )
                            prev_visual = detect_visual_artifact_grid(
                                prev_grid, grid, cached_col_xs=cached_col_xs
                            )

                            # AdeptiScanner-GI 2-notch probe scroll calibration on the first scroll
                            calibrated_this_scroll = False
                            if prev_visual.detected and not wheel_calibrated:
                                monitor.begin_programmatic_move()
                                try:
                                    send_client_scroll(
                                        hwnd,
                                        grid.x + grid.w // 2,
                                        grid.y + grid.h // 2,
                                        notches=-2,
                                        notch_delay_ms=18,
                                    )
                                finally:
                                    monitor.end_programmatic_move(grace_sec=0.10)
                                probe_grid = self._wait_for_grid_settled(
                                    capturer, hwnd, grid, **settle_cfg
                                )
                                if probe_grid is None:
                                    break
                                probe_visual = detect_visual_artifact_grid(
                                    probe_grid, grid, cached_col_xs=cached_col_xs
                                )
                                delta_px = measure_scroll_shift_px(
                                    prev_grid, probe_grid, prev_visual, probe_visual
                                )
                                wheel_calibrated = True
                                min_sane = 0.06 * prev_visual.row_pitch * 2.0
                                max_sane = 1.25 * prev_visual.row_pitch * 2.0
                                if delta_px > 4.0 and min_sane <= delta_px <= max_sane:
                                    px_per_notch = delta_px / 2.0
                                    target_px = 2.0 * prev_visual.row_pitch
                                    rem_notches = max(
                                        0, min(16, int(round((target_px - delta_px) / px_per_notch)))
                                    )
                                    scroll_notches = -max(
                                        2, min(24, int(round(target_px / px_per_notch)))
                                    )
                                    if rem_notches > 0:
                                        monitor.begin_programmatic_move()
                                        try:
                                            send_client_scroll(
                                                hwnd,
                                                grid.x + grid.w // 2,
                                                grid.y + grid.h // 2,
                                                notches=-rem_notches,
                                                notch_delay_ms=12,
                                            )
                                        finally:
                                            monitor.end_programmatic_move(grace_sec=0.10)
                                        settled_grid = self._wait_for_grid_settled(
                                            capturer, hwnd, grid, **settle_cfg
                                        )
                                        if settled_grid is None:
                                            break
                                        curr_grid = settled_grid
                                    else:
                                        curr_grid = probe_grid
                                    calibrated_this_scroll = True
                                elif delta_px > 4.0:
                                    curr_grid = probe_grid
                                    scroll_notches = -8
                                    calibrated_this_scroll = True

                            if not calibrated_this_scroll:
                                monitor.begin_programmatic_move()
                                try:
                                    send_client_scroll(
                                        hwnd,
                                        grid.x + grid.w // 2,
                                        grid.y + grid.h // 2,
                                        notches=scroll_notches,
                                        notch_delay_ms=15,
                                    )
                                finally:
                                    monitor.end_programmatic_move(grace_sec=0.10)

                                settled_grid = self._wait_for_grid_settled(
                                    capturer, hwnd, grid, **settle_cfg
                                )
                                if settled_grid is None:
                                    break
                                curr_grid = settled_grid

                            curr_visual = detect_visual_artifact_grid(
                                curr_grid, grid, cached_col_xs=cached_col_xs
                            )
                            if curr_visual.detected and len(curr_visual.col_click_xs) == 8:
                                cached_col_xs = list(curr_visual.col_click_xs)

                            shift = estimate_grid_row_shift(
                                prev_grid,
                                curr_grid,
                                grid,
                                rows=4,
                                last_scanned_y=last_clicked_y,
                                prev_visual=prev_visual,
                                curr_visual=curr_visual,
                            )

                            # Case 1: True bottom reached (when card-identity probes aren't available to verify integer-row identical grids)
                            if (
                                not (curr_visual.detected and row_anchors)
                                and shift.reached_end
                                and shift.shift_px == 0.0
                                and shift.match_score >= 0.999
                            ):
                                diag["pageLog"].append({"page": page_num, "mode": "end_unchanged"})
                                break

                            # Case 2: Unambiguous visual anchor (strong BGR full-overlap peak margin)
                            if (
                                not (shift.reached_end and shift.shift_px == 0.0)
                                and shift.anchored
                                and (not curr_visual.detected or shift.peak_margin >= 0.05)
                            ):
                                if curr_visual.detected and not shift.row_y_centers:
                                    # Underscrolled (< 1 new row exposed); try up to 2 downward boost nudges
                                    boost_tries = 0
                                    reached_true_end = False
                                    while (
                                        not shift.row_y_centers
                                        and boost_tries < 2
                                        and not self._stop_event.is_set()
                                    ):
                                        boost_tries += 1
                                        boost_down = -max(2, abs(scroll_notches) // 2)
                                        before_boost = curr_grid
                                        monitor.begin_programmatic_move()
                                        try:
                                            send_client_scroll(
                                                hwnd,
                                                grid.x + grid.w // 2,
                                                grid.y + grid.h // 2,
                                                notches=boost_down,
                                                notch_delay_ms=15,
                                            )
                                        finally:
                                            monitor.end_programmatic_move(grace_sec=0.10)
                                        settled_b = self._wait_for_grid_settled(
                                            capturer, hwnd, grid, **settle_cfg
                                        )
                                        if settled_b is None:
                                            break
                                        curr_grid = settled_b
                                        b_diff = float(
                                            np.mean(
                                                np.abs(
                                                    before_boost.astype(np.int16)
                                                    - curr_grid.astype(np.int16)
                                                )
                                                > 12
                                            )
                                        )
                                        if b_diff < 0.012:
                                            reached_true_end = True
                                            break
                                        curr_visual = detect_visual_artifact_grid(
                                            curr_grid, grid, cached_col_xs=cached_col_xs
                                        )
                                        shift = estimate_grid_row_shift(
                                            prev_grid,
                                            curr_grid,
                                            grid,
                                            rows=4,
                                            last_scanned_y=last_clicked_y,
                                            prev_visual=prev_visual,
                                            curr_visual=curr_visual,
                                        )
                                    if reached_true_end or not shift.row_y_centers:
                                        break
                                    diag["anchorModes"]["underscroll_boosted"] += 1

                                if not shift.row_y_centers:
                                    break
                                if shift.anchored and 0.45 <= shift.shift_rows <= 3.55:
                                    notches_per_row = abs(scroll_notches) / shift.shift_rows
                                    target_n = int(round(2.0 * notches_per_row))
                                    clamped_n = max(
                                        int(round(abs(scroll_notches) * 0.65)),
                                        min(int(round(abs(scroll_notches) * 1.45)), target_n),
                                    )
                                    scroll_notches = -max(2, min(24, clamped_n))
                                row_y_centers = shift.row_y_centers
                                active_rows_cells = shift.new_rows_cells
                                active_row_seqs = [
                                    last_scanned_seq + 1 + i for i in range(len(row_y_centers))
                                ]
                                prev_top_seq = max(0, active_row_seqs[-1] - max(0, len(curr_visual.rows_cells) - 1)) if curr_visual.detected else prev_top_seq + max(1, int(round(shift.shift_rows)))
                                page_strictly_new = True
                                diag["anchorModes"]["visual"] += 1
                                diag["pageLog"].append(
                                    {
                                        "page": page_num,
                                        "mode": "visual",
                                        "shiftRows": shift.shift_rows,
                                        "margin": shift.peak_margin,
                                        "newRows": len(row_y_centers),
                                    }
                                )
                                page_num += 1
                                continue

                            # Case 3: Single-set ambiguous OR unanchored/overscrolled -> Card-Identity Row Anchoring
                            if curr_visual.detected and row_anchors:
                                top_seq, last_card_sig = _probe_and_identify_top_seq(curr_visual)
                                nudge_tries = 0
                                while (
                                    top_seq is None
                                    and nudge_tries < 6
                                    and not self._stop_event.is_set()
                                ):
                                    nudge_tries += 1
                                    nudge_up = max(2, abs(scroll_notches) // 2)
                                    monitor.begin_programmatic_move()
                                    try:
                                        send_client_scroll(
                                            hwnd,
                                            grid.x + grid.w // 2,
                                            grid.y + grid.h // 2,
                                            notches=nudge_up,
                                            notch_delay_ms=15,
                                        )
                                    finally:
                                        monitor.end_programmatic_move(grace_sec=0.10)
                                    settled_nudge = self._wait_for_grid_settled(
                                        capturer, hwnd, grid, **settle_cfg
                                    )
                                    if settled_nudge is None:
                                        break
                                    curr_grid = settled_nudge
                                    curr_visual = detect_visual_artifact_grid(
                                        curr_grid, grid, cached_col_xs=cached_col_xs
                                    )
                                    if curr_visual.detected and len(curr_visual.col_click_xs) == 8:
                                        cached_col_xs = list(curr_visual.col_click_xs)
                                    top_seq, last_card_sig = _probe_and_identify_top_seq(curr_visual)

                                if nudge_tries > 0:
                                    scroll_notches = -max(
                                        2, int(round(abs(scroll_notches) * 0.70))
                                    )
                                    if top_seq is not None:
                                        diag["anchorModes"]["nudge_up_recovered"] += 1

                                boost_tries = 0
                                reached_true_bottom = False
                                new_idxs: list[int] = []
                                while top_seq is not None and not self._stop_event.is_set():
                                    new_idxs = [
                                        k
                                        for k in range(len(curr_visual.rows_cells))
                                        if (top_seq + k) > last_scanned_seq
                                    ]
                                    if new_idxs or boost_tries >= 2:
                                        break
                                    boost_tries += 1
                                    before_boost = curr_grid
                                    boost_down = -max(2, abs(scroll_notches) // 2)
                                    monitor.begin_programmatic_move()
                                    try:
                                        send_client_scroll(
                                            hwnd,
                                            grid.x + grid.w // 2,
                                            grid.y + grid.h // 2,
                                            notches=boost_down,
                                            notch_delay_ms=15,
                                        )
                                    finally:
                                        monitor.end_programmatic_move(grace_sec=0.10)
                                    settled_b = self._wait_for_grid_settled(
                                        capturer, hwnd, grid, **settle_cfg
                                    )
                                    if settled_b is None:
                                        break
                                    curr_grid = settled_b
                                    b_diff = float(
                                        np.mean(
                                            np.abs(
                                                before_boost.astype(np.int16)
                                                - curr_grid.astype(np.int16)
                                            )
                                            > 12
                                        )
                                    )
                                    prev_boost_top_seq = top_seq
                                    curr_visual = detect_visual_artifact_grid(
                                        curr_grid, grid, cached_col_xs=cached_col_xs
                                    )
                                    top_seq, last_card_sig = _probe_and_identify_top_seq(curr_visual)
                                    if b_diff < 0.012 and top_seq == prev_boost_top_seq:
                                        reached_true_bottom = True
                                        break
                                    # If boost pushed past overlap, nudge up briefly to re-lock
                                    boost_nudge = 0
                                    while (
                                        top_seq is None
                                        and boost_nudge < 3
                                        and not self._stop_event.is_set()
                                    ):
                                        boost_nudge += 1
                                        monitor.begin_programmatic_move()
                                        try:
                                            send_client_scroll(
                                                hwnd,
                                                grid.x + grid.w // 2,
                                                grid.y + grid.h // 2,
                                                notches=max(2, abs(boost_down) // 2),
                                                notch_delay_ms=15,
                                            )
                                        finally:
                                            monitor.end_programmatic_move(grace_sec=0.10)
                                        settled_bn = self._wait_for_grid_settled(
                                            capturer, hwnd, grid, **settle_cfg
                                        )
                                        if settled_bn is None:
                                            break
                                        curr_grid = settled_bn
                                        curr_visual = detect_visual_artifact_grid(
                                            curr_grid, grid, cached_col_xs=cached_col_xs
                                        )
                                        top_seq, last_card_sig = _probe_and_identify_top_seq(
                                            curr_visual
                                        )
                                if boost_tries > 0 and new_idxs:
                                    diag["anchorModes"]["underscroll_boosted"] += 1

                                if reached_true_bottom or (top_seq is not None and not new_idxs):
                                    diag["pageLog"].append(
                                        {
                                            "page": page_num,
                                            "mode": "card_identity_end",
                                            "topSeq": top_seq,
                                            "lastScannedSeq": last_scanned_seq,
                                        }
                                    )
                                    break

                                if top_seq is not None and new_idxs:
                                    active_rows_cells = [curr_visual.rows_cells[k] for k in new_idxs]
                                    row_y_centers = [curr_visual.row_click_ys[k] for k in new_idxs]
                                    active_row_seqs = [top_seq + k for k in new_idxs]
                                    actual_shift = top_seq - prev_top_seq
                                    if 1 <= actual_shift <= 3 and nudge_tries == 0 and boost_tries == 0:
                                        notches_per_row = abs(scroll_notches) / float(actual_shift)
                                        target_n = int(round(2.0 * notches_per_row))
                                        clamped_n = max(
                                            int(round(abs(scroll_notches) * 0.65)),
                                            min(int(round(abs(scroll_notches) * 1.45)), target_n),
                                        )
                                        scroll_notches = -max(2, min(24, clamped_n))
                                    prev_top_seq = top_seq
                                    page_strictly_new = True
                                    diag["anchorModes"]["card_identity"] += 1
                                    diag["pageLog"].append(
                                        {
                                            "page": page_num,
                                            "mode": "card_identity",
                                            "topSeq": top_seq,
                                            "newRows": len(new_idxs),
                                            "nudges": nudge_tries,
                                            "boosts": boost_tries,
                                        }
                                    )
                                    page_num += 1
                                    continue

                                # Extreme fallback if 6 upward nudges still failed to re-anchor
                                active_rows_cells = list(curr_visual.rows_cells)
                                row_y_centers = list(curr_visual.row_click_ys)
                                active_row_seqs = [
                                    last_scanned_seq + 1 + i for i in range(len(active_rows_cells))
                                ]
                                page_strictly_new = False
                                diag["anchorModes"]["fallback"] += 1
                                diag["pageLog"].append({"page": page_num, "mode": "fallback_visual"})
                                page_num += 1
                                continue

                            # Case 4: Non-visual geometric unanchored nudge-up fallback
                            nudge_tries = 0
                            while (
                                not shift.anchored
                                and not shift.reached_end
                                and nudge_tries < 4
                                and not self._stop_event.is_set()
                            ):
                                nudge_tries += 1
                                nudge_up = max(3, abs(scroll_notches) // 3)
                                monitor.begin_programmatic_move()
                                try:
                                    send_client_scroll(
                                        hwnd,
                                        grid.x + grid.w // 2,
                                        grid.y + grid.h // 2,
                                        notches=nudge_up,
                                        notch_delay_ms=15,
                                    )
                                finally:
                                    monitor.end_programmatic_move(grace_sec=0.10)
                                settled_nudge = self._wait_for_grid_settled(
                                    capturer, hwnd, grid, **settle_cfg
                                )
                                if settled_nudge is None:
                                    break
                                curr_grid = settled_nudge
                                curr_visual = detect_visual_artifact_grid(
                                    curr_grid, grid, cached_col_xs=cached_col_xs
                                )
                                shift = estimate_grid_row_shift(
                                    prev_grid,
                                    curr_grid,
                                    grid,
                                    rows=4,
                                    last_scanned_y=last_clicked_y,
                                    prev_visual=prev_visual,
                                    curr_visual=curr_visual,
                                )

                            if nudge_tries > 0:
                                scroll_notches = -max(3, int(round(abs(scroll_notches) * 0.70)))

                            if shift.reached_end or not shift.row_y_centers:
                                break

                            if shift.anchored and 0.45 <= shift.shift_rows <= 3.55:
                                notches_per_row = abs(scroll_notches) / shift.shift_rows
                                target_notches = int(round(2.0 * notches_per_row))
                                scroll_notches = -max(2, min(24, target_notches))

                            row_y_centers = shift.row_y_centers
                            active_rows_cells = shift.new_rows_cells
                            active_row_seqs = [
                                last_scanned_seq + 1 + i for i in range(len(row_y_centers))
                            ]
                            page_strictly_new = bool(shift.anchored)
                            diag["anchorModes"]["visual" if shift.anchored else "fallback"] += 1
                            page_num += 1

                        monitor.stop()
                        interrupted_now = bool(
                            monitor.stop_reason or self._stop_reason or self._stop_event.is_set()
                        )
                        remaining_jobs = [f for f in pending_futures if not f.done()]
                        if remaining_jobs:
                            if interrupted_now:
                                _, not_done = wait_futures(remaining_jobs, timeout=2.5)
                                for fut in not_done:
                                    fut.cancel()
                            else:
                                emit(
                                    "progress",
                                    {
                                        "scannedCount": len(artifacts),
                                        "warningCount": warning_count,
                                        "message": f"前台采集已完成，正在并行解析最后 {len(remaining_jobs)} 张卡片...",
                                    },
                                )
                                for fut in remaining_jobs:
                                    try:
                                        fut.result(timeout=15.0)
                                    except Exception:
                                        pass
                        if interrupted_now:
                            pool.shutdown(wait=False, cancel_futures=True)

            stop_reason = (
                monitor.stop_reason
                or self._stop_reason
                or ("user_stop" if self._stop_event.is_set() else "done")
            )
            elapsed_sec = round(time.monotonic() - t0, 2)
            diag["parsedKept"] = len(artifacts)
            diag["stopReason"] = stop_reason
            diag["elapsedSec"] = elapsed_sec
            if monitor.mouse_stop_detail is not None:
                diag["mouseStopDetail"] = monitor.mouse_stop_detail
            try:
                diag_base = (
                    Path(sys.executable).resolve().parent
                    if getattr(sys, "frozen", False)
                    else Path(__file__).resolve().parents[2]
                )
                diag_path = diag_base / "last_scan_diag.json"
                diag_path.write_text(json.dumps(diag, ensure_ascii=False, indent=2), encoding="utf-8")
            except Exception:
                pass
            emit(
                "completed",
                {
                    "artifacts": artifacts,
                    "scanMetaByIndex": meta_by_index,
                    "elapsedSec": elapsed_sec,
                    "stopReason": stop_reason,
                    "stopLabel": STOP_REASON_LABELS.get(stop_reason, stop_reason),
                    "interrupted": stop_reason not in ("done", "filter_reached"),
                    "diagnostics": diag,
                },
            )
        except ForegroundMismatchError as exc:
            stop_reason = monitor.stop_reason or "focus_lost"
            diag["parsedKept"] = len(artifacts)
            diag["stopReason"] = stop_reason
            diag["elapsedSec"] = round(time.monotonic() - t0, 2)
            if artifacts:
                emit(
                    "completed",
                    {
                        "artifacts": artifacts,
                        "scanMetaByIndex": meta_by_index,
                        "elapsedSec": round(time.monotonic() - t0, 2),
                        "stopReason": stop_reason,
                        "stopLabel": f"{STOP_REASON_LABELS.get(stop_reason, stop_reason)}（已保留 {len(artifacts)} 件）",
                        "interrupted": True,
                        "diagnostics": diag,
                    },
                )
            else:
                emit("error", {"message": f"扫描安全中止：{exc}"})
        except Exception as exc:
            if artifacts:
                emit("completed", {
                    "artifacts": artifacts, "scanMetaByIndex": meta_by_index,
                    "elapsedSec": round(time.monotonic() - t0, 2),
                    "stopReason": "scan_error", "stopLabel": f"扫描异常：{exc}（已保留 {len(artifacts)} 件）",
                    "interrupted": True, "diagnostics": diag,
                })
            else:
                emit("error", {"message": f"扫描异常: {exc}"})
        finally:
            monitor.stop()
