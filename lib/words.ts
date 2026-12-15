// Small helpers for writing numbers and names in sentences.

/** "1 file", "2 files", "1,200 files" */
export const count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** "840 bytes", "12 KB", "3.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return count(bytes, "byte");
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Names for a few files together. Two called "app.py" become "flask/app.py" and "sansio/app.py". */
export function namesOfFiles(paths: string[]): Map<string, string> {
  const twins = new Map<string, number>();
  for (const path of paths) twins.set(nameOfFile(path), (twins.get(nameOfFile(path)) ?? 0) + 1);
  return new Map(paths.map((path) => [path, twins.get(nameOfFile(path))! > 1 ? path.split("/").slice(-2).join("/") : nameOfFile(path)]));
}

export const nameOfFile = (path: string) => path.slice(path.lastIndexOf("/") + 1);
