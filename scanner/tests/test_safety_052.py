import io
import json
import threading
import time
from types import SimpleNamespace

import numpy as np

from giao_scanner.parser import ParsedArtifactResult
from giao_scanner.rpc_server import JsonRpcServer
import giao_scanner.runner as runner_mod


def test_rpc_accepts_explicit_streams_without_writing_to_process_stdout():
    source = io.StringIO(json.dumps({"id": 8, "method": "check_privileges"}) + "\n")
    sink = io.StringIO()
    runner = SimpleNamespace(get_privileges=lambda: {"isAdmin": False})
    JsonRpcServer(runner=runner, input_stream=source, output_stream=sink).serve_forever()
    assert json.loads(sink.getvalue()) == {"id": 8, "result": {"isAdmin": False}}


def test_live_scan_exception_returns_already_recognized_artifacts(monkeypatch):
    returned = threading.Event()
    artifact = {"setKey": "EmblemOfSeveredFate", "slotKey": "flower", "level": 20,
                "rarity": 5, "mainStatKey": "hp", "location": "", "lock": False,
                "substats": [{"key": "critRate_", "value": 3.9}]}
    runner = runner_mod.ScannerRunner(ocr_engine=SimpleNamespace(recommended_workers=1))
    parsed = ParsedArtifactResult(artifact=artifact, detected_language="chs", confidence=.95,
                                  warnings=[], fingerprint="safety-artifact")
    monkeypatch.setattr(runner, "scan_card_image", lambda *_a, **_k: (parsed, "thumb", []))
    monkeypatch.setattr(runner, "_interruptible_sleep", lambda _s: False)
    monkeypatch.setattr(runner_mod, "is_window_foreground", lambda _h: True)
    monkeypatch.setattr(runner_mod, "get_window_client_rect", lambda _h: (0, 0, 1280, 720))
    monkeypatch.setattr(runner_mod, "is_frame_blank", lambda _img: False)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "start", lambda self: None)
    monkeypatch.setattr(runner_mod.EmergencyStopMonitor, "stop", lambda self: None)

    class Capture:
        started = time.monotonic()
        def __enter__(self): return self
        def __exit__(self, *_a): return False
        def capture_client_subrect(self, *_a, **_k):
            # The card stays on screen until its OCR result is in, then capture fails.
            if returned.is_set():
                raise RuntimeError("capture interrupted after OCR")
            assert time.monotonic() - self.started < 3, "first OCR result never arrived"
            return np.full((300, 300, 3), 120, dtype=np.uint8)

    monkeypatch.setattr(runner_mod, "FastScreenCapturer", Capture)
    events = []
    def emit(kind, data):
        events.append((kind, data))
        if kind == "progress" and data.get("lastArtifact"):
            returned.set()
    runner._run_loop(hwnd=1, mode="manual_watch", language="auto", max_artifacts=10,
                     scroll_delay_ms=10, min_rarity=1, emit=emit)
    completed = [data for kind, data in events if kind == "completed"]
    assert len(completed) == 1
    assert completed[0]["artifacts"] == [artifact]
    assert completed[0]["scanMetaByIndex"][0]["confidence"] == .95
    assert completed[0]["stopReason"] == "scan_error"
    assert completed[0]["interrupted"] is True
