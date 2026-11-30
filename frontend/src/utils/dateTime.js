/**
 * AISecGuard — Shared UTC-aware Date & Time Formatting Helpers
 *
 * Ensures naive ISO timestamps emitted by SQLite/legacy endpoints (which represent
 * UTC without a trailing 'Z') are parsed as UTC and converted accurately to the
 * browser's current local timezone.
 */

const NAIVE_ISO_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/;

export function parseUtcDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = String(value).trim();
  if (!raw) return null;

  const normalized = NAIVE_ISO_RE.test(raw) ? `${raw.replace(' ', 'T')}Z` : raw;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateTime(dateStr, { includeSeconds = false, fallback = '—' } = {}) {
  const parsed = parseUtcDate(dateStr);
  if (!parsed) return dateStr ? String(dateStr) : fallback;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
  });
}

export function formatTime(dateStr, { includeSeconds = false, fallback = '—' } = {}) {
  const parsed = parseUtcDate(dateStr);
  if (!parsed) return dateStr ? String(dateStr) : fallback;
  return parsed.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
  });
}
