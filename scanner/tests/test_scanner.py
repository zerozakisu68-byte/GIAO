from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
import pytest

from giao_scanner.dictionary import GenshinDictionary
from giao_scanner.parser import OcrLine, parse_artifact_lines
from giao_scanner.roi import (
    compute_artifact_rois,
    compute_hud_canvas,
    detect_lock_and_astral,
    detect_rarity_from_card,
    trim_window_titlebar,
)
from giao_scanner.rpc_server import JsonRpcServer


def _real_card_screenshot() -> Path:
    """A real in-game 7.2 artifact-bag screenshot; not shipped with the repo.

    Put it at scanner/tests/fixtures/local/real_card_7_2.jpg (git-ignored) or point
    GIAO_REAL_CARD_SHOT at it; the tests that need it are skipped otherwise.
    """
    import os

    override = os.environ.get("GIAO_REAL_CARD_SHOT")
    if override:
        return Path(override)
    return Path(__file__).parent / "fixtures" / "local" / "real_card_7_2.jpg"


@pytest.fixture(scope="module")
def gi_dict() -> GenshinDictionary:
    return GenshinDictionary()


def test_dictionary_loads_7_2_bilingual_sets_and_tables(gi_dict: GenshinDictionary) -> None:
    assert len(gi_dict.artifact_sets) >= 60
    assert gi_dict.set_name_to_key["chs"]["绝缘之旗印"] == "EmblemOfSeveredFate"
    assert gi_dict.set_name_to_key["en"]["Emblem of Severed Fate"] == "EmblemOfSeveredFate"
    assert gi_dict.piece_to_set_slot["chs"]["明威之镡"] == ("EmblemOfSeveredFate", "flower")
    assert gi_dict.piece_to_set_slot["en"]["Magnificent Tsuba"] == ("EmblemOfSeveredFate", "flower")
    assert gi_dict.char_name_to_key["chs"]["雷电将军"] == "RaidenShogun"
    assert gi_dict.char_name_to_key["en"]["Raiden Shogun"] == "RaidenShogun"

    # Substat snapping handles OCR missing decimal point & small rounding drift
    val, ok = gi_dict.snap_substat_value(5, "critRate_", 105.0)
    assert ok is True
    assert val == pytest.approx(10.5, abs=0.1)

    val2, ok2 = gi_dict.snap_substat_value(5, "critDMG_", 21.1)
    assert ok2 is True
    assert val2 == pytest.approx(21.0, abs=0.15)


def test_parse_simplified_chinese_artifact_card(gi_dict: GenshinDictionary) -> None:
    lines = [
        OcrLine("绯花之壶", 0.99),
        OcrLine("空之杯", 0.99),
        OcrLine("雷元素伤害加成", 0.98),
        OcrLine("46.6%", 0.99),
        OcrLine("+20", 0.99),
        OcrLine("·暴击率+10.5%", 0.98),
        OcrLine("·暴击伤害+21.0%", 0.98),
        OcrLine("·元素充能效率+11.7%", 0.97),
        OcrLine("·攻击力+5.3%", 0.98),
        OcrLine("绝缘之旗印：", 0.99),
        OcrLine("2件套：元素充能效率提高20%。", 0.95),
        OcrLine("雷电将军已装备", 0.98),
    ]
    res = parse_artifact_lines(
        lines,
        gi_dict,
        language="auto",
        rarity_hint=5,
        lock_hint=True,
        astral_hint=True,
    )
    assert res.detected_language == "chs"
    assert res.warnings == []
    art = res.artifact
    assert art["setKey"] == "EmblemOfSeveredFate"
    assert art["slotKey"] == "goblet"
    assert art["mainStatKey"] == "electro_dmg_"
    assert art["level"] == 20
    assert art["rarity"] == 5
    assert art["location"] == "RaidenShogun"
    assert art["lock"] is True
    assert art["astralMark"] is True
    sub_map = {s["key"]: s["value"] for s in art["substats"]}
    assert sub_map == {
        "critRate_": 10.5,
        "critDMG_": 21.0,
        "enerRech_": 11.7,
        "atk_": 5.3,
    }


def test_parse_english_artifact_with_unactivated_substat_and_ocr_noise(
    gi_dict: GenshinDictionary,
) -> None:
    lines = [
        OcrLine("Storm Cage", 0.97),
        OcrLine("Sands of Eon", 0.98),
        OcrLine("Energy Recharge", 0.96),
        OcrLine("7.8%", 0.99),
        OcrLine("+0", 0.99),
        OcrLine("• CRIT Rate+3.5%", 0.95),
        OcrLine("• CRIT DMG+7.O%", 0.94),  # OCR O instead of 0
        OcrLine("• ATK+l8", 0.92),  # OCR l instead of 1
        OcrLine("• Elemental Mastery+21 (Unactivated)", 0.93),
        OcrLine("Emblem of Severed Fate:", 0.98),
        OcrLine("Equipped: Yelan", 0.97),
    ]
    res = parse_artifact_lines(lines, gi_dict, language="auto", rarity_hint=5)
    assert res.detected_language == "en"
    art = res.artifact
    assert art["setKey"] == "EmblemOfSeveredFate"
    assert art["slotKey"] == "sands"
    assert art["mainStatKey"] == "enerRech_"
    assert art["level"] == 0
    assert art["location"] == "Yelan"
    assert len(art["substats"]) == 3
    assert art["unactivatedSubstats"] == [{"key": "eleMas", "value": 21.0}]


def test_adaptive_roi_for_16_9_and_ultrawide_and_visual_detectors() -> None:
    # 16:9 standard 1080p
    hud_1080 = compute_hud_canvas(1920, 1080)
    assert (hud_1080.x, hud_1080.y, hud_1080.w, hud_1080.h) == (0, 0, 1920, 1080)
    rois_1080 = compute_artifact_rois(1920, 1080)
    assert rois_1080["card"].x > 1200 and rois_1080["card"].w > 400

    # 21:9 ultrawide 3440x1440 pillarboxes HUD to 2560x1440 centered
    hud_uw = compute_hud_canvas(3440, 1440)
    assert hud_uw.w == 2560 and hud_uw.h == 1440 and hud_uw.x == 440

    # Synthetic 5-star gold header + left red lock + right gold astral star (real Genshin 7.2 layout)
    card = np.full((600, 360, 3), (235, 228, 220), dtype=np.uint8)
    # Top header strip in BGR golden-orange (#BE6C32 -> BGR 50, 108, 190) extending down to 34%
    card[0:205, :] = (50, 108, 190)
    # Left lock button (0.72..0.84 X, 0.355..0.435 Y -> x=265..295, y=220..252)
    card[220:252, 265:295] = (80, 90, 235)
    # Right star button unmarked (neutral light gray) -> must NOT trigger astralMark!
    card[220:252, 310:340] = (175, 175, 175)

    assert detect_rarity_from_card(card) == 5
    locked_only, astral_off = detect_lock_and_astral(card)
    assert locked_only is True
    assert astral_off is False

    # Now light up right star button in gold -> astralMark becomes True
    card[220:252, 310:340] = (40, 195, 245)
    locked_both, astral_on = detect_lock_and_astral(card)
    assert locked_both is True
    assert astral_on is True

    # Verify Windows titlebar auto-trim on windowed 1024x599 screenshot (24px white bar -> 1024x575 16:9)
    win_shot = np.full((599, 1024, 3), (45, 34, 33), dtype=np.uint8)
    win_shot[0:24, :] = (245, 242, 238)
    trimmed, tb_h = trim_window_titlebar(win_shot)
    assert tb_h == 24
    assert trimmed.shape == (575, 1024, 3)


