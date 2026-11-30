"""
AISecGuard — CSV Formula Injection Sanitization Helpers
Prevents spreadsheet formula execution when exporting untrusted cell strings.
"""

from __future__ import annotations

from typing import Any

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: Any) -> Any:
    """Prefix string values starting with spreadsheet formula characters."""
    if value is None or isinstance(value, (int, float, bool)):
        return value
    text = str(value)
    if text and text[0] in _FORMULA_PREFIXES:
        return f"'{text}"
    return text


def sanitize_csv_row(row: dict[str, Any]) -> dict[str, Any]:
    """Return a copy of a CSV dictionary row with formula prefixes neutralized."""
    return {k: sanitize_csv_cell(v) for k, v in row.items()}
