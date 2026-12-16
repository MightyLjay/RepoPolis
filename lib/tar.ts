// A tiny reader for .tar.gz archives, so the whole repo arrives in one download
// with no extra npm packages. Handles the ustar, pax and GNU long-name headers GitHub uses.
import { gunzipSync } from "node:zlib";
import { LIMITS, mediaKind, type RawFile } from "./files.ts";

export interface TarResult {
  entries: RawFile[];
  /** GitHub puts the commit SHA in the archive's global header comment. */
  comment?: string;
}

const BLOCK = 512;

function readString(buf: Buffer, start: number, length: number): string {
  const slice = buf.subarray(start, start + length);
  const nul = slice.indexOf(0);
  return slice.subarray(0, nul === -1 ? slice.length : nul).toString("utf8");
}

function readOctal(buf: Buffer, start: number, length: number): number {
  const text = readString(buf, start, length).trim();
  return text ? parseInt(text, 8) : 0;
}

/** pax records look like "27 path=some/long/name.ts\n". */
function parsePax(data: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < data.length) {
    const space = data.indexOf(0x20, i);
    if (space === -1) break;
    const len = parseInt(data.subarray(i, space).toString("utf8"), 10);
    if (!len || len < 1) break;
    const record = data.subarray(space + 1, i + len - 1).toString("utf8");
    const eq = record.indexOf("=");
    if (eq > 0) out[record.slice(0, eq)] = record.slice(eq + 1);
    i += len;
  }
  return out;
}

export function readTarGz(
  gz: Buffer,
  opts: { stripFirstFolder?: boolean; keep?: (path: string, size: number) => boolean; maxBytes?: number } = {},
): TarResult {
  let tar: Buffer;
  try {
    tar = gunzipSync(gz, { maxOutputLength: opts.maxBytes ?? LIMITS.maxUnpackedBytes });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE") throw new Error("This repo is too big for RepoAtlas right now.");
    throw new Error("The download from GitHub was damaged. Please try again.");
  }
  const entries: RawFile[] = [];
  let comment: string | undefined;
  let nextPath: string | undefined;
  let offset = 0;

  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((b) => b === 0)) break; // two empty blocks end the archive

    let name = readString(header, 0, 100);
    const size = readOctal(header, 124, 12);
    const type = String.fromCharCode(header[156] || 48); // "0" when empty
    const magic = readString(header, 257, 6);
    const prefix = magic.startsWith("ustar") ? readString(header, 345, 155) : "";
    if (prefix) name = `${prefix}/${name}`;

    const dataStart = offset + BLOCK;
    const data = tar.subarray(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    if (type === "g") {
      comment = parsePax(data).comment ?? comment;
      continue;
    }
    if (type === "x") {
      nextPath = parsePax(data).path ?? nextPath;
      continue;
    }
    if (type === "L") {
      nextPath = readString(data, 0, data.length);
      continue;
    }

    if (nextPath) {
      name = nextPath;
      nextPath = undefined;
    }
    if (type !== "0" && type !== "\0") continue; // folders, links and the like

    let path = name.replace(/\\/g, "/");
    if (opts.stripFirstFolder) {
      const slash = path.indexOf("/");
      path = slash === -1 ? path : path.slice(slash + 1);
    }
    if (!path) continue;
    if (opts.keep && !opts.keep(path, size)) continue; // `keep` sees every file, also the ones it refuses
    entries.push({ path, size, data: mediaKind(path) ? new Uint8Array() : Buffer.from(data) });
  }

  return { entries, comment };
}
