from __future__ import annotations

import io
from typing import Any

# Windows serialises synchronous I/O on one pipe handle: while the RPC reader thread waits in
# ReadFile for the next request, every WriteFile (progress / completed events) from the scan
# threads blocks until Electron happens to send something. Overlapped I/O lets a pending read
# and concurrent writes proceed independently, like multiprocessing.connection.PipeConnection.

GENERIC_READ = 0x80000000
GENERIC_WRITE = 0x40000000
OPEN_EXISTING = 3
FILE_FLAG_OVERLAPPED = 0x40000000
ERROR_IO_PENDING = 997
ERROR_BROKEN_PIPE = 109
ERROR_PIPE_NOT_CONNECTED = 233
ERROR_OPERATION_ABORTED = 995
_EOF_ERRORS = (ERROR_BROKEN_PIPE, ERROR_PIPE_NOT_CONNECTED, ERROR_OPERATION_ABORTED)


def _winapi_module() -> Any:
    import _winapi

    return _winapi


class _OverlappedPipeRaw(io.RawIOBase):
    """One direction of an overlapped pipe handle; the handle itself is owned by OverlappedPipe."""

    def __init__(self, pipe: "OverlappedPipe", *, readable: bool) -> None:
        super().__init__()
        self._pipe = pipe
        self._readable = readable

    def readable(self) -> bool:
        return self._readable

    def writable(self) -> bool:
        return not self._readable

    def readinto(self, buffer: Any) -> int:
        data = self._pipe.read_chunk(len(buffer))
        n = len(data)
        buffer[:n] = data
        return n

    def write(self, data: Any) -> int:
        return self._pipe.write_all(bytes(data))


class OverlappedPipe:
    def __init__(self, handle: int, winapi: Any | None = None) -> None:
        self._winapi = winapi or _winapi_module()
        self._handle = handle
        self._closed = False

    @classmethod
    def connect(cls, name: str) -> "OverlappedPipe":
        winapi = _winapi_module()
        handle = winapi.CreateFile(
            name,
            GENERIC_READ | GENERIC_WRITE,
            0,
            0,
            OPEN_EXISTING,
            FILE_FLAG_OVERLAPPED,
            0,
        )
        return cls(handle, winapi)

    def read_chunk(self, size: int) -> bytes:
        if self._closed or size <= 0:
            return b""
        try:
            ov, err = self._winapi.ReadFile(self._handle, max(1, min(size, 65536)), overlapped=True)
        except OSError as exc:
            if getattr(exc, "winerror", None) in _EOF_ERRORS:
                return b""
            raise
        try:
            _, err = ov.GetOverlappedResult(True)
        except OSError as exc:
            if getattr(exc, "winerror", None) in _EOF_ERRORS:
                return b""
            raise
        if err in _EOF_ERRORS:
            return b""
        return bytes(ov.getbuffer())

    def write_all(self, data: bytes) -> int:
        view = memoryview(data)
        total = 0
        while total < len(view):
            if self._closed:
                raise BrokenPipeError("scanner pipe closed")
            ov, err = self._winapi.WriteFile(self._handle, bytes(view[total:]), overlapped=True)
            written, err = ov.GetOverlappedResult(True)
            if err in _EOF_ERRORS:
                raise BrokenPipeError("scanner pipe closed")
            if written <= 0:
                raise BrokenPipeError("scanner pipe write returned 0 bytes")
            total += written
        return total

    def text_reader(self) -> io.TextIOWrapper:
        return io.TextIOWrapper(
            io.BufferedReader(_OverlappedPipeRaw(self, readable=True)),
            encoding="utf-8",
            newline="\n",
        )

    def text_writer(self) -> io.TextIOWrapper:
        return io.TextIOWrapper(
            _OverlappedPipeRaw(self, readable=False),
            encoding="utf-8",
            newline="\n",
            write_through=True,
        )

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            self._winapi.CloseHandle(self._handle)
        except OSError:
            pass
