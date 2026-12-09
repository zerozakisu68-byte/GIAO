from __future__ import annotations

import ctypes
import math
import sys
import threading
import time
from dataclasses import dataclass
from typing import Any, Callable

import numpy as np

if sys.platform == "win32":
    import mss
    import win32api
    import win32con
    import win32gui
    import win32process
    import win32ui

    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass

GENSHIN_TITLE_HINTS = ("原神", "genshin impact")
GENSHIN_PROCESS_NAMES = ("yuanshen.exe", "genshinimpact.exe")
VK_F9 = 0x78
VK_ESCAPE = 0x1B
VK_MENU = 0x12
ASFW_ANY = 0xFFFFFFFF
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
TOKEN_QUERY = 0x0008
TOKEN_ELEVATION = 20

INPUT_MOUSE = 0
MOUSEEVENTF_MOVE = 0x0001
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
MOUSEEVENTF_WHEEL = 0x0800
MOUSEEVENTF_VIRTUALDESK = 0x4000
MOUSEEVENTF_ABSOLUTE = 0x8000
SM_XVIRTUALSCREEN = 76
SM_YVIRTUALSCREEN = 77
SM_CXVIRTUALSCREEN = 78
SM_CYVIRTUALSCREEN = 79


if sys.platform == "win32":
    ULONG_PTR = ctypes.c_uint64 if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_uint32

    class _MOUSEINPUT(ctypes.Structure):
        _fields_ = [
            ("dx", ctypes.c_long),
            ("dy", ctypes.c_long),
            ("mouseData", ctypes.c_uint32),
            ("dwFlags", ctypes.c_uint32),
            ("time", ctypes.c_uint32),
            ("dwExtraInfo", ULONG_PTR),
        ]

    class _KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ("wVk", ctypes.c_uint16),
            ("wScan", ctypes.c_uint16),
            ("dwFlags", ctypes.c_uint32),
            ("time", ctypes.c_uint32),
            ("dwExtraInfo", ULONG_PTR),
        ]

    class _HARDWAREINPUT(ctypes.Structure):
        _fields_ = [
            ("uMsg", ctypes.c_uint32),
            ("wParamL", ctypes.c_uint16),
            ("wParamH", ctypes.c_uint16),
        ]

    class _INPUT_UNION(ctypes.Union):
        _fields_ = [
            ("mi", _MOUSEINPUT),
            ("ki", _KEYBDINPUT),
            ("hi", _HARDWAREINPUT),
        ]

    class _INPUT(ctypes.Structure):
        _fields_ = [
            ("type", ctypes.c_uint32),
            ("union", _INPUT_UNION),
        ]


class ForegroundMismatchError(RuntimeError):
    """Raised when the target game window is NOT in the foreground during a foreground-locked operation."""

    def __init__(self, expected_hwnd: int, actual_hwnd: int, actual_title: str) -> None:
        self.expected_hwnd = expected_hwnd
        self.actual_hwnd = actual_hwnd
        self.actual_title = actual_title
        super().__init__(
            f"目标窗口未置顶（当前前台窗口：{actual_title or '未知'}，hwnd={actual_hwnd}）"
        )


@dataclass
class WindowInfo:
    hwnd: int
    title: str
    width: int
    height: int
    left: int
    top: int
    dpi_scale: float
    is_genshin: bool
    is_elevated: bool = False

    def to_dict(self) -> dict[str, Any]:
        return {
            "hwnd": self.hwnd,
            "title": self.title,
            "width": self.width,
            "height": self.height,
            "left": self.left,
            "top": self.top,
            "dpiScale": round(self.dpi_scale, 2),
            "isGenshin": self.is_genshin,
            "isElevated": self.is_elevated,
        }


