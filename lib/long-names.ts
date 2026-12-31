// Where a long file or function name may go on to the next line.

/** The pieces a reader would split it into too: after "/", "_", "-", "+" and ".", and before a capital. */
export const piecesOf = (name: string): string[] => name.split(/(?<=[/_.+-])(?=[^/_.\s+-])|(?<=[a-z0-9])(?=[A-Z])/);

/** "SessionDelegate.swift" on lines of about `most` letters: "Session" and "Delegate.swift". What comes after the last dot never stands alone. */
export function onLines(name: string, most: number): string[] {
  const pieces = piecesOf(name);
  if (pieces.length > 1 && pieces.at(-2)!.endsWith(".")) pieces.push(pieces.splice(-2).join(""));
  const lines = [""];
  for (const piece of pieces) {
    if (lines.at(-1) && (lines.at(-1)! + piece).length > most) lines.push(piece);
    else lines.push(lines.pop()! + piece);
  }
  return lines;
}
