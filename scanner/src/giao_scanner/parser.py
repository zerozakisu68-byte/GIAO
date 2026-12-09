from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Literal

from rapidfuzz import fuzz, process

from .dictionary import GenshinDictionary

LangCode = Literal["chs", "en"]

CJK_RE = re.compile(r"[\u4e00-\u9fff]")
LEVEL_RE = re.compile(r"^\s*[+＋十tT]\s*(\d{1,2})\s*$")
LEVEL_INLINE_RE = re.compile(r"[+＋]\s*(\d{1,2})\b")
SUBSTAT_RE = re.compile(
    r"^[·•\-\*\.\s]*(.+?)\s*[+＋]\s*([\d,，\.oOlI]+)\s*(%?)\s*(.*)$"
)
PURE_NUM_RE = re.compile(r"^\s*([\d,，\.oOlI]+)\s*(%?)\s*$")
UNACTIVATED_RE = re.compile(r"(待激活|未激活|待啟動|未啟動|待啟用|未啟用|unactivated)", re.IGNORECASE)
EQUIPPED_CHS_RE = re.compile(r"(.+?)(?:已装备|装备中|已裝備|裝備中)")
EQUIPPED_EN_RE = re.compile(r"equipped(?:\s+by)?[:\s]+(.+)", re.IGNORECASE)
SET_BONUS_STOP_RE = re.compile(r"(2件套|4件套|2件套裝|4件套裝|2-Piece|4-Piece)", re.IGNORECASE)


@dataclass
class OcrLine:
    text: str
    confidence: float = 0.99
    y_norm: float = 0.0  # 0.0 (top of card) .. 1.0 (bottom of card)


@dataclass
class ParsedArtifactResult:
    artifact: dict[str, Any]
    confidence: float
    detected_language: LangCode
    warnings: list[str] = field(default_factory=list)
    fingerprint: str = ""


def detect_language_from_lines(lines: list[OcrLine]) -> LangCode:
    cjk_chars = sum(len(CJK_RE.findall(ln.text)) for ln in lines)
    return "chs" if cjk_chars >= 2 else "en"


def clean_numeric_token(token: str) -> float | None:
    fixed = (
        token.strip()
        .replace("，", "")
        .replace(",", "")
        .replace("O", "0")
        .replace("o", "0")
        .replace("l", "1")
        .replace("I", "1")
    )
    # Remove accidental trailing/leading dots
    fixed = fixed.strip(".")
    try:
        return float(fixed)
    except ValueError:
        return None


def _fuzzy_match(query: str, choices: list[str], threshold: float = 68.0) -> tuple[str | None, float]:
    if not query or not choices:
        return None, 0.0
    res = process.extractOne(query, choices, scorer=fuzz.WRatio)
    if not res:
        return None, 0.0
    matched, score, _ = res
    if score >= threshold:
        return matched, float(score) / 100.0
    return None, float(score) / 100.0


def _resolve_stat_key(
    label: str,
    is_percent: bool,
    dictionary: GenshinDictionary,
    lang: LangCode,
    value_hint: float | None = None,
    allowed_keys: set[str] | None = None,
) -> tuple[str | None, float]:
    label_clean = re.sub(r"[·•\-\*\:\s]+", "", label) if lang == "chs" else label.strip()
    label_map = dictionary.stat_label_to_keys[lang]

    # Exact lookup first
    keys = label_map.get(label_clean)
    score = 1.0
    if not keys:
        matched_label, score = _fuzzy_match(label_clean, list(label_map.keys()), threshold=65.0)
        if not matched_label:
            return None, 0.0
        keys = label_map[matched_label]

    if allowed_keys is not None:
        filtered = [k for k in keys if k in allowed_keys]
        if filtered:
            keys = filtered

    if len(keys) == 1:
        return keys[0], score

    # Disambiguate hp vs hp_, atk vs atk_, def vs def_
    if is_percent:
        for k in keys:
            if k.endswith("_"):
                return k, score
    else:
        # If OCR dropped '%' but value is clearly a decimal percentage (e.g. 5.8 or 46.6)
        if value_hint is not None and value_hint < 75 and ("." in f"{value_hint}") and value_hint % 1 != 0:
            for k in keys:
                if k.endswith("_"):
                    return k, score
        for k in keys:
            if not k.endswith("_"):
                return k, score
    return keys[0], score


def _build_fingerprint(artifact: dict[str, Any]) -> str:
    subs = sorted(
        f"{s['key']}:{s['value']}"
        for s in artifact.get("substats", [])
        if s.get("key")
    )
    u_subs = sorted(
        f"{s['key']}:{s['value']}"
        for s in artifact.get("unactivatedSubstats", [])
        if s.get("key")
    )
    return "|".join(
        [
            str(artifact.get("setKey", "")),
            str(artifact.get("slotKey", "")),
            str(artifact.get("rarity", 5)),
            str(artifact.get("level", 0)),
            str(artifact.get("mainStatKey", "")),
            ",".join(subs),
            ",".join(u_subs),
            str(artifact.get("location", "")),
            "1" if artifact.get("lock") else "0",
            "1" if artifact.get("astralMark") else "0",
        ]
    )