def is_process_admin() -> bool:
    """Returns True if the current Python scanner process runs with Administrator privileges."""
    if sys.platform != "win32":
        return False
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def is_window_elevated(hwnd: int) -> bool:
    """
    Checks whether the process owning `hwnd` runs with elevated (Admin) privileges.
    If the current process is non-admin and OpenProcess returns Access Denied (error 5),
    the target window is elevated/protected (e.g. Genshin Impact anti-cheat).
    """
    if sys.platform != "win32":
        return False
    try:
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        if not pid:
            return False
        kernel32 = ctypes.windll.kernel32
        advapi32 = ctypes.windll.advapi32
        h_proc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not h_proc:
            err = ctypes.get_last_error() or kernel32.GetLastError()
            return err == 5  # ERROR_ACCESS_DENIED -> elevated/protected process
        try:
            h_token = ctypes.c_void_p()
            if not advapi32.OpenProcessToken(h_proc, TOKEN_QUERY, ctypes.byref(h_token)):
                return False
            try:
                elevation = ctypes.c_ulong(0)
                ret_len = ctypes.c_ulong(0)
                ok = advapi32.GetTokenInformation(
                    h_token,
                    TOKEN_ELEVATION,
                    ctypes.byref(elevation),
                    ctypes.sizeof(elevation),
                    ctypes.byref(ret_len),
                )
                return bool(ok and elevation.value != 0)
            finally:
                kernel32.CloseHandle(h_token)
        finally:
            kernel32.CloseHandle(h_proc)
    except Exception:
        return False


def is_frame_blank(img_bgr: np.ndarray | None) -> bool:
    """Detects all-black / blank frames returned when a window is minimized or DX-blocked."""
    if img_bgr is None or img_bgr.size == 0:
        return True
    sample = img_bgr[::8, ::8]
    return float(sample.mean()) < 4.0 and float(sample.std()) < 3.0


def get_async_key_pressed(vk_code: int) -> bool:
    if sys.platform != "win32":
        return False
    try:
        return bool(win32api.GetAsyncKeyState(vk_code) & 0x8000)
    except Exception:
        return False


def is_emergency_stop_pressed() -> bool:
    """Checks whether F9 or Escape emergency-stop key is currently pressed (non-blocking)."""
    return get_async_key_pressed(VK_F9) or get_async_key_pressed(VK_ESCAPE)


def get_cursor_pos() -> tuple[int, int]:
    if sys.platform != "win32":
        return (0, 0)
    try:
        x, y = win32api.GetCursorPos()
        return (int(x), int(y))
    except Exception:
        return (0, 0)


def get_foreground_window_info() -> tuple[int, str]:
    if sys.platform != "win32":
        return (0, "")
    try:
        fg = int(win32gui.GetForegroundWindow() or 0)
        title = win32gui.GetWindowText(fg).strip() if fg else ""
        return (fg, title)
    except Exception:
        return (0, "")


def is_window_foreground(hwnd: int) -> bool:
    if sys.platform != "win32" or not hwnd:
        return False
    fg, _ = get_foreground_window_info()
    return fg == int(hwnd)


def _get_window_dpi_scale(hwnd: int) -> float:
    if sys.platform != "win32":
        return 1.0
    try:
        dpi = ctypes.windll.user32.GetDpiForWindow(hwnd)
        if dpi and dpi > 0:
            return float(dpi) / 96.0
    except Exception:
        pass
    return 1.0


def _get_window_process_name(hwnd: int) -> str:
    if sys.platform != "win32":
        return ""
    try:
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        if not pid:
            return ""
        kernel32 = ctypes.windll.kernel32
        h_proc = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not h_proc:
            return ""
        try:
            buf = ctypes.create_unicode_buffer(512)
            size = ctypes.c_ulong(512)
            if kernel32.QueryFullProcessImageNameW(h_proc, 0, buf, ctypes.byref(size)):
                full_path = buf.value
                return full_path.rsplit("\\", 1)[-1].lower()
        finally:
            kernel32.CloseHandle(h_proc)
    except Exception:
        pass
    return ""


def list_candidate_windows() -> list[WindowInfo]:
    """Enumerates visible top-level windows with Genshin Impact prioritized first."""
    if sys.platform != "win32":
        return []

    found: list[WindowInfo] = []

    def enum_cb(hwnd: int, _extra: Any) -> bool:
        if not win32gui.IsWindowVisible(hwnd):
            return True
        title = win32gui.GetWindowText(hwnd).strip()
        if not title:
            return True
        lower = title.lower()
        # Never confuse GIAO's own window ("GIAO — 原神圣遗物桌面优化器") with Genshin Impact
        if "giao" in lower:
            return True

        proc_name = _get_window_process_name(hwnd)
        is_genshin = (proc_name in GENSHIN_PROCESS_NAMES) or (
            any(hint in lower for hint in GENSHIN_TITLE_HINTS)
        )
        is_minimized = bool(win32gui.IsIconic(hwnd))
        if is_minimized and not is_genshin:
            return True

        try:
            if is_minimized:
                w, h = 1920, 1080
                screen_left, screen_top = 0, 0
            else:
                c_left, c_top, c_right, c_bottom = win32gui.GetClientRect(hwnd)
                w = c_right - c_left
                h = c_bottom - c_top
                if w < 640 or h < 360:
                    return True
                screen_left, screen_top = win32gui.ClientToScreen(hwnd, (0, 0))
        except Exception:
            return True

        elevated = is_window_elevated(hwnd) if is_genshin else False
        display_title = f"{title} [已最小化]" if is_minimized else title
        found.append(
            WindowInfo(
                hwnd=int(hwnd),
                title=display_title,
                width=int(w),
                height=int(h),
                left=int(screen_left),
                top=int(screen_top),
                dpi_scale=_get_window_dpi_scale(hwnd),
                is_genshin=is_genshin,
                is_elevated=elevated,
            )
        )
        return True

    try:
        win32gui.EnumWindows(enum_cb, None)
    except Exception:
        pass
    found.sort(key=lambda x: (not x.is_genshin, -(x.width * x.height), x.title))
    return found