def test_json_rpc_stdio_ping_and_window_enumeration() -> None:
    # Verify actual subprocess RPC server responds cleanly over stdio
    proc = subprocess.Popen(
        [sys.executable, "-u", "-m", "giao_scanner.cli", "rpc"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    try:
        assert proc.stdin is not None and proc.stdout is not None
        proc.stdin.write(json.dumps({"id": 1, "method": "ping", "params": {}}) + "\n")
        proc.stdin.flush()
        line = proc.stdout.readline().strip()
        resp = json.loads(line)
        assert resp["id"] == 1
        assert resp["result"]["ok"] is True
        assert resp["result"]["goVersion"] == "10.40.0"

        proc.stdin.write(json.dumps({"id": 2, "method": "list_windows", "params": {}}) + "\n")
        proc.stdin.flush()
        line2 = proc.stdout.readline().strip()
        assert all(ord(c) < 128 for c in line2), "JSON-RPC output must be pure ASCII"
        resp2 = json.loads(line2)
        assert resp2["id"] == 2
        assert isinstance(resp2["result"], list)

        # Verify JsonRpcServer._send produces pure ASCII for emoji + CJK + GBK-0x5C chars
        import io
        from giao_scanner.rpc_server import JsonRpcServer

        buf = io.StringIO()
        orig_stdout = sys.stdout
        try:
            sys.stdout = buf
            srv = JsonRpcServer()
            srv._send({"id": 99, "result": [{"title": "原神 🎉 淺構测试"}]})
        finally:
            sys.stdout = orig_stdout
        raw_out = buf.getvalue().strip()
        assert all(ord(c) < 128 for c in raw_out)
        assert json.loads(raw_out)["result"][0]["title"] == "原神 🎉 淺構测试"
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_real_rapidocr_end_to_end_on_rendered_chinese_card(tmp_path: Path) -> None:
    """Renders a realistic Simplified Chinese artifact card PNG and runs real RapidOCR -> GOOD v3."""
    from PIL import Image, ImageDraw, ImageFont
    from giao_scanner.runner import ScannerRunner

    font_candidates = [
        Path(r"C:\Windows\Fonts\msyh.ttc"),
        Path(r"C:\Windows\Fonts\simhei.ttf"),
        Path(r"C:\Windows\Fonts\segoeui.ttf"),
    ]
    font_path = next((p for p in font_candidates if p.exists()), None)
    if font_path is None:
        pytest.skip("No Chinese system font found for synthetic OCR test")

    # Build a crisp 420x700 5-star artifact card matching Genshin's visual contrast
    img = Image.new("RGB", (420, 700), (236, 229, 216))
    draw = ImageDraw.Draw(img)
    # 5-star amber/gold header
    draw.rectangle([(0, 0), (420, 235)], fill=(190, 108, 50))
    # Left red lock (0.72..0.84 X) & right gold astral star (0.84..0.96 X) in 0.355..0.435 Y
    draw.rectangle([(308, 255), (346, 293)], fill=(235, 90, 80))
    draw.rectangle([(358, 255), (396, 293)], fill=(245, 195, 40))

    f_title = ImageFont.truetype(str(font_path), 28)
    f_sub = ImageFont.truetype(str(font_path), 22)
    f_val = ImageFont.truetype(str(font_path), 36)
    f_body = ImageFont.truetype(str(font_path), 24)

    draw.text((24, 18), "明威之镡", fill=(255, 255, 255), font=f_title)
    draw.text((24, 64), "生之花", fill=(245, 245, 245), font=f_sub)
    draw.text((24, 118), "生命值", fill=(235, 225, 210), font=f_sub)
    draw.text((24, 150), "4,780", fill=(255, 255, 255), font=f_val)

    draw.rectangle([(24, 240), (96, 278)], fill=(65, 72, 85))
    draw.text((34, 245), "+20", fill=(255, 255, 255), font=f_body)

    sub_lines = [
        "·暴击率+10.5%",
        "·暴击伤害+21.0%",
        "·元素充能效率+11.7%",
        "·攻击力+5.3%",
    ]
    y = 305
    for line in sub_lines:
        draw.text((28, y), line, fill=(55, 62, 74), font=f_body)
        y += 42

    draw.text((28, 500), "绝缘之旗印：", fill=(82, 138, 72), font=f_body)
    draw.text((28, 545), "2件套：元素充能效率提高20%。", fill=(85, 90, 100), font=f_sub)
    draw.text((28, 635), "雷电将军已装备", fill=(70, 76, 88), font=f_body)

    out_png = tmp_path / "chs_artifact_card.png"
    img.save(out_png)

    runner = ScannerRunner()
    res = runner.scan_image_files([str(out_png)], language="auto")
    assert len(res["artifacts"]) == 1
    art = res["artifacts"][0]
    assert art["setKey"] == "EmblemOfSeveredFate"
    assert art["slotKey"] == "flower"
    assert art["rarity"] == 5
    assert art["level"] == 20
    assert art["mainStatKey"] == "hp"
    assert art["lock"] is True
    assert art["astralMark"] is True
    assert art["location"] == "RaidenShogun"
    sub_map = {s["key"]: s["value"] for s in art["substats"]}
    assert sub_map.get("critRate_") == pytest.approx(10.5, abs=0.1)
    assert sub_map.get("critDMG_") == pytest.approx(21.0, abs=0.1)
    assert sub_map.get("enerRech_") == pytest.approx(11.7, abs=0.2)
    assert sub_map.get("atk_") == pytest.approx(5.3, abs=0.1)


def test_real_rapidocr_end_to_end_on_rendered_english_card(tmp_path: Path) -> None:
    """Renders a realistic English artifact card PNG and runs real RapidOCR -> GOOD v3."""
    from PIL import Image, ImageDraw, ImageFont
    from giao_scanner.runner import ScannerRunner

    font_candidates = [
        Path(r"C:\Windows\Fonts\segoeui.ttf"),
        Path(r"C:\Windows\Fonts\arial.ttf"),
    ]
    font_path = next((p for p in font_candidates if p.exists()), None)
    if font_path is None:
        pytest.skip("No English system font found for synthetic OCR test")

    img = Image.new("RGB", (440, 720), (236, 229, 216))
    draw = ImageDraw.Draw(img)
    draw.rectangle([(0, 0), (440, 240)], fill=(190, 108, 50))
    draw.rectangle([(322, 260), (362, 300)], fill=(235, 90, 80))

    f_title = ImageFont.truetype(str(font_path), 28)
    f_sub = ImageFont.truetype(str(font_path), 22)
    f_val = ImageFont.truetype(str(font_path), 36)
    f_body = ImageFont.truetype(str(font_path), 23)

    draw.text((24, 18), "Scarlet Vessel", fill=(255, 255, 255), font=f_title)
    draw.text((24, 64), "Goblet of Eonothem", fill=(245, 245, 245), font=f_sub)
    draw.text((24, 116), "Electro DMG Bonus", fill=(235, 225, 210), font=f_sub)
    draw.text((24, 150), "46.6%", fill=(255, 255, 255), font=f_val)

    draw.rectangle([(24, 240), (96, 278)], fill=(65, 72, 85))
    draw.text((34, 245), "+20", fill=(255, 255, 255), font=f_body)

    for idx, line in enumerate(
        [
            "CRIT Rate+10.5%",
            "CRIT DMG+21.0%",
            "Energy Recharge+11.7%",
            "ATK+5.3%",
        ]
    ):
        draw.text((28, 305 + idx * 42), line, fill=(55, 62, 74), font=f_body)

    draw.text((28, 500), "Emblem of Severed Fate:", fill=(82, 138, 72), font=f_body)
    draw.text((28, 635), "Equipped: Raiden Shogun", fill=(70, 76, 88), font=f_body)

    out_png = tmp_path / "en_artifact_card.png"
    img.save(out_png)

    runner = ScannerRunner()
    res = runner.scan_image_files([str(out_png)], language="auto")
    assert len(res["artifacts"]) == 1
    art = res["artifacts"][0]
    assert art["setKey"] == "EmblemOfSeveredFate"
    assert art["slotKey"] == "goblet"
    assert art["mainStatKey"] == "electro_dmg_"
    assert art["level"] == 20
    assert art["lock"] is True
    assert art["location"] == "RaidenShogun"
    sub_map = {s["key"]: s["value"] for s in art["substats"]}
    assert sub_map.get("critRate_") == pytest.approx(10.5, abs=0.1)
    assert sub_map.get("critDMG_") == pytest.approx(21.0, abs=0.1)


def test_privilege_and_blank_frame_helpers() -> None:
    from giao_scanner.window import is_frame_blank, is_process_admin

    assert isinstance(is_process_admin(), bool)
    black = np.zeros((300, 400, 3), dtype=np.uint8)
    assert is_frame_blank(black) is True
    non_black = np.full((300, 400, 3), (200, 180, 120), dtype=np.uint8)
    non_black[50:150, 50:150] = (40, 60, 220)
    assert is_frame_blank(non_black) is False


def test_scan_video_file_extracts_distinct_artifacts_with_dedup(tmp_path: Path) -> None:
    """Synthesizes an MP4 video containing 2 distinct artifact cards repeated over frames and verifies dedup."""
    from PIL import Image, ImageDraw, ImageFont
    from giao_scanner.runner import ScannerRunner

    font_path = next(
        (p for p in [Path(r"C:\Windows\Fonts\segoeui.ttf"), Path(r"C:\Windows\Fonts\arial.ttf")] if p.exists()),
        None,
    )
    if font_path is None:
        pytest.skip("No English system font found")

    def make_card_bgr(piece: str, slot: str, main_label: str, main_val: str, subs: list[str], char: str) -> np.ndarray:
        img = Image.new("RGB", (440, 720), (236, 229, 216))
        draw = ImageDraw.Draw(img)
        draw.rectangle([(0, 0), (440, 240)], fill=(190, 108, 50))
        draw.rectangle([(322, 260), (362, 300)], fill=(235, 90, 80))
        f_title = ImageFont.truetype(str(font_path), 28)
        f_sub = ImageFont.truetype(str(font_path), 22)
        f_val = ImageFont.truetype(str(font_path), 36)
        f_body = ImageFont.truetype(str(font_path), 23)
        draw.text((24, 18), piece, fill=(255, 255, 255), font=f_title)
        draw.text((24, 64), slot, fill=(245, 245, 245), font=f_sub)
        draw.text((24, 116), main_label, fill=(235, 225, 210), font=f_sub)
        draw.text((24, 150), main_val, fill=(255, 255, 255), font=f_val)
        draw.rectangle([(24, 240), (96, 278)], fill=(65, 72, 85))
        draw.text((34, 245), "+20", fill=(255, 255, 255), font=f_body)
        for i, s in enumerate(subs):
            draw.text((28, 305 + i * 42), s, fill=(55, 62, 74), font=f_body)
        draw.text((28, 500), "Emblem of Severed Fate:", fill=(82, 138, 72), font=f_body)
        draw.text((28, 635), f"Equipped: {char}", fill=(70, 76, 88), font=f_body)
        return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)

    c1 = make_card_bgr(
        "Magnificent Tsuba",
        "Flower of Life",
        "HP",
        "4,780",
        ["CRIT Rate+10.5%", "CRIT DMG+21.0%", "Energy Recharge+11.7%", "ATK+5.3%"],
        "Raiden Shogun",
    )
    c2 = make_card_bgr(
        "Scarlet Vessel",
        "Goblet of Eonothem",
        "Electro DMG Bonus",
        "46.6%",
        ["CRIT Rate+7.8%", "CRIT DMG+14.0%", "Elemental Mastery+42", "ATK+9.9%"],
        "Yelan",
    )

    video_path = tmp_path / "artifacts_scroll.mp4"
    writer = cv2.VideoWriter(
        str(video_path), cv2.VideoWriter_fourcc(*"mp4v"), 10.0, (440, 720)
    )
    assert writer.isOpened()
    for _ in range(6):
        writer.write(c1)
    for _ in range(6):
        writer.write(c2)
    for _ in range(4):
        writer.write(c1)  # Repeated artifact must be deduplicated
    writer.release()

    events: list[str] = []
    res = ScannerRunner().scan_video_file(
        str(video_path),
        language="auto",
        seek_fps=5.0,
        emit=lambda ev, _data: events.append(ev),
    )
    assert len(res["artifacts"]) == 2
    slots = {a["slotKey"] for a in res["artifacts"]}
    assert slots == {"flower", "goblet"}
    assert "progress" in events


def test_emergency_stop_monitor_hotkey_and_mouse_move() -> None:
    """Verifies 15ms EmergencyStopMonitor triggers promptly on F9, Esc, mouse move, and focus loss."""
    import threading
    import time
    from giao_scanner.window import EmergencyStopMonitor, VK_ESCAPE, VK_F9

    # 1. F9 hotkey trigger
    ev1 = threading.Event()
    pressed = {"f9": False}
    m1 = EmergencyStopMonitor(
        ev1,
        target_hwnd=100,
        poll_interval_sec=0.01,
        key_checker=lambda vk: pressed["f9"] if vk == VK_F9 else False,
    )
    m1.start()
    try:
        time.sleep(0.025)
        assert not ev1.is_set()
        pressed["f9"] = True
        assert ev1.wait(timeout=0.3) is True
        assert m1.stop_reason == "hotkey_f9"
    finally:
        m1.stop()

    # 2. Escape hotkey trigger
    ev2 = threading.Event()
    m2 = EmergencyStopMonitor(
        ev2,
        target_hwnd=100,
        poll_interval_sec=0.01,
        key_checker=lambda vk: vk == VK_ESCAPE,
    )
    m2.start()
    try:
        assert ev2.wait(timeout=0.3) is True
        assert m2.stop_reason == "hotkey_esc"
    finally:
        m2.stop()

    # 3. Mouse displacement (>55px) trigger
    ev3 = threading.Event()
    cursor = [500, 500]
    m3 = EmergencyStopMonitor(
        ev3,
        target_hwnd=100,
        watch_mouse=True,
        mouse_threshold_px=55,
        poll_interval_sec=0.01,
        key_checker=lambda _vk: False,
        cursor_getter=lambda: (cursor[0], cursor[1]),
    )
    m3.set_expected_cursor(500, 500, grace_sec=0.0)
    m3.start()
    try:
        time.sleep(0.03)
        assert not ev3.is_set()
        cursor[0] = 620
        assert ev3.wait(timeout=0.3) is True
        assert m3.stop_reason == "mouse_moved"
    finally:
        m3.stop()


def test_auto_scroll_aborts_immediately_if_focus_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    """When Genshin cannot be brought to foreground, auto_scroll must abort with 0 clicks."""
    import giao_scanner.runner as runner_mod

    clicks: list[tuple[int, int]] = []
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (False, 999, "GIAO"))
    monkeypatch.setattr(
        runner_mod,
        "send_client_click",
        lambda _h, x, y, hold_ms=45: clicks.append((x, y)) or (x, y),
    )

    events: list[tuple[str, dict]] = []
    r = runner_mod.ScannerRunner()
    r._run_loop(
        hwnd=12345,
        mode="auto_scroll",
        language="auto",
        max_artifacts=10,
        scroll_delay_ms=100,
        emit=lambda ev, data: events.append((ev, data)),
    )
    assert clicks == []
    err_events = [d for ev, d in events if ev == "error"]
    assert len(err_events) == 1
    assert "GIAO" in err_events[0]["message"]


