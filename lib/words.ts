// Small helpers for writing numbers and names in sentences.

/** "1 file", "2 files", "1,200 files" */
export const count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** "840 bytes", "12 KB", "3.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return count(bytes, "byte");
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export const nameOfFile = (path: string) => path.slice(path.lastIndexOf("/") + 1);