def get_window_client_rect(hwnd: int) -> tuple[int, int, int, int]:
    if sys.platform != "win32":
        raise RuntimeError("Windows capture is only supported on Windows")
    c_left, c_top, c_right, c_bottom = win32gui.GetClientRect(hwnd)
    w = c_right - c_left
    h = c_bottom - c_top
    if w <= 0 or h <= 0:
        raise RuntimeError("目标窗口已最小化或无有效客户区，请先还原窗口")
    screen_left, screen_top = win32gui.ClientToScreen(hwnd, (0, 0))
    return int(screen_left), int(screen_top), int(w), int(h)


def _capture_via_print_window(hwnd: int) -> np.ndarray | None:
    """
    Captures target window surface via Win32 PrintWindow(PW_RENDERFULLCONTENT = 2).
    Note: DX11 exclusive/flip-model games like Genshin Impact frequently return blank frames here.
    """
    try:
        w_left, w_top, w_right, w_bottom = win32gui.GetWindowRect(hwnd)
        full_w = w_right - w_left
        full_h = w_bottom - w_top
        c_screen_left, c_screen_top, client_w, client_h = get_window_client_rect(hwnd)
        if full_w <= 0 or full_h <= 0:
            return None

        hwnd_dc = win32gui.GetWindowDC(hwnd)
        mfc_dc = win32ui.CreateDCFromHandle(hwnd_dc)
        save_dc = mfc_dc.CreateCompatibleDC()
        bmp = win32ui.CreateBitmap()
        bmp.CreateCompatibleBitmap(mfc_dc, full_w, full_h)
        save_dc.SelectObject(bmp)
        try:
            ok = ctypes.windll.user32.PrintWindow(hwnd, save_dc.GetSafeHdc(), 2)
            if not ok:
                return None
            bmp_str = bmp.GetBitmapBits(True)
            img = np.frombuffer(bmp_str, dtype=np.uint8).reshape((full_h, full_w, 4))
            bgr = img[:, :, :3].copy()
        finally:
            win32gui.DeleteObject(bmp.GetHandle())
            save_dc.DeleteDC()
            mfc_dc.DeleteDC()
            win32gui.ReleaseDC(hwnd, hwnd_dc)

        ox = max(0, c_screen_left - w_left)
        oy = max(0, c_screen_top - w_top)
        ex = min(full_w, ox + client_w)
        ey = min(full_h, oy + client_h)
        if ex <= ox or ey <= oy:
            return bgr
        return bgr[oy:ey, ox:ex].copy()
    except Exception:
        return None


def _capture_via_mss(hwnd: int) -> np.ndarray:
    left, top, width, height = get_window_client_rect(hwnd)
    with mss.MSS() as sct:
        raw = sct.grab({"left": left, "top": top, "width": width, "height": height})
        arr = np.asarray(raw, dtype=np.uint8)
        return arr[:, :, :3].copy()