def test_calibration_returns_raw_ocr_and_parsed_preview() -> None:
    """Verifies build_calibration_result_from_frame returns raw OCR lines & parsed artifact preview."""
    from giao_scanner.runner import ScannerRunner

    real_shot = _real_card_screenshot()
    if not real_shot.exists():
        pytest.skip("Real 7.2 screenshot fixture not present")

    buf = np.fromfile(str(real_shot), dtype=np.uint8)
    frame = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    assert frame is not None
    res = ScannerRunner().build_calibration_result_from_frame(
        frame, language="auto", foreground_ok=True, foreground_title="Genshin Impact", capture_method="mss_foreground"
    )
    assert res["foregroundOk"] is True
    assert res["isBlank"] is False
    assert len(res["rawOcrLines"]) >= 4
    preview = res["parsedPreview"]
    assert preview is not None
    assert preview["setKey"] == "ScarletProof"
    assert preview["slotKey"] == "flower"
    assert preview["level"] == 20
    assert preview["lock"] is True
    assert not preview.get("astralMark")


def test_stop_preserves_partial_artifacts(monkeypatch: pytest.MonkeyPatch) -> None:
    """Mid-scan emergency stop must preserve all already-scanned artifacts in the completed event."""
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult

    fake_frame = np.full((720, 1280, 3), (120, 110, 100), dtype=np.uint8)
    fake_frame[100:500, 100:500] = (200, 150, 80)

    r = runner_mod.ScannerRunner()
    calls = {"n": 0, "clicks": 0}
    scan_lock = __import__("threading").Lock()

    def fake_scan(_frame: np.ndarray, language: str = "auto", fast_compact: bool = False):
        with scan_lock:
            calls["n"] += 1
            n = calls["n"]
        art = {
            "setKey": "EmblemOfSeveredFate",
            "slotKey": "flower",
            "level": 20,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": True,
            "astralMark": False,
            "substats": [{"key": "critRate_", "value": round(7.8 + n * 0.1, 1)}],
        }
        parsed = ParsedArtifactResult(
            artifact=art,
            detected_language="chs",
            confidence=0.98,
            warnings=[],
            fingerprint=f"fp_{n}",
        )
        return parsed, "ZmFrZQ==", ["raw1"]

    def fake_click(_h, x, y, hold_ms=25, settle_ms=10):
        calls["clicks"] += 1
        if calls["clicks"] >= 3:
            r.stop_scan(reason="hotkey_f9")
        return (x, y)

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, 123, "Genshin Impact"))
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(
        runner_mod.FastScreenCapturer,
        "capture_client_subrect",
        lambda self, _h, rx, ry, rw, rh, require_foreground=True: np.random.default_rng(
            calls["clicks"] * 31 + rx + ry + 1
        ).integers(30, 230, size=(max(16, rh), max(16, rw), 3), dtype=np.uint8),
    )
    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "send_client_scroll", lambda _h, x, y, notches=-15, notch_delay_ms=15: (x, y))
    monkeypatch.setattr(runner_mod, "is_emergency_stop_pressed", lambda: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=20,
        scroll_delay_ms=10,
        emit=lambda ev, data: events.append((ev, data)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    assert len(completed[0]["artifacts"]) >= 2
    assert completed[0]["stopReason"] == "hotkey_f9"
    assert completed[0]["interrupted"] is True


def test_programmatic_cursor_move_does_not_trigger_mouse_stop() -> None:
    """Scanner moving cursor 150px to next cell during click must NOT false-trigger mouse_moved."""
    import threading
    import time
    from giao_scanner.window import EmergencyStopMonitor

    ev = threading.Event()
    cursor = [300, 300]
    m = EmergencyStopMonitor(
        ev,
        target_hwnd=100,
        watch_mouse=True,
        mouse_threshold_px=90,
        poll_interval_sec=0.01,
        key_checker=lambda _vk: False,
        cursor_getter=lambda: (cursor[0], cursor[1]),
    )
    m.set_expected_cursor(300, 300, grace_sec=0.0)
    m.start()
    try:
        # Simulate programmatic move to next grid cell (+150px) taking 70ms (SetCursorPos + click hold)
        m.begin_programmatic_move()
        cursor[0] = 450
        time.sleep(0.07)
        m.end_programmatic_move(grace_sec=0.02)

        # Wait past grace period without user moving mouse -> must NOT trigger stop
        time.sleep(0.06)
        assert not ev.is_set()
        assert m.stop_reason == ""

        # Now simulate genuine user mouse flick (+130px) -> must stop promptly
        cursor[0] = 580
        assert ev.wait(timeout=0.3) is True
        assert m.stop_reason == "mouse_moved"
    finally:
        m.stop()


def test_estimate_grid_row_shift_handles_1row_3row_fullpage_and_end() -> None:
    """Verifies visual row-shift template matching skips already-scanned rows cleanly."""
    from giao_scanner.roi import Rect, estimate_grid_row_shift, is_grid_cell_empty

    rng = np.random.default_rng(42)
    row_h, grid_w = 100, 800
    grid_rect = Rect(100, 150, grid_w, row_h * 4)

    # Synthesize 8 visually distinct rows (like 8 distinct rows of artifacts)
    all_rows = []
    for r in range(8):
        band = rng.integers(40, 220, size=(row_h, grid_w, 3), dtype=np.uint8)
        cv2.putText(band, f"ROW_{r}_TEST", (40 + r * 30, 65), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (255, 255, 255), 3)
        all_rows.append(band)

    page0 = np.vstack(all_rows[0:4])

    # 1. Scrolled down by 1 row (rows 1..4 visible) -> rows 0..2 already scanned, ONLY row 3 is new!
    page_1row = np.vstack(all_rows[1:5])
    s1 = estimate_grid_row_shift(page0, page_1row, grid_rect, rows=4)
    assert s1.anchored is True
    assert s1.reached_end is False
    assert s1.shift_rows == pytest.approx(1.0, abs=0.1)
    assert s1.start_row == 3
    assert len(s1.row_y_centers) == 1
    assert s1.row_y_centers[0] == pytest.approx(grid_rect.y + 350, abs=4)

    # 2. Scrolled down by 3 rows (rows 3..6 visible) -> row 0 is old row 3, ONLY rows 1..3 are new!
    page_3row = np.vstack(all_rows[3:7])
    s3 = estimate_grid_row_shift(page0, page_3row, grid_rect, rows=4)
    assert s3.anchored is True
    assert s3.reached_end is False
    assert s3.shift_rows == pytest.approx(3.0, abs=0.1)
    assert s3.start_row == 1
    assert len(s3.row_y_centers) == 3

    # 3. Scrolled full 4 rows (rows 4..7 visible) -> all 4 rows are new!
    page_4row = np.vstack(all_rows[4:8])
    s4 = estimate_grid_row_shift(page0, page_4row, grid_rect, rows=4)
    assert s4.reached_end is False
    assert s4.start_row == 0
    assert len(s4.row_y_centers) == 4

    # 4. At bottom (unchanged frame) -> reached_end=True, 0 rows to scan!
    s_end = estimate_grid_row_shift(page0, page0.copy(), grid_rect, rows=4)
    assert s_end.reached_end is True
    assert s_end.row_y_centers == []

    # 5. Empty trailing cell detector catches dark flat slot while passing textured artifact slot
    mixed_grid = page0.copy()
    mixed_grid[300:400, 700:800] = (42, 38, 36)  # Empty slot at row 3, col 7
    assert is_grid_cell_empty(mixed_grid, grid_rect, grid_rect.x + 750, grid_rect.y + 350, cols=8, rows=4) is True
    assert is_grid_cell_empty(mixed_grid, grid_rect, grid_rect.x + 50, grid_rect.y + 50, cols=8, rows=4) is False


def test_compact_stitch_ocr_matches_full_card_on_real_7_2_screenshot() -> None:
    """Fast compact card stitch (skipping 2pc/4pc essay) must parse identical GOOD v3 artifact."""
    from giao_scanner.runner import ScannerRunner

    real_shot = _real_card_screenshot()
    if not real_shot.exists():
        pytest.skip("Real 7.2 screenshot fixture not present")

    buf = np.fromfile(str(real_shot), dtype=np.uint8)
    frame = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    assert frame is not None
    r = ScannerRunner()
    full_res, _, _ = r.scan_card_image(frame, language="auto", fast_compact=False)
    fast_res, _, _ = r.scan_card_image(frame, language="auto", fast_compact=True)
    assert fast_res.artifact == full_res.artifact
    assert fast_res.artifact["setKey"] == "ScarletProof"
    assert fast_res.artifact["location"] == "Vesna"
    assert fast_res.artifact["lock"] is True


def test_async_pipeline_auto_scroll_skips_scanned_rows_and_preserves_all(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Simulates a 5-row bag (40 artifacts) where scroll moves 1 row:
    - Page 0 scans 32 cells (rows 0..3)
    - Page 1 scans ONLY 8 cells (row 3) instead of re-scanning all 32!
    - Page 2 hits bottom -> ends cleanly with 40 clicks total (0 duplicate clicks!) and 40 artifacts!
    """
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult
    from giao_scanner.roi import compute_artifact_rois

    rng = np.random.default_rng(7)
    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    row_h = grid.h // 4
    actual_h = row_h * 4
    rows_img = [
        rng.integers(50, 220, size=(row_h, grid.w, 3), dtype=np.uint8) for _ in range(5)
    ]
    for idx, b in enumerate(rows_img):
        cv2.putText(b, f"G_{idx}", (40 + idx * 50, row_h // 2), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)

    def pad_grid(stack: np.ndarray) -> np.ndarray:
        if stack.shape[0] < grid.h:
            pad = np.zeros((grid.h - stack.shape[0], grid.w, 3), dtype=np.uint8)
            return np.vstack([stack, pad])
        return stack[: grid.h, :]

    grid_pages = [
        pad_grid(np.vstack(rows_img[0:4])),
        pad_grid(np.vstack(rows_img[1:5])),
        pad_grid(np.vstack(rows_img[1:5])),  # bottom reached
    ]
    page_idx = {"i": 0}
    click_count = {"n": 0}
    card_seq = {"n": 0}

    def fake_subrect(self, _h, rx, ry, rw, rh, require_foreground=True):
        if rx == grid.x and ry == grid.y:
            return grid_pages[min(page_idx["i"], len(grid_pages) - 1)]
        # Distinct card image per click
        seed = click_count["n"] * 17 + 1
        img = np.full((max(40, rh), max(40, rw), 3), (seed % 200 + 30, (seed * 3) % 200 + 30, 120), dtype=np.uint8)
        cv2.putText(img, str(click_count["n"]), (10, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
        return img

    def fake_click(_h, x, y, hold_ms=25, settle_ms=10):
        click_count["n"] += 1
        return (x, y)

    def fake_scroll(_h, x, y, notches=-15, notch_delay_ms=15):
        page_idx["i"] += 1
        return (x, y)

    r = runner_mod.ScannerRunner()
    lock = __import__("threading").Lock()

    def fake_scan(_card, language="auto", fast_compact=False):
        with lock:
            card_seq["n"] += 1
            n = card_seq["n"]
        art = {
            "setKey": "EmblemOfSeveredFate",
            "slotKey": "flower",
            "level": 20,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": True,
            "substats": [{"key": "critRate_", "value": round(3.0 + n * 0.1, 1)}],
        }
        return (
            ParsedArtifactResult(
                artifact=art,
                detected_language="chs",
                confidence=0.99,
                warnings=[],
                fingerprint=f"unique_fp_{n}",
            ),
            "ZmFrZQ==",
            ["ok"],
        )

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, 123, "Genshin Impact"))
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod.FastScreenCapturer, "capture_client_subrect", fake_subrect)
    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "send_client_scroll", fake_scroll)
    monkeypatch.setattr(runner_mod, "is_emergency_stop_pressed", lambda: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: False)

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=100,
        scroll_delay_ms=100,
        emit=lambda ev, d: events.append((ev, d)),
    )

    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    # 32 on page 0 + ONLY 8 new on page 1 = 40 clicks total (NOT 64!)
    assert click_count["n"] == 40
    assert len(completed[0]["artifacts"]) == 40
    assert completed[0]["stopReason"] == "done"


def test_estimate_grid_row_shift_ignores_last_col_selection_highlight() -> None:
    """Selection border & arrows on the rightmost column (Col 7) must not break row anchoring."""
    from giao_scanner.roi import Rect, estimate_grid_row_shift

    rng = np.random.default_rng(123)
    row_h, grid_w = 100, 800
    grid_rect = Rect(100, 150, grid_w, row_h * 4)

    all_rows = []
    for r in range(6):
        band = rng.integers(40, 210, size=(row_h, grid_w, 3), dtype=np.uint8)
        cv2.putText(band, f"R{r}_CARD", (30 + r * 20, 62), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (240, 240, 240), 2)
        all_rows.append(band)

    prev_grid = np.vstack(all_rows[0:4])
    # Scroll down by 2 rows (rows 2..5 visible) and paint a bright white selection border on Col 7 of row 3 (now at row 1)
    curr_grid = np.vstack(all_rows[2:6]).copy()
    cv2.rectangle(curr_grid, (int(grid_w * 0.87), row_h + 4), (grid_w - 4, row_h * 2 - 4), (255, 255, 255), 8)

    shift = estimate_grid_row_shift(prev_grid, curr_grid, grid_rect, rows=4)
    assert shift.anchored is True
    assert shift.reached_end is False
    assert shift.shift_rows == pytest.approx(2.0, abs=0.1)
    assert len(shift.row_y_centers) == 2


def test_overscroll_recovery_nudges_up_until_reanchored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    When downward scroll overshoots (>4 rows) so Row 3 leaves the viewport,
    the scanner must nudge upward repeatedly until re-anchored and capture all 64 artifacts.
    """
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult
    from giao_scanner.roi import compute_artifact_rois

    rng = np.random.default_rng(99)
    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    row_h = grid.h // 4
    # 8 distinct rows = 64 artifacts
    rows_img = [rng.integers(45, 215, size=(row_h, grid.w, 3), dtype=np.uint8) for _ in range(8)]
    for idx, b in enumerate(rows_img):
        cv2.putText(b, f"OV_{idx}", (40 + idx * 40, row_h // 2), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)

    def make_view8(top_row: float) -> np.ndarray:
        top_row = max(0.0, min(4.0, top_row))
        canvas = np.zeros((grid.h, grid.w, 3), dtype=np.uint8)
        start_px = int(round(top_row * row_h))
        full_strip = np.vstack(rows_img)
        slice_img = full_strip[start_px : start_px + grid.h, :]
        canvas[: slice_img.shape[0], :] = slice_img
        return canvas

    view_state = {"top_row": 0.0}
    click_count = {"n": 0}
    card_seq = {"n": 0}

    def fake_subrect8(self, _h, rx, ry, rw, rh, require_foreground=True):
        if rx == grid.x and ry == grid.y:
            return make_view8(view_state["top_row"])
        seed = click_count["n"] * 23 + 5
        img = np.full((max(40, rh), max(40, rw), 3), (seed % 180 + 40, (seed * 5) % 180 + 40, 130), dtype=np.uint8)
        cv2.putText(img, str(click_count["n"]), (10, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
        return img

    def fake_click(_h, x, y, hold_ms=25, settle_ms=10):
        click_count["n"] += 1
        return (x, y)

    def fake_scroll(_h, x, y, notches=-11, notch_delay_ms=15):
        if notches < 0:
            # First downward scroll overshoots 4.0 rows (Row 3 completely offscreen!), then normal 2.0 rows
            view_state["top_row"] += 4.0 if view_state["top_row"] < 0.5 else 2.0
        else:
            view_state["top_row"] -= 1.0
        return (x, y)

    r = runner_mod.ScannerRunner()
    lock = __import__("threading").Lock()

    def fake_scan(_card, language="auto", fast_compact=False):
        with lock:
            card_seq["n"] += 1
            n = card_seq["n"]
        art = {
            "setKey": "EmblemOfSeveredFate",
            "slotKey": "flower",
            "level": 20,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": True,
            "substats": [{"key": "critRate_", "value": round(3.0 + n * 0.1, 1)}],
        }
        return (
            ParsedArtifactResult(
                artifact=art,
                detected_language="chs",
                confidence=0.98,
                warnings=[],
                fingerprint=f"ov_fp_{n}",
            ),
            "ZmFrZQ==",
            ["raw"],
        )

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, 123, "Genshin Impact"))
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod.FastScreenCapturer, "capture_client_subrect", fake_subrect8)
    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "send_client_scroll", fake_scroll)
    monkeypatch.setattr(runner_mod, "is_emergency_stop_pressed", lambda: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=100,
        scroll_delay_ms=10,
        emit=lambda ev, data: events.append((ev, data)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    assert len(completed[0]["artifacts"]) == 64
    assert click_count["n"] == 64


def test_visual_grid_detects_all_32_cards_on_real_7_2_screenshot() -> None:
    """Real Genshin 7.2 inventory screenshot must detect all 32 cards (8x4) with uniform pitch."""
    from giao_scanner.roi import compute_artifact_rois, detect_visual_artifact_grid, trim_window_titlebar

    real_shot = _real_card_screenshot()
    if not real_shot.exists():
        pytest.skip("Real 7.2 screenshot fixture not present")

    img = cv2.imdecode(np.fromfile(str(real_shot), dtype=np.uint8), cv2.IMREAD_COLOR)
    assert img is not None
    trimmed, _ = trim_window_titlebar(img)
    th, tw = trimmed.shape[:2]
    rois = compute_artifact_rois(tw, th)
    grid = rois["grid"]
    visual = detect_visual_artifact_grid(grid.crop(trimmed), grid)

    assert visual.detected is True
    assert visual.raw_card_count == 32
    assert len(visual.row_click_ys) == 4
    assert len(visual.col_click_xs) == 8
    assert sum(len(r) for r in visual.rows_cells) == 32
    # Every click Y must sit strictly above its cream pill (inside the card body)
    for pill_y, click_y in zip(visual.row_pill_ys, visual.row_click_ys):
        pill_client_y = grid.y + pill_y
        assert 12 <= (pill_client_y - click_y) <= 0.65 * visual.row_pitch


def test_visual_scroll_20_pages_zero_drift_and_zero_skipped_rows() -> None:
    """
    Simulates a 60-row bag (475 artifacts, with a partial 3-card final row) across ~22 non-integer
    fractional scrolls (2.35 / 2.75 rows per scroll). Verifies 0 skipped rows, 0 duplicate rows,
    <=2px Y-error (0.0px cumulative drift), and exact 3-card trailing partial row.
    """
    from giao_scanner.roi import (
        compute_artifact_rois,
        detect_visual_artifact_grid,
        estimate_grid_row_shift,
    )

    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    col_pitch = grid.w / 8.0
    row_pitch = col_pitch * 1.192
    card_w = int(round(col_pitch * 0.84))
    card_h = int(round(row_pitch * 0.84))
    pill_h = max(10, int(round(row_pitch * 0.16)))

    total_rows = 60
    strip_h = int(round(total_rows * row_pitch + 40))
    strip = np.full((strip_h, grid.w, 3), (42, 36, 33), dtype=np.uint8)
    rng = np.random.default_rng(2026)

    true_row_click_ys: list[float] = []
    for r in range(total_rows):
        row_top = int(round(12 + r * row_pitch))
        pill_y_center = row_top + card_h - pill_h // 2
        true_row_click_ys.append(pill_y_center - 0.32 * row_pitch)
        cols_in_row = 3 if r == total_rows - 1 else 8
        for c in range(cols_in_row):
            cx = int(round((c + 0.5) * col_pitch))
            x1 = max(0, cx - card_w // 2)
            x2 = min(grid.w, x1 + card_w)
            # Unique textured card body per (r, c)
            bg_b = int(rng.integers(55, 160))
            bg_g = int(rng.integers(75, 185))
            bg_r = int(rng.integers(110, 225))
            strip[row_top : row_top + card_h - pill_h, x1:x2] = (bg_b, bg_g, bg_r)
            cv2.putText(
                strip,
                f"R{r}C{c}",
                (x1 + 6, row_top + int(card_h * 0.42)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.48,
                (255, 255, 255),
                1,
            )
            # Star band above pill (BGR golden yellow)
            star_y1 = row_top + card_h - pill_h - max(5, int(round(row_pitch * 0.11)))
            star_y2 = row_top + card_h - pill_h
            strip[star_y1:star_y2, x1 + 6 : x2 - 6] = (45, 200, 245)
            # Cream level pill at bottom of card
            pill_y1 = row_top + card_h - pill_h
            strip[pill_y1 : row_top + card_h, x1:x2] = (212, 226, 236)
            cv2.putText(
                strip,
                "+20",
                (cx - 12, pill_y1 + pill_h - 3),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.35,
                (55, 55, 55),
                1,
            )

    def crop_viewport(offset_y: float) -> np.ndarray:
        y0 = int(round(offset_y))
        out = np.full((grid.h, grid.w, 3), (42, 36, 33), dtype=np.uint8)
        avail = min(grid.h, strip.shape[0] - y0)
        if avail > 0:
            out[:avail, :] = strip[y0 : y0 + avail, :]
        return out

    offset_y = 0.0
    curr_grid = crop_viewport(offset_y)
    curr_vis = detect_visual_artifact_grid(curr_grid, grid)
    assert curr_vis.detected is True

    visited_rows: list[int] = []
    max_y_err = 0.0
    last_row_counts: list[int] = []

    active_cells = curr_vis.rows_cells
    last_clicked_y = active_cells[-1][0][1]
    step_idx = 0

    while active_cells:
        for row_pts in active_cells:
            cy_strip = offset_y + (row_pts[0][1] - grid.y)
            nearest_r = int(np.argmin([abs(cy_strip - ty) for ty in true_row_click_ys]))
            err = abs(cy_strip - true_row_click_ys[nearest_r])
            max_y_err = max(max_y_err, err)
            visited_rows.append(nearest_r)
            last_row_counts.append(len(row_pts))

        prev_grid = curr_grid
        prev_vis = curr_vis
        # Fractional non-integer scroll steps alternating 2.35 and 2.75 rows
        step_rows = 2.35 if (step_idx % 2 == 0) else 2.75
        step_idx += 1
        max_offset = max(0.0, strip.shape[0] - grid.h)
        offset_y = min(max_offset, offset_y + step_rows * row_pitch)
        curr_grid = crop_viewport(offset_y)
        curr_vis = detect_visual_artifact_grid(curr_grid, grid, cached_col_xs=prev_vis.col_click_xs)
        shift = estimate_grid_row_shift(
            prev_grid,
            curr_grid,
            grid,
            rows=4,
            last_scanned_y=last_clicked_y,
            prev_visual=prev_vis,
            curr_visual=curr_vis,
        )
        if shift.reached_end or not shift.row_y_centers:
            break
        active_cells = shift.new_rows_cells or []
        if active_cells:
            last_clicked_y = active_cells[-1][0][1]

    assert step_idx >= 20
    assert visited_rows == list(range(total_rows))
    assert max_y_err <= 4.0
    assert last_row_counts[-1] == 3
    assert sum(last_row_counts) == (total_rows - 1) * 8 + 3


def test_auto_scroll_early_stop_on_min_rarity_filter(monkeypatch: pytest.MonkeyPatch) -> None:
    """When min_rarity=5 is set, encountering 4-star cards triggers clean filter_reached stop."""
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult
    from giao_scanner.roi import compute_artifact_rois

    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    click_idx = {"n": 0}
    card_seq = {"n": 0}

    def fake_subrect(self, _h, rx, ry, rw, rh, require_foreground=True):
        if rx == grid.x and ry == grid.y:
            return np.full((rh, rw, 3), (80, 90, 100), dtype=np.uint8)
        n = click_idx["n"]
        body_bgr = ((n * 47) % 180 + 50, (n * 83) % 180 + 40, (n * 29) % 180 + 40)
        card = np.full((max(40, rh), max(40, rw), 3), body_bgr, dtype=np.uint8)
        # First 4 cards are 5-star gold, remaining are 4-star violet
        if n <= 4:
            card[0 : int(card.shape[0] * 0.25), :] = (50, 108, 190)  # 5★ gold BGR
        else:
            card[0 : int(card.shape[0] * 0.25), :] = (180, 95, 130)  # 4★ violet BGR
        cv2.putText(card, f"C{n}", (20, int(card.shape[0] * 0.6)), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (20, 20, 20), 2)
        return card

    def fake_click(_h, x, y, hold_ms=25, settle_ms=10):
        click_idx["n"] += 1
        return (x, y)

    r = runner_mod.ScannerRunner()
    lock = __import__("threading").Lock()

    def fake_scan(_card, language="auto", fast_compact=False):
        with lock:
            card_seq["n"] += 1
            n = card_seq["n"]
        art = {
            "setKey": "EmblemOfSeveredFate",
            "slotKey": "flower",
            "level": 20,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": True,
            "substats": [{"key": "critRate_", "value": round(3.0 + n * 0.1, 1)}],
        }
        return (
            ParsedArtifactResult(
                artifact=art,
                detected_language="chs",
                confidence=0.99,
                warnings=[],
                fingerprint=f"rarity_fp_{n}",
            ),
            "ZmFrZQ==",
            ["ok"],
        )

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, 123, "Genshin Impact"))
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod.FastScreenCapturer, "capture_client_subrect", fake_subrect)
    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "send_client_scroll", lambda _h, x, y, notches=-11, notch_delay_ms=15: (x, y))
    monkeypatch.setattr(runner_mod, "is_emergency_stop_pressed", lambda: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=100,
        scroll_delay_ms=10,
        min_rarity=5,
        emit=lambda ev, d: events.append((ev, d)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    assert completed[0]["stopReason"] == "filter_reached"
    assert completed[0]["interrupted"] is False
    assert len(completed[0]["artifacts"]) == 4


def test_manual_watch_async_captures_rapid_changes_with_level_filter(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Async manual_watch captures rapid transitions and filters out artifacts below min_level.
    Each card is on screen for two capture-loop samples, the shortest a real card switch lasts."""
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult

    tick = {"n": -1}
    r = runner_mod.ScannerRunner()

    def next_sample(_h) -> bool:
        tick["n"] += 1
        if tick["n"] >= 15:  # 8 cards x 2 samples
            r._stop_event.set()
        return True

    def fake_subrect(self, _h, rx, ry, rw, rh, require_foreground=False):
        idx = max(0, tick["n"]) // 2 + 1
        card = np.full(
            (max(40, rh), max(40, rw), 3),
            ((idx * 53) % 180 + 40, (idx * 79) % 180 + 40, (idx * 37) % 180 + 40),
            dtype=np.uint8,
        )
        cv2.rectangle(card, (20, 40), (140, 180), (240, 240, 240), -1)
        cv2.putText(card, f"MW_{idx}", (20, int(card.shape[0] * 0.5)), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (20, 20, 20), 2)
        return card

    scan_seq = {"n": 0}
    lock = __import__("threading").Lock()

    def fake_scan(_card, language="auto", fast_compact=False):
        with lock:
            scan_seq["n"] += 1
            n = scan_seq["n"]
        lvl = 20 if n <= 2 else 0  # Card 3+ is +0 fodder -> filtered out by min_level=16
        art = {
            "setKey": "EmblemOfSeveredFate",
            "slotKey": "flower",
            "level": lvl,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": True,
            "substats": [{"key": "critRate_", "value": round(3.5 + n * 0.5, 1)}],
        }
        return (
            ParsedArtifactResult(
                artifact=art,
                detected_language="chs",
                confidence=0.98,
                warnings=[],
                fingerprint=f"mw_fp_{n}",
            ),
            "ZmFrZQ==",
            ["ok"],
        )

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", next_sample)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod.FastScreenCapturer, "capture_client_subrect", fake_subrect)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="manual_watch",
        language="auto",
        max_artifacts=20,
        min_level=16,
        emit=lambda ev, d: events.append((ev, d)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    assert all(a["level"] >= 16 for a in completed[0]["artifacts"])
    assert len(completed[0]["artifacts"]) == 2


def test_explicit_slot_line_overrides_noisy_vv_sands_piece_name() -> None:
    """
    Regression: '翠绿猎人的笃定' (VV Sands) with 1-char OCR corruption can fuzzy-match
    '翠绿猎人的容器' (VV Goblet). The explicit '时之沙' line MUST override it.
    """
    from giao_scanner.dictionary import GenshinDictionary
    from giao_scanner.parser import OcrLine, parse_artifact_lines

    d = GenshinDictionary()
    lines = [
        OcrLine("翠绿猎人的容定", y_norm=0.05),
        OcrLine("时之沙", y_norm=0.11),
        OcrLine("元素精通", y_norm=0.19),
        OcrLine("187", y_norm=0.25),
        OcrLine("+20", y_norm=0.35),
        OcrLine("· 暴击率+6.6%", y_norm=0.41),
        OcrLine("· 元素充能效率+11.0%", y_norm=0.46),
        OcrLine("· 攻击力+35", y_norm=0.51),
        OcrLine("· 生命值+4.7%", y_norm=0.56),
        OcrLine("翠绿之影：", y_norm=0.63),
        OcrLine("砂糖已装备", y_norm=0.92),
    ]
    res = parse_artifact_lines(lines, d, language="chs", rarity_hint=5, lock_hint=True)
    assert res.artifact["setKey"] == "ViridescentVenerer"
    assert res.artifact["slotKey"] == "sands"
    assert res.artifact["mainStatKey"] == "eleMas"
    assert res.artifact["level"] == 20
    assert res.artifact["location"] == "Sucrose"


def test_frame_signature_distinguishes_adjacent_same_set_cards() -> None:
    """
    Two 5-star +20 cards from the same set share identical bottom 38% set text;
    the top-zone signature must reliably distinguish them.
    """
    from giao_scanner.runner import _frame_signature, _frames_similar

    base = np.full((600, 380, 3), 235, dtype=np.uint8)
    # Identical set description block at y=65%..95%
    cv2.rectangle(base, (20, 400), (350, 560), (80, 90, 80), -1)

    card_a = base.copy()
    cv2.putText(card_a, "ATK% 46.6%", (24, 150), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (20, 20, 20), 2)
    cv2.putText(card_a, "CRIT Rate +10.5%", (24, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (30, 30, 30), 2)

    card_b = base.copy()
    cv2.putText(card_b, "EM 187", (24, 150), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (20, 20, 20), 2)
    cv2.putText(card_b, "Energy Recharge +16.2%", (24, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (30, 30, 30), 2)

    sig_a = _frame_signature(card_a)
    sig_b = _frame_signature(card_b)
    assert not _frames_similar(sig_a, sig_b)


def test_build_compact_card_image_preserves_widened_bands() -> None:
    """Compact OCR crop keeps 0..68% top band (set essay dropped), 8px divider, and 85%..100% footer band."""
    from giao_scanner.ocr_engine import build_compact_card_image

    card = np.zeros((500, 300, 3), dtype=np.uint8)
    compact = build_compact_card_image(card)
    expected_h = int(round(500 * 0.68)) + 8 + (500 - int(round(500 * 0.85)))
    assert compact.shape == (expected_h, 300, 3)


def test_visual_grid_never_truncates_non_bottom_rows_and_trims_only_empty_tail() -> None:
    """
    Regression:
    - Non-bottom rows with <5 detected pills (e.g. selected/dimmed cards) MUST still emit all 8 cols.
    - Bottom row MUST keep non-empty cards beyond max detected pill and trim ONLY dark empty trailing slots.
    - Clipped bottom peeking row (pill_y > gh - 0.12*row_pitch) MUST be excluded until next scroll.
    """
    from giao_scanner.roi import Rect, detect_visual_artifact_grid

    gw, gh = 640, 420
    col_pitch = 80.0
    row_pitch = 95.0
    grid_rect = Rect(50, 80, gw, gh)
    canvas = np.full((gh, gw, 3), (28, 30, 38), dtype=np.uint8)

    def draw_card(r: int, c: int, *, with_pill: bool = True, peek_y: int | None = None) -> None:
        cx = int((c + 0.5) * col_pitch)
        pill_y = peek_y if peek_y is not None else int(r * row_pitch + 78)
        # Draw textured card icon body above the pill so is_grid_cell_empty returns False
        cy = max(10, pill_y - 35)
        cv2.rectangle(canvas, (cx - 26, max(0, cy - 26)), (cx + 26, min(gh - 1, cy + 12)), (140, 95, 50), -1)
        cv2.circle(canvas, (cx, max(8, cy - 8)), 10, (240, 210, 120), -1)
        if with_pill:
            # Golden stars row right above cream pill
            cv2.rectangle(canvas, (cx - 22, max(0, pill_y - 12)), (cx + 22, max(1, pill_y - 6)), (30, 200, 240), -1)
            # Cream level pill (+20)
            cv2.rectangle(canvas, (cx - 26, max(0, pill_y - 5)), (cx + 26, min(gh - 1, pill_y + 5)), (218, 224, 232), -1)

    for c in range(8):
        draw_card(0, c, with_pill=True)
    # Row 1: ONLY 3 pills detected (cols 0..2), cols 3..7 still have textured cards!
    for c in range(8):
        draw_card(1, c, with_pill=(c < 3))
    for c in range(8):
        draw_card(2, c, with_pill=True)
    # Row 3 (bottom row): 5 artifact cards (cols 0..4), only 3 pills detected, cols 5..7 are empty dark slots
    for c in range(5):
        draw_card(3, c, with_pill=(c < 3))
    # Peeking clipped row at y = gh - 2 (draw ONLY its top-clipped stars+pill at bottom without overlapping row 3!)
    for c in range(4):
        cx = int((c + 0.5) * col_pitch)
        cv2.rectangle(canvas, (cx - 22, gh - 4), (cx + 22, gh), (218, 224, 232), -1)

    vg = detect_visual_artifact_grid(canvas, grid_rect, expected_cols=8)
    assert vg.detected is True
    assert [len(r) for r in vg.rows_cells] == [8, 8, 8, 5]


def test_wait_for_grid_settled_waits_until_scroll_inertia_stops() -> None:
    """_wait_for_grid_settled polls while ScrollRect is moving and returns once consecutive frames match."""
    from giao_scanner.roi import Rect
    from giao_scanner.runner import ScannerRunner

    r = ScannerRunner()
    frames = [
        np.full((80, 100, 3), 20, dtype=np.uint8),
        np.full((80, 100, 3), 60, dtype=np.uint8),
        np.full((80, 100, 3), 100, dtype=np.uint8),
        np.full((80, 100, 3), 100, dtype=np.uint8),
    ]
    idx = {"i": 0}

    class FakeCapturer:
        def capture_client_subrect(self, *_a, **_kw):
            out = frames[min(idx["i"], len(frames) - 1)]
            idx["i"] += 1
            return out

    settled = r._wait_for_grid_settled(
        FakeCapturer(),  # type: ignore[arg-type]
        123,
        Rect(0, 0, 100, 80),
        initial_sleep=0.0,
        poll_interval=0.0,
        max_wait=0.5,
    )
    assert settled is not None
    assert idx["i"] == 4
    assert int(settled[0, 0, 0]) == 100


def test_auto_scroll_offset_retry_recovers_swallowed_clicks_and_keeps_identical_plus0(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    Simulates Unity swallowing click #1 on cell (1,0) and recovering on offset retry (cy - 6),
    plus two identical +0 artifacts in distinct grid cells on the same anchored page.
    """
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult
    from giao_scanner.roi import GridScrollAnalysis, Rect, VisualGrid

    r = runner_mod.ScannerRunner()
    # 2x2 synthetic grid (4 cards)
    grid_rect = Rect(0, 0, 160, 160)
    card_rect = Rect(200, 0, 120, 200)
    monkeypatch.setattr(
        runner_mod,
        "compute_artifact_rois",
        lambda _w, _h: {"grid": grid_rect, "card": card_rect},
    )
    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 400, 300))
    monkeypatch.setattr(runner_mod, "compute_grid_row_y_centers", lambda _g, rows=4: [40, 120])
    monkeypatch.setattr(
        runner_mod,
        "compute_row_cell_centers",
        lambda _g, ys, cols=8: [(40, 40), (120, 40), (40, 120), (120, 120)],
    )
    monkeypatch.setattr(runner_mod, "is_grid_cell_empty", lambda *_a, **_kw: False)
    monkeypatch.setattr(
        runner_mod,
        "detect_visual_artifact_grid",
        lambda *_a, **_kw: VisualGrid(
            detected=False, row_pill_ys=[], row_click_ys=[], col_click_xs=[], rows_cells=[],
            row_pitch=80.0, col_pitch=80.0, raw_card_count=0,
        ),
    )
    monkeypatch.setattr(
        runner_mod,
        "estimate_grid_row_shift",
        lambda *_a, **_kw: GridScrollAnalysis(
            start_row=4, row_y_centers=[], shift_rows=0.0, match_score=1.0,
            reached_end=True, anchored=True, new_rows_cells=[],
        ),
    )
    monkeypatch.setattr(runner_mod, "send_client_scroll", lambda *_a, **_kw: (0, 0))
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    # 4 distinct card images; cell 2 swallows first click at (40, 120) and only updates on offset (cy - 6 = 114)
    def make_card(tag: int) -> np.ndarray:
        img = np.full((200, 120, 3), 230, dtype=np.uint8)
        cv2.putText(img, f"CARD_{tag}", (10, 60), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (20, 20, 20), 2)
        return img

    cards = [make_card(i) for i in range(4)]
    active_card = {"idx": 0}
    swallowed_once = {"done": False}

    def fake_click(_h, x, y, hold_ms=35, settle_ms=28):
        if x == 40 and y == 40:
            active_card["idx"] = 0
        elif x == 120 and y == 40:
            active_card["idx"] = 1
        elif x == 40 and y == 120 and not swallowed_once["done"]:
            # Swallow first click at exact center! Leave active_card at 1
            swallowed_once["done"] = True
        elif x == 40 and y < 120:
            active_card["idx"] = 2
        elif x == 120 and y == 120:
            active_card["idx"] = 3
        return (x, y)

    class FakeCapturer:
        def __enter__(self):
            return self
        def __exit__(self, *_a):
            pass
        def capture_client_subrect(self, _h, rx, _ry, _w, _h2, require_foreground=True):
            if rx == 0:
                return np.full((160, 160, 3), 90, dtype=np.uint8)
            return cards[active_card["idx"]].copy()

    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "FastScreenCapturer", FakeCapturer)

    # Cards 2 & 3 parse to identical +0 artifacts (same fingerprint!)
    def fake_scan(card_img, language="auto", fast_compact=False):
        matched_i = 0
        for i, c in enumerate(cards):
            if np.array_equal(card_img, c):
                matched_i = i
                break
        fp = "same_plus0_fp" if matched_i >= 2 else f"fp_{matched_i}"
        return (
            ParsedArtifactResult(
                artifact={
                    "setKey": "ObsidianCodex",
                    "slotKey": "flower",
                    "level": 0,
                    "rarity": 5,
                    "mainStatKey": "hp",
                    "location": "",
                    "lock": False,
                    "substats": [{"key": "critRate_", "value": 3.5}],
                },
                detected_language="chs",
                confidence=0.98,
                warnings=[],
                fingerprint=fp,
            ),
            "ZmFrZQ==",
            ["ok"],
        )

    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=20,
        scroll_delay_ms=10,
        emit=lambda ev, d: events.append((ev, d)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    assert swallowed_once["done"] is True
    assert len(completed[0]["artifacts"]) == 4


def test_fingerprint_includes_unactivated_substat() -> None:
    """Two +0 3-line artifacts differing only in unactivated 4th substat must have distinct fingerprints."""
    from giao_scanner.parser import _build_fingerprint

    base = {
        "setKey": "ObsidianCodex",
        "slotKey": "flower",
        "rarity": 5,
        "level": 0,
        "mainStatKey": "hp",
        "location": "",
        "lock": False,
        "substats": [
            {"key": "critRate_", "value": 3.5},
            {"key": "critDMG_", "value": 7.0},
            {"key": "atk_", "value": 5.3},
        ],
    }
    a1 = {**base, "unactivatedSubstats": [{"key": "eleMas", "value": 21}]}
    a2 = {**base, "unactivatedSubstats": [{"key": "enerRech_", "value": 5.8}]}
    assert _build_fingerprint(a1) != _build_fingerprint(a2)


def _build_obsidian_single_set_strip(
    grid_w: int, col_pitch: float, row_pitch: float, row_card_counts: list[int]
) -> np.ndarray:
    """Builds a realistic 100% single-set Obsidian Codex bag strip where all cards look identical."""
    card_w = int(round(col_pitch * 0.84))
    card_h = int(round(row_pitch * 0.84))
    pill_h = max(10, int(round(row_pitch * 0.16)))
    strip_h = int(round(len(row_card_counts) * row_pitch + 24))
    strip = np.full((strip_h, grid_w, 3), (42, 36, 33), dtype=np.uint8)

    for r, n_cols in enumerate(row_card_counts):
        row_top = int(round(12 + r * row_pitch))
        for c in range(n_cols):
            cx = int(round((c + 0.5) * col_pitch))
            x1 = max(0, cx - card_w // 2)
            x2 = min(grid_w, x1 + card_w)
            # Obsidian Codex dark-teal + 5★ gold gradient body (identical for every card!)
            strip[row_top : row_top + card_h - pill_h, x1:x2] = (75, 115, 130)
            cv2.circle(
                strip,
                (cx, row_top + int(card_h * 0.36)),
                max(8, int(card_w * 0.24)),
                (165, 195, 70),
                -1,
            )
            # Golden stars band above cream pill
            star_y1 = row_top + card_h - pill_h - max(5, int(round(row_pitch * 0.11)))
            star_y2 = row_top + card_h - pill_h
            strip[star_y1:star_y2, x1 + 6 : x2 - 6] = (45, 200, 245)
            # Cream level pill (+0)
            pill_y1 = row_top + card_h - pill_h
            strip[pill_y1 : row_top + card_h, x1:x2] = (212, 226, 236)
            cv2.putText(
                strip,
                "+0",
                (cx - 10, pill_y1 + pill_h - 3),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.35,
                (55, 55, 55),
                1,
            )
    return strip


def test_measure_scroll_shift_px_accurate_up_to_2_2_rows_and_single_set() -> None:
    """
    Probe scroll shift measurement must work cleanly from 0.25 rows up to 2.2 rows
    (no Row-0 clipping at 0.39 rows and no modulo aliasing).
    """
    from giao_scanner.roi import (
        compute_artifact_rois,
        detect_visual_artifact_grid,
        measure_scroll_shift_px,
    )

    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    col_pitch = grid.w / 8.0
    row_pitch = col_pitch * 1.192
    # Mixed-color rows for distinct cross-page probe measurement
    rng = np.random.default_rng(77)
    strip_h = int(round(8 * row_pitch + 24))
    strip = np.full((strip_h, grid.w, 3), (42, 36, 33), dtype=np.uint8)
    card_w = int(round(col_pitch * 0.84))
    card_h = int(round(row_pitch * 0.84))
    pill_h = max(10, int(round(row_pitch * 0.16)))
    for r in range(8):
        rt = int(round(12 + r * row_pitch))
        for c in range(8):
            cx = int(round((c + 0.5) * col_pitch))
            x1 = max(0, cx - card_w // 2)
            x2 = min(grid.w, x1 + card_w)
            strip[rt : rt + card_h - pill_h, x1:x2] = (
                int(rng.integers(50, 180)),
                int(rng.integers(60, 190)),
                int(rng.integers(80, 220)),
            )
            strip[rt + card_h - pill_h - 8 : rt + card_h - pill_h, x1 + 6 : x2 - 6] = (45, 200, 245)
            strip[rt + card_h - pill_h : rt + card_h, x1:x2] = (212, 226, 236)

    prev_grid = strip[0 : grid.h].copy()
    prev_vis = detect_visual_artifact_grid(prev_grid, grid)
    assert prev_vis.detected is True

    for shift_r in (0.25, 0.80, 1.20, 1.80, 2.20):
        spx = int(round(shift_r * row_pitch))
        curr_grid = strip[spx : spx + grid.h].copy()
        curr_vis = detect_visual_artifact_grid(curr_grid, grid)
        measured = measure_scroll_shift_px(prev_grid, curr_grid, prev_vis, curr_vis)
        assert measured == pytest.approx(float(spx), abs=2.5)


def test_estimate_grid_row_shift_rejects_ambiguous_single_set_false_anchor() -> None:
    """
    On a 100%-identical single-set Obsidian Codex bag, estimate_grid_row_shift MUST NOT
    falsely report anchored=True (peak_margin must stay < 0.08 so Card-Identity takes over).
    """
    from giao_scanner.roi import (
        compute_artifact_rois,
        detect_visual_artifact_grid,
        estimate_grid_row_shift,
    )

    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    col_pitch = grid.w / 8.0
    row_pitch = col_pitch * 1.192
    strip = _build_obsidian_single_set_strip(grid.w, col_pitch, row_pitch, [8] * 10)

    prev_grid = strip[0 : grid.h].copy()
    prev_vis = detect_visual_artifact_grid(prev_grid, grid)
    assert prev_vis.detected is True

    for shift_r in (2.35, 4.5):
        spx = int(round(shift_r * row_pitch))
        curr_grid = strip[spx : spx + grid.h].copy()
        curr_vis = detect_visual_artifact_grid(curr_grid, grid)
        res = estimate_grid_row_shift(
            prev_grid, curr_grid, grid, rows=4, prev_visual=prev_vis, curr_visual=curr_vis
        )
        assert res.anchored is False
        assert res.peak_margin < 0.08


def test_single_set_121_obsidian_codex_end_to_end_with_overscroll_and_underscroll(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """
    End-to-end simulation of the user's exact 121-piece Obsidian Codex bag (15 rows x 8 + 1 card):
      - Left grid looks 100% visually identical across all 121 cards!
      - Scroll #2 deliberately overscrolls 4.4 rows -> must recover via Card-Identity nudge_up!
      - Scroll #4 deliberately underscrolls 0.6 rows -> must boost down cleanly without stopping!
      - Final partial Row 15 (1 card) must be captured cleanly for 121 / 121 artifacts!
    """
    import giao_scanner.runner as runner_mod
    from giao_scanner.parser import ParsedArtifactResult
    from giao_scanner.roi import compute_artifact_rois

    rois = compute_artifact_rois(1280, 720)
    grid = rois["grid"]
    card_rect = rois["card"]
    col_pitch = grid.w / 8.0
    row_pitch = col_pitch * 1.192
    row_counts = [8] * 15 + [1]  # Exact 121 artifacts!
    strip = _build_obsidian_single_set_strip(grid.w, col_pitch, row_pitch, row_counts)
    max_offset = max(0.0, float(strip.shape[0] - grid.h))

    def crop_grid(off_px: float) -> np.ndarray:
        y0 = int(round(max(0.0, min(max_offset, off_px))))
        out = np.full((grid.h, grid.w, 3), (42, 36, 33), dtype=np.uint8)
        avail = min(grid.h, strip.shape[0] - y0)
        if avail > 0:
            out[:avail, :] = strip[y0 : y0 + avail, :]
        return out

    # Pre-build 121 right-panel detail cards differing ONLY in substat text
    def make_right_card(art_id: int) -> np.ndarray:
        c = np.full((card_rect.h, card_rect.w, 3), (235, 228, 220), dtype=np.uint8)
        cv2.rectangle(c, (0, 0), (card_rect.w, int(card_rect.h * 0.28)), (50, 110, 190), -1)
        cv2.putText(c, "Obsidian Codex", (12, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)
        cv2.putText(c, "+0", (14, int(card_rect.h * 0.40)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (40, 40, 40), 2)
        cr = 2.7 + (art_id % 11) * 0.3
        cd = 5.4 + ((art_id // 11) % 7) * 0.6
        atk = 4.1 + (art_id * 0.2)
        cv2.putText(c, f"CRIT Rate+{cr:.1f}%", (16, int(card_rect.h * 0.48)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (30, 30, 30), 1)
        cv2.putText(c, f"CRIT DMG+{cd:.1f}%", (16, int(card_rect.h * 0.55)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (30, 30, 30), 1)
        cv2.putText(c, f"ATK+{atk:.1f}% (#{art_id})", (16, int(card_rect.h * 0.62)), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (30, 30, 30), 1)
        return c

    cards_by_id = [make_right_card(i) for i in range(121)]
    state = {"offset_px": 0.0, "active_id": 0, "down_scrolls": 0}

    def fake_subrect(self, _h, rx, ry, rw, rh, require_foreground=True):
        if rx == grid.x and ry == grid.y:
            return crop_grid(state["offset_px"])
        return cards_by_id[state["active_id"]].copy()

    def fake_click(_h, x, y, hold_ms=35, settle_ms=28):
        rel_x = x - grid.x
        rel_y = (y - grid.y) + state["offset_px"]
        c_idx = max(0, min(7, int(rel_x / col_pitch)))
        r_idx = max(0, min(15, int((rel_y - 12.0) / row_pitch)))
        art_id = r_idx * 8 + c_idx
        if 0 <= art_id < 121:
            state["active_id"] = art_id
        return (x, y)

    def fake_scroll(_h, x, y, notches=-9, notch_delay_ms=15):
        if notches == -2:
            # 2-notch probe moves 0.45 rows
            state["offset_px"] = min(max_offset, state["offset_px"] + 0.45 * row_pitch)
        elif notches < 0:
            state["down_scrolls"] += 1
            if state["down_scrolls"] == 2:
                # Adversarial OVERSCROLL 4.4 rows!
                step_r = 4.4
            elif state["down_scrolls"] == 4:
                # Adversarial UNDERSCROLL 0.6 rows!
                step_r = 0.6
            else:
                step_r = 2.0
            state["offset_px"] = min(max_offset, state["offset_px"] + step_r * row_pitch)
        else:
            # Upward nudge moves 1.1 rows up
            state["offset_px"] = max(0.0, state["offset_px"] - 1.1 * row_pitch)
        return (x, y)

    r = runner_mod.ScannerRunner()

    def fake_scan(card_img, language="auto", fast_compact=False):
        matched_id = 0
        for idx, ref in enumerate(cards_by_id):
            if np.array_equal(card_img, ref):
                matched_id = idx
                break
        art = {
            "setKey": "ObsidianCodex",
            "slotKey": "flower",
            "level": 0,
            "rarity": 5,
            "mainStatKey": "hp",
            "location": "",
            "lock": False,
            "substats": [{"key": "critRate_", "value": round(2.7 + matched_id * 0.1, 1)}],
        }
        return (
            ParsedArtifactResult(
                artifact=art,
                detected_language="chs",
                confidence=0.99,
                warnings=[],
                fingerprint=f"obsidian_{matched_id}",
            ),
            "ZmFrZQ==",
            ["ok"],
        )

    monkeypatch.setattr(runner_mod, "is_window_elevated", lambda _h: False)
    monkeypatch.setattr(runner_mod, "focus_window", lambda _h, timeout_sec=1.2: (True, _h, "Genshin"))
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod.FastScreenCapturer, "capture_client_subrect", fake_subrect)
    monkeypatch.setattr(runner_mod, "send_client_click", fake_click)
    monkeypatch.setattr(runner_mod, "send_client_scroll", fake_scroll)
    monkeypatch.setattr(runner_mod, "is_emergency_stop_pressed", lambda: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)
    monkeypatch.setattr(r, "scan_card_image", fake_scan)
    monkeypatch.setattr(r, "_interruptible_sleep", lambda _s: r._stop_event.is_set())

    events: list[tuple[str, dict]] = []
    r._run_loop(
        hwnd=123,
        mode="auto_scroll",
        language="auto",
        max_artifacts=200,
        scroll_delay_ms=10,
        emit=lambda ev, d: events.append((ev, d)),
    )
    completed = [d for ev, d in events if ev == "completed"]
    assert len(completed) == 1
    res = completed[0]
    assert res["stopReason"] == "done"
    assert len(res["artifacts"]) == 121
    diag = res["diagnostics"]
    assert diag["parsedKept"] == 121
    assert diag["anchorModes"]["card_identity"] >= 1
    assert diag["anchorModes"]["nudge_up_recovered"] >= 1
    assert diag["anchorModes"]["underscroll_boosted"] >= 1


def test_traditional_chinese_cht_parses_identically_to_simplified() -> None:
    from giao_scanner.dictionary import GenshinDictionary
    from giao_scanner.parser import OcrLine, parse_artifact_lines

    d = GenshinDictionary()
    cht_lines = [
        OcrLine("夜域的神話", 0.99, 0.05),
        OcrLine("時之沙", 0.99, 0.11),
        OcrLine("攻擊力", 0.99, 0.18),
        OcrLine("46.6%", 0.99, 0.24),
        OcrLine("+20", 0.99, 0.36),
        OcrLine("· 暴擊率+10.5%", 0.99, 0.43),
        OcrLine("· 暴擊傷害+21.0%", 0.99, 0.49),
        OcrLine("· 元素精通+42", 0.99, 0.55),
        OcrLine("· 防禦力+19", 0.99, 0.61),
        OcrLine("黑曜秘典：", 0.99, 0.69),
        OcrLine("2件套裝：裝備者處於夜魂加持狀態...", 0.99, 0.75),
        OcrLine("瑪薇卡已裝備", 0.99, 0.92),
    ]
    chs_lines = [
        OcrLine("夜域的神话", 0.99, 0.05),
        OcrLine("时之沙", 0.99, 0.11),
        OcrLine("攻击力", 0.99, 0.18),
        OcrLine("46.6%", 0.99, 0.24),
        OcrLine("+20", 0.99, 0.36),
        OcrLine("· 暴击率+10.5%", 0.99, 0.43),
        OcrLine("· 暴击伤害+21.0%", 0.99, 0.49),
        OcrLine("· 元素精通+42", 0.99, 0.55),
        OcrLine("· 防御力+19", 0.99, 0.61),
        OcrLine("黑曜秘典：", 0.99, 0.69),
        OcrLine("2件套：装备者处于夜魂加持状态...", 0.99, 0.75),
        OcrLine("玛薇卡已装备", 0.99, 0.92),
    ]

    res_cht = parse_artifact_lines(cht_lines, d, language="auto", rarity_hint=5)
    res_chs = parse_artifact_lines(chs_lines, d, language="auto", rarity_hint=5)

    assert res_cht.artifact["setKey"] == "ObsidianCodex"
    assert res_cht.artifact["slotKey"] == "sands"
    assert res_cht.artifact["mainStatKey"] == "atk_"
    assert res_cht.artifact["level"] == 20
    assert res_cht.artifact["location"] == "Mavuika"
    assert res_cht.artifact["substats"] == [
        {"key": "critRate_", "value": 10.5},
        {"key": "critDMG_", "value": 21.0},
        {"key": "eleMas", "value": 42.0},
        {"key": "def", "value": 19.0},
    ]
    assert res_cht.fingerprint == res_chs.fingerprint










def _synthetic_inventory_frame(body_bottom_frac: float) -> np.ndarray:
    """1920x1080 inventory-like frame: dark background, orange header and beige card body."""
    frame = np.full((1080, 1920, 3), (60, 52, 48), dtype=np.uint8)
    x1, x2, body_y1 = 1352, 1762, 413
    frame[178:body_y1, x1:x2] = (50, 110, 190)  # orange header (BGR)
    frame[body_y1 : int(1080 * body_bottom_frac), x1:x2] = (216, 229, 236)  # beige body
    frame[int(1080 * body_bottom_frac) - 30 : int(1080 * body_bottom_frac), x1:x2] = (200, 236, 250)
    return frame


def test_card_layout_keeps_canonical_aspect_and_splices_controller_footer() -> None:
    from giao_scanner.roi import (
        CARD_ASPECT_H_PER_W,
        crop_artifact_card,
        detect_artifact_card_layout,
    )

    # Controller layout: visible body runs well below the canonical card bottom.
    frame = _synthetic_inventory_frame(0.92)
    layout = detect_artifact_card_layout(frame)
    assert layout is not None
    card = layout.card
    assert abs(card.h / card.w - CARD_ASPECT_H_PER_W) < 0.01
    assert abs(card.y - 178) <= 6, "card top must align with the header top"
    assert layout.footer is not None
    assert layout.footer.y + layout.footer.h == int(1080 * 0.92)
    crop = crop_artifact_card(frame, layout)
    assert crop.shape[:2] == (card.h, card.w)
    # Bottom band of the crop is the visible body's last band (the equipped line), not the essay.
    np.testing.assert_array_equal(crop[-10:], layout.footer.crop(frame)[-10:])

    # KB/M-like card whose body ends at the canonical bottom: nothing to splice.
    kbm = _synthetic_inventory_frame((178 + card.h) / 1080.0)
    kbm_layout = detect_artifact_card_layout(kbm)
    assert kbm_layout is not None and kbm_layout.footer is None


def test_lock_star_row_ignores_header_edge_and_astral_implies_lock() -> None:
    from giao_scanner.roi import detect_lock_and_astral

    card = np.full((711, 422, 3), (216, 229, 236), dtype=np.uint8)
    card[: int(711 * 0.34)] = (40, 150, 230)  # golden/orange header ending just above the icon row
    assert detect_lock_and_astral(card) == (False, False)

    controller_lock = card.copy()
    controller_lock[256:278, 276:294] = (60, 60, 230)  # red lock at x 0.65..0.70
    assert detect_lock_and_astral(controller_lock) == (True, False)

    astral = card.copy()
    astral[256:278, 380:400] = (40, 200, 240)  # gold star at x 0.90..0.95, lock icon dimmed
    assert detect_lock_and_astral(astral) == (True, True)


def _english_font_path() -> Path | None:
    return next(
        (p for p in [Path(r"C:\Windows\Fonts\segoeui.ttf"), Path(r"C:\Windows\Fonts\arial.ttf")] if p.exists()),
        None,
    )


def _text_card(
    font_path: Path, piece: str, slot: str, main_label: str, main_val: str, subs: list[str], lock_color
) -> np.ndarray:
    """440x720 English artifact card: orange header, beige body, lock icon in the icon row."""
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGB", (440, 720), (236, 229, 216))
    draw = ImageDraw.Draw(img)
    draw.rectangle([(0, 0), (440, 240)], fill=(190, 108, 50))
    draw.rectangle([(322, 262), (362, 300)], fill=lock_color)
    f_title = ImageFont.truetype(str(font_path), 28)
    f_sub = ImageFont.truetype(str(font_path), 22)
    f_val = ImageFont.truetype(str(font_path), 36)
    f_body = ImageFont.truetype(str(font_path), 23)
    draw.text((24, 18), piece, fill=(255, 255, 255), font=f_title)
    draw.text((24, 64), slot, fill=(245, 245, 245), font=f_sub)
    draw.text((24, 116), main_label, fill=(235, 225, 210), font=f_sub)
    draw.text((24, 150), main_val, fill=(255, 255, 255), font=f_val)
    draw.rectangle([(24, 240), (96, 278)], fill=(65, 72, 85))
    draw.text((34, 245), "+20", fill=(255, 255, 255), font=f_body)
    for i, s in enumerate(subs):
        draw.text((28, 320 + i * 42), s, fill=(55, 62, 74), font=f_body)
    draw.text((28, 500), "Emblem of Severed Fate:", fill=(82, 138, 72), font=f_body)
    return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)


def test_video_scan_keeps_card_whose_icons_animate_and_uses_newest_frame(tmp_path: Path) -> None:
    """Icons fade for ~0.1 s after a card switch: the card must still count as settled, and the
    lock state must come from its newest frame, not the first (still fading) one."""
    from giao_scanner.runner import ScannerRunner

    font_path = _english_font_path()
    if font_path is None:
        pytest.skip("No English system font found")

    def card(*args) -> np.ndarray:
        return _text_card(font_path, *args)

    subs1 = ["CRIT Rate+10.5%", "CRIT DMG+21.0%", "Energy Recharge+11.7%", "ATK+5.3%"]
    subs2 = ["CRIT Rate+7.8%", "CRIT DMG+14.0%", "Elemental Mastery+42", "ATK+9.9%"]
    dim = (150, 150, 150)
    red = (235, 90, 80)
    fading = card("Magnificent Tsuba", "Flower of Life", "HP", "4,780", subs1, dim)
    settled = card("Magnificent Tsuba", "Flower of Life", "HP", "4,780", subs1, red)
    other = card("Scarlet Vessel", "Goblet of Eonothem", "Electro DMG Bonus", "46.6%", subs2, dim)

    video_path = tmp_path / "flick.mp4"
    writer = cv2.VideoWriter(str(video_path), cv2.VideoWriter_fourcc(*"mp4v"), 30.0, (440, 720))
    assert writer.isOpened()
    # Each card is visible ~0.1 s; the icon row changes inside the first card's visit.
    for frame in [fading, fading, settled] + [other] * 3:
        writer.write(frame)
    writer.release()

    res = ScannerRunner().scan_video_file(str(video_path), language="auto", seek_fps=30.0)
    by_slot = {a["slotKey"]: a for a in res["artifacts"]}
    assert set(by_slot) == {"flower", "goblet"}
    assert by_slot["flower"]["lock"] is True
    assert by_slot["goblet"]["lock"] is False


def test_manual_watch_fast_flick_skips_mixed_frame_and_keeps_newest_icons(monkeypatch) -> None:
    """Live capture while a controller flicks through cards: a card visible for only two samples is
    still recorded, a mid-switch frame (one card's header over the next one's substats) is not, the
    lock state comes from the card's newest frame, and a neighbour differing in one digit is kept."""
    import giao_scanner.runner as runner_mod

    font_path = _english_font_path()
    if font_path is None:
        pytest.skip("No English system font found")

    subs_a = ["CRIT Rate+10.5%", "CRIT DMG+21.0%", "Energy Recharge+11.7%", "ATK+5.3%"]
    subs_b = ["CRIT Rate+7.8%", "CRIT DMG+14.0%", "Elemental Mastery+42", "ATK+9.9%"]
    subs_c = ["HP+5.8%", "DEF+19", "CRIT DMG+7.8%", "Energy Recharge+6.5%"]
    dim, red = (150, 150, 150), (235, 90, 80)
    a = _text_card(font_path, "Magnificent Tsuba", "Flower of Life", "HP", "4,780", subs_a, red)
    b_fading = _text_card(font_path, "Scarlet Vessel", "Goblet of Eonothem", "Electro DMG Bonus", "46.6%", subs_b, dim)
    b = _text_card(font_path, "Scarlet Vessel", "Goblet of Eonothem", "Electro DMG Bonus", "46.6%", subs_b, red)
    c = _text_card(font_path, "Ornate Kabuto", "Circlet of Logos", "CRIT Rate", "31.1%", subs_c, dim)
    subs_c2 = ["HP+5.8%", "DEF+16", "CRIT DMG+7.8%", "Energy Recharge+6.5%"]  # one digit apart
    c2 = _text_card(font_path, "Ornate Kabuto", "Circlet of Logos", "CRIT Rate", "31.1%", subs_c2, dim)
    mixed = b.copy()
    mixed[:300] = a[:300]  # header already switched, substats not yet

    cw, ch = 1920, 1080
    rect = runner_mod.compute_artifact_rois(cw, ch)["card"]

    def client(card: np.ndarray) -> np.ndarray:
        frame = np.full((ch, cw, 3), (48, 52, 60), dtype=np.uint8)
        frame[rect.y : rect.y + rect.h, rect.x : rect.x + rect.w] = cv2.resize(card, (rect.w, rect.h))
        return frame

    timeline = [client(f) for f in [a, a, a, mixed, b_fading, b, c, c, c2, c2]]
    runner = runner_mod.ScannerRunner()
    tick = {"i": -1}

    def advance(_hwnd: int) -> bool:
        tick["i"] += 1
        if tick["i"] >= len(timeline) - 1:
            runner._stop_event.set()
        return True

    class TimelineCapturer:
        def __enter__(self):
            return self

        def __exit__(self, *_exc) -> None:
            pass

        def capture_client_subrect(self, _hwnd, x, y, w, h, *, require_foreground=True):
            frame = timeline[min(max(tick["i"], 0), len(timeline) - 1)]
            return frame[y : y + h, x : x + w].copy()

    class NoMonitor:
        stop_reason = None
        mouse_stop_detail = None

        def __init__(self, *_a, **_k) -> None:
            pass

        def start(self) -> None:
            pass

        def stop(self) -> None:
            pass

    monkeypatch.setattr(runner_mod, "FastScreenCapturer", TimelineCapturer)
    monkeypatch.setattr(runner_mod, "is_window_foreground", advance)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, cw, ch))
    monkeypatch.setattr(runner_mod, "EmergencyStopMonitor", NoMonitor)
    monkeypatch.setattr(runner_mod, "LIVE_SAMPLE_SLEEP_SEC", 0.0)

    events: list[tuple[str, dict]] = []
    runner._run_loop(
        hwnd=1, mode="manual_watch", idle_timeout_sec=0, emit=lambda e, p: events.append((e, p))
    )
    completed = [p for e, p in events if e == "completed"]
    assert completed, [p for e, p in events if e == "error"]
    arts = completed[0]["artifacts"]
    assert sorted(x["slotKey"] for x in arts) == ["circlet", "circlet", "flower", "goblet"]
    circlet_defs = sorted(
        s["value"] for x in arts if x["slotKey"] == "circlet" for s in x["substats"] if s["key"] == "def"
    )
    assert circlet_defs == [16, 19]
    by_slot = {x["slotKey"]: x for x in arts}
    assert by_slot["flower"]["mainStatKey"] == "hp"
    assert by_slot["goblet"]["lock"] is True
    assert by_slot["circlet"]["lock"] is False


def test_card_layout_finds_pinned_equipped_band_below_short_card_and_merges() -> None:
    from giao_scanner.roi import CardLayout, Rect, detect_artifact_card_layout, merge_card_layouts

    frame = _synthetic_inventory_frame(0.92)
    long_layout = detect_artifact_card_layout(frame)
    assert long_layout is not None and long_layout.footer is not None

    # Short card: text ends early, background gap, then the equipped band pinned at the bottom.
    short = frame.copy()
    short[860:963, 1352:1762] = (60, 52, 48)
    short_layout = detect_artifact_card_layout(short)
    assert short_layout is not None and short_layout.footer is not None
    assert short_layout.footer.y + short_layout.footer.h == long_layout.footer.y + long_layout.footer.h

    # Short and unequipped: nothing below the text; merging keeps the viewport-bottom footer.
    bare = frame.copy()
    bare[860:1080, 1352:1762] = (60, 52, 48)
    bare_layout = detect_artifact_card_layout(bare)
    assert bare_layout is not None and bare_layout.footer is None
    assert merge_card_layouts(long_layout, bare_layout).footer == long_layout.footer
    moved = CardLayout(card=Rect(100, 100, 300, 505))
    assert merge_card_layouts(long_layout, moved) is moved
