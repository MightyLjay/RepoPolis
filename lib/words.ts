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

/** What a visitor should know about a project that's too big for one map. */
export const partOnly = ({ notMapped }: { notMapped?: number }) =>
  `This project is very big, so ${notMapped ? count(notMapped, "file") : "a part of it"} ${notMapped && notMapped > 1 ? "aren't" : "isn't"} on the map. Sample files and tests were left out first.`;

export const nameOfFile = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isReadme = ({ path }: { path: string }) => /^readme/i.test(nameOfFile(path));
/** True in a folder with the name of the project itself, such as "packages/zod" in Zod. */
export const isInFolder = (name: string, path: string) => path.toLowerCase().split("/").slice(0, -1).includes(name.toLowerCase());