class FastScreenCapturer:
    """
    Reuses a persistent MSS handle to capture only the exact client sub-rectangle
    (e.g. just the right-side artifact card or left grid) in ~2-4ms instead of grabbing
    the entire 1080p/4K window on every single cell click.
    """

    def __init__(self) -> None:
        self._sct: Any = None

    def __enter__(self) -> "FastScreenCapturer":
        if sys.platform == "win32":
            self._sct = mss.MSS()
        return self

    def __exit__(self, *_exc: Any) -> None:
        if self._sct is not None:
            try:
                self._sct.close()
            except Exception:
                pass
            self._sct = None

    def capture_client_subrect(
        self,
        hwnd: int,
        rel_x: int,
        rel_y: int,
        width: int,
        height: int,
        *,
        require_foreground: bool = True,
    ) -> np.ndarray:
        if require_foreground:
            fg_hwnd, fg_title = get_foreground_window_info()
            if fg_hwnd != int(hwnd):
                raise ForegroundMismatchError(int(hwnd), fg_hwnd, fg_title)
        left, top, cw, ch = get_window_client_rect(hwnd)
        rx = max(0, min(cw - 1, int(rel_x)))
        ry = max(0, min(ch - 1, int(rel_y)))
        rw = max(1, min(cw - rx, int(width)))
        rh = max(1, min(ch - ry, int(height)))
        region = {"left": left + rx, "top": top + ry, "width": rw, "height": rh}
        if self._sct is None and sys.platform == "win32":
            self._sct = mss.MSS()
        raw = self._sct.grab(region)
        arr = np.asarray(raw, dtype=np.uint8)
        return arr[:, :, :3].copy()


def capture_window_client_ex(
    hwnd: int, *, require_foreground: bool = False
) -> tuple[np.ndarray | None, str]:
    """
    Pure visual capture of the target window's client area (BGR NumPy array + method tag).
    - When `require_foreground=True`: hard-asserts `GetForegroundWindow() == hwnd` before
      capturing via MSS so we NEVER silently photograph GIAO or another overlapping window.
    - When `require_foreground=False` (manual watch): uses MSS directly when Genshin is
      foreground; when Genshin is occluded, tries DWM PrintWindow and returns (None,
      "occluded_blank") if DX11 returns blank instead of capturing an unrelated window.
    Never reads game memory.
    """
    fg_hwnd, fg_title = get_foreground_window_info()
    if require_foreground:
        if fg_hwnd != int(hwnd):
            raise ForegroundMismatchError(int(hwnd), fg_hwnd, fg_title)
        return _capture_via_mss(hwnd), "mss_foreground"

    if fg_hwnd == int(hwnd):
        return _capture_via_mss(hwnd), "mss_foreground"

    pw_img = _capture_via_print_window(hwnd)
    if pw_img is not None and not is_frame_blank(pw_img):
        return pw_img, "print_window"

    return None, "occluded_blank"


def capture_window_client(hwnd: int) -> np.ndarray:
    """Backwards-compatible wrapper returning a BGR array (or empty frame if occluded)."""
    img, _ = capture_window_client_ex(hwnd, require_foreground=False)
    if img is None:
        return np.zeros((16, 16, 3), dtype=np.uint8)
    return img


def focus_window(hwnd: int, timeout_sec: float = 1.1) -> tuple[bool, int, str]:
    """
    Reliably brings `hwnd` to the foreground on Windows 10/11 using AllowSetForegroundWindow,
    AttachThreadInput handoff, and Alt-key foreground-lock release, then hard-verifies
    `GetForegroundWindow() == hwnd`.
    """
    if sys.platform != "win32" or not hwnd:
        return (False, 0, "")

    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    deadline = time.monotonic() + max(0.25, timeout_sec)

    try:
        user32.AllowSetForegroundWindow(ASFW_ANY)
    except Exception:
        pass

    try:
        if win32gui.IsIconic(hwnd):
            win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
            time.sleep(0.12)
    except Exception:
        pass

    attempt = 0
    while True:
        fg_hwnd, fg_title = get_foreground_window_info()
        if fg_hwnd == int(hwnd):
            return (True, fg_hwnd, fg_title)
        if time.monotonic() >= deadline and attempt > 0:
            return (False, fg_hwnd, fg_title)

        cur_tid = int(kernel32.GetCurrentThreadId())
        fg_tid = int(win32process.GetWindowThreadProcessId(fg_hwnd)[0]) if fg_hwnd else 0
        target_tid = 0
        try:
            target_tid = int(win32process.GetWindowThreadProcessId(hwnd)[0])
        except Exception:
            pass

        attached_fg = False
        attached_target = False
        try:
            if fg_tid and fg_tid != cur_tid:
                attached_fg = bool(user32.AttachThreadInput(cur_tid, fg_tid, True))
            if target_tid and target_tid != cur_tid and target_tid != fg_tid:
                attached_target = bool(user32.AttachThreadInput(cur_tid, target_tid, True))

            if attempt >= 1:
                # Standard Windows Alt-key tap to lift background foreground lock
                win32api.keybd_event(VK_MENU, 0, 0, 0)
                win32api.keybd_event(VK_MENU, 0, win32con.KEYEVENTF_KEYUP, 0)

            win32gui.ShowWindow(hwnd, win32con.SW_SHOW)
            try:
                win32gui.BringWindowToTop(hwnd)
            except Exception:
                pass
            try:
                win32gui.SetForegroundWindow(hwnd)
            except Exception:
                pass
        finally:
            if attached_target:
                try:
                    user32.AttachThreadInput(cur_tid, target_tid, False)
                except Exception:
                    pass
            if attached_fg:
                try:
                    user32.AttachThreadInput(cur_tid, fg_tid, False)
                except Exception:
                    pass

        attempt += 1
        time.sleep(0.14)