def parse_artifact_lines(
    lines: list[OcrLine],
    dictionary: GenshinDictionary,
    *,
    language: Literal["auto", "chs", "en"] = "auto",
    rarity_hint: int = 5,
    lock_hint: bool = False,
    astral_hint: bool = False,
) -> ParsedArtifactResult:
    """
    Parses OCR text lines from a Genshin Impact artifact detail card (Simplified Chinese or English)
    into a validated GOOD v3 artifact object with confidence & warning diagnostics.
    """
    non_empty = [ln for ln in lines if ln.text and ln.text.strip()]
    lang: LangCode = (
        detect_language_from_lines(non_empty) if language == "auto" else language
    )

    warnings: list[str] = []
    match_scores: list[float] = [ln.confidence for ln in non_empty]

    set_key: str | None = None
    slot_key: str | None = None
    level: int | None = None
    main_stat_key: str | None = None
    main_stat_raw_val: float | None = None
    main_stat_is_pct = False
    location = ""
    substats: list[dict[str, Any]] = []
    unactivated_substats: list[dict[str, Any]] = []

    piece_map = dictionary.piece_to_set_slot[lang]
    set_map = dictionary.set_name_to_key[lang]
    slot_map = dictionary.slot_name_to_key[lang]
    char_map = dictionary.char_name_to_key[lang]

    # 1. Inspect top lines for piece name & slot name
    if non_empty:
        top_text = non_empty[0].text.strip()
        matched_piece, p_score = _fuzzy_match(top_text, list(piece_map.keys()), threshold=70.0)
        if matched_piece:
            set_key, slot_key = piece_map[matched_piece]
            match_scores.append(p_score)

    # Scan all lines for slot name, level, set name, equipped character, substats
    header_stat_candidates: list[tuple[int, str]] = []
    substat_zone_started = False

    for idx, ln in enumerate(non_empty):
        txt = ln.text.strip()

        # Check equipped character line (typically near bottom)
        m_eq_chs = EQUIPPED_CHS_RE.search(txt) if lang == "chs" else None
        m_eq_en = EQUIPPED_EN_RE.search(txt) if lang == "en" else None
        if m_eq_chs or m_eq_en:
            raw_char = (m_eq_chs.group(1) if m_eq_chs else m_eq_en.group(1)).strip(" :：·")
            matched_char, c_score = _fuzzy_match(raw_char, list(char_map.keys()), threshold=72.0)
            if matched_char:
                location = char_map[matched_char]
                match_scores.append(c_score)
            continue

        # Check set bonus header ("绝缘之旗印：" / "Emblem of Severed Fate:")
        if SET_BONUS_STOP_RE.search(txt):
            substat_zone_started = False
            continue

        # Check explicit slot line near top (e.g. "时之沙" / "Sands of Eon").
        # Always allow an unambiguous explicit slot line (>= 0.85) to override a fuzzy
        # piece-name slot match (e.g. "翠绿猎人的笃定" 1-char OCR noise matching "翠绿猎人的容器").
        if idx <= 4 or (0.0 < ln.y_norm <= 0.25):
            matched_slot, sl_score = _fuzzy_match(txt, list(slot_map.keys()), threshold=75.0)
            if matched_slot and (slot_key is None or sl_score >= 0.85):
                slot_key = slot_map[matched_slot]
                match_scores.append(sl_score)
                continue

        # Check level badge ("+20")
        m_lvl = LEVEL_RE.match(txt)
        if m_lvl:
            val_int = int(m_lvl.group(1))
            if 0 <= val_int <= 20:
                level = val_int
                substat_zone_started = True
                continue

        # Check substat line ("· 暴击率+10.5%" / "CRIT Rate+10.5%" / "...(待激活)")
        m_sub = SUBSTAT_RE.match(txt)
        if m_sub and (substat_zone_started or idx >= 3):
            raw_label, raw_num_str, pct_sign, trailing = m_sub.groups()
            # Guard against matching "+20" or set bonus text
            if len(raw_label.strip()) >= 2 and not SET_BONUS_STOP_RE.search(txt):
                num_val = clean_numeric_token(raw_num_str)
                if num_val is not None:
                    is_pct = pct_sign == "%" or (
                        "%" in trailing
                    )
                    allowed_subs = set(dictionary.substat_valid_values.get(str(rarity_hint), {}).keys())
                    sub_key, sub_score = _resolve_stat_key(
                        raw_label,
                        is_pct,
                        dictionary,
                        lang,
                        value_hint=num_val,
                        allowed_keys=allowed_subs,
                    )
                    if sub_key:
                        snapped, ok_snap = dictionary.snap_substat_value(
                            rarity_hint, sub_key, num_val
                        )
                        if not ok_snap:
                            warnings.append(f"副词条数值异常: {sub_key}={num_val}")
                        entry = {"key": sub_key, "value": snapped}
                        if UNACTIVATED_RE.search(txt) or UNACTIVATED_RE.search(trailing):
                            unactivated_substats.append(entry)
                        else:
                            substats.append(entry)
                        match_scores.append(sub_score)
                        substat_zone_started = True
                        continue

        # Check set name line (below substats, e.g. "绝缘之旗印:" or "Emblem of Severed Fate:")
        if idx >= 4 and len(txt) >= 2:
            cleaned_set = txt.rstrip(":： ")
            matched_set, s_score = _fuzzy_match(cleaned_set, list(set_map.keys()), threshold=82.0)
            if matched_set:
                if set_key is None or s_score > 0.90:
                    set_key = set_map[matched_set]
                match_scores.append(s_score)
                continue

        # Capture header main-stat label & numeric lines (before level badge)
        if level is None and idx >= 1 and (idx <= 5 or (0.0 < ln.y_norm <= 0.36)):
            m_num = PURE_NUM_RE.match(txt)
            if m_num:
                val = clean_numeric_token(m_num.group(1))
                if val is not None:
                    main_stat_raw_val = val
                    main_stat_is_pct = m_num.group(2) == "%"
            else:
                # Ignore slot line itself
                if txt not in slot_map:
                    header_stat_candidates.append((idx, txt))

    # Resolve main stat from header label candidate
    if slot_key == "flower":
        main_stat_key = "hp"
    elif slot_key == "plume":
        main_stat_key = "atk"
    else:
        for _, cand in header_stat_candidates:
            ms_key, ms_score = _resolve_stat_key(
                cand,
                main_stat_is_pct,
                dictionary,
                lang,
                value_hint=main_stat_raw_val,
            )
            if ms_key:
                main_stat_key = ms_key
                match_scores.append(ms_score)
                break

    # Fallback inline level detection if missed
    if level is None:
        for ln in non_empty:
            m = LEVEL_INLINE_RE.search(ln.text)
            if m and not SUBSTAT_RE.match(ln.text.strip()):
                v = int(m.group(1))
                if 0 <= v <= 20:
                    level = v
                    break

    # Fill safe defaults & attach clear warnings if anything was ambiguous
    if set_key is None:
        set_key = next(iter(dictionary.artifact_sets.keys()))
        warnings.append("未能确定圣遗物套装，请核对")
    if slot_key is None:
        slot_key = "flower"
        warnings.append("未能确定圣遗物部位，请核对")
    if level is None:
        level = 0
        warnings.append("未能识别强化等级，默认 +0")
    if main_stat_key is None:
        main_stat_key = "hp" if slot_key == "flower" else "atk" if slot_key == "plume" else "atk_"
        warnings.append("未能识别主词条，请核对")

    # Cross-check main stat value against level & rarity
    if main_stat_raw_val is not None:
        expected = dictionary.expected_main_stat_value(rarity_hint, main_stat_key, level)
        if expected is not None:
            tol = 1.0 if main_stat_key.endswith("_") else 50.0
            if abs(expected - main_stat_raw_val) > tol:
                warnings.append(
                    f"主词条数值与等级不一致 (识别 {main_stat_raw_val}, 预期 {expected})"
                )

    # Deduplicate substats & forbid mainStatKey collision
    seen_subs: set[str] = {main_stat_key}
    dedup_subs: list[dict[str, Any]] = []
    for sub in substats:
        k = sub["key"]
        if k in seen_subs:
            warnings.append(f"忽略冲突副词条: {k}")
            continue
        seen_subs.add(k)
        dedup_subs.append(sub)
        if len(dedup_subs) >= 4:
            break

    dedup_unact: list[dict[str, Any]] = []
    for sub in unactivated_substats:
        k = sub["key"]
        if k not in seen_subs:
            seen_subs.add(k)
            dedup_unact.append(sub)

    if len(dedup_subs) == 0:
        warnings.append("未识别到任何副词条，请检查截屏 ROI")

    artifact: dict[str, Any] = {
        "setKey": set_key,
        "slotKey": slot_key,
        "level": level,
        "rarity": rarity_hint,
        "mainStatKey": main_stat_key,
        "location": location,
        "lock": bool(lock_hint),
        "substats": dedup_subs,
    }
    if astral_hint:
        artifact["astralMark"] = True
    if dedup_unact:
        artifact["unactivatedSubstats"] = dedup_unact

    avg_conf = sum(match_scores) / len(match_scores) if match_scores else 0.0
    if warnings:
        avg_conf = min(avg_conf, 0.78)

    return ParsedArtifactResult(
        artifact=artifact,
        confidence=round(float(avg_conf), 3),
        detected_language=lang,
        warnings=warnings,
        fingerprint=_build_fingerprint(artifact),
    )
