// A tiny reader for .tar.gz archives, so the whole repo arrives in one download
// with no extra npm packages. Handles the ustar, pax and GNU long-name headers GitHub uses.
import { createGunzip } from "node:zlib";
import { LIMITS } from "./files.ts";
import { Problem } from "./problem.ts";

export interface TarVisitor {
  /** How many bytes of this file are needed: all, only the start, or 0. */
  want: (path: string, size: number) => number;
  /** Called for every file, with the bytes that were asked for. Copy them to keep them. */
  found: (path: string, size: number, data: Buffer) => void;
}

const BLOCK = 512;
export const TOO_BIG = "This repo is too big for RepoPolis right now.";
const DAMAGED = "The download from GitHub was damaged. Please try again.";

/** Unpacks a little at a time. The whole repo never has to fit in memory. */
class Unpacker {
  private parts: AsyncIterator<Buffer>;
  private part: Buffer = Buffer.alloc(0);
  private at = 0;
  private total = 0;
  private most: number;

  constructor(gz: Buffer, most: number) {
    this.most = most;
    const unzip = createGunzip({ chunkSize: 1 << 20 });
    unzip.end(gz);
    this.parts = unzip[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  }

  private async next(): Promise<boolean> {
    const { done, value } = await this.parts.next().catch(() => { throw new Problem(DAMAGED, 502); });
    if (done) return false;
    this.total += value.length;
    if (this.total > this.most) throw new Problem(TOO_BIG, 422);
    this.part = value;
    this.at = 0;
    return true;
  }

  /** The next bytes, or fewer at the end of the archive. */
  async take(bytes: number): Promise<Buffer> {
    if (this.part.length - this.at >= bytes) return this.part.subarray(this.at, (this.at += bytes));
    const pieces: Buffer[] = [];
    while (bytes > 0) {
      if (this.at === this.part.length && !(await this.next())) break;
      const piece = this.part.subarray(this.at, this.at + bytes);
      this.at += piece.length;
      bytes -= piece.length;
      pieces.push(piece);
    }
    return Buffer.concat(pieces);
  }

  async skip(bytes: number): Promise<void> {
    while (bytes > 0) {
      if (this.at === this.part.length && !(await this.next())) return;
      const step = Math.min(bytes, this.part.length - this.at);
      this.at += step;
      bytes -= step;
    }
  }

  /** Stops unpacking when we leave early. */
  async close(): Promise<void> {
    await this.parts.return?.();
  }
}

function readString(buf: Buffer, start: number, length: number): string {
  const slice = buf.subarray(start, start + length);
  const nul = slice.indexOf(0);
  return slice.subarray(0, nul === -1 ? slice.length : nul).toString("utf8");
}

function readOctal(buf: Buffer, start: number, length: number): number {
  const text = readString(buf, start, length).trim();
  const value = text ? parseInt(text, 8) : 0;
  if (!(value >= 0)) throw new Problem(DAMAGED, 502);
  return value;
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

/** Goes through an archive from GitHub. Returns the commit it was made from, which GitHub writes at the start. */
export async function readTarGz(gz: Buffer, { want, found }: TarVisitor, maxBytes = LIMITS.maxUnpackedBytes): Promise<{ commit?: string }> {
  const archive = new Unpacker(gz, maxBytes);
  let commit: string | undefined;
  let nextPath: string | undefined;
  try {
    for (;;) {
      const header = await archive.take(BLOCK);
      if (header.length < BLOCK || header.every((b) => b === 0)) break; // empty blocks end the archive

      let name = readString(header, 0, 100);
      const size = readOctal(header, 124, 12);
      const type = String.fromCharCode(header[156] || 48); // "0" when empty
      const prefix = readString(header, 257, 6).startsWith("ustar") ? readString(header, 345, 155) : "";
      if (prefix) name = `${prefix}/${name}`;
      const padded = Math.ceil(size / BLOCK) * BLOCK;

      if (type === "g" || type === "x" || type === "L") {
        if (size > 1_000_000) throw new Problem(DAMAGED, 502); // these only hold names
        const data = Buffer.from((await archive.take(padded)).subarray(0, size));
        if (type === "g") commit = parsePax(data).comment?.trim() ?? commit;
        else nextPath = type === "x" ? (parsePax(data).path ?? nextPath) : readString(data, 0, data.length);
        continue;
      }

      name = nextPath ?? name;
      nextPath = undefined;
      // GitHub puts everything in one folder, like "flask-3.0.0/".
      const path = name.replace(/\\/g, "/").replace(/^[^/]*\//, "");
      if (type !== "0" || !path) {
        await archive.skip(padded); // folders, links and the like
        continue;
      }
      const wanted = Math.min(size, want(path, size));
      found(path, size, wanted > 0 ? await archive.take(wanted) : Buffer.alloc(0));
      await archive.skip(padded - wanted);
    }
  } finally {
    await archive.close();
  }
  return { commit: /^[0-9a-f]{40}$/.test(commit ?? "") ? commit : undefined };
}
