from __future__ import annotations

import argparse
import json
import os
import sys

from .pipe_transport import OverlappedPipe
from .rpc_server import JsonRpcServer
from .runner import ScannerRunner


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass
    parser = argparse.ArgumentParser(
        prog="giao-scanner",
        description="GIAO Windows native bilingual Genshin Impact artifact OCR scanner",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_rpc = sub.add_parser("rpc", help="Run JSON-RPC server for Electron desktop app")
    p_rpc.add_argument("--pipe", default=None)
    p_rpc.add_argument("--token", default=None)

    p_img = sub.add_parser("scan-image", help="Scan one or more local artifact screenshots")
    p_img.add_argument("files", nargs="+", help="Path(s) to PNG/JPG screenshot(s)")
    p_img.add_argument(
        "--lang", choices=["auto", "chs", "en"], default="auto", help="Game UI language"
    )

    p_vid = sub.add_parser("scan-video", help="Scan a recorded artifact scrolling video (MP4/MKV)")
    p_vid.add_argument("file", help="Path to video file")
    p_vid.add_argument(
        "--lang", choices=["auto", "chs", "en"], default="auto", help="Game UI language"
    )
    p_vid.add_argument("--fps", type=float, default=8.0, help="Target frame sampling rate (1-30)")

    sub.add_parser("list-windows", help="List visible candidate Windows desktop windows")

    args = parser.parse_args(argv)

    if args.cmd == "rpc":
        if args.pipe:
            if os.name != "nt" or not args.pipe.startswith("\\\\.\\pipe\\GIAO-scanner-") or not args.token:
                raise ValueError("Invalid scanner pipe")
            # Overlapped I/O: a synchronous handle would block every progress event while the
            # reader waits for the next request, stalling the scan once the OCR queue fills.
            pipe = OverlappedPipe.connect(args.pipe)
            reader = pipe.text_reader()
            writer = pipe.text_writer()
            writer.write(json.dumps({"token": args.token}) + "\n")
            writer.flush()
            server = JsonRpcServer(input_stream=reader, output_stream=writer)
            try:
                server.serve_forever()
            finally:
                server.runner.stop_scan("parent_closed")
                # Parent disconnection must also stop OCR pool threads and elevated input automation.
                os._exit(0)
        JsonRpcServer().serve_forever()
        return 0

    runner = ScannerRunner()
    if args.cmd == "list-windows":
        print(json.dumps(runner.list_windows(), ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "scan-image":
        res = runner.scan_image_files(args.files, language=args.lang)
        good_output = {
            "format": "GOOD",
            "version": 3,
            "source": "GIAO Scanner",
            "artifacts": res["artifacts"],
        }
        print(json.dumps(good_output, ensure_ascii=False, indent=2))
        return 0

    if args.cmd == "scan-video":
        res = runner.scan_video_file(args.file, language=args.lang, seek_fps=args.fps)
        good_output = {
            "format": "GOOD",
            "version": 3,
            "source": "GIAO Scanner Video",
            "artifacts": res["artifacts"],
        }
        print(json.dumps(good_output, ensure_ascii=False, indent=2))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