def _send_mouse_input(flags: int, mouse_data: int = 0, dx: int = 0, dy: int = 0) -> None:
    if sys.platform != "win32":
        return
    inp = _INPUT()
    inp.type = INPUT_MOUSE
    inp.union.mi = _MOUSEINPUT(
        dx=dx,
        dy=dy,
        mouseData=ctypes.c_uint32(mouse_data & 0xFFFFFFFF).value,
        dwFlags=flags,
        time=0,
        dwExtraInfo=0,
    )
    ctypes.windll.user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(_INPUT))


def _send_mouse_move_abs(sx: int, sy: int) -> None:
    """Moves cursor via both SetCursorPos and SendInput(ABSOLUTE) so Unity PointerEnter updates."""
    if sys.platform != "win32":
        return
    win32api.SetCursorPos((sx, sy))
    user32 = ctypes.windll.user32
    vx = int(user32.GetSystemMetrics(SM_XVIRTUALSCREEN))
    vy = int(user32.GetSystemMetrics(SM_YVIRTUALSCREEN))
    vw = max(1, int(user32.GetSystemMetrics(SM_CXVIRTUALSCREEN)))
    vh = max(1, int(user32.GetSystemMetrics(SM_CYVIRTUALSCREEN)))
    abs_x = int(round(((sx - vx) * 65535.0) / max(1, vw - 1)))
    abs_y = int(round(((sy - vy) * 65535.0) / max(1, vh - 1)))
    _send_mouse_input(
        MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK,
        dx=abs_x,
        dy=abs_y,
    )


def send_client_click(
    hwnd: int, rel_x: int, rel_y: int, *, hold_ms: int = 35, settle_ms: int = 28
) -> tuple[int, int]:
    """
    Standard OS SendInput left-click in client coordinates (only used in explicit auto_scroll mode).
    Returns physical screen (sx, sy) where the cursor was positioned.
    """
    if sys.platform != "win32":
        return (0, 0)
    left, top, _, _ = get_window_client_rect(hwnd)
    sx, sy = int(left + rel_x), int(top + rel_y)
    _send_mouse_move_abs(sx, sy)
    time.sleep(max(0.010, settle_ms / 1000.0))
    _send_mouse_input(MOUSEEVENTF_LEFTDOWN)
    time.sleep(max(0.020, hold_ms / 1000.0))
    _send_mouse_input(MOUSEEVENTF_LEFTUP)
    return (sx, sy)


def send_client_scroll(
    hwnd: int,
    rel_x: int,
    rel_y: int,
    notches: int = -15,
    *,
    notch_delay_ms: int = 15,
) -> tuple[int, int]:
    """Standard OS SendInput mouse wheel scroll used only in explicit auto_scroll mode."""
    if sys.platform != "win32":
        return (0, 0)
    left, top, _, _ = get_window_client_rect(hwnd)
    sx, sy = int(left + rel_x), int(top + rel_y)
    _send_mouse_move_abs(sx, sy)
    time.sleep(0.015)
    step_sec = max(0.008, notch_delay_ms / 1000.0)
    for _ in range(abs(notches)):
        delta = 120 if notches > 0 else -120
        _send_mouse_input(MOUSEEVENTF_WHEEL, mouse_data=delta)
        time.sleep(step_sec)
    return (sx, sy)


