import os
import threading
import time
import uuid

import pytest

pytestmark = pytest.mark.skipif(os.name != "nt", reason="Windows named pipes only")


def _create_server(name: str):
    import _winapi

    return _winapi.CreateNamedPipe(
        name,
        _winapi.PIPE_ACCESS_DUPLEX | _winapi.FILE_FLAG_OVERLAPPED,
        0,  # PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT
        1,
        65536,
        65536,
        0,
        0,
    )


def _server_read(handle, size=65536) -> bytes:
    import _winapi

    ov, _ = _winapi.ReadFile(handle, size, overlapped=True)
    ov.GetOverlappedResult(True)
    return bytes(ov.getbuffer())


def _server_write(handle, data: bytes) -> None:
    import _winapi

    ov, _ = _winapi.WriteFile(handle, data, overlapped=True)
    ov.GetOverlappedResult(True)


def _connect_pair():
    import _winapi

    from giao_scanner.pipe_transport import OverlappedPipe

    name = rf"\\.\pipe\GIAO-scanner-test-{uuid.uuid4()}"
    server = _create_server(name)
    ov = _winapi.ConnectNamedPipe(server, overlapped=True)
    client = OverlappedPipe.connect(name)
    ov.GetOverlappedResult(True)
    return server, client


def test_events_flow_while_reader_waits_for_next_request():
    """Progress events must not wait for Electron to send another request (stalled scans at cell 12)."""
    import _winapi

    server, client = _connect_pair()
    try:
        reader = client.text_reader()
        writer = client.text_writer()
        lines: list[str] = []
        reader_thread = threading.Thread(target=lambda: lines.extend(reader), daemon=True)
        reader_thread.start()
        time.sleep(0.2)  # reader is now blocked in ReadFile

        done = threading.Event()

        def emit():
            writer.write('{"event":"progress"}\n')
            writer.flush()
            done.set()

        threading.Thread(target=emit, daemon=True).start()
        assert done.wait(2.0), "write blocked while the RPC reader waited for input"
        assert _server_read(server) == b'{"event":"progress"}\n'

        _server_write(server, b'{"id":1}\n{"id":2}\n')
        deadline = time.monotonic() + 2.0
        while len(lines) < 2 and time.monotonic() < deadline:
            time.sleep(0.01)
        assert lines == ['{"id":1}\n', '{"id":2}\n']
    finally:
        _winapi.CloseHandle(server)
    reader_thread.join(2.0)
    assert not reader_thread.is_alive(), "reader should end on a closed pipe"
    client.close()


def test_large_event_is_written_completely():
    import _winapi

    server, client = _connect_pair()
    try:
        writer = client.text_writer()
        payload = "x" * 300_000 + "\n"
        received = bytearray()

        def drain():
            while len(received) < len(payload):
                received.extend(_server_read(server))

        drainer = threading.Thread(target=drain, daemon=True)
        drainer.start()
        writer.write(payload)
        writer.flush()
        drainer.join(5.0)
        assert bytes(received) == payload.encode()
    finally:
        _winapi.CloseHandle(server)
        client.close()
