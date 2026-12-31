/** Fold Turkish dotted/dotless I so ticker queries like isctr match ISCTR. */
export function foldSearch(value: string): string {
  return value
    .trim()
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .replace(/ı/g, "i")
    .toLocaleLowerCase("tr");
}
