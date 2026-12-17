/**
 * Repairs for grammar files we load as they come from npm.
 *
 * The Swift grammar's scanner keeps one number: how many # a raw string like #"…"# opened with.
 * It asks for room for that number with calloc(0, 4), which is room for nothing, so the number shares
 * memory with whatever was read before. Once that memory isn't zero, every #function, #if and
 * #selector looks like a raw string: the file reads with hundreds of errors and up to 50 times slower.
 * It also didn't set the number back to 0 at the start of a file.
 *
 * Both repairs swap bytes for the same number of bytes, and only when the exact old bytes are there,
 * so a grammar that is fixed upstream is left alone.
 */

type Repair = { before: number[]; after: number[] };

const SWIFT: Repair[] = [
  {
    // tree_sitter_swift_external_scanner_create: calloc(0, 4) becomes calloc(1, 4).
    before: [0x0c, 0x00, 0x41, 0x00, 0x41, 0x04, 0x10, 0x80, 0x80, 0x80, 0x80, 0x00, 0x0b],
    after: [0x0c, 0x00, 0x41, 0x01, 0x41, 0x04, 0x10, 0x80, 0x80, 0x80, 0x80, 0x00, 0x0b],
  },
  {
    // tree_sitter_swift_external_scanner_deserialize: "if (length < 4) return;" becomes
    // "state = length >= 4 ? value read from the buffer : 0". Reading the 4 bytes is always safe in wasm.
    before: [
      0x31, 0x00, 0x02, 0x40, 0x20, 0x02, 0x41, 0x04, 0x49, 0x0d, 0x00, 0x20, 0x00,
      ...readCount(), 0x36, 0x02, 0x00, 0x0b, 0x0b,
    ],
    after: [
      0x31, 0x00, 0x20, 0x00,
      ...readCount(), 0x41, 0x00, 0x20, 0x02, 0x41, 0x04, 0x4f, 0x1b, 0x36, 0x02, 0x00, 0x01, 0x01, 0x0b,
    ],
  },
];

/** The scanner's own code that puts the buffer's 4 bytes together into one number. */
function readCount(): number[] {
  return [
    0x20, 0x01, 0x2c, 0x00, 0x01, 0x41, 0x10, 0x74,
    0x20, 0x01, 0x2d, 0x00, 0x00, 0x41, 0x18, 0x74, 0x72,
    0x20, 0x01, 0x2c, 0x00, 0x02, 0x41, 0x08, 0x74, 0x72,
    0x20, 0x01, 0x2c, 0x00, 0x03, 0x72,
  ];
}

const REPAIRS: Record<string, Repair[]> = { swift: SWIFT };

/** Repairs a grammar file in place. Returns how many repairs were made. */
export function repairGrammar(grammar: string, bytes: Uint8Array): number {
  let made = 0;
  for (const { before, after } of REPAIRS[grammar] ?? []) {
    const at = findOnce(bytes, before);
    if (at < 0) continue;
    bytes.set(after, at);
    made++;
  }
  return made;
}

/** Where the bytes are, or -1 when they're not there or there more than once. */
function findOnce(bytes: Uint8Array, wanted: number[]): number {
  let found = -1;
  const first = wanted[0];
  for (let i = bytes.indexOf(first); i >= 0 && i <= bytes.length - wanted.length; i = bytes.indexOf(first, i + 1)) {
    let same = true;
    for (let j = 1; j < wanted.length && same; j++) same = bytes[i + j] === wanted[j];
    if (!same) continue;
    if (found >= 0) return -1;
    found = i;
  }
  return found;
}
