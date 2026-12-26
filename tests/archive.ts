import { gzipSync } from "node:zlib";

/** A .tar.gz like GitHub sends: one folder around everything. */
export function archive(files: Record<string, string | Buffer>, commit = "a".repeat(40)): Buffer {
  const blocks: Buffer[] = [];
  const add = (name: string, data: Buffer, type = "0") => {
    const header = Buffer.alloc(512);
    header.write(name.slice(0, 100), 0);
    header.write(data.length.toString(8).padStart(11, "0"), 124);
    header.write(type, 156);
    header.write("ustar", 257);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  };
  const note = (key: string, value: string) => {
    const rest = ` ${key}=${value}\n`;
    const length = rest.length + String(rest.length + 3).length;
    return Buffer.from(`${length}${rest}`);
  };
  add("pax_global_header", note("comment", commit), "g");
  add("site-1.0/", Buffer.alloc(0), "5");
  for (const [path, text] of Object.entries(files)) {
    const name = `site-1.0/${path}`;
    if (name.length > 100) add("long", note("path", name), "x");
    add(name, Buffer.from(text));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}
