export function formatNumber(value: number | null, digits = 2): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatPct(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = formatNumber(value, 2);
  return `${value > 0 ? "+" : ""}${text}%`;
}

export function formatTime(value: string | null): string {
  if (!value || !Number.isFinite(Date.parse(value))) return "zaman yok";
  return new Date(value).toLocaleString("tr-TR");
}

export function tone(value: number | null): string {
  if (value == null || value === 0) return "";
  return value > 0 ? "up" : "down";
}
