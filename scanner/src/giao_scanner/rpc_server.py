from __future__ import annotations

import json
import sys
import threading
from typing import Any

from .runner import ScannerRunner


class JsonRpcServer:
    """Line-delimited JSON-RPC over stdin/stdout for Electron Sidecar IPC."""

    def __init__(self, runner: ScannerRunner | None = None, input_stream=None, output_stream=None) -> None:
        self.runner = runner or ScannerRunner()
        self._write_lock = threading.Lock()
        self.input = input_stream or sys.stdin
        self.output = output_stream or sys.stdout

    def _send(self, payload: dict[str, Any]) -> None:
        line = json.dumps(payload, ensure_ascii=True)
        with self._write_lock:
            self.output.write(line + "\n")
            self.output.flush()

    def emit_event(self, event: str, data: dict[str, Any]) -> None:
        self._send({"event": event, "data": data})

    def dispatch(self, method: str, params: dict[str, Any]) -> Any:
        if method == "ping":
            return {"ok": True, "goVersion": self.runner.dictionary.go_version}
        if method == "check_privileges":
            return self.runner.get_privileges()
        if method == "list_windows":
            return self.runner.list_windows()
        if method == "preview_calibration":
            return self.runner.preview_calibration(
                hwnd=int(params["hwnd"]),
                language=params.get("language", "auto"),
                require_foreground=bool(params.get("requireForeground", True)),
            )
        if method == "start_scan":
            max_arts = max(1, min(3000, int(params.get("maxArtifacts", 2500))))
            return self.runner.start_scan(
                hwnd=int(params["hwnd"]),
                mode=params.get("mode", "auto_scroll"),
                language=params.get("language", "auto"),
                max_artifacts=max_arts,
                scroll_delay_ms=int(params.get("scrollDelayMs", 160)),
                min_rarity=int(params.get("minRarity", 1)),
                min_level=int(params.get("minLevel", 0)),
                stop_on_filter=bool(params.get("stopOnFilter", True)),
                idle_timeout_sec=float(params.get("idleTimeoutSec", 25.0)),
                emit=self.emit_event,
            )
        if method == "start_video_scan":
            return self.runner.start_video_scan(
                video_path=str(params["videoPath"]),
                language=params.get("language", "auto"),
                seek_fps=float(params.get("seekFps", 18.0)),
                min_rarity=int(params.get("minRarity", 1)),
                min_level=int(params.get("minLevel", 0)),
                emit=self.emit_event,
            )
        if method == "stop_scan":
            return self.runner.stop_scan(reason=str(params.get("reason", "user_stop")))
        if method == "scan_images":
            return self.runner.scan_image_files(
                file_paths=list(params.get("filePaths", [])),
                language=params.get("language", "auto"),
            )
        raise ValueError(f"Unknown RPC method: {method}")

    def serve_forever(self) -> None:
        for stream in (self.input, self.output, sys.stderr):
            if hasattr(stream, "reconfigure"):
                try:
                    stream.reconfigure(encoding="utf-8", errors="replace")
                except Exception:
                    pass
        for raw_line in self.input:
            line = raw_line.strip()
            if not line:
                continue
            req_id: Any = None
            try:
                req = json.loads(line)
                req_id = req.get("id")
                method = str(req.get("method", ""))
                params = req.get("params") or {}
                result = self.dispatch(method, params)
                self._send({"id": req_id, "result": result})
            except Exception as exc:
                self._send({"id": req_id, "error": {"message": str(exc)}})
