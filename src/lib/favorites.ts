const KEY = "borsa101-favorites";

export function readFavorites(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function toggleFavorite(ticker: string): string[] {
  const current = new Set(readFavorites());
  if (current.has(ticker)) current.delete(ticker);
  else current.add(ticker);
  const next = Array.from(current);
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
