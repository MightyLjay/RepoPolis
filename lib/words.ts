// Small helpers for writing numbers and names in sentences.

/** "1 file", "2 files", "1,200 files" */
export const count = (n: number, word: string) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/** "840 bytes", "12 KB", "3.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return count(bytes, "byte");
  if (bytes < 1_000_000) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** "cart.ts", with as many of its folders as it takes to tell it from the project's other files with that name: "shop/cart.ts". */
export function namesOfFiles(paths: string[], files: { path: string }[]): Map<string, string> {
  const namesakes = new Map(paths.map((path) => [nameOfFile(path), [] as string[]]));
  for (const { path } of files) namesakes.get(nameOfFile(path))?.push(path);
  return new Map(paths.map((path) => {
    const folders = path.split("/");
    let name = folders.pop()!;
    let twins = namesakes.get(name)!.filter((other) => other !== path);
    while (twins.length && folders.length) {
      name = `${folders.pop()}/${name}`;
      twins = twins.filter((other) => `/${other}`.endsWith(`/${name}`));
    }
    return [path, name];
  }));
}

/** What a visitor should know about a project that's too big for one map. */
export const partOnly = ({ notMapped }: { notMapped?: number }) =>
  `This project is very big, so ${notMapped ? count(notMapped, "file") : "a part of it"} ${notMapped && notMapped > 1 ? "aren't" : "isn't"} on the map. Sample files and tests were left out first.`;

export const nameOfFile = (path: string) => path.slice(path.lastIndexOf("/") + 1);
export const isReadme = ({ path }: { path: string }) => /^readme/i.test(nameOfFile(path));
/** True in a folder with the name of the project itself, such as "packages/zod" in Zod. */
export const isInFolder = (name: string, path: string) => path.toLowerCase().split("/").slice(0, -1).includes(name.toLowerCase());