class EmergencyStopMonitor:
    """
    Dedicated 15ms background watchdog thread that guarantees instant emergency stop even while
    RapidOCR inference is running on the worker thread:
      1. VK_F9 or VK_ESCAPE key tap (catches brief 20ms presses)
      2. User manual mouse displacement > `mouse_threshold_px` from expected auto-click point
      3. Target window losing foreground focus for >= 150ms (e.g. Alt+Tab)
    """

    def __init__(
        self,
        stop_event: threading.Event,
        target_hwnd: int = 0,
        *,
        watch_mouse: bool = False,
        watch_focus: bool = False,
        mouse_threshold_px: int = 90,
        poll_interval_sec: float = 0.015,
        key_checker: Callable[[int], bool] | None = None,
        cursor_getter: Callable[[], tuple[int, int]] | None = None,
        foreground_getter: Callable[[], tuple[int, str]] | None = None,
    ) -> None:
        self._stop_event = stop_event
        self._target_hwnd = int(target_hwnd)
        self._watch_mouse = watch_mouse
        self._watch_focus = watch_focus
        self._mouse_threshold_px = mouse_threshold_px
        self._poll_interval = max(0.005, poll_interval_sec)

        self._key_checker = key_checker or get_async_key_pressed
        self._cursor_getter = cursor_getter or get_cursor_pos
        self._foreground_getter = foreground_getter or get_foreground_window_info

        self._lock = threading.Lock()
        self._in_programmatic_move: bool = False
        self._expected_cursor: tuple[int, int] | None = None
        self._cursor_grace_until: float = 0.0
        self._done = threading.Event()
        self._thread: threading.Thread | None = None
        self.stop_reason: str = ""
        self.mouse_stop_detail: dict[str, Any] | None = None

    def set_expected_cursor(self, sx: int, sy: int, grace_sec: float = 0.09) -> None:
        with self._lock:
            self._expected_cursor = (int(sx), int(sy))
            self._cursor_grace_until = time.monotonic() + grace_sec

    def begin_programmatic_move(self) -> None:
        """Pauses user-mouse-displacement checks while the scanner itself moves & clicks."""
        with self._lock:
            self._in_programmatic_move = True

    def end_programmatic_move(self, grace_sec: float = 0.10) -> None:
        """Records the OS-reported cursor coordinate after a programmatic move and resumes watching."""
        actual_pos = self._cursor_getter()
        with self._lock:
            self._expected_cursor = (int(actual_pos[0]), int(actual_pos[1]))
            self._cursor_grace_until = time.monotonic() + grace_sec
            self._in_programmatic_move = False

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._done.clear()
        self._thread = threading.Thread(target=self._loop, name="giao-estop-watchdog", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._done.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=0.5)

    def _trigger(self, reason: str) -> None:
        if not self.stop_reason:
            self.stop_reason = reason
        self._stop_event.set()
        self._done.set()

    def _loop(self) -> None:
        focus_lost_since: float | None = None
        mouse_move_streak = 0
        while not self._done.is_set() and not self._stop_event.is_set():
            try:
                if self._key_checker(VK_F9):
                    self._trigger("hotkey_f9")
                    return
                if self._key_checker(VK_ESCAPE):
                    self._trigger("hotkey_esc")
                    return

                now = time.monotonic()
                if self._watch_mouse:
                    with self._lock:
                        in_prog = self._in_programmatic_move
                        exp = self._expected_cursor
                        grace_until = self._cursor_grace_until
                    if not in_prog and exp is not None and now >= grace_until:
                        cx, cy = self._cursor_getter()
                        dist = math.hypot(cx - exp[0], cy - exp[1])
                        if dist > self._mouse_threshold_px:
                            mouse_move_streak += 1
                            if mouse_move_streak >= 2:
                                self.mouse_stop_detail = {
                                    "expected": list(exp),
                                    "actual": [int(cx), int(cy)],
                                    "dist": round(dist, 1),
                                    "threshold": self._mouse_threshold_px,
                                }
                                self._trigger("mouse_moved")
                                return
                        else:
                            mouse_move_streak = 0
                    else:
                        mouse_move_streak = 0

                if self._watch_focus and self._target_hwnd:
                    fg_hwnd, _ = self._foreground_getter()
                    if fg_hwnd != self._target_hwnd:
                        if focus_lost_since is None:
                            focus_lost_since = now
                        elif now - focus_lost_since >= 0.15:
                            self._trigger("focus_lost")
                            return
                    else:
                        focus_lost_since = None
            except Exception:
                pass

            self._done.wait(self._poll_interval)
