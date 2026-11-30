"""Shared constants. Division ids match the frontend `DivisionId` type (src/api/types.ts)."""
from __future__ import annotations

DIVISIONS: tuple[str, ...] = (
    "dhaka", "chattogram", "khulna", "rajshahi", "barishal", "sylhet", "rangpur", "mymensingh",
)

MONTHS: dict[str, int] = {
    m: i + 1
    for i, m in enumerate(
        ["january", "february", "march", "april", "may", "june", "july",
         "august", "september", "october", "november", "december"]
    )
}

# Static ordinal scales used in the monthly division dataset (Pollution, Density).
LEVEL_ORDINAL: dict[str, int] = {"very low": 0, "low": 1, "medium": 2, "high": 3}

RISK_LEVELS: tuple[str, ...] = ("low", "medium", "high")
RISK_ORDER: dict[str, int] = {r: i for i, r in enumerate(RISK_LEVELS)}

# Recent history (months) a division needs before a forecast can be produced:
# lag 0..2 plus the seasonal lag (same calendar month one year earlier = t-11).
MIN_HISTORY_MONTHS = 12

RANDOM_SEED = 42
