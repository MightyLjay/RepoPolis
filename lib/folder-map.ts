// Maps a folder someone picked. It runs in a background thread (folder-worker.ts), so the page doesn't freeze
// on big projects.
import { buildRepoMap, type OnRead } from "./analyze.ts";
import { mediaKind, toSourceFiles, type RawFile } from "./files.ts";
import { languageOf } from "./languages.ts";
import type { PickedFolder } from "./folder.ts";
import { NOTE_BYTES, readUnityNote, type UnityCodes } from "./games.ts";
import type { CodeParser } from "./parser.ts";
import { isProblem, Problem } from "./problem.ts";
import type { RepoMap } from "./types.ts";

/** A reason we can explain is shown as it is. Anything else is a surprise: a general message, details in the console. */
export async function mapPickedFolder(folder: PickedFolder, parser: CodeParser, onRead?: OnRead): Promise<{ map: RepoMap } | { error: string }> {
  try {
    parser.prepare(new Set(folder.files.map((f) => languageOf(f.path))));
    const entries: RawFile[] = [];
    let unreadable = 0;
    for (const { path, file } of folder.files) {
      // One locked or just deleted file shouldn't stop the whole folder.
      const data = mediaKind(path) ? new ArrayBuffer(0) : await file.arrayBuffer().catch(() => null);
      if (data) entries.push({ path, size: file.size, data: new Uint8Array(data) });
      else unreadable++;
    }
    if (!entries.length && unreadable) throw new Problem("None of the files in that folder could be read. Check that they still exist and that you may open them.", 422);
    const { files, binary } = toSourceFiles(entries), codes: UnityCodes = new Map();
    await Promise.all((folder.notes ?? []).map(async ({ path, file }) => readUnityNote(path, await file.slice(0, NOTE_BYTES).text().catch(() => ""), codes)));
    const map = await buildRepoMap(
      {
        repo: { source: "local", name: folder.name, ref: "local" },
        files,
        skipped: folder.skipped + binary + unreadable,
        tooMany: folder.tooMany,
        leftOut: folder.leftOut,
        codes,
      },
      parser,
      undefined,
      onRead,
    );
    return { map };
  } catch (err) {
    if (isProblem(err)) return { error: err.message };
    console.error(err);
    return { error: "Something went wrong while reading that folder. Please try again." };
  }
}

/**
 * Maps the folder and posts the result to the page. Posting copies the map, which can fail when it's huge, and the
 * page would wait for ever: then it hears why instead.
 */
export async function answerFolder(folder: PickedFolder, parser: CodeParser, post: (message: { map: RepoMap } | { error: string }) => void, onRead?: OnRead): Promise<void> {
  const result = await mapPickedFolder(folder, parser, onRead);
  try {
    post(result);
  } catch (err) {
    console.error(err);
    post({ error: "That folder's map was too big to hand over to the page. Try a smaller folder, such as the one with the code." });
  }
}
