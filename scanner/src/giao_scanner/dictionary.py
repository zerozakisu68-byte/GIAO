from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any


def default_dict_path() -> Path:
    # Works from editable src install, packaged dir, and PyInstaller frozen bundle
    here = Path(__file__).resolve()
    candidates: list[Path] = []
    if getattr(sys, "frozen", False):
        meipass = getattr(sys, "_MEIPASS", "")
        if meipass:
            candidates.append(Path(meipass) / "resources" / "gi_dict.json")
        candidates.append(Path(sys.executable).resolve().parent / "resources" / "gi_dict.json")
    candidates.extend(
        [
            here.parents[2] / "resources" / "gi_dict.json",
            here.parent / "resources" / "gi_dict.json",
            Path.cwd() / "resources" / "gi_dict.json",
        ]
    )
    for p in candidates:
        if p.exists():
            return p
    raise FileNotFoundError(
        f"gi_dict.json not found in any expected location: {[str(c) for c in candidates]}"
    )


class GenshinDictionary:
    """Bilingual (chs / en) Genshin Impact 7.2 artifact dictionary exported from GO submodule."""

    def __init__(self, dict_path: Path | None = None) -> None:
        self.path = dict_path or default_dict_path()
        raw: dict[str, Any] = json.loads(self.path.read_text(encoding="utf-8"))
        self.go_version: str = raw.get("goVersion", "unknown")
        self.slots: dict[str, dict[str, str]] = raw["slots"]
        self.stat_keys: dict[str, dict[str, Any]] = raw["statKeys"]
        self.artifact_sets: dict[str, dict[str, Any]] = raw["artifactSets"]
        self.characters: dict[str, dict[str, str]] = raw["characters"]
        self.main_stat_display: dict[str, dict[str, list[float]]] = raw["mainStatDisplay"]
        self.substat_rolls: dict[str, dict[str, list[float]]] = raw["substatRolls"]
        self.substat_valid_values: dict[str, dict[str, list[float]]] = raw["substatValidValues"]

        # Fast reverse lookup maps keyed by language ('chs' / 'en')
        self.piece_to_set_slot: dict[str, dict[str, tuple[str, str]]] = {"chs": {}, "en": {}}
        self.set_name_to_key: dict[str, dict[str, str]] = {"chs": {}, "en": {}}
        self.slot_name_to_key: dict[str, dict[str, str]] = {"chs": {}, "en": {}}
        self.char_name_to_key: dict[str, dict[str, str]] = {"chs": {}, "en": {}}
        self.stat_label_to_keys: dict[str, dict[str, list[str]]] = {"chs": {}, "en": {}}

        self._build_indices()

    def _build_indices(self) -> None:
        for slot_key, names in self.slots.items():
            for src_lang, dst_lang in (("chs", "chs"), ("cht", "chs"), ("en", "en")):
                label = names.get(src_lang, "").strip()
                if label:
                    self.slot_name_to_key[dst_lang][label] = slot_key

        for set_key, info in self.artifact_sets.items():
            for src_lang, dst_lang in (("chs", "chs"), ("cht", "chs"), ("en", "en")):
                set_name = info.get(src_lang, "").strip()
                if set_name:
                    self.set_name_to_key[dst_lang][set_name] = set_key
                for slot_key, piece in info.get("pieces", {}).items():
                    piece_name = piece.get(src_lang, "").strip()
                    if piece_name:
                        self.piece_to_set_slot[dst_lang][piece_name] = (set_key, slot_key)

        for char_key, names in self.characters.items():
            # Map Traveler gender variants onto GOOD location key 'Traveler'
            loc_key = "Traveler" if char_key.startswith("Traveler") else char_key
            for src_lang, dst_lang in (("chs", "chs"), ("cht", "chs"), ("en", "en")):
                cname = names.get(src_lang, "").strip()
                if cname:
                    self.char_name_to_key[dst_lang][cname] = loc_key

        for stat_key, info in self.stat_keys.items():
            for src_lang, dst_lang in (("chs", "chs"), ("cht", "chs"), ("en", "en")):
                label = info.get(src_lang, "").strip()
                if label:
                    bucket = self.stat_label_to_keys[dst_lang].setdefault(label, [])
                    if stat_key not in bucket:
                        bucket.append(stat_key)

    def valid_substat_values(self, rarity: int, stat_key: str) -> list[float]:
        return self.substat_valid_values.get(str(rarity), {}).get(stat_key, [])

    def snap_substat_value(
        self, rarity: int, stat_key: str, raw_value: float
    ) -> tuple[float, bool]:
        """
        Snaps an OCR-extracted substat number onto the closest legal datamined roll sum.
        Returns (snapped_value, was_exact_or_close).
        """
        valid = self.valid_substat_values(rarity, stat_key)
        if not valid:
            return raw_value, True

        is_pct = stat_key.endswith("_")
        # Handle missing decimal point on percentage substats (e.g. 105 -> 10.5)
        candidate = raw_value
        if is_pct and candidate > valid[-1] * 1.5 and candidate / 10.0 <= valid[-1] * 1.15:
            candidate = round(candidate / 10.0, 1)

        best = min(valid, key=lambda v: abs(v - candidate))
        tol = 0.25 if is_pct else 2.5
        if abs(best - candidate) <= tol:
            return best, True
        return candidate, False

    def expected_main_stat_value(
        self, rarity: int, main_stat_key: str, level: int
    ) -> float | None:
        arr = self.main_stat_display.get(str(rarity), {}).get(main_stat_key)
        if not arr or level < 0 or level >= len(arr):
            return None
        return arr[level]
